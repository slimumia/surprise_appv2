// 用法：node sim_test_v10.js（純 Node，不需任何套件）
// 模擬 v10 的 app.js 與 sw.js：沒有 AudioContext、hidden 防護、回前景恢復播放、預載、音檔快取。
// 無法模擬的（藍牙／CarPlay 音訊、背景行為、真實網路）仍需實機測試。
const fs = require('fs'), vm = require('vm'), path = require('path');
let fail = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' — ' + extra : ''}`); if (!cond) fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

async function appSuite() {
  console.log('--- app.js ---');
  const store = {}, els = {}, docH = {}, fetched = [], cachedSet = new Set(), deleted = [];
  let acCount = 0, playCount = 0;
  const el = id => els[id] || (els[id] = { addEventListener() {}, dataset: {}, pause() {}, play() { playCount++; return Promise.resolve(); } });
  class A { set src(v) {} play() { playCount++; return Promise.resolve(); } pause() {} }
  const doc = { hidden: false, visibilityState: 'visible', getElementById: el, addEventListener(t, fn) { docH[t] = fn; } };
  const ctx = {
    console, document: doc, Audio: A, setTimeout, clearTimeout, confirm: () => true, __blobSize: 5000,
    navigator: { serviceWorker: { controller: {}, register: () => Promise.resolve() } },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, clear() {} },
    fetch: async u => { fetched.push(String(u)); return { ok: true, blob: async () => ({ size: ctx.__blobSize }), json: async () => ({ status: 'success', data: { pois: [], facts: [], regionFacts: [] } }) }; },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    caches: { open: async () => ({ delete: async u => { deleted.push(u); return true; } }), match: async u => (cachedSet.has(u) ? {} : undefined) },
    AudioContext: class { constructor() { acCount++; } }, webkitAudioContext: class { constructor() { acCount++; } },
    SpeechSynthesisUtterance: class {}, speechSynthesis: { speaking: false, pending: false, cancel() {}, speak(u) { setTimeout(() => u.onend && u.onend(), 1); }, getVoices: () => [] }
  };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(read('app.js'), ctx);
  const run = c => vm.runInContext(c, ctx);
  await sleep(30); fetched.length = 0;
  const pos = (lat, lng) => ({ coords: { latitude: lat, longitude: lng, accuracy: 10, speed: 0, heading: null } });
  const logs = () => JSON.parse(store.test_log || '[]');

  await run('unlockMedia()');
  ok('1. unlockMedia() 不建立 AudioContext', acCount === 0, `建構次數 ${acCount}`);

  run("db = { pois: [{ name: 'P1', lat: 25, lng: 121, radius: 1, question: 'q', options: [], answer: 'a' }], facts: [], regionFacts: [] }");
  const realBroadcast = run('broadcast');   // 先保留真正的 broadcast，之後用假的取代它來觀察觸發
  const calls = []; ctx.broadcast = (it, t) => calls.push(`${t}:${it.name}`);
  doc.hidden = true; ctx.onPosition(pos(25, 121)); ctx.onPosition(pos(25, 121));
  ok('2a. 頁面 hidden 時，半徑內也不觸發播報', calls.length === 0);
  ok('2b. 「hidden：略過觸發」只記一次', logs().filter(l => l.includes('略過觸發')).length === 1);
  doc.hidden = false; docH.visibilitychange(); ctx.onPosition(pos(25, 121));
  ok('2c. 回到前景後可以正常觸發', calls[0] === 'pois:P1', calls.join(','));
  doc.hidden = true; const before = logs().length; await realBroadcast({ name: 'X', question: 'q' }, 'facts'); doc.hidden = false;
  ok('2d. broadcast() 本身在 hidden 時也直接返回（不上鎖、不寫紀錄）', run('isBroadcasting') === false && logs().length === before);

  run('clipActive = true'); playCount = 0; doc.visibilityState = 'visible'; docH.visibilitychange();
  ok('3a. 有音檔播放中，回到前景時要求再播放一次', playCount >= 1, `play 次數 ${playCount}`);
  run('clipActive = false'); playCount = 0; docH.visibilitychange();
  ok('3b. 沒有音檔播放中，回到前景不會亂播', playCount === 0);

  ctx.__blobSize = 100; let err = '';
  await vm.runInContext("getClip('X', 'q')", ctx).catch(e => { err = e.message; }); await sleep(5);
  ok('4a. 小於 1 KB 的音檔被拒絕', err.includes('音檔過小'), err);
  ok('4b. 並清除快取中的壞檔', deleted.includes('audio/X_q.mp3'), deleted.join(','));
  ctx.__blobSize = 5000;
  ok('4c. 正常大小的音檔可取得', (await vm.runInContext("getClip('Y', 'q')", ctx)) === 'blob:x');

  const d = (km) => 25 + km / 111;
  run(`db = { pois: [{ name: 'A1', lat: ${d(0.5)}, lng: 121 }, { name: 'A2', lat: ${d(1)}, lng: 121 }, { name: 'A3', lat: ${d(2)}, lng: 121 }, { name: 'A4', lat: ${d(3)}, lng: 121 }, { name: 'FAR', lat: 25.5, lng: 121 }], facts: [{ name: 'F1', lat: ${d(0.2)}, lng: 121 }], regionFacts: [] }`);
  cachedSet.add('audio/A1_q.mp3'); fetched.length = 0; await run('prefetchNearby(25, 121)');
  const want = ['audio/A1_a.mp3', 'audio/A2_q.mp3', 'audio/A2_a.mp3', 'audio/A3_q.mp3', 'audio/A3_a.mp3', 'audio/F1_q.mp3', 'audio/F1_a.mp3'];
  ok('5a. 預載最近 3 個主線＋1 個冷知識，已快取的略過、太遠的不載', JSON.stringify(fetched) === JSON.stringify(want), fetched.join(','));
  run('isBroadcasting = true'); fetched.length = 0; await run('prefetchNearby(25, 121)'); run('isBroadcasting = false');
  ok('5b. 播報中不預載', fetched.length === 0);
  ctx.navigator.serviceWorker.controller = null; await run('prefetchNearby(25, 121)'); ctx.navigator.serviceWorker.controller = {};
  ok('5c. 沒有 Service Worker 控制時不預載', fetched.length === 0);

  fetched.length = 0; cachedSet.clear(); run('lastPrefetch = 0; prefetching = false');
  let n = 0; const orig = ctx.prefetchNearby; ctx.prefetchNearby = (...a) => { n++; return orig(...a); };
  ctx.onPosition(pos(25, 121)); ctx.onPosition(pos(25, 121)); await sleep(30);
  ok('6. 預載每 60 秒最多觸發一次', n === 1, `觸發 ${n} 次`);
}

async function swSuite() {
  console.log('--- sw.js ---');
  const origin = 'https://u.github.io', base = origin + '/repo/', stores = new Map();
  const keyOf = r => (typeof r === 'string' ? new URL(r, base).href : r.url);
  const mk = n => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n);
    return { match: async r => { const v = m.get(keyOf(r)); return v ? v.clone() : undefined; }, put: async (r, res) => { m.set(keyOf(r), res); }, delete: async r => m.delete(keyOf(r)), add: async u => { m.set(keyOf(u), new Response('x')); } }; };
  const caches = { open: async n => mk(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n) };
  const net = { size: 5000, delay: 0, fail: false };
  const fetchStub = async () => { await sleep(net.delay); if (net.fail) throw new Error('offline'); return new Response(new Uint8Array(net.size), { status: 200 }); };
  const H = {}; const self_ = { addEventListener: (t, fn) => { H[t] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const ctx = { self: self_, caches, fetch: fetchStub, Response, URL, location: { origin }, console, Promise };
  vm.createContext(ctx); vm.runInContext(read('sw.js'), ctx);
  const ev = (p, o = {}) => ({ request: { url: base + p, method: 'GET', headers: { has: h => !!o.range && h === 'range' }, destination: '' }, waits: [], respondWith(x) { this.resp = Promise.resolve(x); }, waitUntil(x) { this.waits.push(x); } });
  const sz = async r => (r ? (await r.blob()).size : -1);
  const audio = () => caches.open('surprise-audio-v2');
  const cached = async p => sz(await (await audio()).match(base + p));

  let e = ev('audio/A.mp3'); H.fetch(e); let r = await e.resp; await Promise.all(e.waits);
  ok('S1. 沒有快取：等網路、回傳並存入快取', (await sz(r)) === 5000 && (await cached('audio/A.mp3')) === 5000);

  await (await audio()).put(base + 'audio/B.mp3', new Response(new Uint8Array(3000))); net.size = 6000; net.delay = 40;
  e = ev('audio/B.mp3'); const t0 = Date.now(); H.fetch(e); r = await e.resp; const dt = Date.now() - t0;
  ok('S2a. 有快取：立刻回傳舊檔，不等網路', (await sz(r)) === 3000 && dt < 30, `${dt} ms`);
  await Promise.all(e.waits); ok('S2b. 背景更新快取為新檔', (await cached('audio/B.mp3')) === 6000);

  net.size = 0; net.delay = 0; e = ev('audio/C.mp3'); H.fetch(e); r = await e.resp; await Promise.all(e.waits);
  ok('S3. 網路回傳空檔：照實回傳，但不寫入快取', (await sz(r)) === 0 && (await cached('audio/C.mp3')) === -1);

  await (await audio()).put(base + 'audio/D.mp3', new Response(new Uint8Array(3000))); net.size = 10;
  e = ev('audio/D.mp3'); H.fetch(e); r = await e.resp; await Promise.all(e.waits);
  ok('S4. 網路回傳過小的檔案：保留原本有效的快取', (await sz(r)) === 3000 && (await cached('audio/D.mp3')) === 3000);

  for (const n of ['surprise-machine-v9', 'surprise-audio-v1', 'surprise-machine-v10', 'junk']) mk(n);
  let w; H.activate({ waitUntil: p => { w = p; } }); await w;
  ok('S5. 啟用時清掉舊版快取，只留 v10 與 audio-v2', JSON.stringify([...stores.keys()].sort()) === JSON.stringify(['surprise-audio-v2', 'surprise-machine-v10']), [...stores.keys()].join(','));

  e = ev('audio/A.mp3', { range: true }); H.fetch(e); ok('S6a. Range 請求不攔截', e.resp === undefined);
  net.size = 5000; e = ev('app.js'); H.fetch(e); r = await e.resp; await Promise.all(e.waits);
  ok('S6b. 一般檔案仍是網路優先並快取到 App 快取', (await sz(r)) === 5000 && (await sz(await (await caches.open('surprise-machine-v10')).match(base + 'app.js'))) === 5000);

  net.fail = true; e = ev('audio/B.mp3'); H.fetch(e); r = await e.resp;
  ok('S7a. 離線且有快取：回傳快取', (await sz(r)) === 6000);
  e = ev('audio/Z.mp3'); H.fetch(e); r = await e.resp; ok('S7b. 離線且沒有快取：回傳錯誤而不是丟例外', r.type === 'error');
}

(async () => { await appSuite(); await swSuite(); console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過'); process.exit(fail ? 1 : 0); })();
