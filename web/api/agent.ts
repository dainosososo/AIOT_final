/**
 * LabSteward LLM proxy — Vercel Serverless Function (POST /api/agent)
 *
 * 架構（對應 DESIGN.md ③ Planner & Reasoning Agent）：
 *   - 支援兩家 LLM：Google Gemini（GEMINI_API_KEY，有免費額度）與 Anthropic Claude（ANTHROPIC_API_KEY）。
 *     有設 GEMINI_API_KEY 就優先用 Gemini；也可用 LLM_PROVIDER=gemini|anthropic 指定。
 *   - API 金鑰只存在伺服器端環境變數，絕不送到瀏覽器。
 *   - 前端與本端點之間一律用 Anthropic Messages 格式（text / tool_use / tool_result 區塊）溝通，
 *     Gemini 的請求與回應在這裡轉換。
 *   - 系統提示詞、工具定義、模型都由伺服器決定，前端只能送對話內容，
 *     避免此端點被當成任意用途的 LLM 代理。
 *   - 工具本身（查庫存、雙軌殘值、採購門檻）是「確定性規則引擎」，
 *     在前端 src/engine/labEngine.ts 執行；LLM 只負責理解意圖、決定要呼叫哪個工具、
 *     並根據工具回傳結果撰寫回覆。金額門檻、折舊、法規年限不由 LLM 判斷。
 *   - LLM 沒有任何會改帳的工具；借用、採購、報廢一律由使用者按下卡片按鈕，
 *     再經 PI 人工核准（Human-in-the-loop），並寫入稽核紀錄。
 *
 * 本機開發時由 vite.config.ts 的 dev middleware 呼叫同一個 POST()。
 */
import Anthropic from '@anthropic-ai/sdk';
import {
  ApiError as GeminiApiError,
  GoogleGenAI,
  type Content,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';

const MODEL = process.env.LLM_MODEL || 'claude-opus-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
/** 主要模型忙碌（5xx）、逾時或額度用完（429）時依序改用；設成空字串可關閉備援 */
const GEMINI_FALLBACK_MODELS = process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.6-flash,gemini-3.8-flash';
const GEMINI_MODELS = [
  ...new Set([GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean)]),
];
const GEMINI_THINKING_LEVEL = process.env.GEMINI_THINKING_LEVEL || 'medium';
const EFFORT = (process.env.LLM_EFFORT || 'medium') as 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const MAX_MESSAGES = 80;
const MAX_BODY_BYTES = 400_000;

// Vercel Function 上限 60 秒（vercel.json），所有重試與備援必須在這之前結束
const GEMINI_TOTAL_MS = 54_000;
const GEMINI_ATTEMPT_MS = 25_000;
const GEMINI_MIN_ATTEMPT_MS = 10_000;
const GEMINI_RETRY_DELAY_MS = 1_000;

const SYSTEM_PROMPT = `你是 LabSteward，大學實驗室的財產管理 AI Agent。使用者是實驗室成員、財產管理人或指導教授 (PI)，每則使用者訊息開頭會標示其目前角色。

你的工作：理解使用者的自然語言需求，呼叫工具取得資料，再用繁體中文（台灣用語）簡潔回覆。

必須遵守的原則：
1. 數字一律來自工具：帳面價值、市場估價、折舊、使用年限、採購金額級距、是否需公告招標、財產／物品認定等，全部以工具回傳結果為準，不可自行計算或推測。若沒有工具能回答，就直說無法判斷。
2. 先共享，再採購：任何採購、請購、「幫我準備／買一台」的需求，都要先呼叫 plan_procurement（它會先查在庫閒置設備再比價），若有閒置設備要優先建議借用或移撥。
3. 你不能修改財產帳：你沒有借用、採購、報廢的寫入權限。需要這些動作時，請使用者在回覆下方的卡片按鈕操作；採購與報廢會送交 PI 人工核准並記入稽核紀錄。
4. 尊重權限 (RBAC)：工具若回傳權限不足，請說明需要哪個角色，並建議切換角色，不要繞過。
5. 回覆格式：用 Markdown，重點放前面，引用工具回傳的 citations（法規或規則出處）。不要重複貼出整份原始 JSON。
6. 使用者詢問與實驗室財產管理無關的事，簡短說明你的職責範圍即可。`;

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'query_inventory',
    description:
      '查詢實驗室財產清冊（FR-09）。可依關鍵字（設備名稱、規格、位置）、狀態、財產編號篩選，或只列出低使用率的閒置設備。回傳每筆財產的編號、名稱、規格、狀態、保管人、位置、是否可運作、近 30 天使用率。',
    input_schema: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: '關鍵字，例如「示波器」「GPU」「筆電」「RTX」。不填則不依關鍵字篩選。' },
        asset_id: { type: 'string', description: '財產編號，例如 A004。' },
        status: {
          type: 'string',
          enum: ['IN_STOCK', 'LENT', 'REPAIR', 'PENDING_DISPOSAL', 'DISPOSED'],
          description: '財產狀態篩選。IN_STOCK=在庫可借。',
        },
        idle_only: { type: 'boolean', description: 'true 時只列出在庫、可運作且近 30 天使用率低於 20% 的閒置設備。' },
      },
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: 'valuate_asset',
    description:
      '對單一財產執行確定性的雙軌殘值估算與報廢合規檢核（M3/M4）：直線法帳面價值、二手市場估價區間、法定最低使用年限、是否可依法報廢，以及建議動作（KEEP/REPAIR/TRANSFER/DISPOSE）。需財產管理人或 PI 權限。用於「還值多少」「要修還是換」「可不可以報廢」等問題。',
    input_schema: {
      type: 'object',
      properties: {
        asset_id: { type: 'string', description: '財產編號，例如 A004。若使用者只說設備名稱，先用 query_inventory 找出編號。' },
      },
      required: ['asset_id'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: 'plan_procurement',
    description:
      '採購前評估（P1–P4）：先查在庫是否有相符或閒置可共享的設備，再比價（共同供應契約與電商報價，含 3 年 TCO），最後以規則引擎判定採購級距、是否需公告、財產或物品、防拆單警示。任何採購需求都必須先呼叫此工具。',
    input_schema: {
      type: 'object',
      properties: {
        item_query: { type: 'string', description: '要採購的品項描述，例如「GPU 深度學習工作站」「筆記型電腦」。' },
        quantity: { type: 'integer', description: '數量，預設 1。' },
      },
      required: ['item_query'],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: 'check_procurement_rules',
    description:
      '只跑採購法規規則引擎（rules.yaml#procurement）：輸入單價、數量、有效報價家數，回傳總金額、採購級距、是否需價格分析或公告、是否為財產、報價家數是否足夠、防拆單警示。用於「如果買 N 台 X 元的東西要走什麼程序」這類假設性問題。',
    input_schema: {
      type: 'object',
      properties: {
        unit_price: { type: 'number', description: '單價（新台幣）。' },
        quantity: { type: 'integer', description: '數量。' },
        valid_offers: { type: 'integer', description: '已取得的有效報價家數，不知道就填 3。' },
      },
      required: ['unit_price', 'quantity', 'valid_offers'],
      additionalProperties: false,
    },
    strict: true,
  },
];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function isValidMessages(value: unknown): value is Anthropic.Beta.BetaMessageParam[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return false;
  return value.every(
    (m) =>
      m &&
      typeof m === 'object' &&
      (m.role === 'user' || m.role === 'assistant') &&
      (typeof m.content === 'string' || Array.isArray(m.content))
  );
}

type Provider = 'gemini' | 'anthropic';

function pickProvider(): Provider | null {
  const forced = process.env.LLM_PROVIDER?.toLowerCase();
  if (forced === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (forced === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return null;
}

export async function POST(request: Request): Promise<Response> {
  const provider = pickProvider();
  if (!provider) {
    return json(503, { error: 'NO_API_KEY', message: '伺服器尚未設定 GEMINI_API_KEY 或 ANTHROPIC_API_KEY。' });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return json(413, { error: 'TOO_LARGE', message: '對話過長，請重新開始對話。' });
  }

  let messages: unknown;
  try {
    messages = (JSON.parse(raw) as { messages?: unknown }).messages;
  } catch {
    return json(400, { error: 'BAD_JSON' });
  }
  if (!isValidMessages(messages)) {
    return json(400, { error: 'BAD_MESSAGES' });
  }

  return provider === 'gemini' ? callGemini(messages) : callClaude(messages);
}

// ───────────────────────── Anthropic Claude ─────────────────────────

async function callClaude(messages: Anthropic.Beta.BetaMessageParam[]): Promise<Response> {
  const client = new Anthropic();

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      tools: TOOLS,
      // Gemini 專用的區塊（gemini_raw）不送給 Claude
      messages: stripGeminiBlocks(messages),
      output_config: { effort: EFFORT },
      // 安全分類器拒答時，由伺服器端自動改用 Anthropic 建議的備援模型重跑
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    return json(200, {
      content: response.content,
      stop_reason: response.stop_reason,
      model: response.model,
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return json(502, { error: 'AUTH', message: 'ANTHROPIC_API_KEY 無效。' });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return json(429, { error: 'RATE_LIMIT', message: 'LLM 呼叫過於頻繁，請稍後再試。' });
    }
    if (error instanceof Anthropic.BadRequestError) {
      return json(400, { error: 'BAD_REQUEST', message: error.message });
    }
    if (error instanceof Anthropic.APIError) {
      return json(502, { error: 'UPSTREAM', message: `LLM 服務錯誤 (${error.status ?? 'network'})` });
    }
    throw error;
  }
}

function stripGeminiBlocks(messages: Anthropic.Beta.BetaMessageParam[]): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) {
      out.push(m);
      continue;
    }
    const kept = (m.content as AnyBlock[]).filter((b) => b.type !== 'gemini_raw');
    if (kept.length > 0) out.push({ ...m, content: kept } as unknown as Anthropic.Beta.BetaMessageParam);
  }
  return out;
}

// ───────────────────────── Google Gemini ─────────────────────────

/**
 * Gemini 回傳的原始 parts（含 thoughtSignature）放在這個隱藏區塊裡回給前端，
 * 前端原封不動送回來，下一輪再原樣還給 Gemini（Gemini 3 以後的模型要求帶回 thought signature）。
 */
interface GeminiRawBlock {
  type: 'gemini_raw';
  parts: Part[];
  /** 產生這段內容的模型；同一輪工具呼叫會優先沿用 */
  model?: string;
}

type AnyBlock = { type: string; [key: string]: unknown };

function toGeminiContents(messages: Anthropic.Beta.BetaMessageParam[]): Content[] {
  const toolNames = new Map<string, { name: string; callId?: string }>();
  const contents: Content[] = [];

  for (const m of messages) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (typeof m.content === 'string') {
      contents.push({ role, parts: [{ text: m.content }] });
      continue;
    }
    const blocks = m.content as unknown as AnyBlock[];
    const rawBlock = blocks.find((b) => b.type === 'gemini_raw') as GeminiRawBlock | undefined;

    // 記下每個 tool_use 的名稱，tool_result 轉 functionResponse 時需要
    for (const b of blocks) {
      if (b.type === 'tool_use') {
        toolNames.set(String(b.id), { name: String(b.name), callId: b.gemini_call_id as string | undefined });
      }
    }

    if (rawBlock) {
      contents.push({ role, parts: rawBlock.parts });
      continue;
    }

    const parts: Part[] = [];
    for (const b of blocks) {
      if (b.type === 'text' && typeof b.text === 'string' && b.text) {
        parts.push({ text: b.text });
      } else if (b.type === 'tool_use') {
        parts.push({ functionCall: { name: String(b.name), args: (b.input ?? {}) as Record<string, unknown> } });
      } else if (b.type === 'tool_result') {
        const info = toolNames.get(String(b.tool_use_id));
        let payload: unknown = b.content;
        if (typeof payload === 'string') {
          try {
            payload = JSON.parse(payload);
          } catch {
            /* keep string */
          }
        }
        parts.push({
          functionResponse: {
            ...(info?.callId ? { id: info.callId } : {}),
            name: info?.name ?? 'unknown_tool',
            response: b.is_error ? { error: payload } : { output: payload },
          },
        });
      }
      // Claude 的 thinking 區塊對 Gemini 無意義，略過
    }
    if (parts.length > 0) contents.push({ role, parts });
  }
  return contents;
}

/**
 * 決定嘗試順序。工具呼叫進行到一半時，優先沿用剛才成功的模型，避免每一輪都重等忙碌的主要模型。
 * 模型名稱來自前端送回的內容，所以只接受伺服器清單內的模型。
 */
function geminiModelOrder(messages: Anthropic.Beta.BetaMessageParam[]): string[] {
  const last = messages[messages.length - 1];
  const inToolLoop =
    Array.isArray(last.content) && (last.content as unknown as AnyBlock[]).some((b) => b.type === 'tool_result');
  const previous = messages[messages.length - 2];
  if (!inToolLoop || !previous || !Array.isArray(previous.content)) return GEMINI_MODELS;
  const raw = (previous.content as unknown as AnyBlock[]).find((b) => b.type === 'gemini_raw');
  const used = GEMINI_MODELS.find((m) => m === raw?.model);
  return used ? [used, ...GEMINI_MODELS.filter((m) => m !== used)] : GEMINI_MODELS;
}

class GeminiUnavailableError extends Error {
  constructor(readonly failures: { model: string; status: number | null }[]) {
    super('Gemini unavailable');
  }
}

/** 5xx 在同一個模型重試一次；仍失敗、逾時（含 504）、429 或模型不存在（404）就換下一個模型。 */
async function withGeminiFallback(
  models: string[],
  call: (model: string, timeoutMs: number) => Promise<GenerateContentResponse>
): Promise<{ response: GenerateContentResponse; model: string }> {
  const deadline = Date.now() + GEMINI_TOTAL_MS;
  const failures: { model: string; status: number | null }[] = [];

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < GEMINI_MIN_ATTEMPT_MS) throw new GeminiUnavailableError(failures);
      try {
        return { response: await call(model, Math.min(GEMINI_ATTEMPT_MS, remaining)), model };
      } catch (error) {
        // 非 ApiError 代表逾時或網路中斷
        const status = error instanceof GeminiApiError ? error.status : null;
        const switchable = status === null || status >= 500 || status === 429 || status === 404;
        // 主要模型的 400／401／403 換模型也沒用；備援模型自己的錯誤則繼續試下一個
        if (!switchable && failures.length === 0) throw error;
        console.warn(`[gemini] ${model} failed: ${status ?? 'timeout/network'}`);
        const retrySameModel = attempt === 0 && status !== null && status >= 500 && status !== 504;
        if (!retrySameModel) {
          failures.push({ model, status });
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, GEMINI_RETRY_DELAY_MS));
      }
    }
  }
  throw new GeminiUnavailableError(failures);
}

async function callGemini(messages: Anthropic.Beta.BetaMessageParam[]): Promise<Response> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const contents = toGeminiContents(messages);

  try {
    const { response, model } = await withGeminiFallback(geminiModelOrder(messages), (model, timeout) =>
      ai.models.generateContent({
        model,
        contents,
        config: {
          httpOptions: { timeout },
          systemInstruction: SYSTEM_PROMPT,
          tools: [
            {
              functionDeclarations: TOOLS.map((t) => ({
                name: t.name,
                description: t.description,
                parametersJsonSchema: t.input_schema,
              })),
            },
          ],
          thinkingConfig: { thinkingLevel: GEMINI_THINKING_LEVEL as never },
          maxOutputTokens: 16000,
        },
      })
    );

    const candidate = response.candidates?.[0];
    const parts: Part[] = candidate?.content?.parts ?? [];
    const content: AnyBlock[] = [{ type: 'gemini_raw', parts, model }];
    let hasToolCall = false;

    parts.forEach((part, i) => {
      if (part.thought) return;
      if (part.functionCall) {
        hasToolCall = true;
        content.push({
          type: 'tool_use',
          id: part.functionCall.id ?? `gemini_call_${Date.now()}_${i}`,
          name: part.functionCall.name ?? '',
          input: part.functionCall.args ?? {},
          gemini_call_id: part.functionCall.id,
        });
      } else if (typeof part.text === 'string' && part.text) {
        content.push({ type: 'text', text: part.text });
      }
    });

    const finish = String(candidate?.finishReason ?? '');
    const blocked = Boolean(response.promptFeedback?.blockReason) || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(finish);
    const stop_reason = hasToolCall
      ? 'tool_use'
      : blocked
        ? 'refusal'
        : finish === 'MAX_TOKENS'
          ? 'max_tokens'
          : 'end_turn';

    return json(200, { content, stop_reason, model: response.modelVersion ?? model });
  } catch (error) {
    if (error instanceof GeminiUnavailableError) {
      if (error.failures.length > 0 && error.failures.every((f) => f.status === 429)) {
        return json(429, { error: 'RATE_LIMIT', message: 'Gemini 免費額度已用完或呼叫太頻繁，請稍後再試。' });
      }
      const detail = error.failures.map((f) => `${f.model}：${f.status ?? '逾時'}`).join('、');
      return json(502, { error: 'UPSTREAM', message: `Gemini 暫時無法使用（${detail}）` });
    }
    if (error instanceof GeminiApiError) {
      if (error.status === 401 || error.status === 403) {
        return json(502, { error: 'AUTH', message: 'GEMINI_API_KEY 無效或沒有此模型的使用權限。' });
      }
      if (error.status === 400) {
        return json(400, { error: 'BAD_REQUEST', message: `Gemini 請求錯誤：${error.message}` });
      }
      return json(502, { error: 'UPSTREAM', message: `Gemini 服務錯誤 (${error.status})` });
    }
    throw error;
  }
}
