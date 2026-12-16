#!/usr/bin/env node
/**
 * 驚喜製造機 app.js 自動化模擬測試（純 Node，無外部套件）
 * 執行方式：node sim_test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = __dirname;
const APP_CODE = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const GEOJSON_RAW = fs.readFileSync(path.join(ROOT, 'districts.geojson'), 'utf8');

function createHarness(options = {}) {
  let now = 1_700_000_000_000;
  let nextTimerId = 1;
  const timers = new Map();

  function fakeSetTimeout(fn, ms = 0, ...args) {
    const id = nextTimerId++;
    timers.set(id, { id, at: now + Math.max(0, Number(ms) || 0), fn: () => fn(...args) });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }
  async function flushMicrotasks(rounds = 8) {
    for (let i = 0; i < rounds; i++) {
      await new Promise(r => setImmediate(r));
    }
  }
  async function advanceTime(ms) {
    await flushMicrotasks();
    const target = now + ms;
    while (true) {
      let next = null;
      for (const t of timers.values()) {
        if (t.at <= target && (!next || t.at < next.at)) next = t;
      }
      if (!next) break;
      now = Math.max(now, next.at);
      timers.delete(next.id);
      next.fn();
      await flushMicrotasks();
    }
    now = target;
    await flushMicrotasks();
  }
  async function runUntilSettled(promise, maxMs = 300_000) {
    let settled = false;
    let err = null;
    let val;
    promise.then(v => { settled = true; val = v; }, e => { settled = true; err = e; });
    const start = now;
    await flushMicrotasks();
    while (!settled) {
      let next = null;
      for (const t of timers.values()) {
        if (!next || t.at < next.at) next = t;
      }
      if (!next || next.at - start > maxMs) {
        throw new Error(`Promise did not settle within ${maxMs}ms (pending timers: ${timers.size})`);
      }
      now = Math.max(now, next.at);
      timers.delete(next.id);
      next.fn();
      await flushMicrotasks();
    }
    if (err) throw err;
    return val;
  }

  // ---- localStorage stub ----
  const storageMap = new Map();
  const localStorage = {
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(k); },
    clear() { storageMap.clear(); },
  };

  // ---- DOM stub ----
  const elements = new Map();
  function makeEl(id) {
    const listeners = new Map();
    const el = {
      id,
      textContent: '',
      dataset: {},
      hidden: false,
      disabled: false,
      muted: false,
      loop: false,
      currentTime: 0,
      src: '',
      play: async () => {},
      pause: () => {},
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      async trigger(ev) {
        for (const fn of listeners.get(ev) || []) await fn();
      },
    };
    return el;
  }
  const docListeners = new Map();
  const document = {
    visibilityState: 'visible',
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeEl(id));
      return elements.get(id);
    },
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
  };

  // ---- Audio stub ----
  const audioInstances = [];
  class FakeAudio {
    constructor(src = '') {
      this.src = src;
      this.preload = '';
      this.loop = false;
      this.muted = false;
      this.currentTime = 0;
      this.duration = 2;
      this.paused = true;
      this.ended = false;
      this.onloadedmetadata = null;
      this.onloadeddata = null;
      this.onended = null;
      this.onerror = null;
      this.onpause = null;
      this.onwaiting = null;
      this.onstalled = null;
      this.ontimeupdate = null;
      this.playCount = 0;
      audioInstances.push(this);
    }
    play() {
      this.playCount++;
      this.paused = false;
      this.ended = false;
      if (this.src.startsWith('data:')) return Promise.resolve();
      if (options.onAudioPlay) {
        return options.onAudioPlay(this, fakeSetTimeout);
      }
      if (this.onloadedmetadata) this.onloadedmetadata();
      if (this.onloadeddata) this.onloadeddata();
      fakeSetTimeout(() => {
        if (this.paused || this.ended) return;
        this.ended = true;
        this.paused = true;
        if (this.onended) this.onended();
      }, 500);
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }

  // ---- AudioContext / webkitAudioContext counters ----
  let audioContextCount = 0;
  let webkitAudioContextCount = 0;
  function FakeAudioContext() {
    audioContextCount++;
    return {
      sampleRate: 48000,
      resume: async () => {},
      decodeAudioData: async () => ({ sampleRate: 48000, getChannelData: () => new Float32Array(48000) }),
    };
  }
  function FakeWebkitAudioContext() {
    webkitAudioContextCount++;
    return {
      sampleRate: 48000,
      resume: async () => {},
      decodeAudioData: async () => ({ sampleRate: 48000, getChannelData: () => new Float32Array(48000) }),
    };
  }

  // ---- speechSynthesis stub ----
  const speakCalls = [];
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.volume = 1;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.voice = null;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  }
  const speechSynthesis = {
    speaking: false,
    pending: false,
    onvoiceschanged: null,
    getVoices: () => [{ name: 'Google 國語（臺灣）', lang: 'zh-TW' }],
    cancel() {
      this.speaking = false;
      this.pending = false;
    },
    speak(u) {
      speakCalls.push(u.text);
      if (u.volume === 0) return; // unlockMedia silent utterance
      this.speaking = true;
      fakeSetTimeout(() => {
        if (u.onstart) u.onstart();
      }, 10);
      fakeSetTimeout(() => {
        this.speaking = false;
        if (u.onend) u.onend();
      }, 100);
    },
  };

  // ---- fetch & URL & Blob stub ----
  let blobSeq = 1;
  const fetchHandler = options.fetch || (async (url) => {
    if (url === 'districts.geojson') {
      return { ok: true, status: 200, json: async () => JSON.parse(GEOJSON_RAW) };
    }
    if (String(url).startsWith('https://script.google.com/')) {
      return { ok: true, status: 200, json: async () => ({ status: 'success', data: { pois: [], facts: [], regionFacts: [] } }) };
    }
    if (String(url).startsWith('audio/')) {
      return { ok: true, status: 200, blob: async () => ({ size: 1024 }), arrayBuffer: async () => new ArrayBuffer(64) };
    }
    return { ok: false, status: 404 };
  });

  const FakeDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };

  const windowObj = {
    AudioContext: FakeAudioContext,
    webkitAudioContext: FakeWebkitAudioContext,
    speechSynthesis,
    speechUtterances: [],
  };

  const ctx = vm.createContext({
    window: windowObj,
    document,
    localStorage,
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',
      standalone: false,
      geolocation: { watchPosition: () => 1 },
      wakeLock: { request: async () => ({ addEventListener: () => {} }) },
      clipboard: { writeText: async () => {} },
    },
    speechSynthesis,
    SpeechSynthesisUtterance: FakeUtterance,
    Audio: FakeAudio,
    fetch: fetchHandler,
    URL: {
      createObjectURL: () => `blob:fake-${blobSeq++}`,
      revokeObjectURL: () => {},
    },
    Blob: class FakeBlob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    confirm: () => true,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    Date: FakeDate,
    Math,
    Promise,
    Map,
    Set,
    JSON,
    ArrayBuffer,
    DataView,
    Float32Array,
    Uint8Array,
    Number,
    String,
    Error,
    encodeURIComponent,
    console,
  });

  vm.runInContext(APP_CODE, ctx, { filename: 'app.js' });

  return {
    ctx,
    document,
    localStorage,
    storageMap,
    audioInstances,
    speakCalls,
    getAudioContextCounts: () => ({ audioContextCount, webkitAudioContextCount }),
    getNow: () => now,
    setNow: (v) => { now = v; },
    advanceTime,
    flushMicrotasks,
    runUntilSettled,
  };
}

const results = [];
async function runTest(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, pass: true, detail });
    console.log(`PASS | ${name}${detail ? ' — ' + detail : ''}`);
  } catch (err) {
    results.push({ name, pass: false, detail: err && err.message ? err.message : String(err) });
    console.log(`FAIL | ${name} — ${err && err.message ? err.message : String(err)}`);
  }
}

(async () => {
  // a. unlockMedia() 執行後，AudioContext 與 webkitAudioContext 的建構次數為 0
  await runTest('a. unlockMedia() 不得建構 AudioContext / webkitAudioContext', async () => {
    const h = createHarness();
    await h.flushMicrotasks();
    await h.runUntilSettled(h.ctx.unlockMedia());
    const { audioContextCount, webkitAudioContextCount } = h.getAudioContextCounts();
    assert.strictEqual(
      audioContextCount + webkitAudioContextCount,
      0,
      `預期建構次數為 0，實際為 AudioContext=${audioContextCount}, webkitAudioContext=${webkitAudioContextCount}（app.js unlockMedia() 仍呼叫 new AudioContext）`
    );
  });

  // b1. playMp3OrSpeak：正常結束
  await runTest('b1. playMp3OrSpeak：正常結束', async () => {
    const h = createHarness();
    await h.flushMicrotasks();
    await h.runUntilSettled(h.ctx.playMp3OrSpeak('正常測試', 'q', '備援文字'));
    assert.strictEqual(h.speakCalls.length, 0, '不應退回內建語音');
  });

  // b2. playMp3OrSpeak：播放中被 pause 後自動接續
  await runTest('b2. playMp3OrSpeak：播放中被 pause 後自動接續', async () => {
    let phase = 0;
    const h = createHarness({
      onAudioPlay(audio, setT) {
        phase++;
        if (phase === 1) {
          if (audio.onloadedmetadata) audio.onloadedmetadata();
          if (audio.onloadeddata) audio.onloadeddata();
          setT(() => {
            audio.paused = true;
            audio.ended = false;
            if (audio.onpause) audio.onpause();
          }, 200);
        } else {
          setT(() => {
            audio.ended = true;
            audio.paused = true;
            if (audio.onended) audio.onended();
          }, 200);
        }
        return Promise.resolve();
      },
    });
    await h.flushMicrotasks();
    await h.runUntilSettled(h.ctx.playMp3OrSpeak('中斷接續測試', 'q', '備援文字'));
    assert.ok(phase >= 2, `預期至少呼叫 play() 2 次，實際 ${phase} 次`);
    assert.strictEqual(h.speakCalls.length, 0, '接續成功不應退回內建語音');
  });

  // b3. playMp3OrSpeak：一直不結束時看門狗放行
  await runTest('b3. playMp3OrSpeak：一直不結束時看門狗放行', async () => {
    const h = createHarness({
      onAudioPlay(audio) {
        audio.duration = 10; // 看門狗應為 10*1000 + 20000 = 30000ms
        if (audio.onloadedmetadata) audio.onloadedmetadata();
        if (audio.onloadeddata) audio.onloadeddata();
        return Promise.resolve(); // 永遠不觸發 onended
      },
    });
    await h.flushMicrotasks();
    await h.runUntilSettled(h.ctx.playMp3OrSpeak('逾時測試', 'q', '備援文字'), 60_000);
    const logs = JSON.parse(h.localStorage.getItem('test_log') || '[]');
    assert.ok(logs.some(l => l.includes('播放逾時，略過')), 'test_log 應記錄看門狗逾時');
  });

  // b4. playMp3OrSpeak：MP3 回 404 時只退回內建語音一次且 Promise 會結束
  await runTest('b4. playMp3OrSpeak：MP3 404 只退回內建語音一次且 Promise 結束', async () => {
    const h = createHarness({
      fetch: async (url) => {
        if (String(url).startsWith('audio/')) return { ok: false, status: 404 };
        if (url === 'districts.geojson') return { ok: true, status: 200, json: async () => JSON.parse(GEOJSON_RAW) };
        return { ok: true, status: 200, json: async () => ({ status: 'success', data: { pois: [], facts: [], regionFacts: [] } }) };
      },
    });
    await h.flushMicrotasks();
    await h.runUntilSettled(h.ctx.playMp3OrSpeak('缺檔測試', 'q', '這是備援語音內容'));
    assert.strictEqual(h.speakCalls.length, 1, `預期只呼叫 speechSynthesis.speak 1 次，實際 ${h.speakCalls.length} 次`);
    assert.strictEqual(h.speakCalls[0], '這是備援語音內容');
  });

  // c. broadcast：播報期間 isBroadcasting 為 true，結束後為 false；markPlayed 在開始時就寫入
  await runTest('c. broadcast：播報期間上鎖、結束解鎖、開始即寫入 markPlayed', async () => {
    const h = createHarness();
    await h.flushMicrotasks();
    const p = h.ctx.broadcast({
      name: '測試景點',
      question: '請問這是哪裡？',
      optionA: 'A. 甲',
      optionB: 'B. 乙',
      optionC: 'C. 丙',
      answer: '答案是甲',
    }, 'pois');
    const duringLock = vm.runInContext('isBroadcasting', h.ctx);
    const playedImmediately = JSON.parse(h.localStorage.getItem('played_pois') || '[]');
    assert.strictEqual(duringLock, true, '播報開始時 isBroadcasting 應同步設為 true');
    assert.ok(playedImmediately.includes('測試景點'), '播報開始時應立即寫入 played_pois');
    await h.runUntilSettled(p);
    const afterLock = vm.runInContext('isBroadcasting', h.ctx);
    assert.strictEqual(afterLock, false, '播報結束後 isBroadcasting 應為 false');
  });

  // d. onPosition 優先級
  await runTest('d. onPosition 優先級（主線 → 點位冷知識 → 鄉鎮 → 縣市 → 全域保底）', async () => {
    const triggered = [];
    const h = createHarness({
      fetch: async (url) => {
        if (url === 'districts.geojson') return { ok: true, status: 200, json: async () => JSON.parse(GEOJSON_RAW) };
        if (String(url).startsWith('audio/')) return { ok: true, status: 200, blob: async () => ({ size: 1024 }) };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'success',
            data: {
              pois: [{ name: '假主線景點', lat: 25.0326, lng: 121.5190, radius: 0.5, question: 'Q', optionA: 'A', optionB: 'B', optionC: 'C', answer: '答案是A' }],
              facts: [{ name: '假點位冷知識', lat: 25.0326, lng: 121.5190, radius: 5.0, question: 'Q', answer: '答案是B' }],
              regionFacts: [
                { name: '臺北市中正區歷史：中正區測試', county: '臺北市', town: '中正區', question: 'Q', answer: '答案是C' },
                { name: '臺北市歷史：臺北市測試', county: '臺北市', town: '', question: 'Q', answer: '答案是D' },
                { name: '全域歷史：全域測試', county: '', town: '', question: 'Q', answer: '答案是E' },
              ],
            },
          }),
        };
      },
    });
    await h.flushMicrotasks();
    // 包裝 broadcast 以記錄觸發順序同時保留原邏輯
    const origBroadcast = h.ctx.broadcast;
    h.ctx.broadcast = function (item, type) {
      triggered.push(`${type}:${item.name}`);
      return origBroadcast(item, type);
    };
    vm.runInContext('startedAt = Date.now();', h.ctx);

    const pos = { coords: { latitude: 25.0326, longitude: 121.5190, accuracy: 10, speed: 10 } };

    // 1. 主線（半徑內）
    h.ctx.onPosition(pos);
    const here = vm.runInContext('here', h.ctx);
    assert.ok(here && here.county === '臺北市' && here.town === '中正區', `預期定位在臺北市中正區，實際為 ${JSON.stringify(here)}`);
    await h.advanceTime(40_000);

    // 2. 未滿 3 分鐘冷卻，不應觸發點位冷知識
    await h.advanceTime(60_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(5_000);
    assert.strictEqual(triggered.length, 1, '未過 3 分鐘冷卻不應觸發下一則');

    // 3. 過 3 分鐘冷卻 → 點位冷知識
    await h.advanceTime(130_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(30_000);

    // 4. 過 3 分鐘冷卻 → 區域冷知識（鄉鎮：臺北市中正區）
    await h.advanceTime(190_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(30_000);

    // 5. 過 3 分鐘冷卻 → 區域冷知識（縣市：臺北市）
    await h.advanceTime(190_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(30_000);

    // 6. 未滿 10 分鐘不應觸發全域保底
    await h.advanceTime(300_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(5_000);
    assert.strictEqual(triggered.length, 4, `未滿 10 分鐘不應觸發全域保底 (triggered=${JSON.stringify(triggered)}, isBroadcasting=${vm.runInContext('isBroadcasting', h.ctx)})`);

    // 7. 超過 10 分鐘 → 全域保底
    await h.advanceTime(350_000);
    h.ctx.onPosition(pos);
    await h.advanceTime(30_000);

    assert.deepStrictEqual(triggered, [
      'pois:假主線景點',
      'facts:假點位冷知識',
      'region:臺北市中正區歷史：中正區測試',
      'region:臺北市歷史：臺北市測試',
      'region:全域歷史：全域測試',
    ]);
    return triggered.join(' → ');
  });

  // e. 重置進度時保留 offline_cache 與 test_log
  await runTest('e. 重置進度時保留 offline_cache 與 test_log', async () => {
    const h = createHarness();
    await h.flushMicrotasks();
    h.localStorage.setItem('played_pois', JSON.stringify(['p1']));
    h.localStorage.setItem('played_facts', JSON.stringify(['f1']));
    h.localStorage.setItem('played_region', JSON.stringify(['r1']));
    h.localStorage.setItem('test_log', JSON.stringify(['12:00:00 測試紀錄']));
    await h.document.getElementById('btnReset').trigger('click');
    assert.strictEqual(h.localStorage.getItem('played_pois'), null, 'played_pois 應被清除');
    assert.strictEqual(h.localStorage.getItem('played_facts'), null, 'played_facts 應被清除');
    assert.strictEqual(h.localStorage.getItem('played_region'), null, 'played_region 應被清除');
    assert.ok(h.localStorage.getItem('offline_cache') !== null, 'offline_cache 應被保留');
    assert.strictEqual(h.localStorage.getItem('test_log'), JSON.stringify(['12:00:00 測試紀錄']), 'test_log 應被保留');
  });

  const passed = results.filter(r => r.pass).length;
  console.log(`\n總計：${passed}/${results.length} 通過`);
  process.exitCode = passed === results.length ? 0 : 1;
})();
