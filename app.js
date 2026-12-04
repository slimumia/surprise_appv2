/* 驚喜製造機 app.js (MP3 優先 + 行政區保底引擎 + 動態倒數) */

// ★ 填入你的 GAS 網址
const API_URL = 'https://script.google.com/macros/s/AKfycbwdOJ2Cve8l2c5WAq65KyyvnpXarwo9N3oDoLhhAFRiRzAMKWh5Q6-nTTXu1W0MWFPABA/exec';
const AUDIO_DIR = 'audio';
const COOLDOWN_MS = 3 * 60 * 1000;   // 冷知識冷卻：3 分鐘
const QUIET_MS = 10 * 60 * 1000;     // 大保底冷卻：10 分鐘

// 💡 新增：依據題型動態設定思考倒數時間 (毫秒)
// pois (景點有選項) -> 15秒, facts/region (冷知識無選項) -> 10秒
const WAIT_MS = { pois: 15000, facts: 10000, region: 10000 };

// 行政區圖資屬性設定
const COUNTY_KEYS = ['COUNTYNAME', 'countyName', 'county'];
const TOWN_KEYS = ['TOWNNAME', 'townName', 'town', 'name'];

const VOICE_KEYS = ['Premium', 'Enhanced', 'Siri', 'Natural', 'Neural', 'Online', 'Google', 'Ting-Ting', 'Mei-Jia'];
const VOICE_PREF = 'voice_pref';
const KEY = { pois: 'played_pois', facts: 'played_facts', region: 'played_region', cache: 'offline_cache' };

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => { $('log').textContent = m; };
const ui = (id, text, state = '') => { const el = $(id); el.textContent = text; el.dataset.s = state; };

let db = { pois: [], facts: [], regionFacts: [] };
let isBroadcasting = false, lastEnd = 0, startedAt = 0;
let bestVoice = null, voice = null, watchId = null, wakeLock = null, audioCtx = null, started = false;
let districts = [], here = null, hereAt = null, lastFixAt = 0, lastBeat = 0; 
window.speechUtterances = [];

const ttsAudio = new Audio();
ttsAudio.preload = 'auto';

/* ---------- LocalStorage ---------- */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const played = type => new Set(store.get(KEY[type], []));
const markPlayed = (type, name) => { const s = played(type); s.add(name); store.set(KEY[type], [...s]); };

/* ---------- 實車測試紀錄（存在手機，可複製）---------- */
const TLOG_KEY = 'test_log';
function tlog(e) {
  const list = store.get(TLOG_KEY, []);
  list.push(`${new Date().toLocaleTimeString('zh-TW', { hour12: false })} ${e}`);
  store.set(TLOG_KEY, list.slice(-300));
}
document.addEventListener('visibilitychange', () => {
  tlog('畫面 ' + document.visibilityState);
  if (started && document.visibilityState === 'visible') lockScreen();   // 切回來時重新申請螢幕常亮
});

/* ---------- 載入圖資與題庫 ---------- */
async function loadDistricts() {
  try {
    const gj = await (await fetch('districts.geojson')).json();
    districts = gj.features.map(f => {
      const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      polys.forEach(p => p[0].forEach(([x, y]) => { x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y); }));
      const norm = s => String(s || '').replace(/台/g, '臺').trim();
      const pickKey = keys => { for (const k of keys) if (f.properties && f.properties[k]) return String(f.properties[k]); return ''; };
      return { county: norm(pickKey(COUNTY_KEYS)), town: norm(pickKey(TOWN_KEYS)), bbox: [x0, y0, x1, y1], polys };
    });
  } catch (e) { log('未載入行政區圖資'); districts = []; }
}

async function loadDB() {
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status !== 'success') throw new Error(json.message);
    db = { pois: json.data.pois || [], facts: json.data.facts || [], regionFacts: json.data.regionFacts || [] };
    store.set(KEY.cache, db);
    ui('dbStatus', `線上 ✓ 主線 ${db.pois.length}／冷知識 ${db.facts.length}／行政區 ${db.regionFacts.length}`);
  } catch (e) {
    const cache = store.get(KEY.cache, null);
    if (cache) {
      db = { pois: cache.pois || [], facts: cache.facts || [], regionFacts: cache.regionFacts || [] };
      ui('dbStatus', `離線備援 ✓`, 'warn');
    } else { ui('dbStatus', '載入失敗', 'err'); }
  }
}

/* ---------- 語音解鎖與備援 ---------- */
function initVoices() {
  if (!('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return;
  const tw = voices.filter(v => /(zh|cmn)[-_]TW/i.test(v.lang));
  if (tw.length) bestVoice = tw.sort((a, b) => {
    let sA = 0, sB = 0;
    VOICE_KEYS.forEach((k, i) => { if(a.name.includes(k)) sA+=100-i; if(b.name.includes(k)) sB+=100-i; });
    return sB - sA;
  })[0] || tw[0];
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = initVoices;

async function unlockMedia() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    await audioCtx.resume();
  } catch {}
  try {
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0;
    speechSynthesis.speak(u); setTimeout(initVoices, 100);
  } catch {}
  try {
    ttsAudio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    await ttsAudio.play(); ttsAudio.pause();
  } catch {}
  await Promise.all([$('chime'),$('countdown')].map(a => {
    a.muted = true;
    return a.play().then(() => { a.pause(); a.currentTime = 0; }).catch(() => {}).finally(() => { a.muted = false; });
  }));
}

async function lockScreen() {
  try {
    if (!('wakeLock' in navigator)) return tlog('螢幕常亮：此瀏覽器不支援');
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => tlog('螢幕常亮被釋放'));
    tlog('螢幕常亮：已取得');
  } catch (e) { tlog('螢幕常亮失敗：' + e.name); }
}

/* ---------- MP3 整檔預載（播放時不依賴行車中的網路）---------- */
const clipUrl = (name, part) => `${AUDIO_DIR}/${encodeURIComponent(String(name).trim())}_${part}.mp3`;
const clips = new Map();   // 網址 -> Promise<blob 網址>
function getClip(name, part) {
  const u = clipUrl(name, part);
  if (!clips.has(u)) {
    const p = fetch(u).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(b => URL.createObjectURL(b));
    p.catch(() => clips.delete(u));
    clips.set(u, p);
  }
  return clips.get(u);
}
function freeClips() { clips.forEach(p => p.then(u => URL.revokeObjectURL(u)).catch(() => {})); clips.clear(); }

/* ---------- 播放引擎 (MP3 優先) ---------- */
function playAudio(el, loop = false) { el.loop = loop; el.currentTime = 0; return el.play().catch(()=>{}); }

async function speak(text) {
  if (!('speechSynthesis' in window)) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); await sleep(300); }   // iOS：cancel 後要稍等再 speak，否則可能無聲
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    if (bestVoice) u.voice = bestVoice;
    u.lang = 'zh-TW'; u.rate = 0.92; u.pitch = 1.05;
    window.speechUtterances.push(u);
    const done = () => { clearTimeout(guard); window.speechUtterances = window.speechUtterances.filter(x => x !== u); resolve(); };
    const guard = setTimeout(done, text.length * 500 + 8000);
    u.onstart = () => tlog('內建語音：開始發聲');
    u.onend = done;
    u.onerror = e => { tlog('內建語音錯誤：' + (e.error || '未知')); done(); };
    speechSynthesis.speak(u);
  });
}

function playMp3OrSpeak(itemName, part, fallbackText) {
  return new Promise(resolve => {
    const tag = `${itemName}_${part}`;
    let finished = false, fell = false, tries = 0, watchdog = null;
    const clear = () => { clearTimeout(watchdog); ttsAudio.onloadedmetadata = ttsAudio.onloadeddata = ttsAudio.onended = ttsAudio.onerror = ttsAudio.onpause = ttsAudio.onwaiting = ttsAudio.onstalled = ttsAudio.ontimeupdate = null; };
    const finish = () => { if (finished) return; finished = true; clear(); resolve(); };
    const fallback = async () => {
      if (fell || finished) return; fell = true; clear();
      tlog(`MP3 失敗，改內建語音：${tag}`);
      ui('broadcastStatus', `🗣️ 內建語音：${itemName}`, 'warn');
      try { await speak(fallbackText); } catch {} finally { finished = true; resolve(); }
    };
    watchdog = setTimeout(fallback, 30000);   // 30 秒內沒載入就改用內建語音
    ttsAudio.onloadedmetadata = () => {       // 播放長度 + 20 秒還沒結束就放棄，避免卡死播報鎖
      clearTimeout(watchdog);
      watchdog = setTimeout(() => { tlog(`播放逾時，略過：${tag}`); finish(); }, (ttsAudio.duration || 120) * 1000 + 20000);
    };
    ttsAudio.onloadeddata = () => ui('broadcastStatus', `🔊 MP3 播報：${itemName}`, 'warn');
    ttsAudio.onended = finish;
    ttsAudio.onerror = fallback;
    ttsAudio.onpause = () => {                // 被導航語音、來電等系統事件中斷時，嘗試接續
      if (ttsAudio.ended || finished || fell) return;
      tlog(`播放被中斷：${tag}`);
      if (tries++ < 5) setTimeout(() => { if (!finished) ttsAudio.play().then(() => tlog('已接續播放')).catch(() => tlog('接續播放失敗')); }, 1500);
    };
    ttsAudio.onwaiting = () => tlog(`播放緩衝中：${tag}`);
    ttsAudio.onstalled = () => tlog(`播放停滯：${tag}`);
    let tick = 0;
    ttsAudio.ontimeupdate = () => { const n = Date.now(); if (tick && n - tick > 1500) tlog(`播放卡頓 ${((n - tick) / 1000).toFixed(1)} 秒：${tag} @${ttsAudio.currentTime.toFixed(1)}s`); tick = n; };
    getClip(itemName, part).then(u => { if (finished || fell) return; ttsAudio.src = u; return ttsAudio.play(); }).catch(fallback);
  });
}

const clean = s => String(s).replace(/^[A-Cabc][.、\s]+/i, '').trim();

async function broadcast(item, type) {
  if (isBroadcasting) return;
  isBroadcasting = true;
  markPlayed(type, item.name);
  tlog(`開始播報 ${type}：${item.name}`);
  getClip(item.name, 'q').catch(() => {}); getClip(item.name, 'a').catch(() => {});
  ui('broadcastStatus', `準備播報：${item.name}`, 'warn');
  
  try {
    // 1. 播放開場提示音 (chime.mp3)
    await playAudio($('chime')); await sleep(2000);

    let qText = item.question || '';
    if (type === 'pois') {
      const labels = ['A', 'B', 'C'];
      const rawOpts = item.options || [item.optionA, item.optionB, item.optionC].filter(Boolean);
      const opts = rawOpts.map((o, i) => `選項${labels[i]}，${clean(o)}`).join('。');
      qText = `${item.question}。${opts}。`;
    }
    await playMp3OrSpeak(item.name, 'q', qText);

    // 💡 2. 動態抓取等待秒數並播放倒數背景音 (countdown.mp3)
    const waitTime = WAIT_MS[type] || 15000;
    ui('broadcastStatus', `⏳ 思考倒數 ${waitTime / 1000} 秒`, 'warn');
    await playAudio($('countdown'), true); 
    await sleep(waitTime); 
    $('countdown').pause();

    // 3. 播報解答
    await playMp3OrSpeak(item.name, 'a', item.answer || '');
  } catch (e) { log('播報中斷'); } 
  finally {
    $('countdown').pause(); isBroadcasting = false; lastEnd = Date.now(); tlog('播報結束'); freeClips();
    ui('broadcastStatus', '待命');
  }
}

/* ---------- 行政區與 GPS 判斷 ---------- */
function inRing(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some(h => inRing(x, y, h));
const locate = (lat, lng) => districts.find(d => lng >= d.bbox[0] && lng <= d.bbox[2] && lat >= d.bbox[1] && lat <= d.bbox[3] && d.polys.some(p => inPoly(lng, lat, p))) || null;

const norm = s => String(s || '').replace(/台/g, '臺').trim();
function pickRegion(h) {
  const done = played('region'), un = db.regionFacts.filter(f => !done.has(f.name));
  return un.find(f => f.town && norm(f.town) === h.town && norm(f.county) === h.county) || un.find(f => !f.town && f.county && norm(f.county) === h.county) || null;
}
const pickGeneric = () => { const done = played('region'); return db.regionFacts.find(f => !f.county && !f.town && !done.has(f.name)) || null; };

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371, rad = d => d * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const fmtDist = d => d < 1 ? `${Math.round(d * 1000)} 公尺` : `${d.toFixed(1)} 公里`;

function startGPS() {
  if (!navigator.geolocation) return ui('gpsStatus', '此裝置不支援定位', 'err');
  if (watchId !== null) return;
  ui('gpsStatus', '定位中…', 'warn');
  watchId = navigator.geolocation.watchPosition(onPosition, e => { ui('gpsStatus', '定位失敗', 'err'); tlog('GPS 錯誤 code=' + e.code); }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}

function onPosition(pos) {
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const now = Date.now();
  if (lastFixAt && now - lastFixAt > 15000) tlog(`GPS 空窗 ${Math.round((now - lastFixAt) / 1000)} 秒`);
  lastFixAt = now;
  if (now - lastBeat > 60000) { lastBeat = now; tlog(`GPS 正常 ±${Math.round(accuracy)}m ${Number.isFinite(pos.coords.speed) ? Math.round(pos.coords.speed * 3.6) + 'km/h' : ''} ${here ? here.county + here.town : ''}`); }

  // 判斷目前行政區 (移動超過 300 公尺才重算)
  if (districts.length && (!hereAt || haversine(hereAt.lat, hereAt.lng, lat, lng) > 0.3)) {
    here = locate(lat, lng);
    hereAt = { lat, lng };
  }
  ui('gpsStatus', `已定位 ±${Math.round(accuracy)} 公尺${here ? '・' + here.county + here.town : ''}`);

  const rank = (list, done) => list.filter(i => !done.has(i.name)).map(i => ({ i, d: haversine(lat, lng, i.lat, i.lng) })).sort((a, b) => a.d - b.d);
  const poiRank = rank(db.pois, played('pois'));
  $('nextDist').textContent = poiRank.length ? fmtDist(poiRank[0].d) : '主線已全數播完';

  if (isBroadcasting) return;

  // 優先級 1：主線景點
  const poiHit = poiRank.find(x => x.d <= (x.i.radius || 1.0));
  if (poiHit) return broadcast(poiHit.i, 'pois');

  // 優先級 2：點位冷知識 (需過 3 分鐘冷卻)
  if (now - lastEnd < COOLDOWN_MS) return;
  const factHit = rank(db.facts, played('facts')).find(x => x.d <= (x.i.radius || 5.0));
  if (factHit) return broadcast(factHit.i, 'facts');

  // 優先級 3：行政區冷知識保底
  if (here) { const r = pickRegion(here); if (r) return broadcast(r, 'region'); }

  // 優先級 4：全域超級大保底 (需過 10 分鐘冷卻)
  if (now - Math.max(lastEnd, startedAt) >= QUIET_MS) { const g = pickGeneric(); if (g) broadcast(g, 'region'); }
}

/* ---------- 按鈕 ---------- */
$('btnStart').addEventListener('click', async () => {
  if (started) return; started = true; startedAt = Date.now();
  tlog(`啟動 ${(navigator.userAgent.match(/OS [\d_]+/) || [''])[0]} 主畫面模式=${navigator.standalone === true}`);
  $('btnStart').disabled = true; $('btnStart').textContent = '系統運行中';
  await Promise.all([unlockMedia(), lockScreen()]);
  if (!db.pois.length) await loadDB();
  startGPS();
});

$('btnTest').addEventListener('click', async () => {
  if (isBroadcasting) return; await unlockMedia();
  if (!db.pois.length) await loadDB();
  
  // 💡 修改測試邏輯，測試時優先隨機播放一題「點位冷知識」來驗證 10 秒倒數
  const doneFacts = played('facts');
  const poolFacts = db.facts.filter(p => !doneFacts.has(p.name));
  
  if (poolFacts.length > 0) {
    broadcast(poolFacts[Math.floor(Math.random() * poolFacts.length)], 'facts');
  } else {
    // 找不到冷知識就退回播放景點
    const donePois = played('pois'), poolPois = db.pois.filter(p => !donePois.has(p.name));
    const target = poolPois.length ? poolPois[0] : db.pois[0];
    if (target) broadcast(target, 'pois');
  }
});

$('btnReset').addEventListener('click', () => {
  if (!confirm('確定要清空播報進度？')) return;
  ttsAudio.pause(); if ('speechSynthesis' in window) speechSynthesis.cancel();
  const keepLog = localStorage.getItem(TLOG_KEY);
  localStorage.clear(); store.set(KEY.cache, db); lastEnd = 0;
  if (keepLog) localStorage.setItem(TLOG_KEY, keepLog);
  log('進度已重置');
});

loadDB();
loadDistricts();
$('btnLog').addEventListener('click', () => {
  const box = $('logTools'); box.hidden = !box.hidden;
  if (!box.hidden) $('testLog').textContent = store.get(TLOG_KEY, []).slice(-80).join('\n') || '（尚無紀錄）';
});
$('btnCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(store.get(TLOG_KEY, []).join('\n')); log('已複製全部紀錄'); } catch { log('複製失敗，請改用截圖'); }
});
$('btnClearLog').addEventListener('click', () => { store.set(TLOG_KEY, []); $('testLog').textContent = '（已清除）'; });

// 音訊診斷 v3：判斷「語音內容」為什麼在車機上斷續（純音正常、語音斷續）
let diagBusy = false;
function encodeWav(chs, rate) {   // chs：Float32Array 陣列（每個聲道一個），輸出 16 bit WAV 的 blob 網址
  const n = chs[0].length, c = chs.length, bytes = n * c * 2, buf = new ArrayBuffer(44 + bytes), v = new DataView(buf);
  const w = (o, t) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, c, true); v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true);
  v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) v.setInt16(44 + (i * c + k) * 2, Math.round(Math.max(-1, Math.min(1, chs[k][i])) * 32767), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function tone(rate, sec, gap) {   // 440Hz 純音；gap=true 時為「響 0.8 秒、完全靜音 0.4 秒」循環
  const n = rate * sec, d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate, p = t % 1.2, env = gap ? (p < 0.8 ? Math.min(1, p / 0.01, (0.8 - p) / 0.01) : 0) : 1;
    d[i] = 0.28 * env * Math.sin(2 * Math.PI * 440 * t);
  }
  return d;
}
function mp3Info(ab) {   // 讀 MP3 第一個影格標頭，回報取樣率與聲道
  const b = new Uint8Array(ab); let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
  for (; i < b.length - 4; i++) {
    if (b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) continue;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, sr = (b[i + 2] >> 2) & 3, ch = (b[i + 3] >> 6) & 3;
    if (ver === 1 || layer !== 1 || sr === 3) continue;
    return `${({ 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] })[ver][sr]}Hz ${ch === 3 ? '單聲道' : '立體聲'}`;
  }
  return '無法判讀';
}
$('btnDiag').addEventListener('click', async () => {
  if (diagBusy || isBroadcasting) return;
  diagBusy = isBroadcasting = true;   // 同步上鎖
  // 以下兩行必須在點擊當下、任何 await 之前執行，iOS 才會把它們視為使用者手勢
  const ttsTest = speak('內建語音測試，一二三四五，六七八九十');
  const unlocked = unlockMedia();
  try {
    await unlocked;
    tlog('診斷 C 內建語音（點擊當下直接念）開始');
    await Promise.race([ttsTest, sleep(10000)]);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    tlog('診斷 C 結束'); await sleep(1000);

    const t = db.pois[0] || db.facts[0];
    if (!t) return log('尚無題庫');
    const ab = await (await fetch(clipUrl(t.name, 'q'))).arrayBuffer();
    tlog(`診斷：MP3 ${mp3Info(ab)}、${Math.round(ab.byteLength / 1024)}KB；AudioContext ${audioCtx ? audioCtx.sampleRate : '無'}Hz`);
    const dec = await audioCtx.decodeAudioData(ab.slice(0));
    const rate = dec.sampleRate, sp = dec.getChannelData(0).slice(0, rate * 12);
    const withNoise = lvl => {   // 在語音下面墊一層持續的極低底噪（lvl 為 dBFS），讓聲道不會出現完全靜音
      const amp = Math.sqrt(3) * 10 ** (lvl / 20);
      return encodeWav([0, 1].map(() => sp.map(x => Math.max(-1, Math.min(1, x + (Math.random() * 2 - 1) * amp)))), rate);
    };
    const run = async (label, setup) => {
      log(`診斷 ${label}`); tlog(`診斷 ${label} 開始`);
      try { await setup(); } catch (e) { tlog(`診斷 ${label} 失敗：${e.name}`); }
      await sleep(10000);
      ttsAudio.pause(); tlog(`診斷 ${label} 結束`); await sleep(1500);
    };
    const playUrl = async u => { ttsAudio.src = u; await ttsAudio.play(); };
    await run('B 原MP3', () => playUrl(URL.createObjectURL(new Blob([ab], { type: 'audio/mpeg' }))));
    await run('T 連續純音', () => playUrl(encodeWav([tone(44100, 10, false), tone(44100, 10, false)], 44100)));
    await run('P 純音有靜音間隔', () => playUrl(encodeWav([tone(44100, 10, true), tone(44100, 10, true)], 44100)));
    await run('N1 語音加底噪-60dB', () => playUrl(withNoise(-60)));
    await run('N2 語音加底噪-45dB', () => playUrl(withNoise(-45)));
  } catch (e) { tlog('診斷錯誤：' + e.name); }
  finally { diagBusy = isBroadcasting = false; freeClips(); log('診斷結束：請回報 C、B、T、P、N1、N2 哪幾段斷續或沒聲音'); }
});
