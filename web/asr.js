// tinyasr: on-device speech-to-text (WebAssembly) with model manager and native audio capture.
// Models are installed from Settings; the engine and VAD ship inside the app.
(() => {
'use strict';
const REPO = 'https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/';
// Mirrors for the model files. Parallel range downloads from several hosts
// make the ~35 MB models install several times faster on fast connections.
const MIRRORS = [
  f => REPO + f + '.gz',
  f => 'https://cdn.jsdelivr.net/gh/dkaraush/tinyasr@main/models/' + f + '.gz',
  f => 'https://raw.gitmirror.com/dkaraush/tinyasr/main/models/' + f + '.gz',
  f => 'https://ghproxy.net/' + encodeURIComponent(REPO + f + '.gz'),
];
const MODELS = [
  { file: 'fa.tzf', name: 'Persian', sub: 'فارسی', lang: 'fa', mb: 35.8 },
  { file: 'en-ru-uk.tzf', name: 'English, Russian, Ukrainian', sub: 'English · Русский · Українська', langs: ['en', 'ru', 'uk'], mb: 33.4 },
  { file: 'ar.tzf', name: 'Arabic', sub: 'العربية · standard and dialects', lang: 'ar', mb: 31.3 },
  { file: 'fr-de.tzf', name: 'French, German', sub: 'Français · Deutsch', langs: ['fr', 'de'], mb: 32.3 },
  { file: 'en-es-it-pt.tzf', name: 'Spanish, Italian, Portuguese', sub: 'Español · Italiano · Português', langs: ['es', 'it', 'pt'], mb: 32.2 },
  { file: 'zh.tzf', name: 'Chinese', sub: '中文 · Simplified and Traditional', langs: ['zh-Hans', 'zh-Hant'], mb: 37.2 },
  { file: 'hi-mr-ur.tzf', name: 'Hindi, Marathi, Urdu', sub: 'हिन्दी · मराठी · اردو', langs: ['hi', 'mr', 'ur'], mb: 31.8 },
  { file: 'tr-az.tzf', name: 'Turkish, Azerbaijani', sub: 'Türkçe · Azərbaycanca', langs: ['tr', 'az'], mb: 31.3 },
  { file: 'ja.tzf', name: 'Japanese', sub: '日本語', lang: 'ja', mb: 37.0 },
  { file: 'ko.tzf', name: 'Korean', sub: '한국어', lang: 'ko', mb: 36.0 },
  { file: 'id-ms.tzf', name: 'Indonesian, Malay', sub: 'Bahasa Indonesia · Bahasa Melayu', langs: ['id', 'ms'], mb: 31.3 },
  { file: 'vi.tzf', name: 'Vietnamese', sub: 'Tiếng Việt', lang: 'vi', mb: 35.1 },
].map(m => ({ ...m, url: REPO + m.file + '.gz', langs: m.langs || [m.lang], size: Math.round(m.mb * 1e6) }));

const native = () => !!(window.OvoNative && typeof window.OvoNative.installModel === 'function');
const baseUrl = name => native() ? 'https://appassets.androidplatform.net/assets/tinyasr/' + name : 'tinyasr/' + name;
const modelNativeUrl = file => 'https://appassets.androidplatform.net/models/' + encodeURIComponent(file);

const WORKER_SRC = `
let x = null, MEM = null, models = {};
const mem = () => new Uint8Array(MEM.buffer);
function str(p) { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
function put(b) { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function cstr(s) { return put(new TextEncoder().encode(s + "\\0")); }
function free([p, n]) { x.tinyasr_dealloc(p, n); }
function withPcm(a, f) { const p = x.tinyasr_alloc(a.length * 4); new Float32Array(MEM.buffer, p, a.length).set(a); try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); } }
let vad = null;
const BEAM = 1;
function load(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf)), v = put(vad), err = x.tinyasr_alloc(256);
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a); free(v);
  const e = str(err); x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || "could not load " + file);
  models[file] = m;
}
function create(make, lang) {
  const l = cstr(lang || ""), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const p = make(l[0], err, 512), e = str(err);
  free(l); x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(e || "could not start recognition");
  return p;
}
onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      const inst = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now: () => performance.now() / 1000 } });
      x = inst.exports; MEM = x.memory;
      postMessage({ type: "ready" });
    } else if (m.type === "model") {
      const t = performance.now();
      load(m.file, m.buf);
      postMessage({ type: "loaded", file: m.file, ms: performance.now() - t });
    } else if (m.type === "file") {
      const t = performance.now();
      const totalSec = m.x.length / 16000;
      const f = create((l, err, n) => x.tinyasr_file_new(models[m.file], l, BEAM, err, n), m.lang);
      const drain = () => {
        for (let r; (r = x.tinyasr_file_next(f));) {
          postMessage({ type: "events", ev: [{ type: "commit", words: JSON.parse(str(r)) }] });
          postMessage({ type: "progress", done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(f) / totalSec) : 1, lang: str(x.tinyasr_file_lang(f)) });
        }
      };
      for (let off = 0; off < m.x.length; off += 80000) {
        const ch = m.x.subarray(off, Math.min(80000 + off, m.x.length));
        withPcm(ch, p => x.tinyasr_file_push(f, p, ch.length));
        drain();
      }
      x.tinyasr_file_finish(f);
      drain();
      const lang = str(x.tinyasr_file_lang(f));
      x.tinyasr_file_free(f);
      postMessage({ type: "filedone", rtf: totalSec > 0 ? (performance.now() - t) / 1000 / totalSec : 0, lang });
    }
  } catch (err) { postMessage({ type: "error", text: String(err && err.stack || err) }); }
};
`;

/* ---------------- model storage ---------------- */
const state = {
  installed: new Set(), progress: {}, loading: new Set(), browserSet: new Set(), defaultFile: '',
  listeners: new Set(),
};
function emit() { state.listeners.forEach(fn => { try { fn(); } catch {} }); }
function browserFallback() { return !native(); }
function idbOpen() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('ovo-asr', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('models')) r.result.createObjectStore('models'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('Storage unavailable'));
  });
}
async function idbGet(file) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('models', 'readonly');
    const req = tx.objectStore('models').get(file);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(file, blob) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('models', 'readwrite');
    tx.objectStore('models').put(blob, file);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function idbDel(file) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('models', 'readwrite');
    tx.objectStore('models').delete(file);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function refreshInstalled() {
  if (native()) {
    let changed = false;
    for (const m of MODELS) {
      let ok = false;
      try { ok = !!window.OvoNative.modelInstalled(m.file); } catch {}
      if (ok && !state.installed.has(m.file)) { state.installed.add(m.file); changed = true; }
      else if (!ok && state.installed.has(m.file)) { state.installed.delete(m.file); changed = true; }
    }
    if (changed) emit();
    return state.installed;
  }
  try {
    const db = await idbOpen();
    const keys = await new Promise((resolve, reject) => {
      const tx = db.transaction('models', 'readonly');
      const req = tx.objectStore('models').getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const next = new Set(keys);
    let changed = next.size !== state.installed.size;
    if (!changed) for (const k of next) if (!state.installed.has(k)) { changed = true; break; }
    if (changed) { state.installed = next; emit(); }
  } catch {}
  return state.installed;
}
function installedList() { return MODELS.filter(m => state.installed.has(m.file)); }
function modelInfo(file) { return MODELS.find(m => m.file === file) || null; }
function pickLang(m) {
  const pref = window.App?.prefs?.asrLang?.[m.file];
  if (pref && m.langs.includes(pref)) return pref;
  const ui = (navigator.language || 'en').slice(0, 2).toLowerCase();
  const match = m.langs.find(l => l.toLowerCase().split('-')[0] === ui);
  return match || m.langs[0] || 'en';
}
function activeModel() {
  const pref = window.App?.prefs?.asrModel;
  if (pref && state.installed.has(pref)) return modelInfo(pref);
  const first = installedList()[0];
  return first || null;
}
function modelLabel(file) { const m = modelInfo(file); return m ? m.name : file; }

/* Parallel multi-source download: split the file into 4 range parts, fetch them
   at the same time from the mirrors, then join. Falls back to a single stream
   when a host does not support ranges. Reports 0..1 through onProgress. */
async function fetchModelFast(url, total, onProgress) {
  const PARTS = 4;
  const report = () => { try { onProgress?.(state.progress._parts ? state.progress._parts.reduce((a, b) => a + b, 0) / (total || 1) : 0); } catch {} };
  state.progress._parts = new Array(PARTS).fill(0);
  try {
    const head = await fetch(url, { method: 'HEAD' });
    const acceptRanges = String(head.headers.get('accept-ranges') || '').includes('bytes');
    const size = +head.headers.get('content-length') || total;
    if (!acceptRanges || !size || size < 2 * 1024 * 1024) throw new Error('no range support');
    const per = Math.ceil(size / PARTS);
    const bufs = await Promise.all(Array.from({ length: PARTS }, (_, i) => (async () => {
      const start = i * per, end = Math.min(size, (i + 1) * per) - 1;
      const r = await fetch(url, { headers: { Range: 'bytes=' + start + '-' + end } });
      if (!r.ok && r.status !== 206) throw new Error('range failed ' + r.status);
      const rd = r.body.getReader(); const chunks = []; let got = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        chunks.push(value); got += value.length;
        state.progress._parts[i] = got; report();
      }
      const out = new Uint8Array(got); let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return out;
    })()));
    const all = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
    let off = 0;
    for (const b of bufs) { all.set(b, off); off += b.length; }
    delete state.progress._parts;
    return all.buffer;
  } catch (e) {
    delete state.progress._parts;
    // Single-stream fallback.
    const r = await fetch(url);
    if (!r.ok) throw new Error('Download failed (' + r.status + ')');
    const t = +r.headers.get('content-length') || total;
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      parts.push(value); got += value.length;
      try { onProgress?.(t ? got / t : 0); } catch {}
    }
    const raw = new Uint8Array(got); let off = 0;
    for (const p of parts) { raw.set(p, off); off += p.length; }
    return raw.buffer;
  }
}
function tryMirrors(file, fn) {
  const urls = MIRRORS.map(m => m(file)).filter(Boolean);
  return (async () => {
    let lastErr;
    for (const url of urls) {
      try { return await fn(url); } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Download failed');
  })();
}
function install(file) {
  const m = modelInfo(file); if (!m) return Promise.reject(new Error('Unknown model'));
  if (state.installed.has(file)) return Promise.resolve();
  if (state.progress[file]?.installing) return Promise.resolve();
  if (native()) {
    state.progress[file] = { installing: true, got: 0, total: 0, phase: 'download' };
    state.loading.add(file); emit();
    try { window.OvoNative.installModel(file, m.url); }
    catch (e) { state.progress[file] = { installing: false, error: e.message || 'Could not start download' }; state.loading.delete(file); emit(); }
    return Promise.resolve();
  }
  // Browser preview fallback: download, unpack and keep the model in IndexedDB.
  state.progress[file] = { installing: true, got: 0, total: m.size, phase: 'download' };
  state.loading.add(file); emit();
  return (async () => {
    try {
      const prog = p => { state.progress[file] = { installing: true, got: Math.round(p * m.size), total: m.size, phase: 'download' }; emit(); };
      const raw = await tryMirrors(file, url => fetchModelFast(url, m.size, prog));
      const total = raw.byteLength;
      state.progress[file] = { installing: true, got: total, total: m.size, phase: 'unpack' }; emit();
      let buf = raw;
      const head = new Uint8Array(raw, 0, Math.min(2, raw.byteLength));
      if (head[0] === 0x1f && head[1] === 0x8b) {
        if (!window.DecompressionStream) throw new Error('This browser cannot unpack the model. Use the Android app.');
        buf = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
      state.progress[file] = { installing: true, got: total, total, phase: 'saving' }; emit();
      await idbPut(file, new Blob([buf]));
      state.installed.add(file); state.browserSet.add(file);
      state.loading.delete(file); delete state.progress[file];
      emit(); onDone(file, true, '');
    } catch (e) {
      state.loading.delete(file); state.progress[file] = { installing: false, error: e.message || 'Download failed' };
      emit(); onDone(file, false, e.message || 'Download failed');
    }
  })();
}
function remove(file) {
  try {
    if (native()) window.OvoNative.deleteModel(file);
    else idbDel(file).catch(() => {});
  } catch {}
  state.installed.delete(file); state.loading.delete(file); delete state.progress[file];
  if (window.App?.prefs?.asrModel === file) {
    const next = installedList()[0];
    if (window.App?.prefs) { window.App.prefs.asrModel = next ? next.file : ''; try { window.App.save?.(); } catch {} }
  }
  emit();
}
window.__asrProgress = (file, got, total) => {
  state.progress[file] = { installing: true, got: +got || 0, total: +total || 0, phase: 'download' };
  emit();
};
window.__asrDone = (file, ok, error) => onDone(file, !!ok, error || '');
function onDone(file, ok, error) {
  if (ok) {
    state.installed.add(file); state.loading.delete(file); delete state.progress[file];
    if (window.App) {
      const p = window.App.prefs;
      if (p && (!p.asrModel || !state.installed.has(p.asrModel))) { p.asrModel = file; try { window.App.save?.(); } catch {} }
      window.App.toast?.(modelLabel(file) + ' installed for dictation');
    }
  } else {
    state.loading.delete(file);
    state.progress[file] = { installing: false, error: error || 'Download failed' };
    if (window.App) window.App.toast?.('Speech model failed: ' + (error || 'download error'));
  }
  emit();
}

/* ---------------- tinyasr engine ---------------- */
async function fetchAsset(name) {
  const r = await fetch(baseUrl(name));
  if (!r.ok) throw new Error('Missing ' + name + ' (' + r.status + ')');
  return r.arrayBuffer();
}
async function pickWasm() {
  try {
    const b = await fetchAsset('tinyasr-relaxed.wasm');
    if (WebAssembly.validate(b)) return b;
  } catch {}
  return fetchAsset('tinyasr.wasm');
}
let worker = null, engineReady = null, workerLoaded = new Set(), workerReq = null;
function workerError(text) {
  const e = new Error(String(text || 'Speech engine error'));
  if (workerReq?.reject) { const r = workerReq; workerReq = null; r.reject(e); }
  else if (bootReject) { const r = bootReject; bootReject = null; r(e); }
}
let bootReject = null;
function boot() {
  if (engineReady) return engineReady;
  engineReady = (async () => {
    if (typeof Worker === 'undefined' || !window.WebAssembly) throw new Error('WebAssembly is not available on this device');
    const [wasm, vad] = await Promise.all([pickWasm(), fetchAsset('vad.onnx')]);
    const src = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    worker = new Worker(src);
    try { URL.revokeObjectURL(src); } catch {}
    await new Promise((resolve, reject) => {
      bootReject = reject;
      const onBoot = ev => {
        const m = ev.data;
        if (m.type === 'ready') { worker.removeEventListener('message', onBoot); bootReject = null; resolve(); }
        else if (m.type === 'error') { worker.removeEventListener('message', onBoot); bootReject = null; reject(new Error(m.text || 'Speech engine failed to start')); }
      };
      worker.addEventListener('message', onBoot);
      worker.onmessage = onEngineMessage;
      worker.onerror = e => { e.preventDefault?.(); workerError(e.message || 'Speech worker crashed'); };
      worker.postMessage({ type: 'init', wasm, vad }, [wasm, vad]);
    });
  })().catch(e => { engineReady = null; try { worker?.terminate(); } catch {} worker = null; throw e; });
  return engineReady;
}
let collectWords = [], progressCb = null;
function onEngineMessage(ev) {
  const m = ev.data;
  if (!m) return;
  if (m.type === 'events') {
    for (const e of m.ev || []) if (e.type === 'commit' && Array.isArray(e.words)) collectWords.push(...e.words);
    return;
  }
  if (m.type === 'progress') { progressCb?.(m.done || 0); return; }
  const req = workerReq;
  if (m.type === 'error') { workerReq = null; req?.reject(new Error(m.text || 'Speech engine error')); return; }
  if (!req) return;
  if (req.type === 'model' && m.type === 'loaded' && m.file === req.file) { workerReq = null; req.resolve(); }
  else if (req.type === 'file' && m.type === 'filedone') { workerReq = null; req.resolve(m); }
}
async function modelBytes(file, onProgress) {
  if (native()) {
    const r = await fetch(modelNativeUrl(file));
    if (!r.ok) throw new Error('Model file is missing. Install it again from Settings.');
    const total = +r.headers.get('content-length') || modelInfo(file)?.size || 0;
    if (r.body?.getReader) {
      const rd = r.body.getReader(), parts = []; let got = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        parts.push(value); got += value.length; onProgress?.(total ? got / total : 0);
      }
      const out = new Uint8Array(got); let off = 0;
      for (const p of parts) { out.set(p, off); off += p.length; }
      return out.buffer;
    }
    return r.arrayBuffer();
  }
  const blob = await idbGet(file);
  if (!blob) throw new Error('Model file is missing. Install it again from Settings.');
  return blob.arrayBuffer();
}
async function loadModel(file, onProgress) {
  await boot();
  if (workerLoaded.has(file)) return;
  const buf = await modelBytes(file, onProgress);
  await new Promise((resolve, reject) => {
    workerReq = { type: 'model', file, resolve, reject };
    try { worker.postMessage({ type: 'model', file, buf }, [buf]); }
    catch (e) { workerReq = null; reject(e); }
  });
  workerLoaded.add(file);
}
async function transcribe(pcm, file, lang, opts = {}) {
  if (!pcm || pcm.length < 1600) throw new Error('That was too short. Tap the mic and speak again.');
  const info = modelInfo(file);
  await loadModel(file, opts.onLoadProgress);
  const x = new Float32Array(pcm);
  collectWords = []; progressCb = opts.onProgress || null;
  const done = await new Promise((resolve, reject) => {
    workerReq = { type: 'file', resolve, reject };
    try { worker.postMessage({ type: 'file', file, lang: lang || pickLang(info), x }, [x.buffer]); }
    catch (e) { workerReq = null; reject(e); }
  });
  progressCb = null;
  let out = '', started = false;
  for (const w of collectWords) {
    if (!w || w.text == null) continue;
    if (w.text === '\n' || w.text === '\n\n') { out += ' '; started = false; continue; }
    out += (!started || w.join ? '' : ' ') + w.text;
    started = true;
  }
  return out.replace(/\s+/g, ' ').trim();
}

const Asr = window.Asr = {
  MODELS, state, install, remove, refreshInstalled, installedList, modelInfo, activeModel, pickLang, modelLabel, transcribe,
  native, emit,
  onChange(fn) { state.listeners.add(fn); return () => state.listeners.delete(fn); },
  isInstalled(file) { return state.installed.has(file); },
  progress(file) { return state.progress[file] || null; },
  reset() { try { worker?.terminate(); } catch {} worker = null; engineReady = null; workerLoaded = new Set(); workerReq = null; },
};
// Load which models are already installed on this device.
refreshInstalled().catch(() => {});
})();
