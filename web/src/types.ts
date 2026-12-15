export type UserRole = 'member' | 'manager' | 'pi';

export type AssetStatus =
  | 'IN_STOCK'
  | 'LENT'
  | 'REPAIR'
  | 'PENDING_DISPOSAL'
  | 'DISPOSED';

export interface Asset {
  asset_id: string;
  name: string;
  spec: string;
  category_code: string;
  unit_price: number;
  purchase_date: string;
  status: AssetStatus;
  custodian: string;
  location: string;
  working: 0 | 1;
  utilization_30d: number | null;
  notes?: string;
}

export interface LendingRecord {
  lend_id: string;
  asset_id: string;
  borrower: string;
  start_ts: string;
  end_ts: string;
  returned_ts: string | null;
  approved_by: string;
}

export interface MarketListing {
  listing_id: string;
  category_code: string;
  spec: string;
  ask_price: number;
  listed_at: string;
  condition: 'good' | 'fair' | 'poor';
}

export interface StdClassEntry {
  category_code: string;
  name_zh: string;
  name_en: string;
  min_life_years: number;
  notes?: string;
}

export interface ValuationResult {
  asset: Asset;
  categoryName: string;
  minLifeYears: number;
  ageYears: number;
  bookValue: number;
  marketRange: {
    low: number;
    median: number;
    high: number;
    sampleCount: number;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    matchedListings: MarketListing[];
  };
  recommendation: 'KEEP' | 'REPAIR' | 'TRANSFER' | 'DISPOSE';
  recommendationReason: string;
  canDisposeLegally: boolean;
  citations: string[];
}

export interface VendorQuote {
  quote_id: string;
  vendor: string;
  source: '共同供應契約' | '電商平台' | '廠商報價';
  title: string;
  normalized_spec: string;
  unit_price: number;
  warranty_years: number;
  tco_3yr: number;
  url?: string;
}

export interface ProcurementCheckResult {
  totalAmount: number;
  tier: 'SMALL_PURCHASE' | 'BELOW_ANNOUNCEMENT' | 'ABOVE_ANNOUNCEMENT';
  tierLabel: string;
  requiresPriceAnalysis: boolean;
  requiresAnnouncement: boolean;
  validOffersCount: number;
  offersSufficient: boolean;
  splitOrderWarning: string | null;
  isAssetOrConsumable: '財產' | '物品';
  citations: string[];
}

export interface ApprovalItem {
  id: string;
  type: 'purchase_commit' | 'disposal_commit' | 'asset_state_change';
  title: string;
  requester: string;
  requesterRole: UserRole;
  createdAt: string;
  amountTwd?: number;
  assetId?: string;
  summary: string;
  ruleChecks: string[];
  citations: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  payload?: Record<string, unknown>;
}

export interface AuditLogEntry {
  log_id: string;
  ts: string;
  actor: string;
  role: UserRole;
  intent: 'IMPORT' | 'LEND' | 'VALUE' | 'DISPOSE' | 'PROCURE' | 'APPROVAL';
  summary: string;
  evidence: string[];
  decision: string;
}

export interface ToolTraceStep {
  id: string;
  phase: 'Thought' | 'Tool Call' | 'Observation' | 'Guardrail';
  toolName?: string;
  detail: string;
  status: 'done' | 'warn' | 'blocked';
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: string;
  traces?: ToolTraceStep[];
  actionCard?:
    | { kind: 'inventory'; assets: Asset[]; highlightIdle?: boolean }
    | { kind: 'valuation'; result: ValuationResult }
    | { kind: 'procurement'; quotes: VendorQuote[]; check: ProcurementCheckResult; matchingAssets: Asset[]; itemQuery: string }
    | { kind: 'approval_created'; approval: ApprovalItem }
    | { kind: 'lending_created'; lending: LendingRecord; assetName: string };
}

export type NavTab = 'chat' | 'inventory' | 'procurement' | 'valuation' | 'audit' | 'guide' | 'research';
