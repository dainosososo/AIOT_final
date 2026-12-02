/**
 * LLM Planner Agent（瀏覽器端的 ReAct 迴圈）
 *
 * 流程：使用者訊息 → POST /api/agent（伺服器端帶金鑰呼叫 Claude）
 *   → 若 Claude 要求呼叫工具，就在這裡用確定性規則引擎 (labEngine.ts) 執行，
 *     把結果當作 tool_result 送回 → 直到 Claude 給出最終回覆。
 *
 * 工具在瀏覽器執行，是因為財產清冊等狀態目前存在前端 (React state)；
 * 金鑰仍只存在伺服器端。LLM 沒有任何寫入工具，借用／採購／報廢要靠使用者按卡片按鈕並經 PI 核准。
 */
import type Anthropic from '@anthropic-ai/sdk';
import {
  canPerformAction,
  computeDualTrackValuation,
  evaluateProcurementRules,
  findMatchingInventory,
  getRoleLabel,
  searchMarketQuotes,
} from './labEngine';
import { Asset, AssetStatus, ChatMessage, ToolTraceStep, UserRole } from '../types';

type MessageParam = Anthropic.Beta.BetaMessageParam;
type ContentBlock = Anthropic.Beta.BetaContentBlock;
type ToolResultBlock = Anthropic.Beta.BetaToolResultBlockParam;
type ActionCard = NonNullable<ChatMessage['actionCard']>;

export interface LlmAgentContext {
  role: UserRole;
  assets: Asset[];
}

export interface LlmAgentResult {
  reply: Omit<ChatMessage, 'id' | 'timestamp'>;
  history: MessageParam[];
}

export class LlmUnavailableError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
  }
}

const MAX_TOOL_ROUNDS = 8;

interface ToolOutcome {
  result: unknown;
  isError?: boolean;
  card?: ActionCard;
  trace: Omit<ToolTraceStep, 'id'>[];
}

function summarizeAsset(a: Asset) {
  return {
    asset_id: a.asset_id,
    name: a.name,
    spec: a.spec,
    category_code: a.category_code,
    unit_price: a.unit_price,
    purchase_date: a.purchase_date,
    status: a.status,
    custodian: a.custodian,
    location: a.location,
    working: a.working === 1,
    utilization_30d: a.utilization_30d,
    notes: a.notes ?? null,
  };
}

function isIdle(a: Asset) {
  return a.status === 'IN_STOCK' && a.working === 1 && a.utilization_30d !== null && a.utilization_30d < 0.2;
}

function runTool(name: string, input: Record<string, unknown>, ctx: LlmAgentContext): ToolOutcome {
  const call = `${name}(${JSON.stringify(input)})`;

  switch (name) {
    case 'query_inventory': {
      const keyword = typeof input.keyword === 'string' ? input.keyword.trim() : '';
      const assetId = typeof input.asset_id === 'string' ? input.asset_id.trim().toUpperCase() : '';
      const status = typeof input.status === 'string' ? (input.status as AssetStatus) : undefined;
      const idleOnly = input.idle_only === true;

      let matched = ctx.assets.filter((a) => (status === 'DISPOSED' ? true : a.status !== 'DISPOSED'));
      if (assetId) matched = matched.filter((a) => a.asset_id.toUpperCase() === assetId);
      if (keyword) {
        const hits = findMatchingInventory(matched, keyword);
        matched = matched.filter((a) => hits.includes(a));
      }
      if (status) matched = matched.filter((a) => a.status === status);
      if (idleOnly) matched = matched.filter(isIdle);

      return {
        result: { count: matched.length, assets: matched.map(summarizeAsset) },
        card: { kind: 'inventory', assets: matched, highlightIdle: idleOnly },
        trace: [
          { phase: 'Tool Call', toolName: 'query_inventory', detail: call, status: 'done' },
          { phase: 'Observation', detail: `回傳 ${matched.length} 筆財產紀錄。`, status: 'done' },
        ],
      };
    }

    case 'valuate_asset': {
      const assetId = String(input.asset_id ?? '').trim().toUpperCase();
      if (!canPerformAction(ctx.role, 'valuation')) {
        return {
          isError: true,
          result: {
            error: 'PERMISSION_DENIED',
            message: `目前角色「${getRoleLabel(ctx.role)}」無權執行殘值估算，需「財產管理人」或「指導教授 (PI)」。（DESIGN.md §4.7 RBAC）`,
          },
          trace: [
            {
              phase: 'Guardrail',
              toolName: 'rbac_check',
              detail: `role=${ctx.role}, action=valuation → 權限不足，已攔截`,
              status: 'blocked',
            },
          ],
        };
      }
      const asset = ctx.assets.find((a) => a.asset_id.toUpperCase() === assetId);
      if (!asset) {
        return {
          isError: true,
          result: { error: 'NOT_FOUND', message: `找不到財產編號 ${assetId}` },
          trace: [{ phase: 'Tool Call', toolName: 'valuate_asset', detail: `${call} → 找不到此財產`, status: 'warn' }],
        };
      }
      const val = computeDualTrackValuation(asset);
      return {
        result: {
          asset: summarizeAsset(asset),
          category: val.categoryName,
          age_years: val.ageYears,
          min_life_years: val.minLifeYears,
          book_value_twd: val.bookValue,
          market_range_twd: {
            low: val.marketRange.low,
            median: val.marketRange.median,
            high: val.marketRange.high,
            sample_count: val.marketRange.sampleCount,
            confidence: val.marketRange.confidence,
          },
          can_dispose_legally: val.canDisposeLegally,
          recommendation: val.recommendation,
          recommendation_reason: val.recommendationReason,
          citations: val.citations,
        },
        card: { kind: 'valuation', result: val },
        trace: [
          { phase: 'Tool Call', toolName: 'valuate_asset', detail: call, status: 'done' },
          {
            phase: 'Guardrail',
            toolName: 'rules.yaml + std_class_table',
            detail: `已用 ${val.ageYears}/${val.minLifeYears} 年，帳面 NT$${val.bookValue.toLocaleString()}，建議 ${val.recommendation}｜可依法報廢：${val.canDisposeLegally ? '是' : '否'}`,
            status: val.recommendation === 'DISPOSE' ? 'warn' : 'done',
          },
        ],
      };
    }

    case 'plan_procurement': {
      const itemQuery = String(input.item_query ?? '').trim() || '設備';
      const quantity = Math.max(1, Math.floor(Number(input.quantity ?? 1)) || 1);
      const matchingAssets = findMatchingInventory(ctx.assets, itemQuery);
      const idle = matchingAssets.filter(
        (a) => a.status === 'IN_STOCK' && a.working === 1 && (a.utilization_30d === null || a.utilization_30d < 0.25)
      );
      const quotes = searchMarketQuotes(itemQuery);
      const best = [...quotes].sort((a, b) => a.tco_3yr - b.tco_3yr)[0];
      const check = evaluateProcurementRules(best.unit_price, quantity, quotes.length);

      return {
        result: {
          step1_inventory_check: {
            matching_assets: matchingAssets.map(summarizeAsset),
            idle_shareable_assets: idle.map((a) => a.asset_id),
          },
          step2_quotes: quotes.map((q) => ({
            vendor: q.vendor,
            source: q.source,
            spec: q.normalized_spec,
            unit_price_twd: q.unit_price,
            warranty_years: q.warranty_years,
            tco_3yr_twd: q.tco_3yr,
          })),
          recommended_quote: { vendor: best.vendor, unit_price_twd: best.unit_price, tco_3yr_twd: best.tco_3yr },
          step3_rule_check: {
            quantity,
            total_amount_twd: check.totalAmount,
            tier: check.tierLabel,
            requires_price_analysis: check.requiresPriceAnalysis,
            requires_announcement: check.requiresAnnouncement,
            asset_or_consumable: check.isAssetOrConsumable,
            valid_offers: check.validOffersCount,
            offers_sufficient: check.offersSufficient,
            split_order_warning: check.splitOrderWarning,
            citations: check.citations,
          },
          note: '送出採購需使用者按「送出採購核准單」並經 PI 核准；借用閒置設備可直接按「借用」。',
        },
        card: { kind: 'procurement', quotes, check, matchingAssets, itemQuery },
        trace: [
          {
            phase: 'Tool Call',
            toolName: 'plan_procurement',
            detail: call,
            status: 'done',
          },
          {
            phase: 'Observation',
            detail:
              idle.length > 0
                ? `先共享檢核：發現 ${idle.length} 筆可共享的在庫設備（${idle.map((a) => a.asset_id).join(', ')}）；取得 ${quotes.length} 筆報價。`
                : `先共享檢核：無可共享在庫設備；取得 ${quotes.length} 筆報價。`,
            status: idle.length > 0 ? 'warn' : 'done',
          },
          {
            phase: 'Guardrail',
            toolName: 'rules.yaml#procurement',
            detail: `${check.tierLabel}｜${check.isAssetOrConsumable}｜需 PI 核准方可送出`,
            status: 'done',
          },
        ],
      };
    }

    case 'check_procurement_rules': {
      const unitPrice = Number(input.unit_price);
      const quantity = Math.max(1, Math.floor(Number(input.quantity)) || 1);
      const offers = Math.max(0, Math.floor(Number(input.valid_offers)) || 0);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return {
          isError: true,
          result: { error: 'BAD_INPUT', message: 'unit_price 必須是非負數字' },
          trace: [{ phase: 'Tool Call', toolName: 'check_procurement_rules', detail: `${call} → 參數錯誤`, status: 'warn' }],
        };
      }
      const check = evaluateProcurementRules(unitPrice, quantity, offers);
      return {
        result: check,
        trace: [
          { phase: 'Tool Call', toolName: 'check_procurement_rules', detail: call, status: 'done' },
          {
            phase: 'Guardrail',
            toolName: 'rules.yaml#procurement',
            detail: `總額 NT$${check.totalAmount.toLocaleString()}｜${check.tierLabel}${check.splitOrderWarning ? '｜防拆單警示' : ''}`,
            status: check.splitOrderWarning ? 'warn' : 'done',
          },
        ],
      };
    }

    default:
      return {
        isError: true,
        result: { error: 'UNKNOWN_TOOL', message: `未知的工具 ${name}` },
        trace: [{ phase: 'Tool Call', toolName: name, detail: `${call} → 未知工具`, status: 'blocked' }],
      };
  }
}

async function callServer(messages: MessageParam[]) {
  let res: Response;
  try {
    res = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages }),
    });
  } catch {
    throw new LlmUnavailableError('無法連線到 /api/agent', 'NETWORK');
  }
  const data = (await res.json().catch(() => null)) as {
    content?: ContentBlock[];
    stop_reason?: string | null;
    model?: string;
    error?: string;
    message?: string;
  } | null;
  if (!res.ok || !data || data.error || !Array.isArray(data.content)) {
    throw new LlmUnavailableError(data?.message ?? `LLM 端點回應 ${res.status}`, data?.error ?? `HTTP_${res.status}`);
  }
  return { content: data.content, stop_reason: data.stop_reason ?? null, model: data.model ?? '' };
}

export async function runLlmAgent(
  userText: string,
  ctx: LlmAgentContext,
  previousHistory: MessageParam[]
): Promise<LlmAgentResult> {
  const history: MessageParam[] = [
    ...previousHistory,
    {
      role: 'user',
      content: `[目前使用者角色：${getRoleLabel(ctx.role)}（${ctx.role}）]\n${userText}`,
    },
  ];

  const traces: ToolTraceStep[] = [];
  let card: ActionCard | undefined;
  let model = '';
  const addTrace = (t: Omit<ToolTraceStep, 'id'>) => traces.push({ id: `llm-${traces.length + 1}`, ...t });

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const data = await callServer(history);
    model = data.model;
    // 回傳的 content（含 thinking 區塊）必須原封不動放回對話紀錄
    history.push({ role: 'assistant', content: data.content as Anthropic.Beta.BetaContentBlockParam[] });

    const texts = data.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text);
    const toolUses = data.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');

    if (data.stop_reason === 'tool_use' && toolUses.length > 0) {
      if (texts.join('').trim()) addTrace({ phase: 'Thought', detail: texts.join('\n').trim(), status: 'done' });

      const results: ToolResultBlock[] = toolUses.map((tu) => {
        const outcome = runTool(tu.name, (tu.input ?? {}) as Record<string, unknown>, ctx);
        outcome.trace.forEach(addTrace);
        if (outcome.card) card = outcome.card;
        return {
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(outcome.result),
          ...(outcome.isError ? { is_error: true } : {}),
        };
      });
      history.push({ role: 'user', content: results });
      continue;
    }

    let text = texts.join('\n\n').trim();
    if (data.stop_reason === 'refusal') {
      text = text || '抱歉，這個請求我無法協助。請改問與實驗室財產管理相關的問題。';
    } else if (data.stop_reason === 'max_tokens') {
      text = `${text}\n\n（回覆過長已被截斷）`;
    }
    if (traces.length > 0) {
      addTrace({ phase: 'Thought', detail: `由 ${model} 根據工具結果撰寫回覆`, status: 'done' });
    }

    return {
      reply: { sender: 'agent', text: text || '（LLM 沒有回覆文字）', traces, actionCard: card },
      history,
    };
  }

  return {
    reply: {
      sender: 'agent',
      text: '這個問題需要的工具呼叫次數超過上限，請把需求拆小一點再試一次。',
      traces,
      actionCard: card,
    },
    history,
  };
}
