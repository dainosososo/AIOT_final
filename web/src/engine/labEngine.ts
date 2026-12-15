import { MARKET_LISTINGS, RULES_CONFIG, STD_CLASS_TABLE } from '../data/seedData';
import {
  Asset,
  ProcurementCheckResult,
  UserRole,
  ValuationResult,
  VendorQuote,
} from '../types';

const REFERENCE_DATE = new Date('2026-12-02T00:00:00');

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'member':
      return '實驗室成員';
    case 'manager':
      return '財產管理人';
    case 'pi':
      return '指導教授 (PI)';
  }
}

export function canPerformAction(
  role: UserRole,
  action: 'query' | 'lend' | 'procure_draft' | 'import' | 'valuation' | 'disposal_draft' | 'approve'
): boolean {
  // DESIGN.md §4.7 RBAC Matrix
  switch (action) {
    case 'query':
    case 'lend':
    case 'procure_draft':
      return true;
    case 'import':
    case 'disposal_draft':
      return role === 'manager';
    case 'valuation':
      return role === 'manager' || role === 'pi';
    case 'approve':
      return role === 'pi';
  }
}

export function getCategoryInfo(code: string) {
  return (
    STD_CLASS_TABLE.find((c) => c.category_code === code) ?? {
      category_code: code,
      name_zh: '未分類設備',
      name_en: 'Other Equipment',
      min_life_years: 5,
    }
  );
}

export function calculateYearsElapsed(purchaseDate: string): number {
  const purchased = new Date(purchaseDate);
  const diffMs = REFERENCE_DATE.getTime() - purchased.getTime();
  return Math.max(0, Number((diffMs / (1000 * 60 * 60 * 24 * 365.25)).toFixed(2)));
}

/**
 * Deterministic Dual-Track Valuation (M3 / NFR-01)
 * Track 1: Book value (straight-line over min_life_years with 10% salvage floor if working)
 * Track 2: Market value range from market_listings.csv + age adjustment
 */
export function computeDualTrackValuation(asset: Asset): ValuationResult {
  const cat = getCategoryInfo(asset.category_code);
  const ageYears = calculateYearsElapsed(asset.purchase_date);
  const life = cat.min_life_years;

  // Deterministic straight-line book value
  const depreciableRatio = Math.min(1, ageYears / life);
  const residualFloor = asset.working === 1 ? 0.05 : 0;
  const bookValue = Math.round(
    Math.max(asset.unit_price * residualFloor, asset.unit_price * (1 - depreciableRatio * 0.95))
  );

  // Match market listings by category_code
  const matched = MARKET_LISTINGS.filter((m) => m.category_code === asset.category_code);
  let low = Math.round(bookValue * 0.85);
  let median = bookValue;
  let high = Math.round(bookValue * 1.15);
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';

  if (matched.length > 0) {
    const prices = matched.map((m) => m.ask_price).sort((a, b) => a - b);
    const minP = prices[0];
    const maxP = prices[prices.length - 1];
    const midP = prices[Math.floor(prices.length / 2)];
    // Apply condition / working adjustment
    const factor = asset.working === 1 ? 0.92 : 0.35; // ask price != transaction price
    low = Math.round(minP * factor);
    median = Math.round(midP * factor);
    high = Math.round(maxP * factor);
    confidence = matched.length >= 3 ? 'HIGH' : 'MEDIUM';
  }

  const canDisposeLegally = ageYears >= life || asset.working === 0;
  let recommendation: ValuationResult['recommendation'] = 'KEEP';
  let recommendationReason = '';

  if (asset.working === 0 && ageYears >= life) {
    recommendation = 'DISPOSE';
    recommendationReason = `設備已故障且已達最低使用年限（${ageYears} / ${life} 年），建議產生報廢申請草稿。`;
  } else if (asset.working === 0) {
    recommendation = 'REPAIR';
    recommendationReason = `設備故障但尚未達最低使用年限（${ageYears} / ${life} 年），建議先評估維修成本再決定是否報廢。`;
  } else if (asset.utilization_30d !== null && asset.utilization_30d < RULES_CONFIG.agent_policy.min_utilization_rate) {
    recommendation = 'TRANSFER';
    recommendationReason = `設備可正常運作（working=1），但近 30 天使用率僅 ${Math.round(
      asset.utilization_30d * 100
    )}%（低於 ${Math.round(
      RULES_CONFIG.agent_policy.min_utilization_rate * 100
    )}% 閒置門檻），建議優先開放實驗室共享或移撥，而非閒置或報廢。`;
  } else {
    recommendation = 'KEEP';
    recommendationReason = `設備正常運作且使用率穩定，帳面價值 NT$${bookValue.toLocaleString()}、市場估價中位數 NT$${median.toLocaleString()}，建議繼續使用。`;
  }

  return {
    asset,
    categoryName: cat.name_zh,
    minLifeYears: life,
    ageYears,
    bookValue,
    marketRange: {
      low,
      median,
      high,
      sampleCount: matched.length,
      confidence,
      matchedListings: matched,
    },
    recommendation,
    recommendationReason,
    canDisposeLegally,
    citations: [
      `knowledge/std_class_table.csv#${cat.category_code}（最低使用年限 ${life} 年）`,
      `knowledge/rules.yaml#valuation`,
      '《國有公用財產管理手冊》第66點：已達年限仍堪使用者應延後報廢',
    ],
  };
}

/**
 * Deterministic Procurement Rule Engine (P4 / NFR-01)
 */
export function evaluateProcurementRules(
  unitPrice: number,
  quantity: number,
  validOffersCount: number
): ProcurementCheckResult {
  const totalAmount = unitPrice * quantity;
  const { small_purchase_max_twd, announcement_threshold_twd, min_valid_offers } =
    RULES_CONFIG.procurement;

  let tier: ProcurementCheckResult['tier'] = 'SMALL_PURCHASE';
  let tierLabel = '小額採購（≤ NT$150,000）';
  let requiresPriceAnalysis = false;
  let requiresAnnouncement = false;

  if (totalAmount >= announcement_threshold_twd) {
    tier = 'ABOVE_ANNOUNCEMENT';
    tierLabel = '達公告金額採購（≥ NT$1,500,000）';
    requiresPriceAnalysis = true;
    requiresAnnouncement = true;
  } else if (totalAmount > small_purchase_max_twd) {
    tier = 'BELOW_ANNOUNCEMENT';
    tierLabel = '逾小額未達公告金額（NT$150,001 – 1,499,999）';
    requiresPriceAnalysis = true;
    requiresAnnouncement = false;
  }

  const isAssetOrConsumable =
    unitPrice >= RULES_CONFIG.asset_definition.min_unit_price_twd ? '財產' : '物品';

  const splitOrderWarning =
    totalAmount > small_purchase_max_twd * 0.85 && totalAmount <= small_purchase_max_twd
      ? `總金額 NT$${totalAmount.toLocaleString()} 接近小額採購上限 NT$${small_purchase_max_twd.toLocaleString()}，系統已標記防拆單檢核：不得為規避招標門檻而分批請購。`
      : null;

  return {
    totalAmount,
    tier,
    tierLabel,
    requiresPriceAnalysis,
    requiresAnnouncement,
    validOffersCount,
    offersSufficient: validOffersCount >= min_valid_offers,
    splitOrderWarning,
    isAssetOrConsumable,
    citations: [
      'knowledge/rules.yaml#procurement（小額門檻 NT$150,000 / 公告門檻 NT$1,500,000）',
      'knowledge/rules.yaml#asset_definition（單價 ≥ NT$10,000 且年限 ≥ 2 年為財產）',
      '《政府採購法》第14條（不得意圖規避分批採購）',
    ],
  };
}

/**
 * Simulated P3 Price Comparison & Entity Matching Catalog
 */
export function searchMarketQuotes(query: string): VendorQuote[] {
  const q = query.toLowerCase();
  if (q.includes('gpu') || q.includes('工作站') || q.includes('4090') || q.includes('深度學習')) {
    return [
      {
        quote_id: 'Q-GPU-01',
        vendor: '臺灣銀行共同供應契約（華碩商用）',
        source: '共同供應契約',
        title: 'ASUS ESC4000A-E12 / RTX 4090 / 64GB / 2TB NVMe',
        normalized_spec: 'NVIDIA RTX 4090 24GB / 64GB DDR5 / 2TB NVMe / 3Y On-site',
        unit_price: 128000,
        warranty_years: 3,
        tco_3yr: 132000,
      },
      {
        quote_id: 'Q-GPU-02',
        vendor: '原價屋 CoolPC 客製工作站',
        source: '電商平台',
        title: 'DeepLearning Pro i9-14900K + RTX 4090 + 64GB',
        normalized_spec: 'NVIDIA RTX 4090 24GB / 64GB DDR5 / 2TB NVMe / 3Y Store',
        unit_price: 118500,
        warranty_years: 3,
        tco_3yr: 125500,
      },
      {
        quote_id: 'Q-GPU-03',
        vendor: 'PChome 24h 購物（MSI 創作者主機）',
        source: '電商平台',
        title: 'MSI MPG Infinite X2 RTX 4090 64G 2TB',
        normalized_spec: 'NVIDIA RTX 4090 24GB / 64GB DDR5 / 2TB NVMe / 3Y Brand',
        unit_price: 134900,
        warranty_years: 3,
        tco_3yr: 138900,
      },
    ];
  }
  if (q.includes('筆電') || q.includes('laptop') || q.includes('筆記型')) {
    return [
      {
        quote_id: 'Q-NB-01',
        vendor: '共同供應契約（Lenovo ThinkPad）',
        source: '共同供應契約',
        title: 'ThinkPad T14 Gen 5 / Ryzen 7 / 32GB / 1TB',
        normalized_spec: 'Ryzen 7 PRO / 32GB / 1TB SSD / 3Y NBD',
        unit_price: 42900,
        warranty_years: 3,
        tco_3yr: 44900,
      },
      {
        quote_id: 'Q-NB-02',
        vendor: 'PChome 24h（ASUS ExpertBook）',
        source: '電商平台',
        title: 'ASUS ExpertBook B5 / Ultra 7 / 32GB / 1TB',
        normalized_spec: 'Core Ultra 7 / 32GB / 1TB SSD / 3Y On-site',
        unit_price: 39900,
        warranty_years: 3,
        tco_3yr: 42900,
      },
      {
        quote_id: 'Q-NB-03',
        vendor: 'momo 購物網（Dell Latitude）',
        source: '電商平台',
        title: 'Dell Latitude 5450 / Ultra 7 / 16GB / 512GB',
        normalized_spec: 'Core Ultra 7 / 16GB / 512GB SSD / 3Y ProSupport',
        unit_price: 37500,
        warranty_years: 3,
        tco_3yr: 41500,
      },
    ];
  }
  return [
    {
      quote_id: 'Q-GEN-01',
      vendor: '共同供應契約（標準品項）',
      source: '共同供應契約',
      title: `${query} 商用標準型`,
      normalized_spec: '符合校內標準規格 / 3年保固',
      unit_price: 36000,
      warranty_years: 3,
      tco_3yr: 38500,
    },
    {
      quote_id: 'Q-GEN-02',
      vendor: 'PChome 24h 企業採購',
      source: '電商平台',
      title: `${query} 專業版`,
      normalized_spec: '標準保固 2年 / 含稅發票',
      unit_price: 34200,
      warranty_years: 2,
      tco_3yr: 38200,
    },
    {
      quote_id: 'Q-GEN-03',
      vendor: '經銷商專案報價',
      source: '廠商報價',
      title: `${query} 教育專案組`,
      normalized_spec: '教育優惠含到府安裝 / 3年保固',
      unit_price: 35500,
      warranty_years: 3,
      tco_3yr: 37500,
    },
  ];
}

/** 採購前「先共享」檢核：在庫、可運作且使用率低於閒置門檻（未量測者視為可共享） */
export function isShareable(a: Asset): boolean {
  return (
    a.status === 'IN_STOCK' &&
    a.working === 1 &&
    (a.utilization_30d === null || a.utilization_30d < RULES_CONFIG.agent_policy.min_utilization_rate)
  );
}

/** 口語品名 → 清冊品名 */
const NAME_SYNONYMS: Record<string, string> = {
  筆電: '筆記型電腦',
  laptop: '筆記型電腦',
  桌機: '桌上型電腦',
  交換器: '網路交換器',
  switch: '網路交換器',
};

export function findMatchingInventory(assets: Asset[], query: string): Asset[] {
  const q = query.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return assets.filter((a) => {
    if (a.status === 'DISPOSED') return false;
    const hay = `${a.asset_id} ${a.name} ${a.spec} ${a.location} ${a.notes ?? ''}`.toLowerCase();
    if (q.includes('深度學習') || q.includes('工作站') || q.includes('gpu')) {
      return hay.includes('gpu') || hay.includes('rtx') || hay.includes('工作站');
    }
    if (q.includes('閒置')) {
      return a.status === 'IN_STOCK' && a.utilization_30d !== null && a.utilization_30d < 0.2;
    }
    const named = Object.entries(NAME_SYNONYMS).some(([k, v]) => q.includes(k) && a.name === v);
    return named || q.includes(a.name.toLowerCase()) || tokens.some((t) => hay.includes(t));
  });
}

export function formatTwd(amount: number): string {
  return `NT$${amount.toLocaleString('zh-TW')}`;
}
