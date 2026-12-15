# eval — 50 題情境評估

| 檔案 | 功能 |
|------|------|
| `make_tasks.py` | 從 `data/`、`knowledge/` 獨立計算標準答案，產生 `tasks.jsonl` |
| `tasks.jsonl` | 50 題（M01–M25 管理、P01–P25 採購） |
| `bridge.mjs` | 讓 Python 執行 `web/` 裡實際上線的 TypeScript 工具 |
| `run_eval.py` | 執行受測系統並存結果 |
| `metrics.py` | 評分與指標 |
| `results/` | 原始回答與摘要 |

## 執行

需要 Python 3.10+、Node.js 18+，並先在 `web/` 執行 `npm install`。

```bash
python eval/make_tasks.py
python eval/run_eval.py --system planner            # 離線規則模式，免金鑰
python eval/run_eval.py --system agent    --k 4     # LLM + 工具，需已登入的 Claude Code CLI
python eval/run_eval.py --system llm_only --k 4     # 同一個 LLM，無工具
python eval/run_eval.py --system deployed --only M04,P02   # 線上 Gemini 版（會用掉免費額度）
```

## 指標

- **任務成功率**：所有標準欄位都正確的比例。
- **pass^4**：同一題 4 次全對的比例。
- **錯誤放行率**：10 題應擋下的情境（越權、拆單、報價不足、不應報廢）被放行的比例。

## 結果檔案

| 檔案 | 內容 |
|------|------|
| `results/planner_before.json`、`planner_after.json` | 缺陷 D1–D4 修正前後的離線 Planner |
| `results/agent.json`、`llm_only.json` | 正式結果（第二輪，k=4） |
| `results/run1/` | 第一輪：評分器與文字工具協定有瑕疵，保留供查核，不列入結論 |

結果分析與限制見 [DESIGN.md 11.4–11.8](../DESIGN.md#11-experiments--results實驗與結果)。
