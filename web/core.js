// Core: state, icons, painting, navigation and shared UI primitives.
(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const main = $('main'), dlg = $('dialog'), input = $('#input'), dock = $('#dock'), buddy = $('#brand agent-buddy');
const STORE = 'ovo.v3';
const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

const paths = {
  moon: 'M20 14a8.5 8.5 0 0 1-10-10 8.8 8.8 0 1 0 10 10Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  system: 'M3 4h18v13H3zM12 17v4m-5 0h10',
  Menu: 'M4 9h16M4 15h16',
  Call: 'M7 3H4q-2 0-1 5Q6 19 18 21q3 0 3-2v-3l-5-2-2 2q-4-2-6-6l2-2-2-5Z',
  Chat: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5a9 9 0 1 1 16.5-4.5Z',
  Library: 'M8 4h12v14H8zM5 7H3v14h13M11 8h6m-6 4h4',
  Ideas: 'M9 18h6m-5 3h4M9 15c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7Z',
  Goals: 'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4ZM7.5 12l3 3 6-6',
  Tools: 'M6 3a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM17.5 3l4 7h-8zM3 14h7v7H3zM17.5 14a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z',
  plus: 'M5 12h14M12 5v14', mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4',
  send: 'M12 20V4M5 11l7-7 7 7', stop: 'M7 7h10v10H7Z', down: 'M6 9l6 6 6-6', back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M9 6l6 6-6 6', close: 'M6 6l12 12M18 6 6 18', save: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2', share: 'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
  retry: 'M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6', more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  check: 'm4 12 5 5L20 6', Projects: 'M3 20V4h7l3 3h8v13Z', Memories: 'M12 2q2 9 10 10-8 1-10 10-2-9-10-10 8-1 10-10Z',
  Upcoming: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h3', Settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z',
  file: 'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 4h4', code: 'm7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 1 1 16 0', sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2', pause: 'M8 5v14M16 5v14',
  web: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
  key: 'M14 12a6 6 0 1 0-3-3l-9 9v4h5v-3h3v-3Z', star: 'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z', pin: 'M9 3h10l-2 8 4 4H5l4-4ZM13 15l-2 7',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-8h.01', bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13', shield: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 21h16', upload: 'M12 16V4m-5 5 5-5 5 5M4 21h16',
  chat: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5a9 9 0 1 1 16.5-4.5Z', edit: 'M4 20h4L20 8l-4-4L4 16v4ZM14 6l4 4', play: 'M7 4l13 8-13 8Z',
};
const icon = (k, fill = false) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${k === 'more' ? 3.6 : 1.8}"><path d="${paths[k] || paths.Memories}"/></svg>`;
const B = (action, label = '', i = '', cls = '', title = label || i) => `<button type="button" data-do="${esc(action)}" class="${cls}" aria-label="${esc(title)}" title="${esc(title)}">${i ? icon(i, cls.includes('filled')) : ''}${esc(label)}</button>`;
const I = (action, i, title = i, cls = '') => B(action, '', i, 'icon ' + cls, title);
const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`;

const ACCENTS = {
  Mono: ['#18181b', '#f4f4f5'], Ocean: ['#1d5f9e', '#8cc4ff'], Forest: ['#1c6b4a', '#7fe0b4'], Amber: ['#9a5a10', '#ffce8a'],
  Violet: ['#5b48b8', '#c4b2ff'], Rose: ['#be185d', '#ff9ecb'], Sky: ['#0369a1', '#7dd3fc'], Coral: ['#c2410c', '#ffb08a'], Plum: ['#7e22ce', '#d8b4fe'],
};
const TONES = ['Default', 'Aurora', 'Midnight', 'Sepia', 'Rose', 'Forest', 'AMOLED'];
const BACKGROUNDS = ['Default', 'Glow', 'Aurora', 'Mesh', 'Dots', 'Grid', 'Image'];
const DEFAULT_PREFS = {
  theme: 'Light', accent: 'Mono', tone: 'Default', background: 'Default', bgImage: false, glass: 72, blur: 22,
  effectsGlow: true, effectsGradient: false, effectsMotion: true,
  name: 'Ovo', color: '#ffffff', expression: 'idle', size: 84,
  animations: true, particles: true, idleAnimations: true, sleepWhenIdle: false, intensity: 80, showInHeader: true,
  enterToSend: true, autoScroll: true, showReasoning: true, agentTools: true, timestamps: true, useMemories: true,
  fontSize: 'Default', density: 'Comfortable', defaultProviderId: '', defaultModelId: '', systemPrompt: '',
  modelMode: 'auto', asrModel: '', asrLang: {}, ui2: true, smartDetail: true, autoMemory: true,
};
const blank = () => ({ prefs: { ...DEFAULT_PREFS }, providers: [], chats: [], currentChatId: '', library: [], ideas: [], goals: [], projects: [], memories: [], automations: [], tasks: [], events: [], connections: [], activity: [], recent: [] });

let db = blank();
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved && typeof saved === 'object') {
    db = { ...blank(), ...saved, prefs: { ...DEFAULT_PREFS, ...(saved.prefs || {}) } };
    for (const k of ['providers', 'chats', 'library', 'ideas', 'goals', 'projects', 'memories', 'automations', 'tasks', 'events', 'connections', 'activity', 'recent']) if (!Array.isArray(db[k])) db[k] = [];
    // One-time migration from 1.1: the header mascot is bigger by default now.
    if (!saved.prefs || !saved.prefs.ui2) {
      if (!saved.prefs || saved.prefs.size == null || saved.prefs.size === 60 || saved.prefs.size === 76) db.prefs.size = 84;
      if (!db.prefs.modelMode) db.prefs.modelMode = 'auto';
      db.prefs.ui2 = true;
    }
    if (!db.prefs.asrLang || typeof db.prefs.asrLang !== 'object') db.prefs.asrLang = {};
  }
} catch (e) { db = blank(); }
// Free keyless model: seed it when the user has no provider yet.
function freeProvider() {
  const free = (window.Ovo?.PRESETS || []).find(p => p.id === 'pollinations');
  if (!free) return null;
  return { id: uid(), name: free.name, kind: free.kind, baseUrl: free.baseUrl, auth: 'none', apiKey: '', headers: {}, models: [...free.models], defaultModel: free.models[0], availableModels: [], lastTest: null, free: true, createdAt: Date.now(), updatedAt: Date.now() };
}
function ensureFreeProvider() {
  if (db.providers.length) return;
  const p = freeProvider(); if (!p) return;
  db.providers.push(p);
  if (!db.prefs.defaultProviderId || !db.providers.some(x => x.id === db.prefs.defaultProviderId)) { db.prefs.defaultProviderId = p.id; db.prefs.defaultModelId = p.defaultModel; }
}
if (!db.providers.length) { ensureFreeProvider(); try { localStorage.setItem(STORE, JSON.stringify({ ...db, prefs: db.prefs })); } catch {} }
const prefs = db.prefs;
let saveTimer = 0;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = 0;
    try {
      const snapshot = { ...db, prefs };
      const json = JSON.stringify(snapshot);
      if (json.length > 4500000) { /* drop old transient data rather than failing */ }
      localStorage.setItem(STORE, json);
    } catch (e) { /* quota: strip images from older chats */ }
  }, 150);
}
function logActivity(text) {
  db.activity.unshift({ text, ts: Date.now() });
  if (db.activity.length > 60) db.activity.length = 60;
}

let page = 'Chat';
const ui = { q: '', filter: '', sort: 'Recent', grid: true };
const App = { $, $$, main, dlg, input, dock, buddy, esc, uid, icon, B, I, opt, ACCENTS, TONES, BACKGROUNDS, paths, db, prefs, save, logActivity, blank, STORE, pages: {}, actions: {} };
App.page = 'Chat';
window.App = App;
// db/prefs can be replaced on import or reset.
App.getDB = () => db;
App.setDB = next => {
  for (const k of Object.keys(db)) delete db[k];
  const fresh = blank();
  Object.assign(db, fresh, next, { prefs });
  Object.assign(prefs, DEFAULT_PREFS, next.prefs || {});
  for (const k of ['providers', 'chats', 'library', 'ideas', 'goals', 'projects', 'memories', 'automations', 'tasks', 'events', 'connections', 'activity', 'recent']) if (!Array.isArray(db[k])) db[k] = [];
};
App.ensureFreeProvider = ensureFreeProvider;
App.freeProvider = freeProvider;

function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2400);
}
App.toast = toast;

/* ---------- painting ---------- */
function syncBuddies(rootEl = document) {
  const p = prefs;
  rootEl.querySelectorAll('agent-buddy').forEach(el => {
    el.setAttribute('color', p.color || '#ffffff');
    if (!el.hasAttribute('data-pinned')) {
      el.setAttribute('mood', (el === buddy || el.hasAttribute('data-follow')) ? (App.mood || 'idle') : (p.expression || 'idle'));
    }
    el.dataset.motion = p.animations && p.idleAnimations ? (p.intensity ?? 80) / 100 : 0;
    el.dataset.fx = p.particles ? 'on' : 'off';
    el.dataset.sleep = p.sleepWhenIdle ? 'yes' : 'no';
  });
}
let moodTimer = 0;
function setMood(m, ms = 0) {
  clearTimeout(moodTimer);
  App.mood = m || 'idle';
  document.body.dataset.mood = App.mood;
  $$('agent-buddy').forEach(el => {
    if (el.hasAttribute('data-pinned')) return;
    if (el === buddy || el.hasAttribute('data-follow')) el.setAttribute('mood', App.mood);
  });
  if (ms) moodTimer = setTimeout(() => { if (App.mood === m && !window.Call?.active) setMood('idle'); }, ms);
}
App.mood = 'idle';
App.VERSION = '1.5.0';
App.setMood = setMood;
App.syncBuddies = syncBuddies;
function paint() {
  const p = prefs;
  const dark = p.theme === 'Dark' || (p.theme === 'System' && matchMedia('(prefers-color-scheme:dark)').matches);
  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('still', !p.animations || matchMedia('(prefers-reduced-motion:reduce)').matches);
  document.body.classList.toggle('compact', p.density === 'Compact');
  document.body.classList.toggle('large', p.fontSize === 'Large');
  document.body.classList.toggle('small', p.fontSize === 'Small');
  const a = ACCENTS[p.accent] || ACCENTS.Mono;
  document.documentElement.style.setProperty('--a', a[dark ? 1 : 0]);
  document.body.dataset.tone = TONES.includes(p.tone) ? p.tone : 'Default';
  document.body.dataset.bg = BACKGROUNDS.includes(p.background) ? p.background : 'Default';
  document.body.classList.toggle('glow', p.effectsGlow !== false);
  document.body.classList.toggle('grad', !!p.effectsGradient);
  document.body.classList.toggle('bgmove', p.effectsMotion !== false);
  const glass = Math.max(20, Math.min(100, Number(p.glass) || 72));
  document.documentElement.style.setProperty('--glass-op', glass + '%');
  document.documentElement.style.setProperty('--blur', Math.max(0, Math.min(40, Number(p.blur ?? 22))) + 'px');
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.setAttribute('content', dark ? '#121316' : '#ffffff');
  document.documentElement.style.setProperty('--buddy-size', (p.size || 60) + 'px');
  document.body.dataset.mood = App.mood || 'idle';
  syncBuddies();
  buddy.hidden = !p.showInHeader;
  const bn = $('#brandName'); if (bn) bn.textContent = p.name || '0vo';
  if (input) input.placeholder = 'Message ' + (p.name || '0vo') + '…';
  try { window.OvoNative?.setTheme?.(dark); } catch {}
}
App.handleBack = () => {
  if (dlg.open) { if (window.Call?.active) window.Call.end(); else closeSheet(true); return true; }
  if ((App.page || 'Chat') !== 'Chat') { go('Chat'); return true; }
  return false;
};
App.paint = paint;

/* ---------- custom background image (stored in IndexedDB to keep localStorage small) ---------- */
const MEDIA_DB = 'ovo-media', MEDIA_STORE = 'kv';
function mediaOpen() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('No image storage'));
    const req = indexedDB.open(MEDIA_DB, 1);
    req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(MEDIA_STORE)) d.createObjectStore(MEDIA_STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Storage error'));
  });
}
async function mediaTx(mode, fn) {
  const idb = await mediaOpen();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(MEDIA_STORE, mode); const req = fn(tx.objectStore(MEDIA_STORE));
    tx.oncomplete = () => { const out = req && req.result; idb.close(); resolve(out); };
    tx.onerror = () => { idb.close(); reject(tx.error || new Error('Storage error')); };
  });
}
function applyBgImage(dataUrl) {
  if (dataUrl) document.body.style.setProperty('--bg-image', `url("${dataUrl}")`);
  else document.body.style.removeProperty('--bg-image');
}
async function setBgImage(dataUrl) {
  applyBgImage(dataUrl || '');
  prefs.bgImage = !!dataUrl;
  if (dataUrl) prefs.background = 'Image';
  try { await mediaTx('readwrite', s => dataUrl ? s.put(dataUrl, 'bg') : s.delete('bg')); } catch (e) {}
  save();
}
async function loadBackground() {
  if (!prefs.bgImage) { applyBgImage(''); return; }
  try { const d = await mediaTx('readonly', s => s.get('bg')); if (d) applyBgImage(d); } catch (e) {}
}
App.setBgImage = setBgImage; App.loadBackground = loadBackground;

/* ---------- navigation ---------- */
const NAV = ['Chat', 'Library', 'Ideas', 'Goals', 'Tools'];
const SUBPAGES = ['providers', 'appearance', 'settings', 'projects', 'memories', 'automation', 'tasks', 'goals', 'upcoming', 'activity', 'connections', 'calendar', 'help', 'about', 'profile'];
let navReady = false;
function updateNav() {
  const nav = $('nav');
  if (!navReady) {
    nav.innerHTML = NAV.map(k => `<button title="${k}" aria-label="${k}" data-do="go:${k}"><span>${icon(k)}</span>${k}</button>`).join('') + '<i id="navPill" aria-hidden="true"></i>';
    navReady = true;
  }
  const activeKey = SUBPAGES.includes(page) ? 'Tools' : page;
  const idx = Math.max(0, NAV.indexOf(activeKey));
  nav.querySelectorAll('button').forEach(b => {
    if (b.dataset.do === 'go:' + activeKey) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const pill = nav.querySelector('#navPill');
  if (pill) pill.style.transform = `translateX(${idx * 100}%)`;
  dock.classList.toggle('no-compose', page !== 'Chat');
}
function go(p) {
  if (dlg.open) closeSheet(true);
  const ALIAS = { tools: 'Tools', chat: 'Chat', library: 'Library', ideas: 'Ideas', goals: 'Goals' };
  p = ALIAS[p] || p;
  if (!SUBPAGES.includes(p) && !NAV.includes(p) && !App.pages[p]) p = 'Chat';
  page = p; App.page = p; ui.q = ''; ui.filter = ''; ui.sort = 'Recent';
  App.uiState = { q: '', filter: 'All', sort: 'Recent', grid: App.uiState?.grid !== false };
  render(); main.scrollTop = 0;
  document.body.classList.remove('scrolled', 'showJump');
}
App.go = go;
let renderedPage = '';
function render() {
  page = App.page || 'Chat';
  App.page = page;
  const changed = page !== renderedPage && renderedPage !== '';
  renderedPage = page;
  document.body.dataset.page = page;
  paint(); updateNav();
  const pg = App.pages[page] || App.pages.Chat;
  // Pages swap instantly: no cross-fade, no flash and no layout jump.
  void changed;
  pg.render();
}
/* Keep the floating header and dock heights in CSS variables so the scroller clears them. */
let chromeQueued = false;
function measureChrome() {
  chromeQueued = false;
  const h = $('header'), d = $('#dock');
  if (h) document.documentElement.style.setProperty('--head-h', Math.round(h.offsetTop + h.offsetHeight + 12) + 'px');
  if (d) document.documentElement.style.setProperty('--dock-h', Math.round(d.offsetHeight + 10) + 'px');
}
function queueMeasure() {
  if (chromeQueued) return; chromeQueued = true;
  requestAnimationFrame(measureChrome);
}
App.measureChrome = queueMeasure;
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(queueMeasure);
  if ($('header')) ro.observe($('header'));
  if ($('#dock')) ro.observe($('#dock'));
}
window.addEventListener('resize', queueMeasure);
queueMeasure();
App.render = render;
App.actions.go = ([p]) => go(p || 'Chat');

/* ---------- sheets ---------- */
let sheetBefore = null, closeTimer = 0;
function resetDlg() {
  dlg.classList.remove('closing');
  dlg.oninput = null; dlg.onchange = null; dlg.onclick = null; dlg.oncancel = null;
}
function finishClose(restoreFocus = true) {
  clearTimeout(closeTimer); closeTimer = 0;
  if (!dlg.open) { dlg.classList.remove('closing'); return; }
  if (typeof App.sheetCleanup === 'function') { try { App.sheetCleanup(); } catch {} App.sheetCleanup = null; }
  resetDlg();
  try { dlg.close(); } catch (e) {}
  dlg.innerHTML = '';
  App.sheetOpen = false;
  if (App.beforeSheetClose) { try { App.beforeSheetClose(); } catch {} }
  if (restoreFocus) sheetBefore?.focus?.({ preventScroll: true });
}
function openSheet(title, bodyHtml, opts = {}) {
  clearTimeout(closeTimer); closeTimer = 0;
  if (dlg.open && dlg.classList.contains('closing')) finishClose(false);
  if (!dlg.open) sheetBefore = document.activeElement;
  resetDlg();
  dlg.classList.remove('overlayDlg', 'callDlg');
  dlg.classList.add('sheetDlg');
  dlg.innerHTML = `<div class="sheet ${opts.wide ? 'wide' : ''}"><div class="grab" aria-hidden="true"></div><div class="sheetHead"><h2>${esc(title)}</h2><button class="icon" type="button" data-do="close" aria-label="Close">${icon('close')}</button></div><div class="sheetBody">${bodyHtml}</div>${opts.foot ? `<div class="sheetFoot">${opts.foot}</div>` : ''}</div>`;
  dlg.onclick = e => { if (e.target === dlg) closeSheet(); };
  dlg.oncancel = e => { e.preventDefault(); closeSheet(); };
  if (!dlg.open) dlg.showModal();
  const body = dlg.querySelector('.sheetBody'); if (body) body.scrollTop = 0;
  App.sheetOpen = true;
  opts.after?.(dlg);
}
function closeSheet(instant = false) {
  if (!dlg.open || dlg.classList.contains('closing')) return;
  dlg.onclick = null; dlg.oncancel = e => e.preventDefault();
  const reduce = !prefs.animations || matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (instant || reduce) { finishClose(); return; }
  dlg.classList.add('closing');
  closeTimer = setTimeout(() => finishClose(), 175);
}
App.openSheet = openSheet; App.closeSheet = closeSheet;
/* Full-screen dialog (voice call). Caller owns its content and close button. */
function openOverlay(html, cls = '') {
  clearTimeout(closeTimer); closeTimer = 0;
  if (dlg.open && dlg.classList.contains('closing')) finishClose(false);
  if (!dlg.open) sheetBefore = document.activeElement;
  resetDlg();
  dlg.classList.remove('sheetDlg');
  dlg.classList.add('overlayDlg');
  if (cls) dlg.classList.add(cls);
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
  App.sheetOpen = true;
  queueMeasure();
}
App.openOverlay = openOverlay;

function confirmSheet(title, text, onOk, okLabel = 'Confirm') {
  openSheet(title, `<p class="mut" style="margin-bottom:14px">${esc(text)}</p>`, {
    foot: `${B('close', 'Cancel', '', 'soft')}<button type="button" class="primary" id="confirmOk">${esc(okLabel)}</button>`,
    after(el) { el.querySelector('#confirmOk').onclick = () => { closeSheet(); onOk(); }; },
  });
}
App.confirmSheet = confirmSheet;

/* ---------- actions ---------- */
function act(name) {
  if (App.actions[name]) { App.actions[name]([], name); return; }
  let i = name.lastIndexOf(':');
  while (i > 0) {
    const k = name.slice(0, i);
    if (App.actions[k]) { App.actions[k](name.slice(i + 1).split(':'), name); return; }
    i = name.lastIndexOf(':', i - 1);
  }
  if (name === 'close') { if (window.Call?.active) window.Call.end(); else closeSheet(); return; }
  if (name === 'go') { go('Chat'); return; }
}
App.act = act;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  if (b.tagName === 'INPUT') return;
  const action = b.dataset.do;
  if (action === 'send' || action === 'stop' || action === 'mic') { App.chat?.sendButton(); return; }
  if (action === 'attach') { App.chat?.attachMenu(); return; }
  if (action === 'dictStop') { App.chat?.stopDictation?.(); return; }
  if (action === 'drawer') { openDrawer(); return; }
  if (action === 'call') { App.actions.call?.(); return; }
  if (action === 'profile') { go('profile'); return; }
  act(action);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && dlg.open) { if (window.Call?.active) window.Call.end(); else closeSheet(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); App.search?.(); }
});

/* ---------- drawer ---------- */
function chatRow(c, q = '') {
  const on = c.id === db.currentChatId;
  const last = (c.messages || []).filter(m => m.role === 'user').slice(-1)[0];
  const sub = [fmtRelative(c.updatedAt), last?.content ? String(last.content).replace(/\s+/g, ' ').slice(0, 34) : ''].filter(Boolean).join(' · ');
  return `<div class="chatRow${on ? ' on' : ''}"><button type="button" data-do="chat:${c.id}" class="chatMain"><span class="chatAva">${icon(c.pinned ? 'pin' : 'Chat')}</span><span class="chatText"><b>${esc(c.name || 'New chat')}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button><button type="button" class="icon chatMore" data-do="chatmenu:${c.id}" aria-label="Chat options">${icon('more')}</button></div>`;
}
function chatMatch(c, q) {
  if (!q) return true;
  if ((c.name || '').toLowerCase().includes(q)) return true;
  return (c.messages || []).some(m => m.content && String(m.content).toLowerCase().includes(q));
}
function drawerChats(q = '') {
  const nq = String(q || '').trim().toLowerCase();
  const rows = db.chats.filter(c => !c.archived && chatMatch(c, nq)).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!rows.length) return `<div class="dEmpty">${icon(nq ? 'search' : 'Chat')}<span>${nq ? 'No conversations match.' : 'No conversations yet.'}</span></div>`;
  const pinned = rows.filter(c => c.pinned), rest = rows.filter(c => !c.pinned);
  let html = '';
  if (pinned.length) html += `<div class="dSub"><span>Pinned</span><em>${pinned.length}</em></div>` + pinned.map(c => chatRow(c, nq)).join('');
  if (rest.length) html += (pinned.length ? '<div class="dSub"><span>Recent</span></div>' : '') + rest.map(c => chatRow(c, nq)).join('');
  return html;
}
function openDrawer() {
  const p = prefs;
  const sel = App.modelSelection?.();
  const groups = [
    ['Workspace', [['calendar', 'Calendar', 'Upcoming'], ['projects', 'Projects', 'Projects'], ['memories', 'Memories', 'Memories'], ['automation', 'Automation', 'bolt'], ['upcoming', 'Upcoming', 'Upcoming'], ['library', 'Library', 'Library'], ['tools', 'Tools', 'Tools']]],
    ['Setup', [['providers', 'Models', 'key'], ['connections', 'Connections', 'web'], ['settings', 'Settings', 'Settings']]],
  ];
  const tiles = groups.map(([title, items]) => `<div class="dSection"><span>${title}</span></div><div class="dTiles">${items.map(([k, label, ic]) => `<button type="button" data-do="go:${k}" class="dTile${page === k ? ' on' : ''}"><span class="tileIcon">${icon(ic)}</span><span>${label}</span></button>`).join('')}</div>`).join('');
  const count = db.chats.filter(c => !c.archived).length;
  const html = `<div class="drawer" role="dialog" aria-label="Menu"><div class="drawerInner">
    <div class="dHead">
      <div class="dAva"><agent-buddy data-follow></agent-buddy></div>
      <div class="grow"><strong>${esc(p.name || '0vo')}</strong><small class="dModel"><i class="pulseDot"></i><span>${sel ? esc(sel.model) + (sel.auto ? ' · auto' : '') : 'No model connected'}</span></small></div>
      <button class="icon dBtn" type="button" data-do="close" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="dQuick">
      <button class="newChat" type="button" data-do="newchat"><span class="ncPlus">${icon('plus')}</span><span>New chat</span></button>
      <button class="dSearchBtn" type="button" data-do="search" aria-label="Search workspace" title="Search workspace">${icon('search')}</button>
    </div>
    <div class="dSection"><span>Conversations</span><em>${count}</em></div>
    <div class="findWrap">${icon('search')}<input id="findChat" placeholder="Search chats and messages" aria-label="Search conversations" autocomplete="off"><button type="button" id="findClear" class="findClear" aria-label="Clear search" hidden>${icon('close')}</button></div>
    <div id="drawerChats" class="dChats">${drawerChats()}</div>
    ${tiles}
    <div class="dFoot">
      <div class="themeRow" role="group" aria-label="Theme">${['Light', 'Dark', 'System'].map((t, j) => B('theme:' + t, t, ['sun', 'moon', 'system'][j], p.theme === t ? 'current' : '')).join('')}</div>
      <small>0vo · v${App.VERSION || '1.5.0'}</small>
    </div>
  </div></div>`;
  clearTimeout(closeTimer); closeTimer = 0;
  if (dlg.open && dlg.classList.contains('closing')) finishClose(false);
  if (!dlg.open) sheetBefore = document.activeElement;
  resetDlg();
  dlg.classList.remove('sheetDlg', 'overlayDlg', 'callDlg');
  dlg.innerHTML = html;
  dlg.onclick = e => { if (e.target === dlg) closeSheet(); };
  dlg.oncancel = e => { e.preventDefault(); closeSheet(); };
  if (!dlg.open) dlg.showModal();
  App.sheetOpen = true;
  syncBuddies(dlg);
  const fc = dlg.querySelector('#findChat'), clr = dlg.querySelector('#findClear'), list = dlg.querySelector('#drawerChats');
  const filter = () => { list.innerHTML = drawerChats(fc.value); clr.hidden = !fc.value; };
  fc.oninput = filter;
  clr.onclick = () => { fc.value = ''; filter(); fc.focus({ preventScroll: true }); };
}
App.openDrawer = openDrawer;

App.actions.theme = ([k]) => { prefs.theme = k; save(); paint(); $$('.themeRow button').forEach(el => el.classList.toggle('current', el.dataset.do === 'theme:' + k)); toast(k + ' theme'); };
window.addEventListener('beforeunload', () => { try { localStorage.setItem(STORE, JSON.stringify({ ...db, prefs })); } catch {} });

/* ---------- helpers ---------- */
const fmtDate = ts => ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const fmtTime = ts => ts ? new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
const fmtRelative = ts => {
  if (!ts) return '';
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + 'm ago'; if (d < 86400) return Math.floor(d / 3600) + 'h ago';
  return fmtDate(ts);
};
function copyText(text) {
  const done = () => toast('Copied');
  if (window.OvoNative?.copy) { try { window.OvoNative.copy(String(text)); done(); return; } catch {} }
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(String(text)).then(done, () => fallbackCopy(text, done));
  else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea'); ta.value = String(text); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch { toast('Copy failed'); }
  ta.remove();
}
function shareText(text, title = '0vo') {
  if (window.OvoNative?.share) { try { window.OvoNative.share(String(text), title); return; } catch {} }
  if (navigator.share) navigator.share({ title, text: String(text) }).catch(() => {});
  else copyText(text);
}
function head(title, backTo, actions = '') {
  return `<div class="bar"><div class="row" style="gap:6px;min-width:0">${backTo ? I('go:' + backTo, 'back', 'Back') : ''}<h1>${esc(title)}</h1></div><div class="headActions">${actions}</div></div>`;
}
App.head = head;
Object.assign(App, { fmtDate, fmtTime, fmtRelative, copyText, shareText, emptyPage: (title, sub, btn) => `<div class="empty"><h3>${esc(title)}</h3><p>${esc(sub)}</p>${btn || ''}</div>` });
})();
