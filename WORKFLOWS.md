# 常用流程

Antigravity 網頁版不一定有斜線指令，請直接依本檔的步驟執行。

## 資料檢查
1. 在專案根目錄執行 `python check_data.py 驚喜製造機題庫.xlsx districts.geojson audio`。
2. 逐項說明每個 ⚠️ 的原因與建議修正；**不要自動修改題庫**，先列出建議等使用者確認。
3. 全部通過才可進入部署（見 `WORKFLOWS.md` 的「部署前後檢查」）。

## 部署前後檢查
1. `node --check app.js && node --check sw.js`。
2. 確認 `sw.js` 的 `CACHE` 版號已 +1；**若這次重新產生了 MP3，`app.js` 與 `sw.js` 的 `AUDIO_CACHE` 也要一起 +1**。
3. 題庫有變動：Apps Script「管理部署作業 → 編輯 → 新版本」；Code.gs 有變動同理。
4. 需上傳：index.html、style.css、app.js、sw.js、manifest.json、districts.geojson、audio/ 資料夾（有更新的檔案）。
5. 手機連網開啟一次讓 SW 更新；到「測試紀錄」按「清除紀錄」。
6. 提醒使用者：音訊／GPS 相關行為需實機驗證，並請其貼回測試紀錄。

## CarPlay 音訊斷續排查（P0）
1. 先讀 HANDOFF.md §6：已知 Web Audio 會斷續、`<audio>` 正常；v9 已移除 AudioContext，待實車驗證。
2. 請使用者依 §6 的「v9 驗證步驟」測試，並貼回結果與「測試紀錄」。
3. 依 §6 的判讀表決定下一步；結果回來前不要再改音訊相關程式。
4. 任何「修正」只能標示為「模擬通過，待實測」，不可宣稱已解決。

## MP3 修復（空檔、孤兒檔、改過文字的舊檔）
強化版 `generate_all_mp3.yml`（分支 `agent/harden-mp3-workflow`）會自動：刪除既有的空檔或小於 1 KB 的檔案並重產、失敗重試（指數退避，最多 3 次）、不 commit 空檔、每 20 個檔案批次 commit、結束時列出缺漏並讓 job 失敗。它**仍然只在「缺檔或過小」時才轉檔**，所以：
1. 先在 Google Sheets 改好資料（改文字的項目，其 MP3 要先刪掉才會重產）。
2. 用 `agent/clean-stale-mp3` 分支刪除孤兒檔與「改過文字」的舊 `_a.mp3`（空檔不用刪）；由使用者合併。
3. 先請 Agent push `agent/harden-mp3-workflow`（見 ANTIGRAVITY_WEB.md 提示詞 ⑦b；被拒絕時改由使用者在 GitHub 網頁貼上完整新版檔案），審核後合併，再到 Actions 頁手動執行（Run workflow）。若 job 失敗並列出缺漏，直接再執行一次（可重複執行）；連續失敗就貼 log。
4. 把 `app.js` 與 `sw.js` 的 `AUDIO_CACHE` 一起 +1 並上傳，手機才會清掉舊音檔快取（包含可能已快取的空檔）。
5. 匯出新的 xlsx 重新上傳，執行 `check_data.py`，確認缺 0、空檔 0、孤兒 0。
