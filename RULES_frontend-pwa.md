# 前端規則（app.js / sw.js / index.html）

## 不可破壞的不變量
- `broadcast()` 開頭**同步**設定 `isBroadcasting = true`（任何 await 之前），避免重複觸發；`finally` 一定解鎖並更新 `lastEnd`
- `markPlayed` 在播報開始時就記錄，避免失敗後無限重播
- 觸發優先級：主線景點 → 點位冷知識（需過 3 分鐘冷卻）→ 行政區冷知識（先鄉鎮、再縣市）→ 全域保底（距上次播報或啟動超過 10 分鐘）
- 思考倒數 `WAIT_MS`：主線 15 秒、點位／區域冷知識 10 秒
- 播放一律走 `playMp3OrSpeak`：整檔預載成 blob → 30 秒載不到改內建語音 → 播放長度＋20 秒看門狗 → 被系統暫停時最多 5 次接續
- 重置進度時保留 `offline_cache` 與 `test_log`
- `sw.js`：App 外殼同源網路優先；**`/audio/*.mp3` 整檔請求先回快取、背景更新，小於 1 KB 的回應不快取**；Range／audio 元素請求不經 SW；音檔用獨立快取 `AUDIO_CACHE`（需與 `app.js` 的同名常數一致）；更新 App 檔案要 bump `CACHE`，**重新產生 MP3 後要 bump `AUDIO_CACHE`**
- 頁面 hidden 時不得觸發或開始播報；回到前景時若 `clipActive` 為真，對 `ttsAudio` 再 `play()` 一次
- 預載：每 60 秒最多一次，最近 3 主線＋2 點位冷知識＋2 區域冷知識；播報中或 hidden 停止；沒有 SW 控制不預載

## iOS 限制（已實測或已查證）
- 網頁在背景時收不到定位；iOS 切走畫面後頁面可能被重新載入（實測 5 次）
- `speechSynthesis.speak()` 必須在點擊當下直接呼叫才有聲音（行車時由 GPS 觸發的內建語音備援可能無聲）
- 螢幕常亮（Wake Lock）在主畫面 PWA 需 iOS 18.4 以上
- **不得建立 `AudioContext`／使用 Web Audio**（實測：經 CarPlay 會斷續並帶雜音；單純 `<audio>` 正常；v9 移除後實車驗證恢復正常）。所有聲音只用 `<audio>` 元素播放 MP3
- 內建語音（speechSynthesis）由手機喇叭播出、不經 CarPlay，所以不能當作車上的備援

## 驗證方式
- 以 Node `vm` 搭配 DOM／Audio／fetch 的 stub 模擬（連點只執行一次、缺 MP3 退回內建語音、看門狗、中斷接續）
- 真機行為（藍牙／CarPlay 音訊、背景、GPS）無法模擬，必須由使用者實測並貼回「測試紀錄」
