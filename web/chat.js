// Chat: conversations, streaming responses, agent tools and attachments.
(() => {
'use strict';
const { $, $$, main, dlg, input, buddy, esc, uid, icon, B, I, opt, prefs, toast, openSheet, closeSheet, confirmSheet, render, go, paint, save, logActivity, fmtDate, fmtTime, copyText, shareText, emptyPage } = App;
const { streamChat, TOOL_DEFS, runTool } = window.Ovo;
const MD = window.MD;
let pending = [];
const TOOL_LABEL = { web_search: 'Web search', web_fetch: 'Read page', calculator: 'Calculate', current_time: 'Current time' };

function modelSelection() {
  let p = App.db.providers.find(x => x.id === prefs.defaultProviderId);
  let m = p && Array.isArray(p.models) && p.models.includes(prefs.defaultModelId) ? prefs.defaultModelId : '';
  if (!p || !m) {
    p = App.db.providers.find(x => Array.isArray(x.models) && x.models.length) || null;
    m = p ? (p.models.includes(p.defaultModel) ? p.defaultModel : p.models[0]) : '';
  }
  return p && m ? { provider: p, model: m } : null;
}
App.modelSelection = modelSelection;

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
  const lib = App.db.library.filter(x => x.content && x.content.length);
  openSheet('Add to message',
    B('pickLocal', 'Photo or file', 'file', 'full') + B('pickLibrary', 'From Library', 'Library', 'full') + B('chatPickModel', 'Select model', 'Tools', 'full') +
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
App.actions.chatPickModel = () => { closeSheet(); pickModel(); };

function renderChips() {
  const el = $('#chips');
  el.innerHTML = pending.map((f, i) => `<div class="row">${f.kind === 'image' ? `<img class="thumb" alt="" src="${f.dataUrl}">` : f.kind === 'text' ? icon('file') : icon('file')}<span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px">${esc(f.name.slice(0, 26))}</span>${I('chatUnattach:' + i, 'close', 'Remove')}</div>`).join('');
}
App.actions.chatUnattach = ([i]) => { pending.splice(+i, 1); updateComposer(); };

/* ---------- composer ---------- */
function updateComposer() {
  const chip = $('#chooseChatModel'); if (!chip) return;
  const sel = modelSelection();
  chip.innerHTML = `<span>${esc(sel ? sel.model : 'Model')}</span>${icon('down')}`;
  chip.title = sel ? `${sel.provider.name} / ${sel.model}` : 'Select model';
  chip.disabled = !!App.active;
  const btn = $('#send'), busy = !!App.active, has = input.value.trim() || pending.length;
  const mode = busy ? 'stop' : has ? 'send' : 'mic';
  btn.dataset.do = mode; btn.className = 'icon ' + (busy ? '' : 'primary');
  btn.innerHTML = icon(mode);
  btn.setAttribute('aria-label', mode === 'stop' ? 'Stop generation' : mode === 'send' ? 'Send' : 'Voice input');
  input.disabled = busy; $('#attachBtn').disabled = busy;
  renderChips(); resizeInput();
}
App.chat.updateComposer = updateComposer;
function resizeInput() {
  input.style.height = 'auto';
  input.style.height = Math.min(Math.floor(window.innerHeight * 0.26), 144, Math.max(36, input.scrollHeight)) + 'px';
}
input.addEventListener('input', () => { updateComposer(); });
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && prefs.enterToSend && window.innerWidth > 600) { e.preventDefault(); App.chat.sendButton(); }
});
input.addEventListener('focus', () => setTimeout(() => { document.body.classList.toggle('typing', window.innerHeight - (window.visualViewport?.height || window.innerHeight) > 120); scrollBottom(true); }, 120));
input.addEventListener('blur', () => document.body.classList.remove('typing'));
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
  document.body.classList.toggle('typing', !!document.activeElement?.matches?.('#input') && window.innerHeight - window.visualViewport.height > 120);
});

App.chat.sendButton = () => {
  if (App.active) { stopGeneration(); return; }
  const txt = input.value.trim();
  if (!txt && !pending.length) { startDictation(); return; }
  const att = pending.slice(); pending = []; input.value = ''; updateComposer();
  send(txt, att);
};
App.chat.attachMenu = App.chat.attachMenu;

/* ---------- viewing models in the composer ---------- */
function pickModel() {
  const providers = App.db.providers.filter(p => Array.isArray(p.models) && p.models.length);
  if (!providers.length) {
    openSheet('Chat model', `<div class="empty" style="margin:20px auto 8px">${icon('key')}<h3>No models yet</h3><p>Add a model provider and at least one model to start chatting.</p></div>`,
      { foot: `<button class="primary grow" type="button" data-do="providersNew">Add model provider</button>` });
    return;
  }
  const sel = modelSelection();
  const body = `<input type="search" id="findModel" placeholder="Search models or providers" aria-label="Search models" autofocus autocomplete="off">
    <div id="chatModels" style="margin-top:10px">${modelGroups('', sel)}</div>`;
  openSheet('Chat model', body, {
    foot: `${B('goProviders', 'Manage model providers', 'key', 'soft grow')}`,
    after(el) {
      const find = el.querySelector('#findModel'), list = el.querySelector('#chatModels');
      find.oninput = () => { list.innerHTML = modelGroups(find.value, sel); };
      find.focus();
    },
  });
}
App.chat.pickModel = pickModel;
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
function monogram(name) {
  return ({ OpenAI: 'OA', Anthropic: 'AN', 'Google Gemini': 'G', OpenRouter: 'OR', DeepSeek: 'DS', Groq: 'GQ', Mistral: 'MI', xAI: 'X', 'Together AI': 'T', Perplexity: 'P', 'Ollama (local)': 'OL', 'LM Studio (local)': 'LM' })[name] || String(name || 'AI').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'AI';
}
App.monogram = monogram;
App.actions.usemodel = ([enc]) => {
  const [pid, ...rest] = decodeURIComponent(enc || '').split('|'); const mid = rest.join('|');
  const p = App.db.providers.find(x => x.id === pid); if (!p || !p.models.includes(mid)) return toast('Model unavailable');
  prefs.defaultProviderId = pid; prefs.defaultModelId = mid; save(); closeSheet(); updateComposer();
  if (App.page === 'Chat') render(); else App.render();
  toast('Model · ' + mid);
};

/* ---------- thread rendering ---------- */
function fullText(m) { return m.content || ''; }
function thinkingHTML(m, streaming) {
  const steps = m.steps || [];
  if (!steps.length && !m.reasoning) return '';
  const phase = m.streamPhase;
  const running = streaming && phase !== 'writing';
  const cur = steps.find(s => s.status === 'running');
  const summary = streaming
    ? (phase === 'writing' ? 'Writing answer' : (cur?.label || 'Thinking…'))
    : (steps.some(s => s.tool) ? `Agent activity · ${steps.length} step${steps.length > 1 ? 's' : ''}` : 'Thought process');
  const iconName = streaming ? 'time' : 'check';
  const cls = streaming ? 'live' : 'good';
  const stepHTML = steps.map(s => `<div class="step ${s.status === 'done' ? 'good' : s.status === 'error' ? 'err' : ''}">${icon(s.status === 'running' ? 'time' : s.status === 'error' ? 'close' : 'check')}<span>${esc(s.label)}${s.ms != null ? ` <small>· ${s.ms} ms</small>` : ''}${s.detail ? `<br><small class="mut">${esc(String(s.detail).slice(0, 220))}</small>` : ''}</span></div>`).join('');
  return `<details class="thinking" ${streaming || m.openThinking ? 'open' : ''}><summary class="${cls}">${streaming ? '<span class="spinner"></span>' : icon(iconName, true)}<span>${esc(summary)}</span>${icon('down')}</summary><div class="steps">${stepHTML}${m.reasoning ? `<div class="reasoningText">${esc(m.reasoning)}</div>` : ''}</div></details>`;
}
function messageHTML(m, i) {
  if (m.role === 'user') {
    const imgs = (m.images || []).map(src => `<img class="att" alt="Attached image" src="${esc(src)}">`).join('');
    const files = (m.files || []).map(f => `<span class="fileTag">${icon('file')}${esc(f.name)}</span>`).join('');
    return `<div class="me" dir="auto">${esc(m.content || '')}${files ? `<div>${files}</div>` : ''}${imgs}</div>`;
  }
  const streaming = !!m.streaming;
  const actions = streaming ? '' : `<div class="actions">${I('copy:' + i, 'copy', 'Copy response')}${I('regen:' + i, 'retry', 'Regenerate')}${I('share:' + i, 'share', 'Share response')}${I('savemsg:' + i, m.savedId ? 'save' : 'save', 'Save to Library', m.savedId ? 'filled active' : '')}</div>`;
  const meta = (!streaming && (m.model || m.stopped)) ? `<div class="meta">${m.model ? `<span>${esc(m.provider || '')}${m.provider ? ' · ' : ''}${esc(m.model)}</span>` : ''}${m.stopped ? '<span>· stopped</span>' : ''}${m.ts ? `<span>· ${fmtTime(m.ts)}</span>` : ''}</div>` : '';
  return `<div class="answer ${m.error ? 'error' : ''}" data-msg="${i}"><div data-slot="thinking">${thinkingHTML(m, streaming)}</div><div class="prose" data-slot="prose">${MD.render(m.content || '')}${streaming && m.streamPhase === 'writing' ? '<span class="streamCursor"></span>' : ''}</div>${meta}${actions}</div>`;
}
function welcomeHTML(sel) {
  if (!sel) {
    return `<div class="welcome"><agent-buddy></agent-buddy><h2>Welcome to ${esc(prefs.name || '0vo')}</h2><p>Connect a model provider and API key to start a real conversation.</p><button class="primary" type="button" data-do="go:providers" style="border-radius:24px;padding:10px 20px;display:inline-flex">${icon('key')}Set up Model Providers</button></div>`;
  }
  const suggestions = ['Search the web for today\'s technology news', 'Explain how you can help me with my work', 'Help me plan my week'];
  return `<div class="welcome"><agent-buddy></agent-buddy><h2>What's on your mind?</h2><p>Connected to <b>${esc(sel.provider.name)}</b> · ${esc(sel.model)}${prefs.agentTools && sel.provider.kind !== 'gemini' ? ' · Agent tools on' : ''}</p><div class="suggestions">${suggestions.map(s => `<button type="button" data-do="chatSuggest:${encodeURIComponent(s)}">${esc(s)}</button>`).join('')}</div></div>`;
}
let stick = true;
function scrollBottom(force) {
  if (!force && !(prefs.autoScroll && stick)) return;
  main.scrollTop = main.scrollHeight;
}
main.addEventListener('scroll', () => {
  if (App.active) stick = main.scrollHeight - main.scrollTop - main.clientHeight < 90;
});
App.scrollBottom = scrollBottom;

function renderThread() {
  const c = currentChat();
  const sel = modelSelection();
  const stamp = c.messages.length ? `${fmtDate(c.createdAt || Date.now())}${prefs.timestamps ? ' · ' + fmtTime(c.updatedAt || Date.now()) : ''}` : '';
  main.innerHTML = `<div id="thread">${stamp ? `<time>${esc(stamp)}</time>` : ''}${c.messages.length ? c.messages.map((m, i) => messageHTML(m, i)).join('') : welcomeHTML(sel)}<div id="running"></div></div>`;
  paint(); updateComposer();
  stick = true;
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
function systemPrompt(c) {
  const mem = App.db.memories.map(m => `- ${m.name}${m.desc ? ': ' + m.desc : ''}`).join('\n');
  const proj = App.db.projects.find(p => p.chatId === c.id);
  return [
    `You are ${prefs.name || '0vo'}, a personal AI agent on the user's Android phone. Today is ${new Date().toDateString()}.`,
    'Be accurate, clear and practical. Use Markdown when it helps: short headings, lists, tables and fenced code blocks with a language tag. Never invent facts, links or API results.',
    prefs.agentTools ? 'You have tools: web_search (search the web), web_fetch (read a URL), calculator (exact math), current_time. Use them when the answer depends on current facts, a given link or precise arithmetic. Cite sources as Markdown links when you used web tools.' : '',
    mem ? `Memories about the user:\n${mem}` : '',
    proj?.instructions ? `Project instructions (${proj.name}):\n${proj.instructions}` : '',
    prefs.systemPrompt ? prefs.systemPrompt : '',
  ].filter(Boolean).join('\n\n');
}
function saveSnapshot() { try { localStorage.setItem(App.STORE, JSON.stringify({ ...App.db, prefs })); } catch {} }

async function send(text, att = []) {
  if (App.active) return toast('Stop the current response first');
  const sel = modelSelection();
  if (!sel) { toast('Add a model provider first'); go('providers'); setTimeout(() => App.providerSheet?.(), 220); return; }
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
  render();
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
  const c = App.db.chats.find(x => x.id === a.chatId); if (!c) return;
  const el = main.querySelector(`.answer[data-msg="${a.msgIndex}"]`); if (!el) return;
  const m = a.msg;
  const slot = el.querySelector('[data-slot=thinking]');
  if (slot) {
    const open = slot.querySelector('details')?.open;
    slot.innerHTML = thinkingHTML(m, !!m.streaming);
    if (open && slot.querySelector('details')) slot.querySelector('details').open = true;
  }
  const prose = el.querySelector('[data-slot=prose]');
  if (prose) prose.innerHTML = MD.render(m.content || '') + (m.streaming && m.streamPhase === 'writing' ? '<span class="streamCursor"></span>' : '');
  scrollBottom();
}
App.chat.drawActive = drawActive;

async function runGeneration(c, msg, sel) {
  const controller = new AbortController();
  const idx = c.messages.indexOf(msg);
  const a = { chatId: c.id, msgIndex: idx, msg, controller, stream: null };
  App.active = a; paint(); updateComposer();
  const provider = sel.provider, model = sel.model;
  const useTools = !!prefs.agentTools && provider.kind !== 'gemini';
  const apiMsgs = buildApiMessages(c, idx);
  const steps = [{ label: 'Thinking with ' + model, status: 'running' }];
  msg.steps = steps; msg.streamPhase = 'thinking';
  try {
    for (let round = 0; round < 6; round++) {
      let gotText = false;
      msg.streamPhase = 'thinking';
      const result = await streamChat(provider, model, apiMsgs, {
        system: systemPrompt(c),
        tools: useTools ? TOOL_DEFS : undefined,
        signal: controller.signal,
        onReasoning: t => { msg.reasoning = (msg.reasoning || '') + t; scheduleDraw(); },
        onDelta: t => {
          if (!gotText) { gotText = true; msg.streamPhase = 'writing'; steps.forEach(s => { if (s.status === 'running') s.status = 'done'; }); }
          msg.content = (msg.content || '') + t; scheduleDraw();
        },
      });
      if (result.toolCalls?.length && useTools) {
        steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
        apiMsgs.push({ role: 'assistant', content: result.text || '', toolCalls: result.toolCalls });
        for (const tc of result.toolCalls) {
          const argHint = tc.args?.query || tc.args?.url || tc.args?.expression || '';
          const step = { label: (TOOL_LABEL[tc.name] || tc.name) + (argHint ? ': ' + argHint : ''), status: 'running', tool: tc.name };
          steps.push(step); msg.streamPhase = 'thinking'; scheduleDraw();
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
        continue;
      }
      break;
    }
    steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
    msg.streamPhase = '';
    msg.content = (msg.content || '').trim();
    if (!msg.content && msg.reasoning) msg.content = '_' + msg.reasoning.trim() + '_';
    if (!msg.content) msg.content = '_Empty response from the model._';
    msg.streaming = false; msg.ts = Date.now(); msg.model = model; msg.provider = provider.name;
    msg.steps = steps.filter(s => s.tool || s.status !== 'done' || steps.length < 3);
    c.updatedAt = Date.now();
  } catch (e) {
    const aborted = controller.signal.aborted || e.message === 'aborted';
    steps.forEach(s => { if (s.status === 'running') s.status = 'done'; });
    msg.streaming = false; msg.streamPhase = '';
    if (aborted) {
      msg.stopped = true; msg.content = (msg.content || '').trim() || '_Stopped._';
    } else {
      msg.error = true; msg.content = '**Request failed.** ' + (e.message || 'Unknown error');
    }
    msg.ts = Date.now(); c.updatedAt = Date.now();
  } finally {
    App.active = null;
    if (window.Call?.notify) window.Call.notify(msg);
    save(); saveSnapshot();
    if (App.page === 'Chat' && App.db.currentChatId === c.id) render(); else paint();
    updateComposer();
    buddy.flash?.(msg.error ? 'sad' : msg.stopped ? 'wow' : 'excited');
  }
}
function result_model() { return ''; }
App.chat.runGeneration = runGeneration;

/* ---------- chat actions ---------- */
App.pages.Chat = { render: renderThread };

App.actions.newchat = () => {
  let c = App.db.chats.find(x => !x.archived && !x.messages.length && x.id === App.db.currentChatId);
  if (!c) { c = { id: uid(), name: 'New chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }; App.db.chats.unshift(c); App.db.currentChatId = c.id; save(); }
  closeSheet(); go('Chat'); setTimeout(() => input.focus(), 80);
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
    B('dupchat:' + id, 'Duplicate', 'copy', 'full') + B('exportchat:' + id, 'Export as Markdown', 'download', 'full') +
    B('delchat:' + id, 'Delete chat', 'trash', 'full danger'));
};
App.actions.renamechat = ([id]) => {
  const c = App.db.chats.find(x => x.id === id); if (!c) return;
  openSheet('Rename chat', `<form id="rnForm"><label>Name<input id="rnName" maxlength="80" value="${esc(c.name)}" autocomplete="off"></label></form>`,
    { foot: `${B('close', 'Cancel', '', 'soft')}<button class="primary" type="button" id="rnSave">Save</button>`, after(el) { el.querySelector('#rnName').focus(); el.querySelector('#rnSave').onclick = () => { const v = el.querySelector('#rnName').value.trim(); if (!v) return toast('Enter a name'); c.name = v; save(); closeSheet(); render(); if (dlg.classList.contains('drawer')) {} }; } });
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
function openDrawerRefresh() { if (dlg.open && dlg.querySelector('.drawer')) { closeSheet(); App.openDrawer(); } }

App.actions.copy = ([i]) => { const c = currentChat(); const m = c.messages[+i]; if (m) copyText(fullText(m)); };
App.actions.share = ([i]) => { const c = currentChat(); const m = c.messages[+i]; if (m) shareText(fullText(m), c.name); };
App.actions.copycode = ([], full) => { const b = document.activeElement; };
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
    App.db.library = App.db.library.filter(x => x.id !== m.savedId); m.savedId = ''; save(); render(); toast('Removed from Library'); return;
  }
  const item = { id: uid(), name: makeTitle(m.content).slice(0, 60), kind: 'response', format: 'MD', content: m.content || '', mime: 'text/markdown', collection: 'Saved responses', createdAt: Date.now() };
  App.db.library.unshift(item); m.savedId = item.id; save(); render(); toast('Saved to Library');
};

/* ---------- dictation (mic button when the composer is empty) ---------- */
function startDictation() {
  if (window.OvoNative?.startListening) {
    App.dictating = true;
    try { window.OvoNative.startListening(); toast('Listening…'); } catch { App.dictating = false; toast('Microphone unavailable'); }
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice input is available in the Android app');
  try {
    const rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = e => { const t = e.results?.[0]?.[0]?.transcript || ''; if (t) { input.value = (input.value ? input.value + ' ' : '') + t; updateComposer(); input.focus(); } };
    rec.onerror = () => toast('Could not hear you'); rec.onend = () => { App.dictating = false; };
    App.recognition = rec; rec.start(); toast('Listening…');
  } catch { toast('Voice input unavailable'); }
}
window.__speechResult = (text, isFinal) => {
  if (window.Call?.active) { window.Call.onSpeechResult(text); return; }
  if (App.dictating && isFinal && text) { input.value = (input.value ? input.value + ' ' : '') + text; App.dictating = false; updateComposer(); }
};
window.__speechEnd = () => { App.dictating = false; if (window.Call?.active) window.Call.onSpeechEnd(); };
window.__speechError = msg => { App.dictating = false; if (window.Call?.active) window.Call.onSpeechError(msg); else if (msg) toast('Voice: ' + msg); };
window.__ttsDone = () => { if (window.Call?.active) window.Call.onTtsDone(); };
})();
