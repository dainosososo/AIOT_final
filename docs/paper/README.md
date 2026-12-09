# LabSteward 會議論文初稿（IEEE conference 格式）

| 檔案 | 用途 |
|------|------|
| `labsteward_ieee.pdf` / `.tex` | 完整版，IEEEtran conference 格式，5 頁（ICEIB 2027、IQIM 2027 用） |
| `labsteward_icce_tw_2page.pdf` / `.tex` | 精簡版，剛好 2 頁、US Letter（IEEE ICCE-TW 2027 用） |
| `labsteward_ieee.docx` | 完整版的 Word 可編輯文字（由 LaTeX 轉出，**不是** IEEE 版面，只方便改字） |
| `fig_arch.png`、`fig_chat.jpg`、`fig_valuation.jpg` | 論文圖檔 |

**程式碼**：https://github.com/dainosososo/AIOT_final

**編譯方式**：最簡單是到 [Overleaf](https://www.overleaf.com) → New Project → Upload Project，把這個資料夾壓成 zip 上傳，按 Recompile。本機則執行 `pdflatex labsteward_ieee.tex`（跑兩次）。

## 三個會議的格式比較（2026-12-09 查詢）

| 會議 | 日期／地點 | 截止日 | 頁數與格式 | 要調整的地方 |
|------|-----------|--------|-----------|--------------|
| **ICEIB 2027**（IEEE Int. Conf. on Electronic Communications, IoT and Big Data） | 2027/4/23–25，新北 | 摘要 2027/3/1；最終稿 2027/4/20 | 全文 4–8 頁、英文。官網提供 **Engineering Proceedings（MDPI）.docx 範本**；IEEE 領域的論文過去收錄於 IEEE Xplore／EI | 投稿前確認大會要 IEEE 版還是 Engineering Proceedings 版；若要後者，把內容貼進官網 .docx 範本（本資料夾的 .docx 可直接複製文字） |
| **IEEE ICCE-TW 2027** | 2027/5/31–6/2，澎湖科技大學 | **2-page paper 2027/1/29** | **最多 2 頁**（含圖表與參考文獻）、雙欄、10 pt、**US Letter**、IEEE 範本、EDAS 投稿、single-blind；收錄 IEEE Xplore | 用 `labsteward_icce_tw_2page`。上傳前用 IEEE PDF eXpress 檢查（若大會要求） |
| **IQIM 2027**（Int. Conf. on Intelligent Engineering, Quantum Computing & Innovation Management） | 2027/10/4–6，台中亞洲大學 | 公告截止日 **2026/10/30（已過）** | IEEE Systems Council 技術協辦，Microsoft CMT 審稿；官網未寫頁數 | 請到官網或寫信問是否延長截稿／有第二輪；若有，用完整版 IEEE 格式 |

資料來源：[ICEIB 官網](http://www.iceib.asia/)、[ICCE-TW 2027 官網](https://www.icce-tw.org/)、[ICCE-TW 投稿說明](https://www.icce-tw.org/sguideline.html)、[IQIM 2027 官網](https://cyber-conf.com/iqim2027/)、[IEEE Systems Council 活動頁](https://ieeesystemscouncil.org/event/conference/2027-international-conference-intelligent-engineering-quantum-computing-innovation)

## 投稿前一定要補的東西

1. **作者**：已填入 Chao-Pin Pan（潘兆邠）、Kuan-Lin Chiu（邱冠霖）、Chun-Wei Lin（林浚偉）、Yi-Hao Huang（黃翊豪）、Hao-Wei Chang（張皓崴），單位為 Department of Computer Science and Engineering, National Chung Hsing University, Taichung, Taiwan（中興大學資訊工程學系）。拼音是依常見護照拼法推測，**請每個人核對自己護照上的英文名**。沒有放 email；若會議要求通訊作者 email，再補上。
2. **致謝**：課程名稱、授課老師、經費（若有）。
3. **參考文獻**：沿用 proposal 的文獻。請再確認 [4] Duan et al. 的年份（arXiv 編號 2601 表示 2026 年 1 月，proposal 寫 2025），以及 [11] 沒有出版年份。
4. **實驗數據**：論文**沒有**任何評估數字，Results 只寫系統實際輸出（Table III 的殘值數字是從 Demo 網站直接讀出來的）。若之後跑完 50 題評估，可以把 V-D Limitations 的部分改成實驗結果。
