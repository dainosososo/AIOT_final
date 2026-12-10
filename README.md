# LabSteward

> **實驗室財產管理 AI Agent**
> AI Agent × 實驗室財產管理 × 採購法規 × 數據分析 × 人工審核

| 項目 | 內容 |
|------|------|
| 課程 | 物聯網（IoT）期末專題 |
| 組員 | 潘兆邠、邱冠霖、林浚偉、張皓崴、黃翊豪 |
| **Demo 網站** | **https://aiot-final-puce.vercel.app/** |
| **Demo 影片（YouTube）** | <https://www.youtube.com/watch?v=eLZ-4vYsgmk>（約 6 分鐘，線上部署版、Gemini LLM 模式；腳本：[docs/video_script.md](./docs/video_script.md)） |
| **會議論文初稿** | [`docs/paper/`](./docs/paper/)（IEEE conference 格式） |

> 打開 Demo 網站後，點上方「**Demo：準備深度學習工作站**」即可看到完整的 Agent 推理流程；
> 左下角可切換 **實驗室成員／財產管理人／指導教授（PI）** 三種角色。

---

## 畫面截圖

| Agent 對話工作台（ReAct 軌跡 + 先共享再採購） | 殘值與報廢評估（雙軌殘值） |
|:---:|:---:|
| ![Agent 對話工作台](docs/images/01-agent-chat.jpg) | ![殘值與報廢評估](docs/images/04-valuation.jpg) |
| **財產清冊與借用（M1・M2）** | **採購與比價精靈（P1–P4）** |
| ![財產清冊與借用](docs/images/02-inventory.jpg) | ![採購與比價精靈](docs/images/03-procurement.jpg) |
| **人工核准與稽核（⑦・⑧）** | |
| ![人工核准與稽核](docs/images/05-audit.jpg) | |

---

## 目前實作狀態（誠實揭露）

| 部分 | 狀態 |
|------|------|
| `web/` React + TypeScript 前端、確定性規則引擎（`labEngine.ts`） | ✅ 已完成，可線上使用 |
| LLM Tool Calling（Gemini／Claude，`web/api/agent.ts` + `llmAgent.ts`） | ✅ 已完成；未設金鑰時自動退回關鍵字規則模式 |
| Word（.doc）採購清單／報廢草稿匯出、RBAC、人工核准、Audit Log | ✅ 已完成（前端原型） |
| 資料 | ⚠️ 合成／去識別化資料（8 筆財產、二手掛牌樣本），存在瀏覽器記憶體，重新整理即重置 |
| IoT 感測器（使用率自動收集、標籤盤點） | ⏳ 尚未接上真實裝置，使用率為資料表欄位 |
| Python 後端（`agent/`、`tools/`、`app/`）、RAG 向量檢索、LightGBM 殘值模型 | ⏳ 規劃中（目前為 stub） |
| 50 題情境評估（pass^k、法規違規率等，`eval/`） | ⏳ 尚未執行，目前沒有實驗數據 |

---

## 專題簡介

大學實驗室長期面臨「買了不用、用了不登記、壞了不報廢」的困境。  
**LabSteward** 是一個整合 LLM、RAG、規則引擎與確定性分析工具的 **Domain AI Agent**，能夠：

- 以自然語言查詢財產清冊與借用狀態
- 採購前強制查詢庫存與閒置資源（先共享，再採購）
- 雙軌殘值估計（帳面價值 + 市場價值）
- 合規檢核（台灣政府採購法門檻、財物管理辦法年限）
- 產出可直接送審的 Word 採購清單 / 報廢申請草稿
- 所有具法律效力的動作需人工核准並寫入稽核紀錄

---

## 系統架構（八階段）

```
① User/Application Scenario
→ ② Query/Input（自然語言 / PDF / 照片）
→ ③ Planner & Reasoning Agent（LLM + ReAct + Tool Calling）
→ ④ Data Acquisition/Retrieval（SQLite / 網頁搜尋）
→ ⑤ Analytics Engine（殘值模型 / 商品比對 / TCO）
→ ⑥ Domain Knowledge Integration（RAG 法規庫 + rules.yaml）
→ ⑦ Decision/Recommendation（Guardrail → 人工核准）
→ ⑧ Output & Interaction（Word / Excel / Audit Log）
```

詳細設計請見 [DESIGN.md](./DESIGN.md)。

---

## 儲存庫結構

```
labsteward/
├── README.md
├── DESIGN.md                      # 系統設計文件（持續維護）
├── agent/
│   ├── planner.py                 # Planner Agent（③）[Planned]
│   ├── management_agent.py        # 管理子 Agent M1–M4 [Planned]
│   ├── procurement_agent.py       # 採購子 Agent P1–P4 [Planned]
│   └── guardrail.py               # 規則檢核與人工審核（⑦）[Planned]
├── tools/
│   ├── inventory.py               # query_inventory [Planned]
│   ├── lending.py                 # 借用／租用 [Planned]
│   ├── valuation.py               # 雙軌殘值（M3）[Planned]
│   ├── web_search.py              # Playwright 搜尋 [Planned]
│   ├── docgen.py                  # Word / Excel 輸出 [Planned]
│   ├── ingest.py                  # OCR 欄位抽取（M1）[Planned]
│   ├── entity_match.py            # 商品實體比對 [Planned]
│   ├── rag.py                     # 混合檢索 BM25 + 向量 [Planned]
│   └── audit.py                   # Audit Log [Planned]
├── knowledge/
│   ├── regulations/               # 法規與校內規範（切塊來源）
│   ├── rules.yaml                 # 門檻與年限規則（可設定）
│   └── std_class_table.csv        # 財物標準分類（最低使用年限）
├── db/
│   └── schema.sql                 # SQLite 資料表定義 [Planned]
├── data/
│   ├── sample_assets.csv          # 去識別化／合成財產清冊
│   └── market_listings.csv        # 二手掛牌資料（模擬）
├── eval/
│   ├── tasks.jsonl                # 情境任務與標準答案（約 50 題）[Planned]
│   ├── run_eval.py                # 評估腳本 [Planned]
│   └── metrics.py                 # 指標計算 [Planned]
└── app/
    └── streamlit_app.py           # Web 介面 [Planned]
└── web/                           # React + TypeScript 互動式前端（已可執行）
    ├── src/components/            # 對話工作台、庫存、採購、殘值、稽核頁面
    ├── src/engine/                # Planner Agent 與確定性規則引擎
    └── src/utils/docExport.ts     # Word (.doc) 採購／報廢草稿匯出
```

---

## 快速開始（Quick Start）

**方法 1：直接用線上 Demo** → https://aiot-final-puce.vercel.app/

**方法 2：在自己電腦執行**（需要 Node.js 18 以上）

```bash
git clone https://github.com/dainosososo/AIOT_final.git
cd AIOT_final/web
npm install
npm run dev          # 開啟 http://localhost:5173
```

想接上真正的 LLM：在 `web/.env` 寫入 `GEMINI_API_KEY=你的金鑰`（免費金鑰可在 [Google AI Studio](https://aistudio.google.com/apikey) 取得），重新執行 `npm run dev`。沒有金鑰也能用，會自動使用離線規則模式。

**部署到 Vercel**：Import 這個 repo → Root Directory 設為 `web` → Framework 選 Vite → Environment Variables 加上 `GEMINI_API_KEY` → Deploy。`web/vercel.json` 已設定好安裝與建置指令。

### Python 後端與評估（規劃中）

> 以下為原規劃的 Python 版本指令，對應程式目前仍是 stub，尚無法執行。

```bash
pip install -r requirements.txt
python eval/run_eval.py --tasks eval/tasks.jsonl --system labsteward --k 4
```

Demo 情境：「為新進學生準備一台深度學習工作站」→ 查庫存 → 比價 → 門檻判定 → 輸出採購清單

---

## LabSteward Web 互動系統完整操作說明書（`web/`）

本專案已實作一套可直接在本地執行的 React + TypeScript 互動式前端系統（位於 `web/`）。系統內建 [sample_assets.csv](./data/sample_assets.csv)、[market_listings.csv](./data/market_listings.csv)、[std_class_table.csv](./knowledge/std_class_table.csv) 與 [rules.yaml](./knowledge/rules.yaml) 的資料與確定性規則引擎，使用者無需先架設資料庫或填入 LLM API 金鑰，即可直接透過「自然語言 AI Agent 對話」或「左側五大模組面板」完成財產管理與採購全流程。

### 〇、接上真正的 LLM（Gemini／Claude tool calling）

Agent 對話工作台會呼叫真正的 LLM，由 LLM 理解意圖並決定呼叫哪些工具。支援兩家：

- **Google Gemini（預設 `gemini-4-hydrogen`，有免費額度）**：設定 `GEMINI_API_KEY`。
- **Anthropic Claude（預設 `claude-opus-5-5`，付費）**：設定 `ANTHROPIC_API_KEY`。

兩個都設時優先用 Gemini，也可用 `LLM_PROVIDER=gemini` 或 `LLM_PROVIDER=anthropic` 指定。都沒設、額度用完或 LLM 出錯時，會自動退回原本的關鍵字規則模式，Demo 照常可用（畫面右下角會顯示「LLM 模式」或「離線規則模式」）。

| 元件 | 位置 | 說明 |
|------|------|------|
| LLM 代理端點 | `web/api/agent.ts` | Vercel Serverless Function `POST /api/agent`。金鑰只在伺服器端；系統提示詞、工具清單、模型都在這裡決定，Gemini 的格式也在這裡轉換。 |
| ReAct 迴圈與工具執行 | `web/src/engine/llmAgent.ts` | 收到工具呼叫就用確定性規則引擎 `labEngine.ts` 執行並回傳結果，最多 8 輪。 |
| 本機開發 | `web/vite.config.ts` | `npm run dev` 時同樣提供 `/api/agent`。 |

LLM 可用的工具（全部唯讀）：`query_inventory`、`valuate_asset`（需財產管理人／PI）、`plan_procurement`（先共享再採購）、`check_procurement_rules`。金額門檻、折舊、法定年限一律由規則引擎計算，LLM 不能自行判斷；LLM 也沒有任何會改帳的工具，借用、採購、報廢仍需使用者按卡片按鈕並經 PI 核准、寫入稽核紀錄。

**取得免費 Gemini 金鑰**：到 [Google AI Studio](https://aistudio.google.com/apikey) 用 Google 帳號登入，按「Create API key」。免費額度有每分鐘／每日次數上限，可在 AI Studio 的 Rate limit 頁面查看。

**設定金鑰**

- 本機：在 `web/.env` 寫入 `GEMINI_API_KEY=...`（`.env` 已在 `.gitignore`），再 `npm run dev`。
- Vercel：Project → Settings → Environment Variables 新增 `GEMINI_API_KEY`，重新部署即可。
- 選填：`GEMINI_MODEL`（預設 `gemini-4-hydrogen`）、`GEMINI_THINKING_LEVEL`（`low`／`medium`／`high`，預設 `medium`）、`LLM_MODEL`、`LLM_EFFORT`（Claude 用）。

### 一、環境需求與啟動步驟

#### 1. 系統需求
- **Node.js**：`v18.0` 以上（建議 `v20+` 或 `v24+`）
- **npm**：`v9.0` 以上
- **瀏覽器**：Chrome、Edge、Firefox 或 Safari 最新版（建議桌面解析度 `≥ 1280px` 以獲得最佳雙欄／表格體驗）

#### 2. 安裝與啟動指令

```bash
# 1. 進入前端目錄
cd web

# 2. 安裝相依套件（僅首次啟動或 package.json 變更時執行）
npm install

# 3. 啟動本地開發伺服器
npm run dev
```

啟動成功後，終端機會顯示本機網址（預設為 `http://localhost:5173`），請使用瀏覽器開啟該網址即可進入 **LabSteward** 操作介面。

#### 3. 其他常用指令與疑難排解

| 需求 | 指令 / 處理方式 |
|------|----------------|
| **建置正式靜態檔** | `npm run build`（執行 `tsc -b` 型別檢查並輸出靜態檔案至 `web/dist/`） |
| **預覽靜態建置結果** | `npm run preview`（先執行 `npm run build` 後再啟動預覽伺服器） |
| **5173 埠口已被佔用** | 執行 `npx vite --port 5174` 指定其他埠號，或關閉原本佔用的終端機進程 |
| **停止伺服器** | 在執行 `npm run dev` 的終端機視窗按 `Ctrl + C` |
| **重置所有測試資料** | 本原型狀態保存於瀏覽器記憶體中；**重新整理頁面（F5）** 即可回復為初始種子資料 |

---

### 二、介面總覽與權限控管（RBAC）

#### 1. 畫面結構說明
- **左側導覽列（Navigation Rail）**：
  - 頂部為 **LabSteward** 系統識別標誌。
  - 中段為五大系統模組切換按鈕，右側標記對應架構編號（`③ ReAct`、`M1 · M2`、`P1 – P4`、`M3 · M4`、`⑦ · ⑧`）；當有待審申請時，「人工核准與稽核」右側會顯示**待核准筆數徽章**。
  - 底部為 **RBAC 角色切換器**，可一鍵切換操作身份。
- **頂部狀態列（Top Bar）**：顯示目前所在頁面名稱、模組標籤、目前身份（`目前身份：...`），以及待核准快速跳轉按鈕。
- **右下角通知列（Toast）**：每次借用、歸還、建檔、送審或核准完成後，會在右下角跳出即時確認提示。

#### 2. RBAC 角色切換與權限矩陣（對齊 `DESIGN.md §4.7`）

在左下角點擊角色按鈕即可切換身份，系統會即時管制各頁面的按鈕啟停與 Agent 的 Guardrail 攔截行為：

| 功能項目 | 實驗室成員 (`MEMBER`) | 財產管理人 (`MANAGER`) | 指導教授 (`PI`) |
|----------|:---------------------:|:----------------------:|:---------------:|
| 查詢財產清冊與借用狀態（FR-09） | ✔ | ✔ | ✔ |
| 借用／歸還設備（M2） | ✔ | ✔ | ✔ |
| 採購需求評估、比價與送出請購單（P1–P4） | ✔ | ✔ | ✔ |
| **M1 財產導入（OCR 草稿建檔）** | ✖（停用） | ✔ | ✖（停用） |
| **M3 雙軌殘值估算** | ✖（唯讀／Agent 攔截） | ✔ | ✔ |
| **M4 送交報廢申請至 PI 核准** | ✖（停用） | ✔ | ✖（停用） |
| **人工核准或退回請購／報廢（FR-11）** | ✖（停用） | ✖（停用） | ✔ |

> **提示**：系統預設登入身份為 **財產管理人（`MANAGER`）**。若要測試「PI 核准」流程，請於送出申請後在左下角切換為 **指導教授 (PI)**；若要測試權限攔截，請切換為 **實驗室成員** 後在對話框詢問殘值或報廢。

---

### 三、五大功能模組詳細操作指南

#### 模組 1：Agent 對話工作台（`③ ReAct`）

此頁面模擬 Planner Agent 的完整 ReAct 推理與工具呼叫流程，適合直接以自然語言完成跨模組任務：

1. **快速情境列**：畫面上方提供 4 組一鍵觸發按鈕，點擊即可送出對應指令：
   - `Demo：準備深度學習工作站` → 送出「為新進學生準備一台深度學習工作站」
   - `查詢可借用／閒置設備` → 送出「實驗室現在有哪些可借的設備？」
   - `示波器 A004 雙軌殘值` → 送出「示波器 A004 現在還值多少？要修還是要換？」
   - `印表機 A008 報廢檢核` → 送出「幫我檢查 A008 印表機可不可以報廢」
2. **自然語言輸入範例**：您也可以在底部輸入框自行輸入問題，系統支援以下意圖解析：
   - **查詢特定設備**：輸入包含編號（如 `A001`～`A008`）或關鍵字（`GPU`、`筆電`、`閒置`、`可借`）。
   - **採購評估**：輸入包含 `買`、`採購`、`請購`、`準備`、`比價`、`工作站`。
   - **殘值／報廢**：輸入包含 `殘值`、`值多少`、`要修還是`、`報廢`、`年限`。
3. **檢視 ReAct 推理與工具呼叫軌跡**：
   - 每則 Agent 回覆上方都會附帶可摺疊的軌跡區塊，依序展示 `[Thought]` → `[Tool Call]`（如 `query_inventory`、`valuation`、`web_search + entity_match`）→ `[Observation]` → `[Guardrail]`（如 `rbac_check`、`rules.yaml`）。
   - 點擊軌跡標題列可展開或收合步驟明細。
4. **對話內互動卡片（Action Cards）**：
   - **庫存卡片**：直接在表格最右欄點擊「**借用**」即可完成登記。
   - **雙軌殘值卡片**：顯示帳面價值、市場估價區間與處置建議，並可點擊「**匯出報廢評估／申請草稿 (.doc)**」或「**送交 PI 人工核准報廢**」（需為 `MANAGER` 身份）。
   - **採購比價卡片**：若命中實驗室閒置設備，會出現黃色警示條並提供「**直接借用免採購**」按鈕；下方提供 3 家廠商報價與最佳 TCO 標記，可點擊「**匯出 Word 採購清單 (.doc)**」或「**送出採購核准單（FR-11）**」。
5. **匯入發票 OCR 按鈕**：輸入框左側的「**匯入發票 OCR**」按鈕可引導至清冊導入流程並觸發閒置設備檢查。

---

#### 模組 2：財產清冊與借用（`M1 · M2`）

提供實驗室財產的結構化總覽、借還登記與新購設備導入功能：

1. **上方 KPI 指標卡**：即時統計 `列管財產總數`、`在庫可用（IN_STOCK）`、`閒置低使用率（< 20%）` 與 `故障／送修中` 件數。
2. **搜尋與狀態篩選列**：
   - 在搜尋框輸入財產編號、品名、規格、地點或保管人代碼即可即時過濾。
   - 點擊狀態篩選鈕：`全部`、`在庫可用`、`閒置 (<20%)`、`借出中`、`故障／送修`。
3. **M2 借用與歸還設備**：
   - 對狀態為 `在庫可用` 的設備點擊「**借用**」，上方會展開借用表單（顯示時段衝突檢查通過）。
   - 填入去識別化的「**借用人代碼**」（預設 `USER005`）與「**預計歸還日期**」，點擊「**確認借出**」後，設備狀態立即變更為 `借出中`，並寫入一筆 `LEND` 稽核紀錄。
   - 對狀態為 `借出中` 的設備點擊「**歸還**」，設備會立即歸還為 `在庫可用`。
4. **M1 財產導入（OCR 草稿）**（需切換為 **財產管理人 `MANAGER`**）：
   - 點擊右上角「**M1 財產導入（OCR 草稿）**」展開建檔表單。
   - 可點擊「**載入發票範例 Preset**」自動帶入範例（`NVIDIA RTX 5090 算力節點`、`31103 伺服器`、`NT$148,000`），或手動輸入品名、規格、財物分類代碼（對應最低使用年限）與購置單價。
   - 點擊「**確認建檔並寫入 Audit Log**」後，系統會自動配發新財產編號（如 `A009`）並寫入稽核紀錄。

---

#### 模組 3：採購與比價精靈（`P1 – P4`）

將 `DESIGN.md` 的四階段採購流程轉化為可互動試算與輸出的工作流：

1. **P1 採購需求與規格設定**：
   - 輸入「**請購設備品名／用途**」（或點選右側快捷按鈕 `GPU 工作站`、`筆記型電腦`）及「**數量**」。
2. **P2 強制庫存與閒置資源查核**：
   - 系統自動比對清冊內相符或低使用率設備；若存在可用在庫設備，可直接在表格右側點擊「**改為借用此設備**」避免重複購置。
3. **P3 電商／共同供應契約比價與實體去重**：
   - 列出正規化規格後的 3 筆以上有效報價（包含共同供應契約與電商平台），預設推薦 3 年 TCO 最低者。
   - 點擊表格任一列可切換選擇不同供應商方案，右側規則檢核面板會即時重新計算。
4. **P4 採購法規門檻檢核（確定性規則）**：
   - 依 `knowledge/rules.yaml` 自動計算總金額並判定級距：
     - `≤ NT$150,000`：**小額採購**
     - `NT$150,001 – 1,500,000`：**逾小額未達公告金額**（自動顯示須附價格分析提醒）
     - `> NT$1,500,000`：**達公告金額採購**（自動顯示須辦理公開招標公告提醒）
   - 若金額落在小額採購上限的 85%–100%（例如 `NT$127,500 – NT$150,000`），系統會自動亮起**防拆單檢核提醒**（引用《政府採購法》第 14 條）。
   - 點擊「**輸出 Word 採購申請清單 (.doc)**」可立即下載含比價表與法規引用的 Word 文件；點擊「**送交指導教授 (PI) 人工核准**」則會建立待審單並進入稽核佇列。

---

#### 模組 4：殘值與報廢評估（`M3 · M4`）

提供單一設備的雙軌殘值拆解、市場證據查驗與報廢合規判定：

1. **左側設備清單**：點擊任一財產（例如 `A003 GPU 工作站`、`A004 示波器`、`A006 筆記型電腦`、`A008 印表機`）即可檢視右側完整評估報告。
2. **雙軌殘值與視覺化比較**：
   - **軌道一（帳面價值）**：依設備購置日期至 `2026-12-02` 的已使用年數與 `std_class_table.csv` 最低使用年限進行確定性直線折舊計算。
   - **軌道二（市場價值區間）**：自動比對 `market_listings.csv` 同類別掛牌樣本，計算低標／中位數／高標與信心度（`HIGH` / `MEDIUM` / `LOW`）。
   - 透過「原購置價 vs 帳面價值 vs 市場中位數」水平長條圖直觀呈現帳面與市場價差。
3. **系統決策建議類型**：
   - `KEEP`（繼續使用）：設備正常且使用率穩定。
   - `TRANSFER`（優先共享／移撥）：設備正常但近 30 日使用率低於 20%（如 `A003`、`A004`、`A006`）。
   - `REPAIR`（評估維修）：設備故障但尚未達最低使用年限（如 `A005`）。
   - `DISPOSE`（建議報廢）：設備故障且已達法定最低使用年限（如 `A008`）。
4. **匯出草稿與送交 PI 核准**：
   - 點擊「**輸出報廢申請草稿 (.doc)**」可下載完整報廢申請書草稿。
   - 若角色為 **財產管理人 (`MANAGER`)** 且設備符合法定報廢檢核條件（已達最低年限或故障），可點擊「**送交 PI 核准報廢**」（設備狀態會暫轉為 `待核准報廢`）。

---

#### 模組 5：人工核准與稽核（`⑦ · ⑧`）

落實「人在迴路（Human-in-the-Loop）」與完整可追溯性：

1. **人工核准佇列（FR-11）**：
   - 系統初始內建一筆待審單 `APR-2026-014`（`A008 印表機報廢申請草稿`），顯示申請人、金額／設備、規則檢核標籤與法規引用。
   - 當左下角切換為 **指導教授 (`PI`)** 時，輸入核准／退回意見（選填）並點擊：
     - 「**核准生效**」：若為報廢單，該設備狀態會正式更新為 `DISPOSED`（從可用清冊移除）；若為採購單，則核准完成。
     - 「**退回**」：若為報廢單，該設備狀態會回復為 `IN_STOCK`。
   - 若目前非 `PI` 身份，按鈕會鎖定並於右上角提示需切換為 PI。
2. **不可竄改稽核紀錄（Audit Log）**：
   - 顯示所有歷史與即時產生的紀錄編號（`AUD-2026-xxxx`）、時間戳記、操作者、角色、意圖類型、摘要、引用證據與決策結果。
   - 可透過右上角分類按鈕（`ALL`、`IMPORT`、`LEND`、`PROCURE`、`DISPOSE`、`APPROVAL`）快速篩選特定稽核事件。

---

### 四、建議完整演練劇本（Demo Walkthrough）

若為專題展示或驗收測試，建議依序執行以下三個標準情境：

#### 劇本 A：採購前「先共享，再採購」與 TCO 比價（約 2 分鐘）
1. 進入 **Agent 對話工作台**，點擊快速情境「**Demo：準備深度學習工作站**」。
2. 觀察 ReAct 軌跡：`query_inventory` 命中實驗室現有的 **`A003 GPU 工作站`（RTX 4090，位於 R103，近 30 日使用率僅 15%）**。
3. **路徑 1（共享）**：點擊黃色警示卡片中的「**直接借用免採購**」，系統立即建立借用單並寫入 Audit Log。
4. **路徑 2（仍需新購）**：前往 **採購與比價精靈**，將數量改為 `2` 台，觀察 P4 規則引擎即時從「小額採購」切換為「**逾小額未達公告金額（須附價格分析）**」；點擊「**輸出 Word 採購申請清單 (.doc)**」驗證文件下載，再點擊「**送交指導教授 (PI) 人工核准**」。

#### 劇本 B：雙軌殘值評估與 PI 人工核准報廢（約 2 分鐘）
1. 確認左下角角色為 **財產管理人（`MANAGER`）**，前往 **殘值與報廢評估**。
2. 先點選 **`A006 筆記型電腦`**：觀察其雖已超過 5 年最低使用年限（`9.0 / 5 年`），但因 `working=1` 仍可正常運作且使用率僅 2%，系統依據《國有公用財產管理手冊》第 66 點判定延後報廢，並建議 `TRANSFER`（優先共享／移撥）。（註：`A004 示波器` 使用率僅 5% 亦同為 `TRANSFER` 建議。）
3. 再點選 **`A008 印表機`**（初始佇列已有其待審單，亦可選擇其他符合條件設備或先在佇列測試審核）：前往 **人工核准與稽核**，將左下角角色切換為 **指導教授 (`PI`)**。
4. 在 `APR-2026-014` 輸入審核意見「同意依規定報廢」，點擊「**核准生效**」。
5. 切回 **財產清冊與借用** 確認 `A008` 已移出可用清冊，並於 **Audit Log** 查看 `APPROVAL` 稽核紀錄。

#### 劇本 C：新購設備 OCR 導入建檔（約 1 分鐘）
1. 將左下角角色切換為 **財產管理人（`MANAGER`）**，進入 **財產清冊與借用**。
2. 點擊右上角「**M1 財產導入（OCR 草稿）**」→ 點擊「**載入發票範例 Preset**」→ 點擊「**確認建檔並寫入 Audit Log**」。
3. 清冊頂部即會出現新編號 `A009` 之財產，且稽核紀錄同步新增一筆 `IMPORT` 紀錄。

---

### 五、內建測試資料一覽（去識別化／合成資料）

本介面初始載入之 8 筆財產（[sample_assets.csv](./data/sample_assets.csv)）設計涵蓋了各種典型實驗室情境：

| 編號 | 品名 | 購置單價 | 近 30 日使用率 | 狀態／用途說明 |
|------|------|---------:|---------------:|----------------|
| `A001` | 桌上型電腦 | NT$45,000 | 30% | 在庫可用（正常使用中） |
| `A002` | 筆記型電腦 | NT$38,000 | 80% | 已借出（可測試歸還流程） |
| `A003` | GPU 工作站 (RTX 4090) | NT$120,000 | 15% | **Demo 重點**：在庫但閒置（`<20%`） |
| `A004` | 示波器 (Tektronix) | NT$55,000 | 5% | 年數高且低使用率，仍可運作 |
| `A005` | 訊號產生器 (Rigol) | NT$18,000 | — | 送修中（`working=0`，未達年限建議維修） |
| `A006` | 筆記型電腦 (Core i5) | NT$25,000 | 2% | **年限已到但仍可用**（測試延後報廢規則） |
| `A007` | 網路交換器 (Cisco) | NT$22,000 | 90% | 在庫高使用率設備 |
| `A008` | 印表機 (HP LaserJet) | NT$12,000 | — | **故障待修且滿 5 年年限**（佇列預設報廢審核標的） |

---

## 專案進度

| 週次 | 工作項目 | 狀態 |
|------|----------|------|
| W1–W2 | Proposal、GitHub、DESIGN.md 初版；法規知識庫與 rules.yaml | ✅ 完成 |
| W3–W4 | 財產清冊、M1 導入、M2 借用登記 | ✅ 完成（Web 原型、合成資料） |
| W5–W6 | M3 雙軌殘值、M4 報廢 | ✅ 完成（規則版；ML 殘值模型規劃中） |
| W7–W8 | P1–P4 採購模組、比價、文件輸出；接上 LLM Tool Calling | ✅ 完成（比價為模擬報價） |
| W9–W10 | 實驗評估、Baseline 比較、Final PPT 與 Demo 影片、會議論文初稿 | 🔄 進行中（評估尚未執行） |

---

## 重要說明

- 本儲存庫**不含**真實財產編號、保管人姓名等個資，僅使用去識別化或合成資料。
- LLM API 金鑰放在 `.env`，已加入 `.gitignore`，**不會提交**。
- 所有具法律效力的操作（採購確認、報廢確認）**需人工核准**。
- 本系統只引用法規規則並標示來源，**不提供法律意見**。

---

## 相關文件

- [DESIGN.md](./DESIGN.md)：完整系統設計文件
- Proposal：[labsteward-proposal.pdf](./labsteward-proposal.pdf)、[專業摘要.pdf](./專業摘要.pdf)
- 會議論文初稿：[docs/paper/](./docs/paper/)
