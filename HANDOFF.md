# 交接文件：驚喜製造機（Surprise Machine）

> 產生於 2026-12-10，**已更新為題庫 v8＋districts_1.geojson 的最新狀態**；來源為與 Claude 的長期對話。本文件刻意把「已確認」「推測」「未驗證」分開，請不要把後兩者當事實。

## 0. 移轉清單（使用者要做的事）
> 使用 Antigravity **網頁版**（Remote Agents）且專案已在 GitHub repo：請看 `ANTIGRAVITY_WEB.md`；本交接包是「疊加包」：全部放在根目錄、沒有資料夾，只新增檔案、不覆蓋 repo 既有檔案。本節其餘為桌面版／本機資料夾的做法。
- [ ] （本機資料夾做法）解壓縮本資料夾，`git init` 並做第一次 commit；**若專案已在 GitHub repo，改依 `ANTIGRAVITY_WEB.md` 把疊加包上傳到 repo 根目錄**
- [ ] 安裝 Antigravity，開啟本資料夾；確認 Agent 讀到 `AGENTS.md` 與 `RULES_*.md`
- [ ] **比對線上版本**：本包的 `app.js` 是對話中最後的工作版（sw `CACHE` = v8，含測試紀錄與診斷）。若你網站上的版本不同，以線上為準，用 diff 合併；`Code.gs` 同理（你這次沒有重新上傳，本包沿用先前上傳的版本）
- [ ] 確認 `app.js` 第 4 行的 `API_URL`（你的 GAS 網址）仍有效；它是公開端點，不是金鑰
- [ ] 金鑰**不在**任何檔案中：`AZURE_KEY`、`AZURE_REGION` 只存在 GAS 指令碼屬性
- [ ] 準備環境：Node（`node --check`）、Python＋`pip install pandas openpyxl`
- [ ] 跑 `python check_data.py 驚喜製造機題庫.xlsx districts.geojson audio`，結果應與 §9 基準相同（4 類問題）
- [ ] **先決定三件事（見 §4）**：①基隆市要不要納入 ②RegionFacts 的「狀態」欄要不要啟用待審機制 ③解答字數超出建議值的 86 則要不要接受
- [ ] 第一則對話：「請讀 AGENTS.md 與 HANDOFF.md，不要改任何檔案，回報你理解的現況與前三個風險。」
- [ ] 確認優先順序（§8）後，再交代第一個任務

## 1. 產品與架構
- 目的：開車時依 GPS 自動播報「故事＋猜謎（15 秒思考）＋解答」；離開固定路線時由行政區冷知識與保底內容接手
- 前端：純 HTML/CSS/Vanilla JS PWA（無建置）；後端：GAS 讀 Google Sheets 回傳 JSON；語音：預錄 MP3 放在 repo 的 `audio/`（由 GitHub Actions 以 `edge-tts` 產生，見 §13）
- 資料流：Sheets →（GAS `doGet`）→ `{pois, facts, regionFacts}` → `app.js`（`offline_cache` 備援）；邊界檔 `districts.geojson` 在前端做 point-in-polygon

## 2. 檔案與版本
| 檔案 | 說明 |
|---|---|
| `app.js` | 最新工作版（420 行）。基底是使用者自己改過的版本（MP3 放 `audio/`、行政區保底、動態倒數），其上疊加：缺檔／重複退回內建語音的修正、測試紀錄、播放看門狗與中斷接續、MP3 整檔預載、音訊診斷 v3 |
| `index.html` `style.css` | 含「測試紀錄」「音訊診斷」按鈕；`voiceSelect` 是無用殘留 |
| `sw.js` | v8；網路優先；Range／audio 不經 SW |
| （repo 既有）`Code.gs` | 使用者線上版本；本疊加包不含此檔。含 Azure 預錄管線（`generateAudio` 等）；**Agent 已回報 MP3 實際走 GitHub Actions＋edge-tts，Azure 管線是舊方案，沒有被使用，可考慮移除** |
| `audio-test.html` | 獨立音訊最小測試頁（見 §6） |
| `check_data.py` | 資料檢查（同類問題只印一行摘要；會抓完全重複列、答案是開頭、狀態欄）；`RegionFacts_template.tsv` 是新分頁範本 |
| `驚喜製造機題庫.xlsx` | 使用者提供的 **v8** 快照（questionsData 13／TripFacts 25／RegionFacts 257） |
| `districts.geojson` | 使用者提供的 `districts_1.geojson`：66 區、825 KB、屬性 `COUNTYNAME`／`TOWNNAME`；**無基隆市** |

## 3. 目前行為規格（以 app.js 為準）
- 主線只用「專屬半徑」觸發。v8 的 `questionsData` 已有「觸發半徑」欄：10 則 0.5 km，新店 3 則 0.1／0.15／0.2 km（空白才用預設 1.0 km）；**沒有**車速提前量與方向過濾（早期版本有，使用者版本移除了）。注意：完整播報約 2～3 分鐘（估算），半徑越小，播完時越早已開過地標，是否恢復「提前量」是待決策項（§8）
- 優先級與冷卻、倒數秒數見 `RULES_frontend-pwa.md`
- 行政區：移動超過 300 m 才重新判斷；先鄉鎮、再縣市；全域保底距上次播報超過 10 分鐘才播
- 已播紀錄存 localStorage：`played_pois`／`played_facts`／`played_region`

- **播報時長實測（Agent 以 12 則可量測的主線推算，假設等速直線行駛）**：總播報時長 108.4～128.2 秒（中位數 116.3 秒）；時速 40／60／80 km/h 下播報期間行駛 1.20～1.42／1.81～2.14／2.41～2.85 km，12 則**全部超過觸發半徑的 2 倍**；新店區 3 則（半徑 0.1～0.2 km）在故事前半段就已通過地標。結論：固定半徑無法讓故事在地標附近說完，需要「車速提前量」或加大半徑（待決策，見 §8）

## 4. 內容與範圍現況（依 v8 題庫與 districts_1.geojson）
- **邊界檔**：66 個鄉鎮市區／4 縣市（臺北市 12、新北市 29、桃園市 13、宜蘭縣 12）；**基隆市既不在邊界檔、也沒有任何內容**，原定 5 縣市目前只有 4 個，是否放棄基隆待使用者確認。以五個車站座標抽測 point-in-polygon，除基隆外都落在正確行政區（只抽測 5 點，未全面檢查簡化造成的縫隙）
- **questionsData 13 則**：臺北市 10（上一版已有）＋新北市新店區 3（新店渡船頭、瑠公圳引水原點、萬新鐵路大坪林站遺址）
- **TripFacts 25 則**：全部在臺北市（其他縣市沒有點位冷知識，只靠區域冷知識）
- **RegionFacts 257 列**：台北市 36（12 區×3）、新北市 92（28 區×3＋縣市層 8）、桃園市 47（13 區×3＋縣市層 8）、宜蘭縣 67（12 區×3＋縣市層 16＋重複 15）、全域保底 15
- **「狀態」欄 257 列全是空白＝全部會被發布**，目前沒有待審機制在運作；「資料來源」「查證備註」欄 257 列都有填（我沒有逐則核對內容，備註多為「單一來源」）
- **待處理清單**
  1. 宜蘭縣冬山鄉、五結鄉、三星鄉、大同鄉、南澳鄉共 15 筆各出現兩次：Excel 第 90～119 列是兩段各 15 列、內容完全相同的資料，刪除其中一段（name 重複會讓已播紀錄與 MP3 檔名互相覆蓋）
  2. 新北市新店區的 RegionFacts 為 0 則（該區目前只有 3 則主線 POI）；補 3 則或接受由新北市縣市層接手
  3. 基隆市：納入（需邊界檔＋7 區×3＋縣市層）或明確放棄
  4. 解答字數：新北／桃園／宜蘭與部分縣市層為 161～179 字（約 35～40 秒，以 4.5 字/秒估算），超出建議的 80～130 字，共 86 則；臺北市的較短。要不要接受由使用者決定
  5. 10 則解答不是以「答案是」開頭（例：宜蘭縣地形地貌：冷熱雙泉並存奇景）
  6. **MP3（Agent 以 mutagen 實測，2026-12-10）**：`audio/` 共 570 個 .mp3（35.10 MiB），**332 個有效、238 個是 0 byte 空檔**（questionsData 1 個：`新店渡船頭_q.mp3`；TripFacts 0；RegionFacts 237 個，導致 158 則無法完整量測）；另有 10 個題庫沒有的孤兒 MP3（`地形地貌_{q,a}`、`歷史_`、`民俗_`、`物產_`、`自然生態_`，是舊的類別名主題遺留，檔案有效）。**我先前說的「缺 0 個、MP3 齊全」是誤判**：`check_data.py` 當時只檢查檔案存在、不檢查大小（已修正）。空檔成因未確認（推測：edge-tts 連續失敗或被限流，workflow 仍把空檔 commit 進去）。有效檔格式 100% 一致：24 kHz、單聲道、48 kbps，大小 21.4～414.1 KB（中位數 72.1、平均 108.2）
- 邊界檔製作方式（**未驗證**）：mapshaper.org 匯入內政部 SHP，Console 輸入 `filter 'COUNTYNAME=="臺北市" || … '`、`simplify 8% keep-shapes`，匯出 GeoJSON
- LLM 草稿提示詞與鄉鎮清單：`PROMPT_region_facts.md`

## 5. 決策紀錄
| 決策 | 理由 |
|---|---|
| 維持 PWA 先驗證，不先寫原生 | 成本 0；原生需 Apple 付費帳號 |
| 預錄 MP3，不用即時 TTS | 音質（`zh-TW-YunJheNeural`）、離線、不受手機語音限制 |
| 主線＋行政區＋保底分層 | 解決「偏離路線就沒內容」 |
| GAS＋Sheets 維持現狀 | 規模小；千級用戶或萬級景點再考慮 Cloudflare Workers＋D1＋R2 |
| MP3 由 GitHub Actions＋`edge-tts` 產生（非 Azure 付費 API） | 免費、免金鑰；但 edge-tts 依賴未公開的 Microsoft 服務（我的判斷：可能失效或被限制，未驗證） |
| 內建語音只當備援 | iOS 要求使用者手勢才有聲音，行車時不可靠 |

## 6. CarPlay 音訊斷續（P0）：v9 實車驗證通過（觀察期）
**v9 實車驗證結果（使用者回報＋測試紀錄）**：重開 Safari 後播 YouTube 正常；回合 A（停車、未啟動）、B（停車、啟動後）、C（行駛中自動觸發多次）皆**無斷續**。紀錄中共 11 次播報、10 次完整結束，沒有任何「播放被中斷／卡頓／停滯／MP3 失敗」。
**結論（證據強，仍需更多行程觀察）**：先前斷續的主因是頁面建立了 AudioContext（Web Audio）；YouTube 先前的斷續，是同一個 Safari 工作階段裡殘留的 AudioContext 造成的污染。
**回合 D（與導航並存）**：導覽音有時突然變小聲（推測是 iOS 在導航語音播放時降低其他音訊的音量；紀錄中沒有 pause 事件，與此一致）；但使用者表示「導航語音有開啟卻沒聽到語音」，原因未明，待確認導航 App、沒有導覽音時導航語音是否正常、變小聲的時機是否對應導航播報。
**以下為 v9 之前的分析與測試史（保留作為證據）**
**現象**：經藍牙／無線 CarPlay 從 iPhone 網頁播放，聲音約每秒斷一次、有時帶雜音；Spotify（原生）同路徑正常；手機喇叭正常。環境：iOS 18.7、Safari 分頁、手機行動網路。
**audio-test.html 實測（Safari；Chrome 結果相同）**
| 項目 | 結果 |
|---|---|
| ① 純音，`<audio>` 標籤 | **正常** |
| ② 純音 `<audio>` ＋同時啟動 AudioContext | 斷續＋部分雜音 |
| ③ 純音，只用 Web Audio | 斷續＋更多雜音 |
| ④ 手機上的本機音檔，`<audio>` | **正常** |
| ⑤ 內建語音 | 聲音由**手機喇叭**直接播出，不經 CarPlay |
| Safari 播 YouTube（在 ②③ 之後測） | 斷續（Chrome 相同） |
**解讀（推測，尚待驗證）**
1. Web Audio（AudioContext）在這條路徑會斷續並帶雜音；單純 `<audio>` 正常。
2. App 的 `unlockMedia()` 一直都會建立 AudioContext，這可以解釋為什麼先前 App 內診斷時，連用 `<audio>` 播 MP3／WAV 也斷續。
3. 內建語音不經 CarPlay：車上聽不到，備援語音在車上不可用（只能靠 MP3 齊全）。
4. YouTube 斷續的原因**未確定**：可能是 ②③ 之後殘留的 AudioContext，也可能 YouTube 的播放管線本身就有問題。驗證：完全關閉 Safari 後，**先**播 YouTube。
5. 尚有矛盾：④ 在 ②③ 之後測、AudioContext 當時可能仍存在，卻正常；可能是 ⑤ 之後 iOS 重置了音訊工作階段（不確定）。
**v9（模擬通過，待實測）**：`app.js` 移除 AudioContext 的建立與整段診斷碼；`index.html` 移除「音訊診斷」按鈕；`sw.js` CACHE = v9；`audio-test.html` 每次停止都關閉 AudioContext。
**v9 驗證步驟**：①上傳 v9 並等網站更新；②完全關閉 Safari 與 Chrome，**先**用 Safari 播 YouTube 約 1 分鐘（對照）；③再完全關閉 Safari，開測試網站首頁，按「測試語音播報」（不要按「啟動系統」，也不要先開 audio-test.html 的 ②③），聽完整流程（提示音、題目、倒數、解答）；④貼回「測試紀錄」與聽感。
| 結果 | 意義 | 下一步 |
|---|---|---|
| 重開 Safari 後 YouTube 正常，且 v9 正常 | 殘留／建立 AudioContext 是主因，已修正 | 多測幾趟（含行車與 GPS 啟動），再收斂診斷碼 |
| YouTube 仍斷續，v9 正常 | YouTube 的管線與本專案無關；v9 已修正 | 同上 |
| v9 仍斷續 | 還有其他因素 | 二分排除：保留 audio-test.html ① 的做法，逐項加入 App 功能（提示音／倒數音元素、靜音語音解鎖、Wake Lock） |
| v9 正常但 GPS 啟動後斷續 | 與定位或畫面更新有關 | 排查 GPS 回呼與 DOM 更新頻率 |
**補充（2026-12-10）**：Agent 的 `sim_test.js` 在 repo 現況上回報 `unlockMedia()` 仍建立 AudioContext（app.js 第 103 行），代表當時 repo 還是 v8；上傳 v9 後預期 8/8 通過。實車回合 C 請避開空檔 MP3 的項目，否則會退回內建語音（走手機喇叭、不經 CarPlay），干擾判斷。

**先前測試史（已被推翻或降級的假設，不要重做）**：網路串流卡頓、Service Worker、取樣率／聲道、MP3 解碼、靜音閘控（連續純音在 App 內也斷）、GPS 干擾、導航語音中斷——在「App 內一律先建立 AudioContext」的條件下都測不出差異，現在要重新用 v9 看。

## 7. 背景運作與原生 App 評估（暫不開發）
- 網頁在背景（鎖屏、切到導航 App）收不到定位，這是平台限制；目前靠 Wake Lock 讓畫面保持前景
- 零開發方案：A 舊手機專跑 PWA、主手機導航；B 車機 CarPlay 導航＋iPhone 螢幕留給 PWA（使用者已在測 B，並因此發現音訊問題）
- 原生路線：使用者**沒有 Mac**，Swift 路線基本排除；可行的是 Expo（React Native）＋雲端建置，必須加入 Apple 開發者計畫（US$99/年）；Expo Go 不支援 iOS 背景執行，需開發版
- 需「永遠允許」定位與 `UIBackgroundModes`（location、audio）；有開發者回報 iOS 27 背景定位 2～5 分鐘後停送（單一 Apple 論壇討論串，**未證實**）
- 原型驗證 5 項：①開導航 30～60 分鐘背景定位不中斷 ②與導航語音共存 ③背景能開始播 MP3 ④耗電發熱 ⑤iOS 27 停送問題是否重現

## 8. 建議優先順序
1. **P0**：v9 實車驗證已通過，進入觀察期（§6）；**v10（§14）待實車驗證**；回合 D 的「導航語音沒聲音」尚未釐清（Google 地圖；導覽音變小聲的時機＝導航報路口，推測是系統降低音量；需做 3 步對照測試）
2. **P1 MP3 修復**：先改 Sheets → 刪孤兒檔與「改過文字」的舊 `_a.mp3`（`agent/clean-stale-mp3`）→ 審核並合併強化版 workflow（`agent/harden-mp3-workflow`）→ 使用者手動執行 → 重新驗證（空檔不用刪，新 workflow 會自動取代）
3. **P1 資料修正**：刪除重複的 Excel 第 105～119 列；9 則「答案就是…」改為「答案是…」；新店區草稿審核後匯入。**改了文字的項目，其 MP3 要先刪再重產**
4. P2：決定基隆市去留
5. P2：決定「提前量」或加大半徑的方案（§3 有實測數字）
6. P3：依 §6 結果決定是否走原生；清理 `voiceSelect`、決定 `Code.gs` 的 Azure 管線是否保留

## 9. 基準與已知技術債
`check_data.py` 在「本包（v8 資料、沒有 audio/ 資料夾）」的預期輸出；在 repo 內執行時 audio/ 存在，MP3 檢查會實際比對：
```
邊界檔：66 個鄉鎮市區／4 個縣市：宜蘭縣、新北市、桃園市、臺北市
questionsData 13 則｜TripFacts 25 則｜RegionFacts 共 257 列，會發布 257 列，待審 0 列
ℹ️  RegionFacts 的「狀態」全為空白＝全部會發布（目前沒有待審機制在運作）
  宜蘭縣：12/12 個鄉鎮已有 3 則以上
  新北市：28/29 個鄉鎮已有 3 則以上
⚠️  新北市 不足 3 則的鄉鎮：新店區(0)
  桃園市：13/13 個鄉鎮已有 3 則以上
  臺北市：12/12 個鄉鎮已有 3 則以上
⚠️  name 重複，請讓主題唯一或刪除重複列，其中 30 列內容完全相同（疑似重複貼上，刪除多的即可）（15 筆）：宜蘭縣冬山鄉地形地貌：冬山河截彎取直、宜蘭縣冬山鄉物產：雲霧孕育素馨茶、宜蘭縣冬山鄉歷史：舊名冬瓜山由來、宜蘭縣五結鄉民俗：二結王公過火、宜蘭縣五結鄉自然生態：五十二甲濕地賞鳥 …等共 15 筆
⚠️  解答字數超出 60～160（建議 80～130；約 4.5 字/秒）（86 筆）：宜蘭縣民俗：尾音上揚的宜蘭腔(163字)、宜蘭縣歷史：打通雪山隧道的艱辛(165字)、宜蘭縣物產：狀似牛舌的傳統餅(165字)、宜蘭縣民俗：年年舉辦盛大童玩節(163字)、宜蘭縣歷史：日治時期隸屬台北州(167字) …等共 86 筆
⚠️  解答未以「答案是」開頭（10 筆）：宜蘭縣地形地貌：冷熱雙泉並存奇景、宜蘭縣物產：雨水孕育金黃金棗、宜蘭縣羅東鎮地形地貌：全縣面積最小城鎮、宜蘭縣蘇澳鎮地形地貌：世界罕見碳酸冷泉、宜蘭縣礁溪鄉地形地貌：平原珍貴碳酸溫泉 …等共 10 筆
MP3：找不到「audio」資料夾，略過檢查（不重複的內容共 280 則，需要 560 個）

共 4 類問題需要處理
```
技術債：`voiceSelect` 殘留；`norm` 在 `loadDistricts` 內外重複定義；音訊診斷 v3 可能造成頁面卡住；內建語音備援在非點擊情境可能無聲；`Code.gs` Azure 管線未使用；`app.js` 內含使用者的 GAS 網址。

## 10. 成本與授權（查證於 2026-12）
- （目前實際**未使用** Azure；MP3 由 edge-tts 免費產生，以下僅供若改用官方 API 時參考）Azure 神經語音每百萬字元約 US$16，每月免費 50 萬字元；Cloudflare 免費方案可存 10 GB 且 R2 無流出費；Claude Haiku 5.5 每百萬 token 輸入 0.10／輸出 0.50 美元
- 邊界檔：內政部資料採政府資料開放授權條款第 1 版，使用需標示來源；維基百科文字為 CC BY-SA，使用前需自行確認條款（**我未查證**）

## 11. 未驗證清單
mapshaper Console 指令；低電力模式對 Wake Lock 的影響；靜音開關是否影響內建語音；Apple 開發者計畫核准時程；無線 CarPlay 的實際傳輸方式；鄉鎮名稱清單（憑記憶）；Antigravity 的 workflow 檔案格式細節（我只確認檔案位置）。；v8 題庫內容的正確性（我沒有逐則核對）；edge-tts 在 GitHub 上的長期可用性、GitHub workflow 的其餘內容、GitHub Pages 的部署方式、repo 內 app.js 的實際版本；`districts_1.geojson` 因簡化造成的縫隙或重疊（只抽測 5 點）。
## 12. 變更紀錄
- 2026-12-10 初版交接。
- 2026-12-10 更新：換入題庫 **v8**（questionsData 10→13 且新增「觸發半徑」欄；RegionFacts 51→257，全部狀態空白）與 **districts_1.geojson**（12→66 區，新增新北、桃園、宜蘭；基隆缺）。`check_data.py` 改為分組摘要，新增「完全重複列」「答案是開頭」「狀態欄全空白」檢查，MP3 需求改以不重複 name 計。
- 2026-12-10 新增 `ANTIGRAVITY_WEB.md`（網頁版 Remote Agents 的步驟與提示詞）與 `.gitignore`；AGENTS.md 加上雲端沙盒的執行環境備註。

## 13. GitHub repo 現況（依使用者截圖與回答）
- 公開 repo，專案檔案在**根目錄**，拿來當測試網站（推測為 GitHub Pages，**部署分支與方式未驗證**）；使用者以網頁「Add files via upload」更新檔案
- 根目錄現有：`.github/workflows/`、`audio/`、`Code.gs`、`RegionFacts_template.tsv`、`app.js`、`chime.mp3`、`countdown.mp3`、`districts.geojson`、`icon-192.png`、`icon-512.png`、`index.html`、`manifest.json`、`style.css`、`sw.js`（截圖時 app.js、index.html、style.css、sw.js 為「last week」、districts.geojson 為「last month」）
- **MP3 由 GitHub Actions 自動產生**：`.github/workflows/generate_all_mp3.yml`（2 個月前更新）；`audio/` 的提交訊息為「Auto-add: <name>」，最新一筆為「新北市烏來區物產：泰雅族傳統香料馬告」。**`on:` 只有 `workflow_dispatch`（使用者已確認，只有手動執行才會產生 MP3）**；workflow 的其餘內容、使用的金鑰與 TTS 來源**我沒讀過**
- 風險：①Agent 不得手動觸發 workflow（會消耗外部 TTS 額度）；②push 到 main 可能直接更新公開測試網站；③公開 repo 內所有文件（含 HANDOFF.md、AGENTS.md）都是公開的
- 因此：Agent 只推 `agent/*` 分支、不得推 main；推送前先閱讀 workflow 的 `on:`；不得修改或刪除 `audio/`
- **Agent 回報（提示詞①，我未獨立核對）**：`generate_all_mp3.yml` 的 `on:` 只有 `workflow_dispatch`；從寫死在腳本內的 GAS `API_URL` 取得 `{pois, facts, regionFacts}`，逐題檢查 `audio/{name}_q.mp3`、`_a.mp3`，缺檔才用 **`edge-tts`**（`zh-TW-YunJheNeural`、語速 -5%）轉檔，並「邊轉邊上傳」：每完成一題就由 github-actions[bot] `git commit -m "Auto-add: <name>"` 並 push；不使用任何自訂 secrets（沒有 AZURE_KEY），只用預設 `GITHUB_TOKEN`（`permissions: contents: write`）
- 另有舊的 workflow `generate_mp3.yml`：**使用者確認是早期單題原型**（`on:` 只有 `workflow_dispatch`，把第一題「台北監獄圍牆遺跡（金山南路段）」的文字寫死在腳本內，用 edge-tts 轉成 `_q`／`_a` MP3），使用者**將刪除**。若誤按 Run workflow，會用寫死的舊文字覆蓋 `audio/` 內同名 MP3
- `generate_all_mp3.yml` 只檢查檔案是否存在（Agent 回報，未驗證）：**修改題庫文字後，舊 MP3 不會自動更新**，需先刪除對應的 `audio/{name}_q.mp3`、`_a.mp3`，再手動執行 workflow
- 補齊約 560 個 MP3 時，「每題一個 commit」可能產生數百筆 commit（我的推算，未驗證）；每筆都 push 到觸發的分支，若在 main 上跑，每次都可能更新公開測試網站
- Agent 比對結果：repo 內 `app.js`／`sw.js`／`index.html` 與本文件描述的 v8 工作版一致（`app.js` 行數 421 對 420，無實質差異）
- 疊加包只新增檔案，不覆蓋 repo 既有的 app.js／index.html／sw.js／Code.gs／districts.geojson；repo 內版本與本文件描述是否一致，要由 Agent 比對（提示詞①）
- 題庫快照 xlsx 不放進公開 repo，在 Remote Project 另外「上傳檔案」提供
- 2026-12-10 依使用者的 GitHub repo 截圖：新增 §13，移除 `.gitignore`（repo 本來就放 audio/），改成『疊加包』上傳方式，並更新 `ANTIGRAVITY_WEB.md`。
- 2026-12-10 使用者確認 workflow 的 `on:` 只有 `workflow_dispatch`；為了能用網頁拖曳上傳，把 `.agents/`、`docs/` 攤平為根目錄檔案（`RULES_*.md`、`WORKFLOWS.md`、`PROMPT_region_facts.md`、`ANTIGRAVITY_WEB.md`）。
- 2026-12-10 依 Agent 的提示詞①回報更正：MP3 實際由 GitHub Actions＋`edge-tts` 產生（先前文件誤寫為 Azure）；新增第二個 workflow `generate_mp3.yml` 待確認。
- 2026-12-10 使用者確認 `generate_mp3.yml` 是舊的單題原型（只有 workflow_dispatch），將刪除；`check_data.py` 新增「孤兒 MP3」檢查。
- 2026-12-10 audio-test 實測結果：①④ 正常、②③ 斷續有雜音、⑤ 走手機喇叭；新增 v9（移除 AudioContext 與診斷碼），§6 重寫。
- Agent 已建立的分支（未合併）：`agent/data-fix-and-xindian-draft`（`data-fix-plan.md`、`newtaipei-xindian-draft.tsv`）；另有 `analysis-narration.md`、`sim_test.js` 的分支（名稱請在 GitHub 的 Branches 頁確認）。**已驗證：Agent 可以 push `agent/*` 分支、可 `pip install`、可執行 node／python**
- 2026-12-10 Agent 完成提示詞 A／B／C：發現 238 個空檔（更正先前「MP3 齊全」的誤判）、播報時長實測、`sim_test.js` 成功抓到 repo 尚未更新為 v9；`check_data.py` 新增空檔檢查。
- **空檔成因（從舊版 workflow 的程式碼推論，未在真實環境重現）**：舊版轉檔失敗時會留下 0 byte 檔，之後另一題成功時執行的 `git add audio/*.mp3` 會把這些殘留空檔一起 commit，而「檔案已存在就略過」又讓它們永遠不會被重產。強化版 diff（分支 `agent/harden-mp3-workflow`，**未合併**）針對這兩點修正；我用假的 edge-tts 與暫時的 git 倉庫模擬了它的邏輯（取代既有空檔、失敗重試、過小檔視為失敗、每 20 個檔批次 commit、遠端沒有任何 <1 KB 的檔案、結束時列出缺漏並以非 0 退出碼結束）。**未涵蓋**：真實的 edge-tts 行為與 Microsoft 是否限流、YAML 縮排、GitHub runner 環境；另外「大小 ≥ 1 KB 但被截斷」的檔案仍偵測不到
- 2026-12-10 審核強化版 workflow 的 diff 並更新 MP3 修復流程（`WORKFLOWS.md`、提示詞 ⑥ 縮小為只刪孤兒檔與改過文字的舊檔）。
- **分支現況（依使用者的 GitHub Branches 頁，2026-12-10）**：已推上遠端的有 `agent/clean-stale-mp3`（只刪孤兒檔與改過文字的舊 `_a.mp3`）、`agent/fix-empty-mp3`（較早版本的提示詞 ⑥，刪空檔與孤兒檔；**已被取代，建議不要合併、直接刪除**）、`agent/data-fix-and-xindian-draft`、`agent/sim-test`、`agent/narration-analysis`；各分支皆「落後 main 7、領先 1」（main 之後又有 7 個 commit，屬正常）
- **`agent/harden-mp3-workflow` 目前只存在於 Agent 的本機沙盒，尚未 push**（Agent 依提示詞「先貼 diff 給我審核」停在本機 commit）。要先請 Agent push 該分支；若因缺少 `workflow` 權限而被 GitHub 拒絕（我的推測，未驗證），改由使用者在 GitHub 網頁直接編輯 `.github/workflows/generate_all_mp3.yml`，貼上 Agent 輸出的完整新版內容，commit 到新分支

## 14. v10（已實作並通過模擬，待實車驗證）
**v10 實作內容（使用者選擇「hidden 防護＋預載＋音檔快取」）**
- `app.js`：①頁面 hidden 時不觸發、不開始播報（只記一次紀錄）；②回到前景時，若有音檔正在播放中，再要求 `play()` 一次；③每 60 秒最多一次，預載最近 3 個主線＋2 個點位冷知識＋2 個區域冷知識（5 公里內、未播過）的 `_q`／`_a` MP3，播報中或在背景就停止，沒有 Service Worker 控制時不預載；④`getClip` 拒絕小於 1 KB 的音檔並清除快取中的壞檔；⑤啟動紀錄多印「版本=v10」
- `sw.js`：`/audio/*.mp3` 整檔請求改為「先回快取、背景更新」（stale-while-revalidate），回應小於 1 KB 不寫入快取；音檔使用獨立快取 `surprise-audio-v2`；App 外殼維持網路優先（`surprise-machine-v10`）；啟用時刪除其他舊快取（等於清掉手機上先前可能快取到的空檔）
- `sim_test_v10.js`：24 項模擬測試（app 14、sw 10），全部通過。**模擬無法涵蓋**：iOS 實際行為（切到背景時音檔能否因 `play()` 恢復）、行動網路下預載的流量與效果、Cache Storage 的容量與清除規則
- **更新規則**：重新產生 MP3（跑完 workflow）之後，把 `app.js` 與 `sw.js` 的 `AUDIO_CACHE` 一起 +1 並上傳，手機才會清掉舊音檔；否則改過文字的項目，第一次播放仍會用舊檔（背景更新後第二次才是新檔）
- 原先的觀察紀錄（保留作為依據）：
1. **觸發當下頁面變成 hidden**：`21:41:25 開始播報 facts：萬隆地名由來` 與「畫面 hidden」同一秒；問題音檔在背景無法開始播放，直到 `21:42:28 播放逾時，略過：…_q` 才被看門狗放行，使用者**沒聽到題目**，之後解答才正常播放。另有 `23:31:06` 回到前景即觸發、3 秒後又 hidden 的例子。建議：頁面 hidden 時不要開始播報（`document.hidden` 為真就不觸發）；回到前景時若播放被暫停、尚未結束，嘗試重新 `play()`。
2. **觸發到出聲的延遲**：整檔預載在行動網路下，從「開始播報」到題目音檔開始緩衝，多數約 2 秒（剛好是提示音等待時間），但有 6、15、16 秒的案例（最慢是主線「政治大學校門口」16 秒，檔案較大）。行駛中 16 秒＝以 60 km/h 計約 270 公尺。建議：依位置預載附近項目的 MP3（約數公里內），並讓 `sw.js` 對 `/audio/` 的整檔請求改為「快取優先」（現在是網路優先，預載了也用不到）。
3. **GPS 空窗**：行駛中多次出現 18～38 秒空窗，其中一次精度降到 ±213 公尺（08:15:01），多半是高架／隧道／市區遮蔽或畫面切換；屬環境因素，但會延後觸發，值得留意。
4. 提前量／半徑（§3 的實測數字）仍待決策（v10 沒有處理）。
- 2026-12 實作 v10（hidden 防護、回前景恢復、預載、音檔快取＋防空檔），新增 `sim_test_v10.js`；使用者回報回合 D 使用 Google 地圖，導覽音變小聲的時機剛好是導航報路口。

