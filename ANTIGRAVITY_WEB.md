# 在 Antigravity 網頁版（Remote Agents）接手本專案：既有 GitHub repo 版

## 前提（使用者已確認）
- 使用 antigravity.google.com 的 **Remote Agents**（雲端沙盒）；撰寫時僅限 Google AI Pro / Ultra 訂閱者
- 專案在**公開** GitHub repo、檔案在**根目錄**，拿來當測試網站；repo 內已有 `audio/`，由 `.github/workflows/generate_all_mp3.yml` 產生，其 `on:` **只有 `workflow_dispatch`**（手動才會執行）
- 本交接包是「**疊加包**」：10 個檔案全在根目錄、沒有資料夾，只新增、不覆蓋 repo 既有的 app.js、index.html、sw.js、Code.gs、districts.geojson

## 疊加包的 10 個檔案
`AGENTS.md`、`HANDOFF.md`、`RULES_data-and-audio.md`、`RULES_frontend-pwa.md`、`WORKFLOWS.md`、`PROMPT_region_facts.md`、`ANTIGRAVITY_WEB.md`、`check_data.py`、`audio-test.html`、`.antigravityignore`（選用；若拖曳上傳時被擋就略過，不影響其他功能）
`audio-test.html` 會出現在你的測試網站，可直接用手機開來做 CarPlay 音訊測試。

## 已確認 vs 未驗證
- 已確認（官方 codelab）：Remote Agents 跑在 Google 的雲端沙盒；資源可來自 GitHub、Google Drive、上傳檔案；上傳檔案在 `/home/antigravity/upload`；GitHub repo 會被 clone 到 `/home/antigravity/workspace`
- 已確認（使用者）：workflow 只能手動觸發
- 已確認（使用者截圖）：Agent 可以 push `agent/*` 分支、`pip install`（mutagen）、執行 node／python、讀取上傳的 xlsx；Agent 自述能上網搜尋（來源仍需人工抽查）
- **未驗證**：是否自動載入 `AGENTS.md`；GitHub Pages 的部署方式。提示詞因此一律「明確要求它自己讀檔、回報」

## 步驟
1. ✅ 已確認 workflow 只有手動觸發，上傳到 main 是安全的。
2. **上傳疊加包**：解壓縮 `surprise-machine-overlay.zip`；repo 首頁 **Add file → Upload files**，把 10 個檔案一起拖進去（沒有資料夾）；commit 訊息「Add Antigravity handoff files」；直接 commit 到 main。
3. **確認**：repo 根目錄多出上述檔案，原有檔案沒有被改動。
4. **建立 Remote Project**：instance switcher 選 **Remote Conversations** → Create Project → **Add Resource > GitHub**（首次 Connect GitHub 授權）選你的 repo → **Add Resource > Uploaded files** 上傳 `驚喜製造機題庫v8.xlsx` → Next → 命名 → Create。
5. 貼提示詞 ①，確認回報合理再往下。
6. 貼提示詞 ②，做環境與資料驗證。
7. **P0**：用手機開 `https://<你的帳號>.github.io/<repo>/audio-test.html`（以你實際的測試網址為準）做 CarPlay 音訊測試，結果貼給 Agent（提示詞 ④）。
8. 之後所有修改都在 `agent/*` 分支，由你在 GitHub 檢查後自行合併；合併到 main 等於更新公開測試網站。

## 提示詞
**① 第一則：只讀不改**
```
請先不要修改任何檔案，也不要 push。
1. 列出專案根目錄的檔案（含隱藏資料夾 .github）。
2. 依序完整閱讀 AGENTS.md、HANDOFF.md、RULES_data-and-audio.md、RULES_frontend-pwa.md、WORKFLOWS.md。
3. 閱讀 .github/workflows/generate_all_mp3.yml，說明它做什麼、用到哪些 secrets（只列名稱，不要顯示內容）、產出到哪裡、用什麼 TTS；我已確認它的 on: 只有 workflow_dispatch，請你也核對。
4. 判斷 app.js、sw.js、index.html 是否是 HANDOFF.md 所描述的版本（例如 sw.js 的 CACHE 版號、app.js 是否含 tlog、getClip、btnDiag），列出差異。
5. 用繁體中文回報：(a) 專案現況 (b) 最大未解問題 (c) 前三個風險 (d) 你需要我確認的問題。
之後 AGENTS.md 與 RULES_*.md 的規則都必須遵守，且絕對不要觸發任何 workflow。
```
**② 環境與資料驗證**
```
請在專案根目錄執行下列指令並貼出完整輸出，不要修改任何檔案、不要 push：
node --version
node --check app.js && node --check sw.js
pip install pandas openpyxl
ls /home/antigravity/upload
python3 check_data.py /home/antigravity/upload/驚喜製造機題庫v8.xlsx districts.geojson audio
說明結果與 HANDOFF.md §9 的基準是否一致（這次 audio/ 存在於 repo，缺少的 MP3 會被列出）；並回報 repo 內的 districts.geojson 是否為 66 區。若指令因沙盒限制失敗，直接回報失敗訊息，不要自行繞過。
```
**③ 資料修正清單（不改檔案）**
```
請依 HANDOFF.md §4「待處理清單」第 1、2、5 項，產生「資料修正清單」：逐項列出要刪除或修改的 Excel 列號、name 與建議內容。
不要修改 xlsx（真正的資料來源是我的 Google Sheets，我會自己改）。需要的話另存為 data-fix-plan.md，並放在 agent/ 分支。
```
**④ 音訊測試判讀**
```
我會貼上 audio-test.html 的測試結果。請依 HANDOFF.md §6 的判讀表告訴我下一步。
在我貼回結果之前，不要修改 app.js、index.html、sw.js。
```
**⑤ 取回成果（只推分支）**
```
把這次修改 commit 到新分支 agent/<主題>，不要動 main，也不要觸發任何 workflow。
完成後貼出分支名稱、變更檔案清單與 git diff --stat；如果你沒有權限 push，就輸出可以直接套用的 patch（git diff）。
```

**⑥ 清掉孤兒檔與「改過文字」的舊 MP3（需使用者明確授權刪除；空檔不用刪，強化版 workflow 會自動取代）**
```
我明確授權你在新分支 agent/clean-stale-mp3 刪除 audio/ 內以下兩類檔案，只限這兩類，不得刪除其他任何檔案：
(1) 題庫沒有對應項目的孤兒 MP3（預期 10 個：地形地貌、歷史、民俗、物產、自然生態各 _q 與 _a）；
(2) data-fix-plan.md 項目五那 9 則「答案就是…」改為「答案是…」的項目，各自的 {name}_a.mp3（如存在）。
先列出將刪除的完整檔名清單與數量給我核對，再 git rm；貼出 git diff --stat。不要 push main，不要觸發 workflow。
```
**⑦ 強化 MP3 workflow（已完成：Agent 產出 diff，分支 agent/harden-mp3-workflow，待審核合併；以下為當時使用的提示詞）**
```
我明確授權你在新分支 agent/harden-mp3-workflow 修改 .github/workflows/generate_all_mp3.yml（僅此一檔）：
(a) 轉檔後檢查檔案大小，空檔或小於 1 KB 就刪除並重試，最多 3 次，間隔採指數退避；
(b) 每則請求之間加入短暫延遲；
(c) 絕不 commit 空檔；
(d) 每 20 個檔案批次 commit 與 push，而不是每題一次；
(e) 結束時若仍有缺檔，讓 job 失敗並列出缺漏清單；
(f) on: 維持只有 workflow_dispatch，其他行為不變。
先貼出完整 diff 給我審核，不要 push main，不要觸發 workflow。
```
**⑧ 上傳 v9 之後重跑測試**
```
我已把 v9 合併到 main。請 pull 最新 main，重跑 node sim_test.js，預期 8/8 通過；若有失敗只回報原因，不要改 app.js。
```

**⑦b 審核後請 Agent push 強化版 workflow 分支**
```
我已審核 agent/harden-mp3-workflow 的 diff 並同意。請把本機分支 agent/harden-mp3-workflow push 到 origin（只推這個分支）。不要 push main，不要觸發 workflow。
完成後貼出 push 結果。如果 push 被拒絕（例如訊息提到缺少 workflow 權限），請直接貼出完整失敗訊息，並改為把完整的新版 .github/workflows/generate_all_mp3.yml 檔案內容（不是 diff）放在一個程式碼區塊裡，讓我自己貼到 GitHub 網頁編輯器。
```

