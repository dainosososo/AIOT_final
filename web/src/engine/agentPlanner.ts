import {
  canPerformAction,
  computeDualTrackValuation,
  evaluateProcurementRules,
  findMatchingInventory,
  formatTwd,
  isShareable,
  searchMarketQuotes,
} from './labEngine';
import { Asset, ChatMessage, ToolTraceStep, UserRole } from '../types';

export interface AgentContext {
  role: UserRole;
  assets: Asset[];
}

export function runPlannerAgent(query: string, ctx: AgentContext): Omit<ChatMessage, 'id' | 'timestamp'> {
  const q = query.trim();
  const lower = q.toLowerCase();

  // 1. Check if user mentions a specific Asset ID (e.g., A001..A008)
  const assetMatch = q.match(/A00\d/i);
  const targetAsset = assetMatch
    ? ctx.assets.find((a) => a.asset_id.toLowerCase() === assetMatch[0].toLowerCase())
    : undefined;

  // 2. Valuation / Disposal intent
  if (
    lower.includes('殘值') ||
    lower.includes('值多少') ||
    lower.includes('要修還是') ||
    lower.includes('報廢') ||
    lower.includes('年限')
  ) {
    const asset =
      targetAsset ??
      (lower.includes('示波器')
        ? ctx.assets.find((a) => a.asset_id === 'A004')
        : lower.includes('印表機')
          ? ctx.assets.find((a) => a.asset_id === 'A008')
          : lower.includes('筆電')
            ? ctx.assets.find((a) => a.asset_id === 'A006')
            : ctx.assets.find((a) => a.asset_id === 'A003'));

    if (!asset) {
      return {
        sender: 'agent',
        text: '請指定要評估的財產編號（例如 `A003`、`A004`、`A006`、`A008`）或設備名稱，我將為您執行雙軌殘值估算與法規年限檢核。',
      };
    }

    if (!canPerformAction(ctx.role, 'valuation')) {
      return {
        sender: 'agent',
        text: `目前您的角色為 **實驗室成員**。依據 RBAC 權限設定（DESIGN.md §4.7），雙軌殘值估算與報廢評估需由 **財產管理人** 或 **指導教授 (PI)** 執行。\n\n您可以從左下角切換角色為「財產管理人」或「PI」後再試一次。`,
        traces: [
          {
            id: 't1',
            phase: 'Guardrail',
            toolName: 'rbac_check',
            detail: `role=${ctx.role}, intent=VALUE -> 權限不足，已攔截`,
            status: 'blocked',
          },
        ],
      };
    }

    const val = computeDualTrackValuation(asset);
    const traces: ToolTraceStep[] = [
      {
        id: 't1',
        phase: 'Thought',
        detail: `識別意圖為「殘值／報廢評估」，目標設備 ${asset.asset_id}（${asset.name}）。呼叫確定性工具計算帳面價值與二手市場區間。`,
        status: 'done',
      },
      {
        id: 't2',
        phase: 'Tool Call',
        toolName: 'valuation',
        detail: `computeDualTrackValuation(asset_id="${asset.asset_id}", category="${asset.category_code}")`,
        status: 'done',
      },
      {
        id: 't3',
        phase: 'Observation',
        detail: `已使用 ${val.ageYears} 年（法定最低年限 ${val.minLifeYears} 年）；帳面價值 ${formatTwd(val.bookValue)}；市場估價區間 ${formatTwd(val.marketRange.low)}–${formatTwd(val.marketRange.high)}（樣本 ${val.marketRange.sampleCount} 筆）`,
        status: 'done',
      },
      {
        id: 't4',
        phase: 'Guardrail',
        toolName: 'rules.yaml + std_class_table',
        detail: `建議動作：${val.recommendation}｜可否依法報廢：${val.canDisposeLegally ? '符合條件' : '尚未達最低年限且非故障'}`,
        status: val.recommendation === 'DISPOSE' ? 'warn' : 'done',
      },
    ];

    return {
      sender: 'agent',
      text: `已完成 **${asset.asset_id} ${asset.name}**（${asset.spec}）的雙軌殘值與合規評估：\n\n- **帳面價值**：${formatTwd(val.bookValue)}（原購置價 ${formatTwd(asset.unit_price)}，已使用 ${val.ageYears} / ${val.minLifeYears} 年）\n- **市場估價區間**：${formatTwd(val.marketRange.low)} ～ ${formatTwd(val.marketRange.high)}（中位數 ${formatTwd(val.marketRange.median)}，信心度 ${val.marketRange.confidence}）\n- **系統建議**：${val.recommendationReason}`,
      traces,
      actionCard: { kind: 'valuation', result: val },
    };
  }

  // 3. Procurement intent (including the Demo Scenario!)
  if (
    lower.includes('買') ||
    lower.includes('採購') ||
    lower.includes('請購') ||
    lower.includes('準備') ||
    lower.includes('比價') ||
    lower.includes('工作站')
  ) {
    const itemQuery = lower.includes('工作站') || lower.includes('深度學習') || lower.includes('gpu')
      ? 'GPU 深度學習工作站'
      : lower.includes('筆電')
        ? '筆記型電腦'
        : q;

    const matchingAssets = findMatchingInventory(ctx.assets, itemQuery);
    const quotes = searchMarketQuotes(itemQuery);
    const bestQuote = [...quotes].sort((a, b) => a.tco_3yr - b.tco_3yr)[0];
    const check = evaluateProcurementRules(bestQuote.unit_price, 1, quotes.length);

    const idleMatches = matchingAssets.filter(
      isShareable
    );

    const traces: ToolTraceStep[] = [
      {
        id: 'p1',
        phase: 'Thought',
        detail: `意圖為「採購評估（PROCURE）」。依據設計原則「先共享，再採購」，第一步強制查詢庫存與閒置設備。`,
        status: 'done',
      },
      {
        id: 'p2',
        phase: 'Tool Call',
        toolName: 'query_inventory',
        detail: `query_inventory(query="${itemQuery}", include_idle=true)`,
        status: idleMatches.length > 0 ? 'warn' : 'done',
      },
      {
        id: 'p3',
        phase: 'Observation',
        detail:
          matchingAssets.length > 0
            ? `發現 ${matchingAssets.length} 筆相符在庫設備（其中 ${idleMatches.length} 筆處於低使用率閒置狀態，例如 ${matchingAssets[0].asset_id} 使用率 ${Math.round((matchingAssets[0].utilization_30d ?? 0) * 100)}%）。`
            : '無相符在庫閒置設備，進入 P3 上網比價流程。',
        status: idleMatches.length > 0 ? 'warn' : 'done',
      },
      {
        id: 'p4',
        phase: 'Tool Call',
        toolName: 'web_search + entity_match',
        detail: `搜尋共同供應契約與電商平台並進行規格正規化去重，取得 ${quotes.length} 筆有效報價。`,
        status: 'done',
      },
      {
        id: 'p5',
        phase: 'Guardrail',
        toolName: 'rules.yaml#procurement',
        detail: `${check.tierLabel}｜類別：${check.isAssetOrConsumable}｜有效報價 ${check.validOffersCount} 筆（達標）｜需 PI 核准方可送出`,
        status: 'done',
      },
    ];

    const idleNote =
      idleMatches.length > 0
        ? `⚠️ **先共享，再採購提醒**：實驗室目前已有 **${idleMatches[0].asset_id} ${idleMatches[0].name}**（${idleMatches[0].spec}），位於 ${idleMatches[0].location}，近 30 天使用率僅 **${Math.round((idleMatches[0].utilization_30d ?? 0) * 100)}%**！建議優先考慮直接借用或內部移撥。\n\n`
        : '';

    return {
      sender: 'agent',
      text: `${idleNote}若仍需新購 **${itemQuery}**，已完成 P3 比價與 P4 法規門檻判定：\n- **採購級距**：${check.tierLabel}\n- **財物屬性**：${check.isAssetOrConsumable}（單價 ≥ NT$10,000）\n- **推薦方案（3 年 TCO 最低）**：${bestQuote.vendor} — ${formatTwd(bestQuote.unit_price)}（3 年 TCO ${formatTwd(bestQuote.tco_3yr)}）\n\n您可以在下方卡片直接 **借用現有閒置設備**，或 **送出採購核准單** 供 PI 審核。`,
      traces,
      actionCard: {
        kind: 'procurement',
        quotes,
        check,
        matchingAssets,
        itemQuery,
      },
    };
  }

  // 4. Inventory / Lending query
  const isIdleQuery = lower.includes('閒置') || lower.includes('使用率');
  const isLendQuery = lower.includes('借') || lower.includes('可用') || lower.includes('在庫') || lower.includes('查');

  if (isIdleQuery || isLendQuery || targetAsset) {
    let matched = ctx.assets.filter((a) => a.status !== 'DISPOSED');
    if (isIdleQuery) {
      matched = matched.filter(
        (a) => a.status === 'IN_STOCK' && a.working === 1 && a.utilization_30d !== null && a.utilization_30d < 0.2
      );
    } else if (targetAsset) {
      matched = [targetAsset];
    } else if (lower.includes('gpu')) {
      matched = matched.filter((a) => a.spec.toLowerCase().includes('rtx') || a.name.includes('GPU'));
    } else if (lower.includes('筆電')) {
      matched = matched.filter((a) => a.name.includes('筆電'));
    } else if (lower.includes('可借') || lower.includes('在庫')) {
      matched = matched.filter((a) => a.status === 'IN_STOCK' && a.working === 1);
    }

    const traces: ToolTraceStep[] = [
      {
        id: 'i1',
        phase: 'Thought',
        detail: `解析為財產清冊查詢（FR-09），條件：${isIdleQuery ? '閒置低使用率 (<20%)' : '在庫／可用設備'}`,
        status: 'done',
      },
      {
        id: 'i2',
        phase: 'Tool Call',
        toolName: 'query_inventory',
        detail: `query_inventory(filter="${isIdleQuery ? 'IDLE' : 'IN_STOCK'}", working=1)`,
        status: 'done',
      },
      {
        id: 'i3',
        phase: 'Observation',
        detail: `共回傳 ${matched.length} 筆符合條件之財產紀錄。`,
        status: 'done',
      },
    ];

    return {
      sender: 'agent',
      text: `已從財產清冊查詢到 **${matched.length} 筆**符合條件的設備。您可以直接在下方點擊「借用」或查看詳細規格。`,
      traces,
      actionCard: {
        kind: 'inventory',
        assets: matched,
        highlightIdle: isIdleQuery,
      },
    };
  }

  // Fallback helpful response
  return {
    sender: 'agent',
    text: `我是 **LabSteward 實驗室財產管理 AI Agent**。您可以直接用自然語言請我協助：\n\n1. **採購前評估（Demo 情境）**：例如「為新進學生準備一台深度學習工作站」\n2. **查詢庫存與閒置設備**：例如「實驗室現在有哪些可借的設備？」或「有哪些閒置設備？」\n3. **雙軌殘值與報廢評估**：例如「三年前買的示波器 A004 現在還值多少？要修還是要換？」或「檢查 A008 印表機可不可以報廢」\n\n也可以從左側選單直接操作各功能模組。`,
  };
}
