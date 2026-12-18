# 驚喜製造機（Surprise Machine）

車載 LBS 語音導覽 PWA：手機依 GPS 位置，經過景點或行政區時自動播報「故事＋猜謎＋解答」。
純 HTML/CSS/Vanilla JS（無建置步驟）＋ Google Apps Script（GAS）＋ Google Sheets；語音為預錄的靜態 MP3。

## 開工前先讀（都在根目錄）
- `HANDOFF.md`：現況、決策、**未解問題**、待辦、未驗證清單（必讀）
- `RULES_data-and-audio.md`、`RULES_frontend-pwa.md`：資料與音檔規則、前端規則（必讀）
- `WORKFLOWS.md`：資料檢查、部署、CarPlay 排查的步驟；`PROMPT_region_facts.md`：LLM 草稿提示詞

## 檔案
- `index.html` `style.css` `app.js` `sw.js` `manifest.json`：前端 PWA
- `Code.gs`：GAS 後端（讀 Sheets → JSON；含已不被前端使用的 Azure 預錄管線）
- `check_data.py`：上線前資料檢查；`audio-test.html`：音訊最小測試頁
- `districts.geojson`（66 區：臺北市、新北市、桃園市、宜蘭縣；**無基隆市**）、`驚喜製造機題庫.xlsx`（v8 快照）、`RegionFacts_template.tsv`

## 黃金規則
1. 先讀 HANDOFF.md 的「未解問題」與「已被推翻的假設」，不要重做已排除的實驗。
2. 音訊／CarPlay 相關修正，在真機測過之前不得宣稱「已解決」，只能說「模擬通過，待實測」。
3. 改動 `app.js`／`index.html`／`style.css` 後：`node --check app.js`、重跑模擬測試、把 `sw.js` 的 `CACHE` 版號 +1（重新產生 MP3 後，`app.js` 與 `sw.js` 的 `AUDIO_CACHE` 也要 +1）。
4. 題庫或邊界檔異動後必跑：`python check_data.py 驚喜製造機題庫.xlsx districts.geojson audio`。
5. 不得把金鑰寫進任何檔案（`AZURE_KEY` 等只放 GAS 指令碼屬性）。
6. 使用者介面與文件一律繁體中文（台灣用語）。
7. 沒有查證過的事要標「未驗證」，不要寫成事實。
8. 觸發優先級、冷卻時間、命名規則不得擅自改；要改先提案、等使用者同意。

## 常用指令
- 語法檢查：`node --check app.js && node --check sw.js`
- 模擬測試：`node sim_test_v10.js`（24 項；改了 app.js 或 sw.js 後必跑）
- 資料檢查：`python check_data.py 驚喜製造機題庫.xlsx districts.geojson audio`（需 `pip install pandas openpyxl`）
- 本機預覽：任一靜態伺服器（如 `python -m http.server 8080`）；定位／螢幕常亮／SW 需 HTTPS 或 localhost

## 執行環境備註（Antigravity 網頁版 Remote Agents）
- 雲端沙盒為 Linux，無法測試 iPhone／CarPlay／藍牙；音訊與 GPS 行為一律由使用者實測後貼回「測試紀錄」
- 題庫的真正來源是使用者的 Google Sheets；repo 內的 xlsx 只是快照，資料類任務請產出「修正清單」，不要直接改 xlsx
- `audio/` 已在 repo 中，由 GitHub Actions 自動產生；不要手動修改或刪除，**除非使用者在提示詞中明確授權（例如只刪 0 byte 檔與孤兒檔）**；也不要自行產生 MP3
- 規則檔若沒有被自動載入，使用者會在提示詞中要求你明確閱讀 AGENTS.md 與 `RULES_*.md`

## GitHub repo 現況（公開 repo，專案檔案在根目錄）
- 這個 repo 同時是公開的測試網站（推測為 GitHub Pages，**部署方式未驗證**）；任何 push 到 main 都可能直接更新網站
- `.github/workflows/generate_all_mp3.yml` 以 `edge-tts`（zh-TW-YunJheNeural、語速 -5%）產生 `audio/` 的 MP3（缺檔才轉；提交訊息「Auto-add: …」，每題一個 commit）；`on:` 只有 `workflow_dispatch`（使用者已確認）＝只有使用者手動按 Run workflow 才會執行；不使用自訂 secrets。另有舊的單題原型 `generate_mp3.yml`（只有 workflow_dispatch；使用者將刪除，請勿使用）。注意：只有缺檔才會轉檔，所以修改題庫文字後舊 MP3 不會自動更新（未驗證）
- **只能 push 到 `agent/*` 分支，不得 push 到 main**
- **不得修改 `.github/workflows/` 底下任何檔案**（除非使用者明確要求）
- **不得以任何方式觸發 workflow**（含 `gh workflow run`、API 的 workflow_dispatch）；重新產生 MP3 只能由使用者手動執行
- 公開 repo：不得把金鑰、個資或內部筆記寫進任何檔案
- 題庫 xlsx 不放在 repo；由使用者在 Remote Project 另外上傳（路徑 `/home/antigravity/upload/`）
