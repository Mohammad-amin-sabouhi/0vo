// Chat: conversations, streaming responses, agent tools and attachments.
(() => {
'use strict';
const { $, $$, main, dlg, input, buddy, esc, uid, icon, B, I, opt, prefs, toast, openSheet, closeSheet, confirmSheet, render, go, paint, save, logActivity, fmtDate, fmtTime, copyText, shareText, emptyPage } = App;
const { streamChat, TOOL_DEFS, runTool } = window.Ovo;
const MD = window.MD;
let pending = [];
const TOOL_LABEL = { web_search: 'Web search', web_fetch: 'Read page', calculator: 'Calculate', current_time: 'Current time', save_memory: 'Save memory', create_automation: 'Create automation', cancel_automation: 'Cancel automation', list_automations: 'List automations', add_task: 'Add task', complete_task: 'Complete task', list_tasks: 'List tasks', save_goal: 'Create goal' };
App.toolLabels = TOOL_LABEL;
App.toolLabel = name => (App.toolLabels?.[name] || TOOL_LABEL[name] || name);

const FAST_MODEL = /(mini|flash|haiku|instant|small|lite|nano|fast|turbo|\b[1-8]b\b)/i;
const HEAVY_MODEL = /(opus|\bpro\b|large|70b|72b|405b|reason|thinking|\bo1\b|\bo3\b|max|ultra|235b|671b)/i;
function readyProviders() {
  return App.db.providers.filter(p => Array.isArray(p.models) && p.models.length && (p.auth === 'none' || p.apiKey));
}
function modelScore(p, m) {
  const t = p.timings?.[m];
  const measured = !!(t && t.ttft > 0);
  let score;
  if (measured) score = t.ttft;
  else if (p.lastTest?.ok && p.lastTest.ms > 0) score = p.lastTest.ms + 650;
  else score = 2000;
  if (FAST_MODEL.test(m)) score -= measured ? 15 : 350;
  if (HEAVY_MODEL.test(m)) score += measured ? 25 : 500;
  if (/sonnet/i.test(m)) score += measured ? 8 : 100;
  return Math.max(10, Math.round(score));
}
function autoModelSelection() {
  let best = null, bestScore = Infinity;
  for (const p of App.db.providers) {
    if (!Array.isArray(p.models) || !p.models.length || (p.auth !== 'none' && !p.apiKey)) continue;
    for (const m of p.models) {
      const s = modelScore(p, m);
      if (s < bestScore) { bestScore = s; best = { provider: p, model: m, auto: true, score: s }; }
    }
  }
  return best;
}
function manualModelSelection() {
  let p = App.db.providers.find(x => x.id === prefs.defaultProviderId && Array.isArray(x.models) && x.models.length);
  if (!p) p = readyProviders()[0] || null;
  if (!p) return null;
  const m = p.models.includes(prefs.defaultModelId) ? prefs.defaultModelId : (p.models.includes(p.defaultModel) ? p.defaultModel : p.models[0]);
  return m ? { provider: p, model: m, auto: false } : null;
}
function modelSelection() {
  if (prefs.modelMode !== 'manual') {
    const auto = autoModelSelection();
    if (auto) return auto;
  }
  return manualModelSelection();
}
App.modelSelection = modelSelection;
App.autoModelSelection = autoModelSelection;
App.modelScore = modelScore;
/* Model rotation: a ranked list of ready models. If the first one fails or
   stalls, generation retries on the next one, so the user always gets a reply. */
function modelRotation() {
  const seen = new Set(), out = [];
  // In manual mode the user's chosen model goes first, but the other ready
  // providers still back it up, so a dead endpoint never blocks an answer.
  const manual = manualModelSelection();
  if (manual && prefs.modelMode === 'manual') {
    seen.add(manual.provider.id + '|' + manual.model);
    out.push({ provider: manual.provider, model: manual.model, auto: false, score: modelScore(manual.provider, manual.model), benched: false, manual: true });
  }
  for (const p of App.db.providers) {
    if (!Array.isArray(p.models) || !p.models.length || (p.auth !== 'none' && !p.apiKey)) continue;
    for (const m of p.models.slice().sort((a, b) => modelScore(p, a) - modelScore(p, b))) {
      const key = p.id + '|' + m;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ provider: p, model: m, auto: true, score: modelScore(p, m), benched: modelBenched(p, m) });
    }
  }
  // The manual pick keeps the top spot; the rest are ranked by speed with
  // recently failed models benched to the end.
  out.sort((a, b) => (a.manual ? -1 : 0) - (b.manual ? -1 : 0) || (a.benched ? 1 : 0) - (b.benched ? 1 : 0) || (a.score ?? 2000) - (b.score ?? 2000));
  return out;
}
App.modelRotation = modelRotation;
const MODEL_COOLDOWN = 90e3; // seconds a model is benched after a hard failure
function modelBenched(p, m) {
  const t = p.failures?.[m];
  return !!(t && Date.now() - t < MODEL_COOLDOWN);
}
function noteModelFailure(p, m) {
  p.failures = p.failures || {}; p.failures[m] = Date.now();
  try { App.save?.(); } catch {}
}
function clearModelFailure(p, m) { if (p.failures) { delete p.failures[m]; try { App.save?.(); } catch {} } }

function currentChat() {
  let c = App.db.chats.find(x => x.id === App.db.currentChatId);
  if (!c) {
    c = App.db.chats.find(x => x && !x.archived);
    if (!c) { c = { id: uid(), name: 'New chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }; App.db.chats.unshift(c); }
    App.db.currentChatId = c.id;
  }
  return c;
}
App.currentChat = currentChat;

/* ---------- attachments ---------- */
const TEXT_EXT = /\.(txt|md|markdown|json|csv|tsv|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|java|kt|swift|c|h|cpp|cs|go|rs|rb|php|sh|bash|yml|yaml|toml|ini|conf|sql|log|srt|vtt)$/i;
function imageToDataUrl(file, max = 1280) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 512, h = img.naturalHeight || 512;
      const s = Math.min(1, max / Math.max(w, h)); w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); resolve(cv.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
    img.src = url;
  });
}
async function addPending(file) {
  if (pending.length >= 6) return;
  const name = file.name || 'file', type = file.type || '';
  if (type.startsWith('image/')) {
    if (pending.filter(p => p.kind === 'image').length >= 4) return;
    const dataUrl = await imageToDataUrl(file);
    if (dataUrl) pending.push({ name, mime: 'image/jpeg', size: file.size || 0, dataUrl, kind: 'image' });
    return;
  }
  if (type.startsWith('text/') || TEXT_EXT.test(name) || (file.size < 250000 && !type)) {
    if ((file.size || 0) > 1500000) { pending.push({ name, mime: type || 'application/octet-stream', size: file.size, kind: 'binary' }); return; }
    try { const text = (await file.text()).slice(0, 24000); pending.push({ name, mime: type || 'text/plain', size: file.size || 0, text, kind: 'text' }); }
    catch { pending.push({ name, mime: type, size: file.size || 0, kind: 'binary' }); }
    return;
  }
  pending.push({ name, mime: type || 'application/octet-stream', size: file.size || 0, kind: 'binary' });
}
$('#pick').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (App.onPickFiles) { const fn = App.onPickFiles; App.onPickFiles = null; await fn(files); return; }
  for (const f of files) await addPending(f);
  updateComposer();
});
App.chat = App.chat || {};
App.chat.attachMenu = () => {
  if (App.active) return;
  openSheet('Add to message',
    B('pickLocal', 'Photo or file', 'file', 'full') + B('pickLibrary', 'From Library', 'Library', 'full') +
    `<p class="hint">Images are sent to vision models when supported. Text files are included with your message (up to 24,000 characters each).</p>`);
};
App.actions.pickLocal = () => { closeSheet(); const pk = $('#pick'); pk.removeAttribute('accept'); pk.click(); };
App.actions.pickLibrary = () => {
  const lib = App.db.library.filter(x => x.content && x.content.length);
  if (!lib.length) return toast('No text items in your Library');
  openSheet('Attach from Library', lib.map(x => B('libpick:' + x.id, x.name, 'file', 'full')).join(''));
};
App.actions.libpick = ([id]) => {
  const x = App.db.library.find(i => i.id === id); if (!x) return;
  if (pending.length < 6) pending.push({ name: x.name, mime: 'text/plain', size: (x.content || '').length, text: (x.content || '').slice(0, 24000), kind: 'text' });
  closeSheet(); updateComposer();
};

function renderChips() {
  const el = $('#chips');
  el.innerHTML = pending.map((f, i) => `<div class="row">${f.kind === 'image' ? `<img class="thumb" alt="" src="${f.dataUrl}">` : f.kind === 'text' ? icon('file') : icon('file')}<span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px">${esc(f.name.slice(0, 26))}</span>${I('chatUnattach:' + i, 'close', 'Remove')}</div>`).join('');
}
App.actions.chatUnattach = ([i]) => { pending.splice(+i, 1); updateComposer(); };

/* ---------- composer ---------- */
function updateComposer() {
  const btn = $('#send'); if (!btn) return;
  const busy = !!App.active, dict = !!App.dictating, has = input.value.trim() || pending.length;
  const mode = (busy || dict) ? 'stop' : has ? 'send' : 'mic';
  btn.dataset.do = mode; btn.className = 'icon ' + ((busy || dict) ? '' : 'primary');
  btn.innerHTML = icon(mode);
  btn.setAttribute('aria-label', dict ? 'Stop dictation' : busy ? 'Stop generation' : mode === 'send' ? 'Send' : 'Voice input');
  input.disabled = busy || dict; $('#attachBtn').disabled = busy;
  const bar = $('#dictation'); if (bar) bar.hidden = !dict;
  renderChips(); resizeInput();
}
App.chat.updateComposer = updateComposer;
function resizeInput() {
  input.style.height = 'auto';
  input.style.height = Math.min(Math.floor(window.innerHeight * 0.26), 144, Math.max(36, input.scrollHeight)) + 'px';
  // Growing the message box shrinks the thread; keep the latest message in view.
  if (stick && App.page === 'Chat' && prefs.autoScroll) requestAnimationFrame(() => scrollBottom(true));
}
input.addEventListener('input', () => { updateComposer(); });
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && prefs.enterToSend && window.innerWidth > 600) { e.preventDefault(); App.chat.sendButton(); }
});
function setTyping(on) {
  if (document.body.classList.contains('typing') === on) return;
  document.body.classList.toggle('typing', on);
  requestAnimationFrame(() => { if (prefs.autoScroll && stick) scrollBottom(true); });
}
// The Android shell shrinks the WebView for the keyboard and reports it here.
window.__ime = function (open) { setTyping(!!open); };
input.addEventListener('focus', () => setTimeout(() => { if (!window.OvoNative) setTyping(window.innerHeight - (window.visualViewport?.height || window.innerHeight) > 120); }, 150));
input.addEventListener('blur', () => setTimeout(() => { if (!window.OvoNative) setTyping(false); }, 80));
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
  if (window.OvoNative) return;
  if (document.activeElement?.matches?.('#input') || dlg.open) setTyping(window.innerHeight - window.visualViewport.height > 120);
});

App.chat.sendButton = () => {
  if (App.dictating) { stopDictation(); return; }
  if (App.active) { stopGeneration(); return; }
  const txt = input.value.trim();
  if (!txt && !pending.length) { startDictation(); return; }
  const att = pending.slice(); pending = []; input.value = ''; updateComposer();
  send(txt, att);
};
App.chat.attachMenu = App.chat.attachMenu;

/* ---------- choosing a chat model (used from Settings) ---------- */
function pickModel() {
  const providers = App.db.providers.filter(p => Array.isArray(p.models) && p.models.length);
  if (!providers.length) {
    openSheet('Choose chat model', `<div class="empty" style="margin:20px auto 8px">${icon('key')}<h3>No models yet</h3><p>Add a model provider and at least one model to start chatting.</p></div>`,
      { foot: `<button class="primary grow" type="button" data-do="providersNew">Add model provider</button>` });
    return;
  }
  const sel = modelSelection();
  const body = `<input type="search" id="findModel" placeholder="Search models or providers" aria-label="Search models" autocomplete="off">
    <p class="hint" style="margin-top:8px">Choosing a model switches Chat to Manual mode. Auto mode picks the fastest connected model for you.</p>
    <div id="chatModels" style="margin-top:10px">${modelGroups('', sel)}</div>`;
  openSheet('Choose chat model', body, {
    foot: `${B('goProviders', 'Manage model providers', 'key', 'soft grow')}`,
    after(el) {
      const find = el.querySelector('#findModel'), list = el.querySelector('#chatModels');
      find.oninput = () => { list.innerHTML = modelGroups(find.value, sel); };
      setTimeout(() => find.focus(), 60);
    },
  });
}
App.openModelPicker = pickModel;
App.actions.providersNew = () => { closeSheet(); go('providers'); setTimeout(() => App.providerSheet?.(), 220); };
App.actions.goProviders = () => { closeSheet(); go('providers'); };
function modelGroups(q, sel) {
  const query = (q || '').trim().toLowerCase(); let out = '';
  for (const p of App.db.providers) {
    const models = (p.models || []).filter(m => !query || (m + ' ' + p.name).toLowerCase().includes(query));
    if (!models.length) continue;
    out += `<div class="providerGroup">${esc(p.name)}${p.id === sel?.provider.id ? ' · current' : ''}</div>` +
      models.map(m => `<button type="button" class="modelChoice ${p.id === sel?.provider.id && m === sel.model ? 'active' : ''}" data-do="usemodel:${encodeURIComponent(p.id + '|' + m)}"><span class="mark brandMark">${esc(monogram(p.name))}</span><span class="grow" style="min-width:0;overflow-wrap:anywhere">${esc(m)}<small>${esc(p.name)} · ${esc(window.Ovo.AUTH_LABELS[p.auth] || 'connected')}</small></span>${p.id === sel?.provider.id && m === sel.model ? icon('check') : ''}</button>`).join('');
  }
  return out || '<p class="mut" style="padding:10px 4px">No models match.</p>';
}
App.modelGroups = modelGroups;
function monogram(name) {
  return ({ '0vo Free': '0F', OpenAI: 'OA', Anthropic: 'AN', 'Google Gemini': 'G', OpenRouter: 'OR', DeepSeek: 'DS', Groq: 'GQ', Mistral: 'MI', xAI: 'X', 'Together AI': 'T', Perplexity: 'P', 'Ollama (local)': 'OL', 'LM Studio (local)': 'LM' })[name] || String(name || 'AI').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'AI';
}
App.monogram = monogram;
App.actions.usemodel = ([enc]) => {
  const [pid, ...rest] = decodeURIComponent(enc || '').split('|'); const mid = rest.join('|');
  const p = App.db.providers.find(x => x.id === pid); if (!p || !p.models.includes(mid)) return toast('Model unavailable');
  prefs.defaultProviderId = pid; prefs.defaultModelId = mid; prefs.modelMode = 'manual'; save(); closeSheet(); updateComposer();
  if (App.page === 'settings' || App.page === 'providers' || App.page === 'Chat') render();
  toast('Manual model · ' + mid);
};

/* ---------- thread rendering ---------- */
function fullText(m) { return m.content || ''; }
function thinkingHTML(m, streaming) {
  if (!prefs.showReasoning) return '';
  const steps = m.steps || [];
  if (!steps.length && !m.reasoning) return '';
  const phase = m.streamPhase;
  const streamingNow = streaming && !!m.streaming;
  const cur = steps.find(s => s.status === 'running');
  const label = streamingNow
    ? (phase === 'writing' ? 'Writing answer' : (cur?.label || 'Thinking…'))
    : (steps.some(s => s.tool) ? `Agent activity · ${steps.length} step${steps.length > 1 ? 's' : ''}` : (m.reasoning && !steps.some(s => s.label) ? 'Reasoning' : 'Thought process'));
  const sub = streamingNow ? (phase === 'writing' ? 'Streaming the reply' : 'Working on it') : '';
  const lead = streamingNow
    ? '<agent-buddy class="liveBuddy" data-follow></agent-buddy>'
    : `<span class="thinkIcon">${icon('check', true)}</span>`;
  const stepHTML = steps.map(s => `<div class="step ${s.status === 'done' ? 'good' : s.status === 'error' ? 'err' : ''}"><span class="stepDot">${s.status === 'running' ? '<span class="spinner"></span>' : icon(s.status === 'error' ? 'close' : 'check')}</span><span><b>${esc(s.label)}</b>${s.ms != null ? ` <small>· ${s.ms} ms</small>` : ''}${s.detail ? `<br><small class="mut">${esc(String(s.detail).slice(0, 220))}</small>` : ''}</span></div>`).join('');
  const reason = m.reasoning ? `<div class="reason"><div class="reasonHead">${icon('Memories')}<span>Reasoning</span></div><div class="reasoningText">${esc(m.reasoning)}</div></div>` : '';
  return `<details class="thinking ${streamingNow ? 'isLive' : ''}" ${streamingNow || m.openThinking ? 'open' : ''}><summary>${lead}<span class="thinkText"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('down')}</summary><div class="thinkSteps">${stepHTML}${reason}</div></details>`;
}
function skeletonHTML() { return '<div class="answerSkeleton" aria-hidden="true"><i></i><i></i><i></i></div>'; }
function proseHTML(m) {
  const streaming = !!m.streaming, text = m.content || '';
  if (!text && streaming && m.streamPhase !== 'writing') return skeletonHTML();
  return MD.render(text) + (streaming && m.streamPhase === 'writing' && text ? '<span class="streamCursor"></span>' : '');
}
function messageHTML(m, i) {
  if (m.role === 'user') {
    const imgs = (m.images || []).map(src => `<img class="att" alt="Attached image" src="${esc(src)}">`).join('');
    const files = (m.files || []).map(f => `<span class="fileTag">${icon('file')}${esc(f.name)}</span>`).join('');
    return `<div class="meWrap"><div class="me" dir="auto">${esc(m.content || '')}${files ? `<div>${files}</div>` : ''}${imgs}</div><div class="meActions">${I('copyuser:' + i, 'copy', 'Copy message')}${I('editmsg:' + i, 'edit', 'Edit and resend')}</div></div>`;
  }
  const streaming = !!m.streaming;
  const actions = streaming ? '' : `<div class="actions">${m.error ? `<button type="button" class="retryBtn" data-do="regen:${i}">${icon('retry')}Try again</button>` : ''}${I('copy:' + i, 'copy', 'Copy response')}${I('regen:' + i, 'retry', 'Regenerate')}${I('share:' + i, 'share', 'Share response')}${I('savemsg:' + i, 'save', 'Save to Library', m.savedId ? 'filled active' : '')}</div>`;
  const meta = (!streaming && (m.model || m.stopped)) ? `<div class="meta">${m.model ? `<span>${esc(m.provider || '')}${m.provider ? ' · ' : ''}${esc(m.model)}</span>` : ''}${m.stopped ? '<span>· stopped</span>' : ''}${m.ts ? `<span>· ${fmtTime(m.ts)}</span>` : ''}</div>` : '';
  const think = thinkingHTML(m, streaming);
  return `<div class="answer ${m.error ? 'error' : ''}" data-msg="${i}"><div data-slot="thinking">${think}</div><div class="prose" data-slot="prose">${proseHTML(m)}</div>${meta}${actions}</div>`;
}
function welcomeHTML(sel) {
  if (!sel) {
    return `<div class="welcome"><div class="hero"><agent-buddy></agent-buddy></div><h2>Welcome to ${esc(prefs.name || '0vo')}</h2><p>Connect a model provider and API key to start a real conversation.</p><div class="welcomeCard"><div class="wcRow"><span class="wcNum">1</span><span><b>Add a provider</b><small>OpenAI, Anthropic, Gemini, OpenRouter and more.</small></span></div><div class="wcRow"><span class="wcNum">2</span><span><b>Paste your API key</b><small>Test the connection and fetch real models.</small></span></div><div class="wcRow"><span class="wcNum">3</span><span><b>Start chatting</b><small>Images, files, web search and voice.</small></span></div></div><button class="primary heroBtn" type="button" data-do="go:providers">${icon('key')}Set up Model Providers</button></div>`;
  }
  const suggestions = [
    { ic: 'web', t: "Search today's technology news" },
    { ic: 'Memories', t: 'Explain how you can help me with my work' },
    { ic: 'Upcoming', t: 'Help me plan my week' },
  ];
  return `<div class="welcome"><div class="hero"><agent-buddy></agent-buddy></div><h2>What's on your mind?</h2><p class="connPill"><span class="signal good"></span>${esc(sel.provider.name)} · ${esc(sel.model)}${prefs.agentTools && sel.provider.kind !== 'gemini' ? ' · Tools on' : ''}</p><div class="suggestions">${suggestions.map(s => `<button type="button" data-do="chatSuggest:${encodeURIComponent(s.t)}"><span class="sIcon">${icon(s.ic)}</span><span class="sText">${esc(s.t)}</span>${icon('next')}</button>`).join('')}</div></div>`;
}
let stick = true, scrollRaf = 0, scrollIdle = 0, bodyScrolling = false;
function nearBottom() { return main.scrollHeight - main.scrollTop - main.clientHeight < 110; }
function scrollBottom(force) {
  if (!force && !(prefs.autoScroll && stick)) return;
  main.scrollTop = main.scrollHeight;
}
App.scrollBottom = scrollBottom;
main.addEventListener('scroll', () => {
  if (!scrollRaf) scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    const near = nearBottom();
    if (App.page === 'Chat') stick = near;
    document.body.classList.toggle('scrolled', main.scrollTop > 16);
    const away = App.page === 'Chat' && !near && (main.scrollHeight - main.scrollTop - main.clientHeight > 170);
    document.body.classList.toggle('showJump', away);
  });
  if (!bodyScrolling) { bodyScrolling = true; document.body.classList.add('scrolling'); }
  clearTimeout(scrollIdle); scrollIdle = setTimeout(() => { bodyScrolling = false; document.body.classList.remove('scrolling'); }, 160);
}, { passive: true });
App.actions.chatBottom = () => { stick = true; document.body.classList.remove('showJump'); main.scrollTo({ top: main.scrollHeight, behavior: 'smooth' }); };

function projectForChat(c) {
  return App.db.projects.find(p => p.id === c.projectId) || App.db.projects.find(p => p.chatId === c.id) || null;
}
function renderThread() {
  const c = currentChat();
  const sel = modelSelection();
  const proj = projectForChat(c);
  const stamp = c.messages.length ? `${fmtDate(c.createdAt || Date.now())}${prefs.timestamps ? ' · ' + fmtTime(c.updatedAt || Date.now()) : ''}` : '';
  const projTag = proj ? `<button type="button" class="threadProject" data-do="proj:edit:${esc(proj.id)}">${icon('Projects')}<span>${esc(proj.name)}</span>${icon('next')}</button>` : '';
  main.innerHTML = `<div id="thread" data-chat="${esc(c.id)}">${projTag}${stamp ? `<time>${esc(stamp)}</time>` : ''}${c.messages.length ? c.messages.map((m, i) => messageHTML(m, i)).join('') : welcomeHTML(sel)}<div id="running"></div></div>`;
  main.scrollTop = 0;
  paint(); updateComposer();
  stick = true;
  document.body.classList.remove('showJump');
  if (App.active && App.active.chatId === c.id) drawActive();
  scrollBottom(true);
}
App.chat.renderThread = renderThread;

/* ---------- generation ---------- */
function buildApiMessages(c, beforeIndex) {
  const out = [];
  for (const m of c.messages.slice(0, beforeIndex)) {
    if (m.role === 'user') {
      let content = m.content || '';
      for (const f of m.files || []) if (f.text) content += `\n\n[Attached file: ${f.name}]\n${f.text}`;
      if (m.images?.length) out.push({ role: 'user', content, images: m.images.map(d => ({ dataUrl: d })) });
      else if (content.trim()) out.push({ role: 'user', content });
    } else if (m.role === 'assistant' && m.content && !m.error) out.push({ role: 'assistant', content: m.content });
  }
  return out;
}
/* Smart detail: decide how much explanation the request needs.
   This only tunes answer length. It never blocks a reply: every request gets a
   full answer, short or long, and the model must always respond. */
const DEEP_RE = /(چرا|چگونه|چطور|چطوری|توضیح|توضيح|مقایسه|تحلیل|مراحل|آموزش|کد|برنامه|خطا|باگ|رفع|راهنما|چیه|فرق|why|how|explain|compare|difference|analy[sz]e|step[ -]by[ -]step|guide|tutorial|walk ?through|code|debug|error|fix|write a|design|plan|architecture|strategy|pros and cons|مزایا|معایب)/i;
function detailNote(text) {
  const t = String(text || '').trim();
  if (!t) return 'Always answer the user. Never reply with an empty message or a question about what to do; if the request is unclear, give your best answer and one short clarifying question at the end.';
  const words = t.split(/\s+/).filter(Boolean).length;
  const deep = t.length > 220 || words > 45 || DEEP_RE.test(t) || /\n/.test(t) || ((t.match(/[?؟]/g) || []).length >= 2) || /^\s*(\d+[.)]|[-*•])\s/m.test(t);
  const short = !deep && t.length <= 70 && words <= 10;
  if (short) return 'Answer style: the request is simple. Reply very briefly: 1 to 2 short sentences, or one compact list. No intro, no filler, no restating the question. Always give a real answer.';
  if (deep) return 'Answer style: the request needs depth. Start with the direct answer in one or two sentences, then give the details: short headings, numbered steps, a table or a short code block where useful, and a practical conclusion or next step. Be specific with names, numbers, dates and sources when known. Keep every line useful.';
  return 'Answer style: reply at a medium length. Give the direct answer first, then only the key details or one short example. Skip filler and long intros. Always give a real answer.';
}
App.detailNote = detailNote;
function systemPrompt(c, detail = '') {
  const mems = prefs.useMemories === false ? [] : App.db.memories.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const mem = mems.map(m => `- ${m.name}${m.desc ? ': ' + m.desc : ''}`).join('\n');
  const proj = projectForChat(c);
  const projFiles = proj ? (proj.files || []).map(fid => App.db.library.find(l => l.id === fid)).filter(Boolean) : [];
  const fileText = projFiles.map(l => `### ${l.name}\n${String(l.content || '').slice(0, 8000)}`).join('\n\n');
  const now = new Date();
  const timeStr = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + ', ' + now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) + ' (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ')';
  const autos = (App.db.automations || []).filter(a => a.enabled);
  const autoList = autos.map(a => `- ${a.name} [${a.trigger}${a.time ? ' at ' + a.time : ''}]${a.prompt ? ': ' + String(a.prompt).replace(/\s+/g, ' ').slice(0, 140) : ''}`).join('\n');
  const openTasks = (App.db.tasks || []).filter(t => !t.done);
  const taskList = openTasks.map(t => `- ${t.name}${t.due ? ' (due ' + t.due + ')' : ''}${t.repeat && t.repeat !== 'none' ? ' [repeats ' + t.repeat + ']' : ''}`).join('\n');
  const goals = (App.db.goals || []).filter(g => !g.done);
  const goalList = goals.map(g => `- ${g.name}${g.due ? ' (due ' + g.due + ')' : ''}${g.priority ? ' · ' + g.priority : ''}${(g.tasks || []).length ? ' · ' + (g.tasks || []).filter(x => x.done).length + '/' + g.tasks.length + ' steps done' : ''}`).join('\n');
  const toolNames = (window.Ovo.TOOL_DEFS || []).map(t => t.name);
  const conns = (App.db.connections || []).filter(x => x.connected || x.token);
  const connNames = conns.map(x => x.name || x.id);
  return [
    `You are ${prefs.name || '0vo'}, a personal AI agent on the user's Android phone. Now: ${timeStr}.`,
    'Be accurate, clear and practical. Use Markdown when it helps: short headings, lists, tables and fenced code blocks with a language tag. Never invent facts, links, numbers or API results. Reply in the language of the user.',
    prefs.agentTools ? `You have tools: ${toolNames.join(', ')}. Use them whenever the answer depends on current facts (web_search, then web_fetch for key pages), a given link or precise arithmetic. Cite web sources as Markdown links with their domain and date when available.` : '',
    prefs.agentTools ? 'You also manage the user workspace. Act, do not just promise:\n- Recurring or scheduled request ("every day", "each morning", "هر روز", "روزانه", "هر هفته") -> call create_automation with name, prompt and trigger (use Daily with time HH:MM when the user gives an hour).\n- User cancels, stops or pauses such a routine in chat -> call cancel_automation for the matching automation.\n- A durable fact about the user (name, city, work, preferences, people, projects, health, goals) -> call save_memory.\n- A one-time to-do -> call add_task. User says a task is done -> call complete_task.\n- A goal or plan to track -> call save_goal.\nAfter a tool runs, confirm briefly what you saved, scheduled or cancelled.' : '',
    mem ? `Memories about the user (use them naturally, do not list them back):\n${mem}` : '',
    (prefs.agentTools && autoList) ? `Active automations:\n${autoList}` : '',
    (prefs.agentTools && taskList) ? `Open tasks:\n${taskList}` : '',
    (prefs.agentTools && goalList) ? `Active goals:\n${goalList}` : '',
    (prefs.agentTools && connNames.length) ? `Connected app integrations: ${connNames.join(', ')}. Their tools are available; use them for the user's real email, tasks, sheets, calendar and drive.` : '',
    proj ? `Project (${proj.name})${proj.instructions ? ` instructions:\n${proj.instructions}` : ''}${fileText ? `\n\nProject files:\n${fileText.slice(0, 24000)}` : ''}` : '',
    detail,
    prefs.systemPrompt ? prefs.systemPrompt : '',
  ].filter(Boolean).join('\n\n');
}
App.systemPrompt = systemPrompt;
function parseMemoryItems(text) {
  const s = String(text || '');
  const candidates = [];
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a >= 0 && b > a) candidates.push(s.slice(a, b + 1));
  const c = s.indexOf('{'), d = s.lastIndexOf('}');
  if (c >= 0 && d > c) candidates.push(s.slice(c, d + 1));
  for (const raw of candidates) {
    try {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v;
      if (v && Array.isArray(v.memories)) return v.memories;
      if (v && Array.isArray(v.items)) return v.items;
    } catch (e) { /* try next */ }
  }
  return [];
}
async function autoMemory(c, msg, sel, userText) {
  try {
    if (prefs.autoMemory === false || !sel || !userText || !msg.content || msg.error || msg.stopped) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    let res;
    try {
      res = await streamChat(sel.provider, sel.model, [{ role: 'user', content: 'User message:\n' + String(userText).slice(0, 3000) + '\n\nAssistant reply:\n' + String(msg.content).slice(0, 2500) }], {
        system: 'You extract long-term memory for a personal assistant. Return ONLY a JSON array with 0 to 3 items (no prose, no code fence). Save only durable facts the user stated: identity, location, work, preferences, people, projects, recurring schedules, goals. Never save questions, small talk, the assistant\'s own suggestions or sensitive secrets like passwords, card numbers or API keys. Each item: {"name":"short title, max 6 words","desc":"one clear sentence","category":"Preferences|Facts|Projects"}. If nothing is worth saving, return [].',
        signal: ctl.signal,
      });
    } finally { clearTimeout(timer); }
    const items = parseMemoryItems(res.text).filter(x => x && x.name && x.desc).slice(0, 3);
    if (!items.length) return;
    const list = App.db.memories;
    const norm = s => String(s || '').toLowerCase().replace(/[\s\u200c]+/g, ' ').trim();
    let added = 0;
    for (const it of items) {
      const name = String(it.name).trim().slice(0, 80), desc = String(it.desc).trim().slice(0, 400);
      if (!name || !desc) continue;
      const nd = norm(desc);
      if (list.some(m => norm(m.name) === norm(name) || norm(m.desc) === nd || (nd.length > 12 && (norm(m.desc).includes(nd) || nd.includes(norm(m.desc)))))) continue;
      const rawCat = String(it.category || '').toLowerCase();
      const cat = rawCat === 'projects' || rawCat === 'project' || rawCat === 'work' ? 'Projects' : rawCat === 'preferences' || rawCat === 'preference' ? 'Preferences' : 'Facts';
      list.unshift({ id: uid(), name, desc, category: cat, pinned: false, source: 'ai', createdAt: Date.now(), updatedAt: Date.now() });
      added++;
    }
    if (!added) return;
    if (list.length > 80) list.length = 80;
    save(); logActivity('Memory saved by AI · ' + added + ' item' + (added > 1 ? 's' : ''));
    if (App.page === 'memories') render();
    toast(added > 1 ? added + ' memories saved' : 'Saved to Memories');
  } catch (e) { /* best effort, never disturb the chat */ }
}
App.autoMemory = autoMemory;
function saveSnapshot() { try { localStorage.setItem(App.STORE, JSON.stringify({ ...App.db, prefs })); } catch {} }

async function send(text, att = []) {
  if (App.active) return toast('Stop the current response first');
  const sel = modelSelection();
  if (!sel) {
    const hasModels = App.db.providers.some(p => p.models?.length);
    toast(hasModels ? 'Add an API key for a provider first' : 'Add a model provider first');
    go('providers'); setTimeout(() => App.providerSheet?.(), 220); return;
  }
  if (!text && !att.length) return;
  const c = currentChat();
  const images = att.filter(a => a.kind === 'image' && a.dataUrl).map(a => a.dataUrl);
  const files = att.map(a => ({ name: a.name, mime: a.mime, size: a.size, text: a.kind === 'text' ? a.text : undefined, kind: a.kind }));
  const userMsg = { id: uid(), role: 'user', content: text, images, files, ts: Date.now() };
  c.messages.push(userMsg);
  const userCount = c.messages.filter(m => m.role === 'user').length;
  if (userCount === 1 && (!c.name || /^new chat$/i.test(c.name))) c.name = makeTitle(text || files[0]?.name || 'Chat');
  c.updatedAt = Date.now();
  const assistant = { id: uid(), role: 'assistant', content: '', reasoning: '', steps: [], model: sel.model, provider: sel.provider.name, ts: Date.now(), streaming: true, streamPhase: 'thinking' };
  c.messages.push(assistant);
  App.db.currentChatId = c.id;
  save(); logActivity('Sent message · ' + c.name);
  // Append to the visible thread instead of rebuilding it, so the page never jumps.
  const thread = $('#thread');
  const canAppend = App.page === 'Chat' && thread && thread.dataset.chat === c.id && !(App.active && App.active.chatId !== c.id);
  if (canAppend) {
    thread.querySelector('.welcome')?.remove();
    const html = messageHTML(userMsg, c.messages.length - 2) + messageHTML(assistant, c.messages.length - 1);
    const runner = thread.querySelector('#running');
    if (runner) runner.insertAdjacentHTML('beforebegin', html); else thread.insertAdjacentHTML('beforeend', html);
    paint(); updateComposer(); stick = true; scrollBottom(true);
  } else {
    render();
  }
  runGeneration(c, assistant, sel);
}
App.chat.send = send;
function makeTitle(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > 42 ? s.slice(0, 40).replace(/\s+\S*$/, '') + '…' : (s || 'New chat');
}
function stopGeneration() {
  if (!App.active) return;
  App.active.msg.stopped = true;
  App.active.controller.abort();
}
let raf = 0;
function scheduleDraw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawActive(); }); }
function drawActive() {
  const a = App.active; if (!a) return;
  const el = main.querySelector(`.answer[data-msg="${a.msgIndex}"]`); if (!el) return;
  const m = a.msg;
  const slot = el.querySelector('[data-slot=thinking]');
  if (slot) {
    const html = thinkingHTML(m, !!m.streaming);
    if (slot.dataset.sig !== html) {
      const prev = slot.querySelector('details');
      const wasOpen = prev ? prev.open : false;
      slot.dataset.sig = html;
      slot.innerHTML = html;
      const d = slot.querySelector('details');
      if (d) {
        if (m.streaming) {
          if (m.streamPhase !== 'writing') d.open = true;
          else { d.open = wasOpen && !!m._writingShown; m._writingShown = true; }
        } else d.open = wasOpen || !!m.openThinking;
      }
      App.syncBuddies?.(slot);
    }
  }
  const prose = el.querySelector('[data-slot=prose]');
  if (prose && prose.dataset.sig !== (m.content || '') + '|' + (m.streamPhase || '')) {
    prose.dataset.sig = (m.content || '') + '|' + (m.streamPhase || '');
    prose.innerHTML = proseHTML(m);
  }
  scrollBottom();
}
App.chat.drawActive = drawActive;
function refreshAnswer(c, msg) {
  const idx = c.messages.indexOf(msg);
  if (idx < 0 || App.page !== 'Chat' || App.db.currentChatId !== c.id) return false;
  const el = main.querySelector(`.answer[data-msg="${idx}"]`);
  if (!el) return false;
  const tmp = document.createElement('div');
  tmp.innerHTML = messageHTML(msg, idx);
  const next = tmp.firstElementChild;
  if (!next) return false;
  el.replaceWith(next);
  App.syncBuddies?.(next);
  return true;
}

async function runGeneration(c, msg, sel) {
  const controller = new AbortController();
  const idx = c.messages.indexOf(msg);
  const a = { chatId: c.id, msgIndex: idx, msg, controller, stream: null };
  App.active = a; paint(); updateComposer(); App.setMood?.('think');
  // Rotation: try models in order until one answers. The chosen model goes first;
  // the rest follow by speed, skipping models benched for a recent hard failure.
  const rotation = [{ provider: sel.provider, model: sel.model },
    ...modelRotation().filter(x => !(x.provider === sel.provider && x.model === sel.model))];
  const startedAt = performance.now(); let ttft = 0;
  const apiMsgs = buildApiMessages(c, idx);
  const lastUser = c.messages.slice(0, idx).filter(m => m.role === 'user').slice(-1)[0];
  const sysPrompt = systemPrompt(c, prefs.smartDetail ? detailNote(lastUser?.content) : '');
  const steps = [{ label: 'Thinking with ' + sel.model, status: 'running' }];
  msg.steps = steps; msg.streamPhase = 'thinking';
  drawActive();
  let provider = sel.provider, model = sel.model, usedRotation = 0;
  try {
    for (let attempt = 0; attempt < Math.min(rotation.length, 4); attempt++) {
      provider = rotation[attempt].provider; model = rotation[attempt].model;
      const useTools = !!prefs.agentTools && provider.kind !== 'gemini';
      if (attempt > 0) {
        usedRotation = attempt;
        steps.push({ label: 'Switching to ' + model + ' (' + provider.name + ')', status: 'running' });
        msg.streamPhase = 'thinking'; msg.model = model; msg.provider = provider.name;
        App.setMood?.('think'); scheduleDraw();
      }
      try {
        for (let round = 0; round < 6; round++) {
          let gotText = false;
          msg.streamPhase = 'thinking';
          const result = await streamChat(provider, model, apiMsgs, {
            system: sysPrompt,
            tools: useTools ? TOOL_DEFS : undefined,
            signal: controller.signal,
            onReasoning: t => { msg.reasoning = (msg.reasoning || '') + t; scheduleDraw(); },
            onDelta: t => {
              if (!gotText) { gotText = true; if (!ttft) ttft = Math.round(performance.now() - startedAt); msg.streamPhase = 'writing'; steps.forEach(s => { if (s.status === 'running') s.status = 'done'; }); App.setMood?.('speak'); }
              msg.content = (msg.content || '') + t; scheduleDraw();
            },
          });
          if (result.toolCalls?.length && useTools) {
            steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
            apiMsgs.push({ role: 'assistant', content: result.text || '', toolCalls: result.toolCalls });
            for (const tc of result.toolCalls) {
              const argHint = tc.args?.query || tc.args?.url || tc.args?.name || tc.args?.expression || tc.args?.prompt || '';
              const step = { label: App.toolLabel(tc.name) + (argHint ? ': ' + String(argHint).slice(0, 80) : ''), status: 'running', tool: tc.name };
              steps.push(step); msg.streamPhase = 'thinking'; App.setMood?.('work'); scheduleDraw();
              const t0 = performance.now();
              let output;
              try { output = await runTool(tc.name, tc.args); } catch (e) { output = 'Tool error: ' + e.message; }
              step.ms = Math.round(performance.now() - t0);
              step.status = /^Tool error|^Could not|^Search failed/.test(String(output)) ? 'error' : 'done';
              step.detail = String(output);
              apiMsgs.push({ role: 'tool', toolCallId: tc.id, content: String(output) });
              scheduleDraw();
            }
            steps.push({ label: 'Writing answer', status: 'running' });
            App.setMood?.('think');
            continue;
          }
          break;
        }
        clearModelFailure(provider, model);
        break; // this model answered
      } catch (e) {
        const aborted = controller.signal.aborted || e.message === 'aborted';
        if (aborted) throw e;
        // This model failed: bench it and try the next one in the rotation.
        noteModelFailure(provider, model);
        steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
        steps.push({ label: model + ' failed: ' + String(e.message || 'error').slice(0, 90), status: 'error' });
        scheduleDraw();
        if (attempt === Math.min(rotation.length, 4) - 1) throw e;
      }
    }
    steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
    msg.streamPhase = '';
    msg.content = (msg.content || '').trim();
    if (!msg.content && msg.reasoning) msg.content = '_' + msg.reasoning.trim() + '_';
    if (!msg.content) msg.content = '_Empty response from the model._';
    msg.streaming = false; msg.ts = Date.now(); msg.model = model; msg.provider = provider.name;
    // Remember real time to first token per model; Auto mode uses it to pick the fastest model.
    if (ttft > 0) { provider.timings = provider.timings || {}; provider.timings[model] = { ttft, at: Date.now() }; }
    const hadTool = steps.some(s => s.tool);
    const kept = steps.filter(s => s.tool || s.status !== 'done' || steps.length < 3 || s.status === 'error');
    msg.steps = (hadTool || msg.reasoning || usedRotation) ? kept : [];
    c.updatedAt = Date.now();
  } catch (e) {
    const aborted = controller.signal.aborted || e.message === 'aborted';
    steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
    msg.streaming = false; msg.streamPhase = '';
    if (aborted) {
      msg.stopped = true; msg.content = (msg.content || '').trim() || '_Stopped._';
    } else {
      msg.error = true; msg.content = '**Request failed.** ' + (e.message || 'Unknown error');
      // Keep only tool steps on errors; the error card itself is the summary.
      msg.steps = steps.filter(s => s.tool || s.status === 'error');
    }
    msg.ts = Date.now(); c.updatedAt = Date.now();
  } finally {
    App.active = null;
    if (window.Call?.notify) window.Call.notify(msg);
    save(); saveSnapshot();
    if (App.page === 'Chat' && App.db.currentChatId === c.id) {
      // Update only this answer, not the whole thread: no scroll jump, no replay animations.
      if (!refreshAnswer(c, msg)) render();
      updateComposer();
      if (prefs.autoScroll && stick) scrollBottom(true);
    } else {
      paint(); updateComposer();
    }
    App.setMood?.(msg.error ? 'error' : msg.stopped ? 'wow' : 'happy', msg.error ? 2800 : 1900);
    if (!msg.error && !msg.stopped && prefs.autoMemory !== false) autoMemory(c, msg, sel, lastUser?.content || '');
  }
}
App.chat.runGeneration = runGeneration;

/* ---------- chat actions ---------- */
App.pages.Chat = { render: renderThread };

App.actions.newchat = () => {
  let c = App.db.chats.find(x => !x.archived && !x.messages.length && x.id === App.db.currentChatId);
  if (!c) { c = { id: uid(), name: 'New chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }; App.db.chats.unshift(c); App.db.currentChatId = c.id; save(); }
  closeSheet(); go('Chat'); setTimeout(() => input.focus({ preventScroll: true }), 240);
};
App.actions.chatSuggest = ([enc]) => { go('Chat'); send(decodeURIComponent(enc || ''), []); };
App.actions.chat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  App.db.currentChatId = c.id; save(); closeSheet(); go('Chat');
};
App.actions.chatmenu = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  openSheet(c.name || 'Chat',
    B('renamechat:' + id, 'Rename', 'edit', 'full') + B('pinchat:' + id, c.pinned ? 'Unpin' : 'Pin to top', 'pin', 'full') +
    B('chatproj:' + id, 'Project · ' + (projectForChat(c)?.name || 'None'), 'Projects', 'full') +
    B('dupchat:' + id, 'Duplicate', 'copy', 'full') + B('exportchat:' + id, 'Export as Markdown', 'download', 'full') +
    B('delchat:' + id, 'Delete chat', 'trash', 'full danger'));
};
App.actions.chatproj = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  const cur = projectForChat(c)?.id || '';
  if (!App.db.projects.length) {
    openSheet('Project', `<p class="mut" style="margin-bottom:14px">No projects yet. Create a project to share instructions and files with this chat.</p><div class="row">${B('proj:new', 'New project', 'plus', 'primary grow')}</div>`);
    return;
  }
  openSheet('Project for this chat', `<div class="modelPickList" style="max-height:none">${B('setchatproj:' + id + ':none', 'No project', 'close', 'full')}${App.db.projects.map(p => B('setchatproj:' + id + ':' + p.id, p.name, 'Projects', 'full' + (p.id === cur ? ' active' : ''))).join('')}</div>`);
};
App.actions.setchatproj = ([cid, pid]) => {
  const c = App.db.chats.find(x => x.id === cid); if (!c) return;
  if (!pid || pid === 'none') delete c.projectId; else if (App.db.projects.some(p => p.id === pid)) c.projectId = pid;
  c.updatedAt = Date.now(); save(); closeSheet(); if (App.page === 'Chat') render();
  toast(c.projectId ? 'Moved to ' + (App.db.projects.find(p => p.id === c.projectId)?.name || 'project') : 'Removed from project');
};
App.actions.renamechat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  openSheet('Rename chat', `<form id="rnForm"><label>Name<input id="rnName" maxlength="80" value="${esc(c.name)}" autocomplete="off"></label></form>`,
    { foot: `${B('close', 'Cancel', '', 'soft')}<button class="primary" type="button" id="rnSave">Save</button>`, after(el) { el.querySelector('#rnName').focus(); el.querySelector('#rnSave').onclick = () => { const v = el.querySelector('#rnName').value.trim(); if (!v) return toast('Enter a name'); c.name = v; save(); closeSheet(); render(); }; } });
};
App.actions.pinchat = ([id]) => { const c = App.db.chats.find(x => x.id === id); if (!c) return; c.pinned = !c.pinned; save(); closeSheet(); toast(c.pinned ? 'Pinned' : 'Unpinned'); openDrawerRefresh(); };
App.actions.dupchat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  const copy = JSON.parse(JSON.stringify(c)); copy.id = uid(); copy.name = (c.name || 'Chat') + ' copy'; copy.createdAt = Date.now(); copy.updatedAt = Date.now(); copy.messages.forEach(m => { m.id = uid(); });
  App.db.chats.unshift(copy); App.db.currentChatId = copy.id; save(); closeSheet(); go('Chat'); toast('Chat duplicated');
};
App.actions.exportchat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  const text = `# ${c.name}\n\n` + c.messages.map(m => (m.role === 'user' ? `**You:** ${m.content}` : m.content)).join('\n\n---\n\n');
  closeSheet();
  if (window.OvoNative?.saveFile) { try { window.OvoNative.saveFile((c.name || 'chat').replace(/[^\w\- ]+/g, '').slice(0, 40) + '.md', text); toast('Saved to Downloads'); return; } catch {} }
  shareText(text, c.name);
};
App.actions.delchat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  confirmSheet('Delete chat?', `"${c.name}" and its messages will be removed.`, () => {
    if (App.active?.chatId === id) stopGeneration();
    App.db.chats = App.db.chats.filter(x => x.id !== id);
    if (App.db.currentChatId === id) App.db.currentChatId = App.db.chats.find(x => !x.archived)?.id || '';
    save(); closeSheet(); go('Chat'); toast('Chat deleted');
  }, 'Delete');
};
function openDrawerRefresh() { if (dlg.open && dlg.querySelector('.drawer')) App.openDrawer(); }

App.actions.copy = ([i]) => { const c = currentChat(); const m = c.messages[+i]; if (m) copyText(fullText(m)); };
App.actions.share = ([i]) => { const c = currentChat(); const m = c.messages[+i]; if (m) shareText(fullText(m), c.name); };
App.actions.copyuser = ([i]) => { const c = currentChat(); const m = c.messages[+i]; if (m) copyText(fullText(m)); };
App.actions.editmsg = ([i]) => {
  if (App.active) return toast('Stop the current response first');
  const c = currentChat(); const idx = +i; const m = c.messages[idx];
  if (!m || m.role !== 'user') return;
  openSheet('Edit message', `<textarea id="emText" rows="5" dir="auto" style="width:100%;resize:vertical">${esc(m.content || '')}</textarea><p class="hint" style="margin-top:8px">Messages after this one will be removed and the answer will be written again.</p>`,
    { foot: `${B('close', 'Cancel', '', 'soft')}<button class="primary grow" type="button" id="emSend">Save and resend</button>`, after(el) { const ta = el.querySelector('#emText'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); el.querySelector('#emSend').onclick = () => { const v = ta.value.trim(); if (!v) return toast('Enter a message'); editAndResend(c, idx, v); }; },
    });
};
function editAndResend(c, idx, text) {
  const sel = modelSelection(); if (!sel) { closeSheet(); return toast('Add a model provider first'); }
  if (App.active) { closeSheet(); return toast('Stop the current response first'); }
  const m = c.messages[idx]; if (!m) return;
  m.content = text; m.editedAt = Date.now();
  c.messages.splice(idx + 1);
  const assistant = { id: uid(), role: 'assistant', content: '', reasoning: '', steps: [], model: sel.model, provider: sel.provider.name, ts: Date.now(), streaming: true, streamPhase: 'thinking' };
  c.messages.push(assistant); c.updatedAt = Date.now();
  save(); go('Chat');
  runGeneration(c, assistant, sel);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do=copycode]');
  if (b) { try { copyText(decodeURIComponent(b.dataset.code || '')); } catch {} }
});
App.actions.regen = ([i]) => {
  if (App.active) return toast('Stop the current response first');
  const c = currentChat(); const idx = +i; const old = c.messages[idx]; if (!old || old.role !== 'assistant') return;
  const sel = modelSelection(); if (!sel) return toast('Add a model provider first');
  // Remove the old answer and any old tool messages; keep the user turn.
  c.messages.splice(idx, 1);
  const assistant = { id: uid(), role: 'assistant', content: '', reasoning: '', steps: [], model: sel.model, provider: sel.provider.name, ts: Date.now(), streaming: true, streamPhase: 'thinking' };
  c.messages.splice(idx, 0, assistant);
  c.updatedAt = Date.now(); save(); render();
  runGeneration(c, assistant, sel);
};
App.actions.savemsg = ([i]) => {
  const c = currentChat(); const m = c.messages[+i]; if (!m) return;
  if (m.savedId) {
    App.db.library = App.db.library.filter(x => x.id !== m.savedId); m.savedId = ''; save(); toast('Removed from Library');
  } else {
    const item = { id: uid(), name: makeTitle(m.content).slice(0, 60), kind: 'response', format: 'MD', content: m.content || '', mime: 'text/markdown', collection: 'Saved responses', createdAt: Date.now() };
    App.db.library.unshift(item); m.savedId = item.id; save(); toast('Saved to Library');
  }
  const btn = main.querySelector(`.answer[data-msg="${i}"] [data-do="savemsg:${i}"]`);
  if (btn) { btn.classList.toggle('filled', !!m.savedId); btn.classList.toggle('active', !!m.savedId); }
  else if (App.page === 'Chat') render();
};

/* ---------- dictation: tinyasr when a model is installed, system speech otherwise ---------- */
let dictTimer = 0, dictStartedAt = 0;
function setDictBar(text) { const el = $('#dictText'); if (el) el.textContent = text; }
function setDictTime(sec) { const el = $('#dictTime'); if (el) el.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
function stopDictTimer() { clearInterval(dictTimer); dictTimer = 0; }
function startDictTimer() {
  stopDictTimer(); dictStartedAt = Date.now(); setDictTime(0);
  dictTimer = setInterval(() => {
    if (!App.dictating) return stopDictTimer();
    const sec = Math.floor((Date.now() - dictStartedAt) / 1000);
    setDictTime(sec);
    if (App.dictPhase === 'recording' && sec >= 45) stopDictation();
  }, 250);
}
function endDictation() {
  stopDictTimer();
  App.dictating = false; App.dictPhase = ''; App.dictModel = null;
  if (!App.active && !window.Call?.active) App.setMood?.('idle');
  updateComposer();
}
function appendDictated(text) {
  const t = String(text || '').trim();
  if (!t) return;
  input.value = input.value.trim() ? input.value.replace(/\s+$/, '') + ' ' + t : t;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  toast('Dictated');
}
function startDictation() {
  if (App.dictating || App.active) return;
  const model = window.Asr?.activeModel?.();
  if (model && window.OvoNative?.startPcmRecording) { startAsrDictation(model); return; }
  startSystemDictation();
}
function startAsrDictation(model) {
  App.dictating = true; App.dictPhase = 'starting'; App.dictModel = model;
  App.setMood?.('listen');
  setDictBar('Starting microphone…'); startDictTimer(); updateComposer();
  try { window.OvoNative.startPcmRecording(); }
  catch (e) { endDictation(); toast('Microphone unavailable'); }
}
function startSystemDictation() {
  if (window.OvoNative?.startListening) {
    App.dictating = true; App.dictPhase = 'system'; App.dictModel = null;
    App.setMood?.('listen');
    setDictBar('Listening…'); startDictTimer(); updateComposer();
    try { window.OvoNative.startListening(); }
    catch { endDictation(); toast('Microphone unavailable'); }
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice input is available in the Android app');
  try {
    const rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = e => { const t = e.results?.[0]?.[0]?.transcript || ''; if (t) { appendDictated(t); } endDictation(); };
    rec.onerror = () => { toast('Could not hear you'); endDictation(); };
    rec.onend = () => { if (App.dictating && App.dictPhase === 'system' && !App.dictModel) endDictation(); };
    App.recognition = rec; App.dictating = true; App.dictPhase = 'system'; App.dictModel = null;
    App.setMood?.('listen');
    setDictBar('Listening…'); startDictTimer(); updateComposer(); rec.start();
  } catch { endDictation(); toast('Voice input unavailable'); }
}
function stopDictation() {
  if (!App.dictating) return;
  if (App.dictPhase === 'transcribing' || App.dictPhase === 'finishing') return;
  if (App.dictModel) {
    // tinyasr recording: ask the native recorder to finish and return PCM.
    App.dictPhase = 'finishing'; setDictBar('Finishing…'); updateComposer();
    try { window.OvoNative.stopPcmRecording(); } catch { endDictation(); }
    return;
  }
  try { window.OvoNative?.stopListening?.(); } catch {}
  try { App.recognition?.stop?.(); } catch {}
  if (!window.OvoNative?.stopListening) endDictation();
}
App.chat.stopDictation = stopDictation;

function base64Bytes(b64) {
  const bin = atob(String(b64 || '')); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function pcm16ToFloat32(bytes) {
  const n = bytes.byteLength >> 1, out = new Float32Array(n), dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true) / 32768;
  return out;
}
async function finishAsrDictation(b64) {
  stopDictTimer();
  const model = App.dictModel;
  if (!model) return endDictation();
  App.dictPhase = 'transcribing'; setDictBar('Transcribing…'); updateComposer();
  try {
    const pcm = pcm16ToFloat32(base64Bytes(b64));
    if (pcm.length < 1600) throw new Error('That was too short. Speak a little longer.');
    const text = await window.Asr.transcribe(pcm, model.file, window.Asr.pickLang(model), {
      onLoadProgress: p => { if (App.dictPhase === 'transcribing') setDictBar(p > 0 && p < 1 ? 'Loading speech model… ' + Math.round(p * 100) + '%' : 'Loading speech model…'); },
      onProgress: p => { if (App.dictPhase === 'transcribing') setDictBar('Transcribing… ' + Math.round((p || 0) * 100) + '%'); },
    });
    endDictation();
    if (text) appendDictated(text); else toast('No speech recognized');
    input.focus({ preventScroll: true });
  } catch (e) {
    endDictation();
    toast('Dictation: ' + (e.message || 'could not transcribe'));
  }
}
// Native audio capture callbacks (tinyasr path).
window.__pcmStarted = () => {
  if (!App.dictating || App.dictPhase !== 'starting') { try { window.OvoNative?.stopPcmRecording?.(); } catch {} return; }
  App.dictPhase = 'recording'; dictStartedAt = Date.now(); setDictTime(0); setDictBar('Listening…'); updateComposer();
};
window.__pcmError = msg => {
  if (!App.dictating) return;
  endDictation(); toast('Voice: ' + (msg || 'microphone error'));
};
window.__pcmCancel = () => { if (App.dictating) endDictation(); };
window.__pcmResult = (b64, rate, error) => {
  if (!App.dictating) return;
  if (error) { endDictation(); toast('Voice: ' + error); return; }
  if (!App.dictModel) { endDictation(); return; }
  finishAsrDictation(b64);
};
// System speech recognizer callbacks (used when no tinyasr model is installed, or during a call).
window.__speechResult = (text, isFinal) => {
  if (window.Call?.active) { window.Call.onSpeechResult(text); return; }
  if (App.dictating && App.dictPhase !== 'transcribing' && App.dictPhase !== 'finishing' && isFinal && text) { appendDictated(text); endDictation(); }
};
window.__speechEnd = () => {
  if (window.Call?.active) { window.Call.onSpeechEnd(); return; }
  if (App.dictating && App.dictModel == null) endDictation();
};
window.__speechError = msg => {
  if (window.Call?.active) { window.Call.onSpeechError(msg); return; }
  if (App.dictating && App.dictModel == null) { endDictation(); if (msg) toast('Voice: ' + msg); }
  else if (msg) toast('Voice: ' + msg);
};
window.__ttsDone = () => { if (window.Call?.active) window.Call.onTtsDone(); };
})();
