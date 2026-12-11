# 常用流程

Antigravity 網頁版不一定有斜線指令，請直接依本檔的步驟執行。

## 資料檢查
1. 在專案根目錄執行 `python check_data.py 驚喜製造機題庫.xlsx districts.geojson audio`。
2. 逐項說明每個 ⚠️ 的原因與建議修正；**不要自動修改題庫**，先列出建議等使用者確認。
3. 全部通過才可進入部署（見 `WORKFLOWS.md` 的「部署前後檢查」）。

## 部署前後檢查
1. `node --check app.js && node --check sw.js`。
2. 確認 `sw.js` 的 `CACHE` 版號已 +1。
3. 題庫有變動：Apps Script「管理部署作業 → 編輯 → 新版本」；Code.gs 有變動同理。
4. 需上傳：index.html、style.css、app.js、sw.js、manifest.json、districts.geojson、audio/ 資料夾（有更新的檔案）。
5. 手機連網開啟一次讓 SW 更新；到「測試紀錄」按「清除紀錄」。
6. 提醒使用者：音訊／GPS 相關行為需實機驗證，並請其貼回測試紀錄。

## CarPlay 音訊斷續排查（未解問題）
1. 先讀 HANDOFF.md §6「CarPlay 音訊斷續」的測試史與已被推翻的假設。
2. 請使用者依 §6 的步驟測 `audio-test.html`（①②③④⑤、Safari 播 YouTube、選做 Chrome），收集結果。
3. 依 §6 的判讀表決定下一步；**在結果回來前不要修改 app.js**。
4. 任何「修正」只能標示為「模擬通過，待實測」，不可宣稱已解決。
