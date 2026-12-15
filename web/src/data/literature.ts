// 相關研究資料：Success Path、Potential Techniques、Article Summary Table
// 來源皆為 labsteward-proposal.pdf 第二章與參考文獻 [1]–[17]；未驗證之處不另行增補數字。

export interface SuccessPath {
  id: string;
  technique: string;
  successPath: string; // 研究顯示「做對了什麼才成功」
  failureMode: string; // 反面：什麼做法會失敗
  evidence: string;
  refs: string[];
  ourUse: string;
  module: string;
}

export const SUCCESS_PATHS: SuccessPath[] = [
  {
    id: 'SP1',
    technique: 'LLM + 確定性求解器（Hybrid）',
    successPath: 'LLM 只負責擷取參數、呼叫最佳化演算法；計算交給程式',
    failureMode: 'LLM 端到端求解：即使給完整正確資訊也未改善（瓶頸在計算推理）',
    evidence: '總成本降低 32.1%',
    refs: ['4'],
    ourUse: '金額門檻、年限、折舊、拆單偵測一律由規則引擎與工具計算',
    module: '③ ⑤ ⑦',
  },
  {
    id: 'SP2',
    technique: 'Tool-calling Agent 與穩定度量測',
    successPath: '以 pass^k 量測「重跑 k 次皆成功」，而不只看平均成功率',
    failureMode: '單次成功率尚可，但重跑 8 次皆成功的比例急遽下降',
    evidence: 'GPT-4o retail 約 61%，pass^8 < 25%',
    refs: ['6', '12'],
    ourUse: '評估採 pass^4；具法律效力動作一律人工核准',
    module: '③ ⑦',
  },
  {
    id: 'SP3',
    technique: '混合檢索 RAG（向量 + BM25 + 數值過濾）',
    successPath: '先把領域文件整理成輕結構化資料庫，再做混合檢索',
    failureMode: '單純向量檢索對條號、數值型條件命中率較低',
    evidence: '首筆命中率 33.3% → 56.4%',
    refs: ['8', '9'],
    ourUse: '門檻與年限已寫成 rules.yaml；法規檢索（BM25 + 向量）規劃中，尚未實作',
    module: '⑥',
  },
  {
    id: 'SP4',
    technique: '商品實體比對（Entity Matching）',
    successPath: 'LLM 零樣本即可勝過微調 PLM，再以結構化欄位做二次驗證',
    failureMode: '結果對 prompt 寫法高度敏感，單靠 LLM 不穩定',
    evidence: '零樣本 LLM 在一半的資料集上勝過微調 PLM',
    refs: ['7', '5'],
    ourUse: '目前為模擬報價；規格欄位檢核 + LLM 判斷規劃中，尚未實作',
    module: '⑤ P3',
  },
  {
    id: 'SP5',
    technique: '殘值／折舊迴歸',
    successPath: '用真實交易資料、做好前處理，ML 優於傳統方法；電子產品以 log-linear 較貼近',
    failureMode: '研究集中在重型機具、汽車、手機；掛牌價不等於成交價；實驗儀器資料稀少',
    evidence: 'ML 明顯優於傳統方法；筆電年貶值約 14.4%',
    refs: ['10', '11', '16'],
    ourUse: '雙軌殘值：直線法帳面價值 + 二手掛牌區間；log-linear／GBM 模型規劃中，尚未實作',
    module: '⑤ M3',
  },
  {
    id: 'SP6',
    technique: 'Human-in-the-loop 治理',
    successPath: 'LLM 當介面與協調者，具法律效力的動作由人核准並留稽核紀錄',
    failureMode: '全自動採購：多數專案難以大規模部署',
    evidence: '49% 試行、僅 4% 大規模部署；預測 2027 年底前逾 40% 專案被取消',
    refs: ['3'],
    ourUse: '下單與報廢需 PI 核准；Audit Log 記錄輸入、證據、核准人',
    module: '⑦ ⑧',
  },
];

export interface TechniqueCandidate {
  name: string;
  purpose: string;
  status: '採用' | '規劃中' | '候選' | '待評估';
  basis: string;
}

export const TECHNIQUES: TechniqueCandidate[] = [
  { name: 'ReAct + Tool Calling', purpose: 'Planner：意圖辨識、任務拆解、工具選擇', status: '採用', basis: '[12][6]' },
  { name: '規則引擎（rules.yaml）', purpose: '金額門檻、年限、拆單等確定性判定', status: '採用', basis: '[4][15]' },
  { name: '混合檢索（BM25 + 向量 + 數值過濾）', purpose: '法規條文與財產資料檢索', status: '規劃中', basis: '[9][8]' },
  { name: 'Agentic RAG', purpose: '由 Agent 決定何時檢索、檢索什麼', status: '候選', basis: '[8]' },
  { name: 'log-linear 迴歸 / Gradient Boosting + bootstrap', purpose: '市場價值估計與 80% 區間', status: '規劃中', basis: '[10][11]' },
  { name: '規格欄位檢核 + LLM 實體比對', purpose: '商品去重與同款判定', status: '規劃中', basis: '[7][5]' },
  { name: 'TCO 排序', purpose: '依價格、保固、運費、交期排序報價', status: '採用', basis: '提案 §4.1' },
  { name: 'OCR 欄位抽取', purpose: 'M1：發票／報價單導入', status: '待評估', basis: '以欄位抽取 F1 評估' },
  { name: '重排序（reranker）', purpose: '提升法規檢索精準度', status: '待評估', basis: '待補文獻' },
  { name: 'LangGraph 或自寫狀態機', purpose: '控制流程、迴圈上限、人工核准節點', status: '候選', basis: '提案 §4.1' },
];

export interface Article {
  ref: string;
  year: string;
  problem: string;
  aiMethod: string;
  domain: string;
  dataset: string;
  findings: string;
  limitation: string;
  kind: 'AI' | 'Domain';
  use: string;
}

export const ARTICLES: Article[] = [
  { ref: '[4]', year: '2025', kind: 'AI', problem: '中小企業缺乏庫存最佳化能力', aiMethod: 'LLM 擷取參數 + 呼叫 OR 求解器；Human Imitator', domain: '庫存管理、隨機需求', dataset: '模擬互動', findings: '總成本較 GPT-4o 端到端降低 32.1%；給完整資訊仍無改善', limitation: '以模擬經理人評估，非真實使用者', use: '混合架構：LLM 協調、工具計算' },
  { ref: '[6]', year: '2024', kind: 'AI', problem: 'Agent 能否守規則並與使用者、工具互動', aiMethod: 'Tool-calling Agent；提出 pass^k', domain: '零售、航空客服政策', dataset: 'τ-retail、τ-airline', findings: 'GPT-4o retail 約 61%，pass^8 < 25%', limitation: '僅兩個領域；使用者由 LLM 模擬', use: '以 pass^4 量測穩定度' },
  { ref: '[5]', year: '2025', kind: 'AI', problem: '購物 Agent 基準過於簡單', aiMethod: 'RAG、Web Agent、Deep Research', domain: '電商屬性、篩選、排序', dataset: 'DeepShop（5 類、3 難度）', findings: '複雜查詢成功率低；篩選與排序最易錯', limitation: '以國外電商為主；未涵蓋採購法規', use: '比價結果以結構化規格驗證' },
  { ref: '[7]', year: '2025', kind: 'AI', problem: '商品／實體比對泛化能力不足', aiMethod: 'GPT-4o、Llama 3.1 零樣本／少樣本／微調', domain: '商品實體比對', dataset: 'WDC Products 等', findings: '零樣本 LLM 於一半資料集勝過微調 PLM', limitation: '對 prompt 高度敏感', use: 'LLM + 規格欄位二次驗證' },
  { ref: '[8]', year: '2025', kind: 'AI', problem: 'RAG 流程僵化', aiMethod: 'Agentic RAG 分類與設計模式', domain: '跨領域', dataset: '文獻綜述', findings: '整理反思、規劃、工具、多 Agent 等模式', limitation: '綜述性質，無實驗', use: '由 Agent 決定檢索策略' },
  { ref: '[9]', year: '2025', kind: 'AI', problem: '實驗室製程知識多為非結構文字', aiMethod: '輕結構資料庫 + 混合檢索 + 推理 LLM', domain: '材料製程（BNNS）', dataset: '3,500+ 篇論文；200 題查詢', findings: '首筆命中 56.4%（baseline 33.3%）', limitation: '單一材料案例；依賴閉源模型', use: '僅借用混合檢索方法' },
  { ref: '[10]', year: '2025', kind: 'AI', problem: '重型機具殘值預估', aiMethod: '多種迴歸與 ML 比較；變數重要度', domain: '機具折舊、交易價格', dataset: '建設公司二手機具交易資料', findings: 'ML 明顯優於傳統方法；前處理關鍵', limitation: '單一產業；未涵蓋實驗儀器', use: 'Gradient Boosting 市場價值' },
  { ref: '[11]', year: '未載*', kind: 'AI', problem: '動產年齡與二手價格關係', aiMethod: '線性／log-linear、Random Forest', domain: '汽車、手機、筆電折舊', dataset: '二手平台 2,100 筆掛牌', findings: '筆電年貶值約 14.4%、手機約 28.2%', limitation: '掛牌價非成交價；樣本小、單一平台', use: 'log-linear 估計年貶值率 d' },
  { ref: '[2]', year: '2013', kind: 'Domain', problem: '貴重儀器使用率偏低、補助後無退場機制', aiMethod: '—（政府調查報告）', domain: '國科會貴重儀器補助、使用率', dataset: '8 所國立大學查核（2009–2011）', findings: '每年 4–7 台使用率為零、61–66 台低於 60%', limitation: '年代較早；未含使用率追蹤方案', use: '先共享，再採購' },
  { ref: '[1]', year: '2026', kind: 'Domain', problem: '研究設備閒置、共享不足', aiMethod: '—（政策報導）', domain: '韓國研究基礎設施開放政策', dataset: 'ZEUS 登錄 93,480 件設備', findings: '大學持有約 24%；轉向全校共享', limitation: '新聞報導；制度不能直接套用台灣', use: '借用登記與使用率分析' },
  { ref: '[13][14]', year: '—', kind: 'Domain', problem: '財產定義、最低使用年限、報廢規範', aiMethod: '—（法規）', domain: '財物管理辦法、財物標準分類', dataset: '法規條文', findings: '1 萬元／2 年；年限到仍可用應延後報廢', limitation: '各校辦法細節不同', use: 'rules.yaml、std_class_table.csv' },
  { ref: '[15][16]', year: '2023；2025', kind: 'Domain', problem: '採購金額門檻；GPU 折舊年限爭議', aiMethod: '—（規範／產業分析）', domain: '請購作業規範；折舊政策', dataset: '規範文件；產業評論', findings: '15 萬小額、150 萬公告金額；會計年限與經濟壽命可相差甚大', limitation: '以臺大為例；評論性質', use: '門檻可設定；雙軌殘值' },
];
