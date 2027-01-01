// Model Providers, Settings, Appearance, Profile, Help, About and Search.
(() => {
'use strict';
const { $, $$, main, dlg, esc, uid, icon, B, I, opt, prefs, toast, openSheet, closeSheet, confirmSheet, render, go, save, paint, logActivity, fmtDate, fmtRelative, emptyPage, head } = App;
const { PRESETS, AUTH_LABELS, testProvider } = window.Ovo;
const NON_CHAT = /(embed|tts|whisper|dall-e|moderation|transcribe|audio|realtime|rerank|davinci|babbage|curie|\bada\b|imagen|veo|aqa|learnlm|guard|computer-use|robotics)/i;
const KIND_LABEL = { openai: 'OpenAI-compatible', anthropic: 'Anthropic', gemini: 'Google Gemini' };
const monogram = App.monogram || (n => String(n || 'AI').slice(0, 2).toUpperCase());

/* ================= Model Providers ================= */
function providerStatus(p) {
  if (p.auth !== 'none' && !p.apiKey) return { label: 'Needs API key', cls: 'warn' };
  if (p.lastTest) return p.lastTest.ok ? { label: 'Connected', cls: 'good' } : { label: 'Connection error', cls: 'danger' };
  return { label: 'Not tested', cls: '' };
}
function providerCard(p) {
  const st = providerStatus(p), isDefault = prefs.defaultProviderId === p.id;
  const sel = App.modelSelection?.();
  const tag = (prefs.modelMode !== 'manual' && sel?.auto && sel.provider.id === p.id) ? '<i>Auto pick</i>' : (prefs.modelMode === 'manual' && isDefault) ? '<i>Chat model</i>' : '';
  const host = (() => { try { return new URL(p.baseUrl).host; } catch { return p.baseUrl || 'No URL'; } })();
  return `<article class="entry">
    <div class="entryTop"><span class="mark brandMark">${esc(monogram(p.name))}</span><div class="grow">
      <strong>${esc(p.name)} ${tag}</strong>
      <small>${esc(KIND_LABEL[p.kind] || 'OpenAI-compatible')} · ${esc(host)}</small>
      <small>Model: ${esc(p.defaultModel || '—')} · ${(p.models || []).length} model${(p.models || []).length === 1 ? '' : 's'}</small>
      ${p.lastTest ? `<small>${esc(fmtRelative(p.lastTest.at))} · ${esc(p.lastTest.ok ? p.lastTest.ms + ' ms' : 'failed')}</small>` : ''}
    </div></div>
    <div class="entryActions"><span class="signal ${st.cls}">${esc(st.label)}</span>
      ${B('prov:edit:' + p.id, 'Configure', 'edit', 'direct')}
      ${B('prov:test:' + p.id, 'Test', 'retry', 'soft')}
      ${I('prov:menu:' + p.id, 'more', 'More options')}
    </div></article>`;
}
function drawProviders() {
  const wrap = $('#providerList'); if (!wrap) return;
  const list = App.db.providers;
  wrap.innerHTML = list.length ? `<div class="catalog cols">${list.map(providerCard).join('')}</div>` : `<div class="empty"><h3>No providers yet</h3><p>Bring your own API key. Choose a provider, paste a key, fetch its models and start chatting.</p><button class="primary" type="button" data-do="provider:add" style="border-radius:24px;padding:10px 20px;display:inline-flex">${icon('plus')}Add model provider</button></div>`;
}
App.pages.providers = {
  render() {
    main.innerHTML = `<section class="narrow">${head('Model Providers', 'tools', B('provider:add', 'Add provider', 'plus', 'primary'))}
      <p class="mut">Providers, API keys and models in one place. Requests go straight from your phone to the provider you choose.</p>
      <div class="count"><span>${App.db.providers.length} provider${App.db.providers.length === 1 ? '' : 's'} · ${App.db.providers.reduce((n, p) => n + (p.models?.length || 0), 0)} models</span></div>
      <div id="providerList"></div></section>`;
    paint(); drawProviders();
  },
};
App.actions['provider:add'] = () => providerSheet();
App.actions['prov:edit'] = ([id]) => { const p = App.db.providers.find(x => x.id === id); if (p) providerSheet(p); };
App.actions['prov:test'] = async ([id]) => {
  const p = App.db.providers.find(x => x.id === id); if (!p) return;
  toast('Testing ' + p.name + '…');
  const res = await testProvider(p);
  p.lastTest = { ok: res.ok, ms: res.ms, at: Date.now(), msg: res.message };
  if (res.ok && res.models?.length) p.availableModels = res.models.filter(m => !NON_CHAT.test(m) || (p.models || []).includes(m));
  save();
  if (App.page === 'providers') drawProviders();
  if (dlg.open && App.pv) App.pv.renderResult?.(res.message + ' · ' + res.ms + ' ms', !res.ok);
  toast(p.name + ': ' + res.message);
};
App.actions['prov:menu'] = ([id]) => {
  const p = App.db.providers.find(x => x.id === id); if (!p) return;
  const isDefault = prefs.defaultProviderId === p.id;
  openSheet(p.name,
    `<div class="pair"><span>Type</span><b>${esc(KIND_LABEL[p.kind] || 'OpenAI-compatible')}</b></div>
     <div class="pair"><span>Base URL</span><b>${esc(p.baseUrl)}</b></div>
     <div class="pair"><span>Authentication</span><b>${esc(AUTH_LABELS[p.auth] || p.auth)}</b></div>
     <div class="pair"><span>API key</span><b>${p.apiKey ? '••••' + esc(p.apiKey.slice(-4)) : 'None'}</b></div>
     <div class="pair"><span>Models</span><b>${(p.models || []).length}</b></div>
     <div class="pair"><span>Last test</span><b>${p.lastTest ? esc((p.lastTest.ok ? 'Connected' : 'Failed') + ' · ' + fmtRelative(p.lastTest.at)) : 'Never'}</b></div><hr>
     ${isDefault ? '' : B('prov:setdefault:' + id, 'Use as default for chat', 'check', 'full')}
     ${B('prov:edit:' + id, 'Edit provider', 'edit', 'full')}
     ${B('prov:del:' + id, 'Remove provider', 'trash', 'full danger')}`);
};
App.actions['prov:setdefault'] = ([id]) => {
  const p = App.db.providers.find(x => x.id === id); if (!p) return;
  if (!p.models?.length) return toast('Add a model to this provider first');
  prefs.defaultProviderId = id; prefs.defaultModelId = p.models.includes(p.defaultModel) ? p.defaultModel : p.models[0]; prefs.modelMode = 'manual';
  save(); closeSheet(); render(); App.chat?.updateComposer?.(); toast('Manual chat model · ' + p.name);
};
App.actions['prov:del'] = ([id]) => {
  const p = App.db.providers.find(x => x.id === id); if (!p) return;
  confirmSheet('Remove ' + p.name + '?', 'The provider, its API key and model list will be deleted. Chat history stays.', () => {
    App.db.providers = App.db.providers.filter(x => x.id !== id);
    if (prefs.defaultProviderId === id) {
      const next = App.db.providers.find(x => x.models?.length);
      prefs.defaultProviderId = next?.id || ''; prefs.defaultModelId = next ? (next.models.includes(next.defaultModel) ? next.defaultModel : next.models[0]) : '';
    }
    save(); closeSheet(); render(); App.chat?.updateComposer?.(); toast('Provider removed');
  }, 'Remove');
};

/* ---------- provider editor sheet ---------- */
function headersToText(h) { return h && Object.keys(h).length ? JSON.stringify(h) : ''; }
function parseHeaders(text) {
  const t = String(text || '').trim(); if (!t) return {};
  let o; try { o = JSON.parse(t); } catch { throw new Error('Extra headers must be valid JSON, e.g. {"X-Title":"0vo"}'); }
  if (!o || typeof o !== 'object' || Array.isArray(o) || !Object.values(o).every(v => typeof v === 'string')) throw new Error('Extra headers must be a JSON object with text values.');
  return o;
}
function fromPreset(pr) {
  return { name: pr.name, kind: pr.kind, baseUrl: pr.baseUrl, auth: pr.auth, presetId: pr.id, apiKey: '', headers: {}, models: [...pr.models], defaultModel: pr.models[0] || '', lastTest: null, free: pr.auth === 'none' };
}
function providerSheet(existing) {
  let original = existing ? JSON.parse(JSON.stringify(existing)) : null;
  const isNew = !original;
  let presetId = isNew ? 'openai' : null;
  let draft = original ? { ...original, headers: { ...(original.headers || {}) } } : fromPreset(PRESETS[0]);
  let known = [...new Set([...(draft.models || []), ...((original?.availableModels) || [])])];
  let selected = new Set(draft.models || []);
  const presetModels = new Set([...(original ? [] : draft.models)]);
  const manualModels = new Set();
  let testingNow = false;
  const selList = () => known.filter(m => selected.has(m));
  const modelListHTML = () => {
    if (!known.length) return '<div class="emptyLine">No models yet. Tap “Test &amp; fetch models” or add a model ID below.</div>';
    return known.slice(0, 300).map(m => `<label><input type="checkbox" data-model="${esc(m)}" ${selected.has(m) ? 'checked' : ''}><span>${esc(m)}</span></label>`).join('');
  };
  function draw() {
    const body = `${isNew ? `<div class="providerPresets">${PRESETS.map(pr => `<button type="button" data-do="preset:${pr.id}" class="${pr.id === presetId ? 'on' : ''}"><span class="mark brandMark">${esc(pr.mark)}</span>${esc(pr.name)}</button>`).join('')}</div>` : ''}
      <div class="setupGrid">
        <label>Name<input id="pvName" value="${esc(draft.name)}" maxlength="60" autocomplete="off"></label>
        <label>API type<select id="pvKind">${['openai', 'anthropic', 'gemini'].map(k => opt(k, KIND_LABEL[k], draft.kind)).join('')}</select></label>
        <label class="wide">Base URL<input id="pvBase" value="${esc(draft.baseUrl)}" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://api.example.com/v1"></label>
        <label>Authentication<select id="pvAuth">${Object.entries(AUTH_LABELS).map(([v, l]) => opt(v, l, draft.auth || 'bearer')).join('')}</select></label>
        <label>API key ${draft.apiKey ? '· saved' : ''}<span class="secretField"><input id="pvKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${original?.apiKey ? 'Leave blank to keep saved key' : (draft.auth === 'none' ? 'Not needed' : 'Paste your API key')}"><button type="button" data-do="pvPeek">Show</button></span></label>
        <label class="wide">Extra headers (optional JSON)<input id="pvHeaders" value="${esc(headersToText(draft.headers))}" placeholder='{"X-Custom-Header":"value"}' autocapitalize="off" spellcheck="false"></label>
      </div>
      <div class="setupActions"><button type="button" class="soft" data-do="pvTest" id="pvTestBtn">${icon('retry')} Test &amp; fetch models</button><span class="mut" id="pvCount">${selected.size} model${selected.size === 1 ? '' : 's'} selected</span></div>
      <p class="setupResult" id="pvResult" role="status"></p>
      <label>Default model<select id="pvDefault">${selList().map(m => opt(m, m, draft.defaultModel)).join('') || '<option value="">No models selected</option>'}</select></label>
      <h4 style="margin-left:0">Models</h4>
      <div class="row"><input id="pvNewModel" placeholder="Add a model ID manually" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="soft" data-do="pvAdd" aria-label="Add model">${icon('plus')}</button></div>
      <div class="modelPickList" id="pvModels">${modelListHTML()}</div>
      ${isNew ? `<label class="checkboxRow" style="margin-top:12px"><input type="checkbox" id="pvUse" checked>Use this provider for chat</label>` : ''}`;
    const foot = `${original ? B('pvDelete', 'Delete', 'trash', 'danger') : ''}<button type="button" class="soft" data-do="close">Cancel</button><button type="button" class="primary grow" data-do="pvSave">${original ? 'Save changes' : 'Add provider'}</button>`;
    openSheet(original ? 'Edit provider' : 'Add model provider', body, { wide: true, foot, after(el) { bindSheet(el); } });
  }
  function read(el) {
    draft.name = el.querySelector('#pvName')?.value ?? draft.name;
    draft.kind = el.querySelector('#pvKind')?.value ?? draft.kind;
    draft.baseUrl = el.querySelector('#pvBase')?.value.trim() ?? draft.baseUrl;
    draft.auth = el.querySelector('#pvAuth')?.value ?? draft.auth;
    const keyEl = el.querySelector('#pvKey');
    if (keyEl && keyEl.value.trim()) draft.apiKey = keyEl.value.trim();
    if (draft.auth === 'none') draft.apiKey = '';
    draft.defaultModel = el.querySelector('#pvDefault')?.value || draft.defaultModel;
  }
  function result(msg, isError) {
    const el = dlg.querySelector('#pvResult'); if (!el) return;
    el.className = 'setupResult ' + (isError ? 'danger' : 'good'); el.textContent = msg;
  }
  function refresh(el) {
    const list = el.querySelector('#pvModels'); if (list) list.innerHTML = modelListHTML();
    const sel = el.querySelector('#pvDefault'); if (sel) sel.innerHTML = selList().map(m => opt(m, m, draft.defaultModel)).join('') || '<option value="">No models selected</option>';
    if (!selected.has(draft.defaultModel)) draft.defaultModel = selList()[0] || '';
    if (sel) sel.value = draft.defaultModel;
    const cnt = el.querySelector('#pvCount'); if (cnt) cnt.textContent = `${selected.size} model${selected.size === 1 ? '' : 's'} selected`;
  }
  function toggleModel(m, on) {
    if (on) { if (!known.includes(m)) known.push(m); selected.add(m); if (!draft.defaultModel) draft.defaultModel = m; }
    else { selected.delete(m); if (draft.defaultModel === m) draft.defaultModel = selList()[0] || ''; }
  }
  function bindSheet(el) {
    el.onchange = e => {
      const cb = e.target.closest('[data-model]');
      if (cb) { toggleModel(cb.dataset.model, cb.checked); refresh(el); }
    };
    const nm = el.querySelector('#pvNewModel');
    nm?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); App.pv?.add(); } });
    el.querySelector('#pvAuth')?.addEventListener('change', () => {
      const keyEl = el.querySelector('#pvKey'); if (!keyEl) return;
      keyEl.placeholder = el.querySelector('#pvAuth').value === 'none' ? 'Not needed' : (original?.apiKey ? 'Leave blank to keep saved key' : 'Paste your API key');
    });
  }
  App.pv = {
    draw, read, refresh, result,
    preset(id) {
      const pr = PRESETS.find(x => x.id === id); if (!pr) return;
      presetId = id; draft = fromPreset(pr); known = [...draft.models]; selected = new Set(draft.models); presetModels.clear(); draft.models.forEach(m => presetModels.add(m));
      draw();
    },
    add() {
      const el = dlg, inp = el.querySelector('#pvNewModel'); if (!inp) return;
      const v = inp.value.trim(); if (!v) return;
      if (/\s/.test(v)) return result('Model IDs cannot contain spaces.', true);
      manualModels.add(v); toggleModel(v, true); inp.value = ''; refresh(el); result('Model added.', false);
    },
    async test() {
      if (testingNow) return;
      const el = dlg; read(el);
      let headers; try { headers = parseHeaders(el.querySelector('#pvHeaders')?.value); } catch (e) { return result(e.message, true); }
      draft.headers = headers;
      if (!/^https?:\/\/.+/i.test(draft.baseUrl)) return result('Enter a base URL that starts with http:// or https://', true);
      if (draft.auth !== 'none' && !draft.apiKey) return result('Paste an API key first.', true);
      testingNow = true;
      const btn = el.querySelector('#pvTestBtn'); if (btn) btn.disabled = true;
      result('Testing connection…', false);
      const res = await testProvider({ kind: draft.kind, baseUrl: draft.baseUrl, apiKey: draft.apiKey, auth: draft.auth, headers: draft.headers });
      testingNow = false; if (btn) btn.disabled = false;
      draft.lastTest = { ok: res.ok, ms: res.ms, at: Date.now(), msg: res.message };
      if (!res.ok) { result(res.message + ' · ' + res.ms + ' ms', true); return; }
      const chatModels = res.models.filter(m => !NON_CHAT.test(m) || known.includes(m) || presetModels.has(m));
      const fresh = chatModels.filter(m => !known.includes(m));
      known.push(...fresh);
      if (chatModels.length) {
        const fetchedSet = new Set(chatModels);
        selected = new Set([...selected].filter(m => fetchedSet.has(m) || manualModels.has(m)));
        chatModels.filter(m => presetModels.has(m)).forEach(m => selected.add(m));
        manualModels.forEach(m => selected.add(m));
        if (!selected.size) chatModels.slice(0, 8).forEach(m => selected.add(m));
      }
      refresh(el);
      result(`${res.message} · ${res.ms} ms${fresh.length ? ` · ${fresh.length} new models` : ''}`, false);
    },
    save() {
      const el = dlg; read(el);
      let headers; try { headers = parseHeaders(el.querySelector('#pvHeaders')?.value); } catch (e) { return result(e.message, true); }
      draft.headers = headers;
      if (!draft.name.trim()) return result('Enter a provider name.', true);
      if (!/^https?:\/\/.+/i.test(draft.baseUrl)) return result('Base URL must start with http:// or https://', true);
      if (draft.auth !== 'none' && !draft.apiKey) return result('Paste an API key, or choose “No authentication”.', true);
      if (isNew && App.db.providers.some(p => p.name.toLowerCase() === draft.name.trim().toLowerCase() && p.id !== original?.id)) return result('A provider with this name already exists.', true);
      const models = known.filter(m => selected.has(m));
      if (!models.length) return result('Select at least one model. Tap “Test & fetch models” or add a model ID.', true);
      if (!models.includes(draft.defaultModel)) draft.defaultModel = models[0];
      const provider = {
        id: original?.id || uid(), name: draft.name.trim(), kind: draft.kind, baseUrl: draft.baseUrl.replace(/\/+$/, ''), auth: draft.auth, apiKey: draft.apiKey || '',
        headers: draft.headers || {}, models, availableModels: known.filter(m => !models.includes(m)), defaultModel: draft.defaultModel, lastTest: draft.lastTest || original?.lastTest || null,
        createdAt: original?.createdAt || Date.now(), updatedAt: Date.now(),
      };
      const list = App.db.providers, i = list.findIndex(p => p.id === provider.id);
      if (i >= 0) list[i] = provider; else list.push(provider);
      const useForChat = isNew ? (el.querySelector('#pvUse')?.checked ?? true) : (prefs.defaultProviderId === provider.id);
      if (useForChat || !prefs.defaultProviderId || !list.some(p => p.id === prefs.defaultProviderId && p.models?.length)) {
        prefs.defaultProviderId = provider.id; prefs.defaultModelId = provider.defaultModel;
      }
      logActivity((original ? 'Updated' : 'Added') + ' provider · ' + provider.name);
      save(); closeSheet(); if (App.page === 'providers') render(); App.chat?.updateComposer?.();
      toast(original ? 'Provider updated' : provider.name + ' connected');
    },
    del() {
      if (!original) return;
      closeSheet();
      App.actions['prov:del']([original.id]);
    },
  };
  App.sheetCleanup = () => { App.pv = null; };
  draw();
}
App.providerSheet = providerSheet;
App.actions.preset = ([id]) => App.pv?.preset(id);
App.actions.pvPeek = () => {
  const el = dlg.querySelector('#pvKey'); const b = dlg.querySelector('[data-do=pvPeek]'); if (!el || !b) return;
  el.type = el.type === 'password' ? 'text' : 'password'; b.textContent = el.type === 'text' ? 'Hide' : 'Show';
};
App.actions.pvTest = () => App.pv?.test();
App.actions.pvAdd = () => App.pv?.add();
App.actions.pvSave = () => App.pv?.save();
App.actions.pvDelete = () => App.pv?.del();

/* ================= Chat model & speech to text (Settings) ================= */
function modelSectionHTML() {
  const mode = prefs.modelMode === 'manual' ? 'manual' : 'auto';
  const sel = App.modelSelection?.();
  const mark = sel ? esc(App.monogram(sel.provider.name)) : 'AI';
  const detail = sel
    ? (mode === 'auto' ? 'Fastest connected model right now' : 'Chosen by you') + (sel.score ? '' : '')
    : 'Add a provider and API key first.';
  return `<div class="modelModeCard">
    <div class="segmented modelModeSeg" role="group" aria-label="Chat model mode">
      <button type="button" data-do="modelmode:auto" class="${mode === 'auto' ? 'on' : ''}" aria-pressed="${mode === 'auto'}">${icon('bolt')}Auto · Fastest</button>
      <button type="button" data-do="modelmode:manual" class="${mode === 'manual' ? 'on' : ''}" aria-pressed="${mode === 'manual'}">${icon('Tools')}Manual</button>
    </div>
    <p class="hint">${mode === 'auto' ? '0vo picks the fastest model across your connected providers and keys. It learns from real reply speed and connection tests, and switches when another model is faster.' : '0vo uses the model you choose. You can change it at any time.'}</p>
    <div class="currentModel"><span class="mark brandMark">${mark}</span><div class="grow"><strong>${sel ? esc(sel.model) : 'No model available'}</strong><small>${sel ? esc(sel.provider.name) + ' · ' + detail : detail}</small></div>${sel ? `<span class="signal good">${mode === 'auto' ? 'Auto' : 'Manual'}</span>` : ''}</div>
    ${mode === 'manual' ? `<button class="soft chooseModelBtn" type="button" data-do="choosemodel">${icon('Tools')}Choose model…</button>` : ''}
    <button class="soft chooseModelBtn" type="button" data-do="go:providers">${icon('key')}Model Providers</button>
  </div>`;
}
function asrSummary() {
  const A = window.Asr; if (!A) return 'Not available';
  const active = A.activeModel?.();
  if (active) return `${active.name} installed · used for dictation`;
  return 'No model installed · tap to install';
}
function asrListHTML() {
  const A = window.Asr; if (!A) return '';
  const installed = A.state.installed, current = prefs.asrModel;
  return A.MODELS.map(m => {
    const on = installed.has(m.file), pr = A.progress(m.file);
    let right;
    if (pr?.installing) {
      const pct = pr.total ? Math.min(100, Math.round(pr.got / pr.total * 100)) : 0;
      right = `<span class="asrProgress"><progress max="1" value="${pr.total ? pr.got / pr.total : 0}"></progress><small>${pr.phase === 'unpack' ? 'Unpacking…' : pr.phase === 'saving' ? 'Saving…' : pct + '%'}</small></span>`;
    } else if (on) {
      right = `${current === m.file ? '<span class="badge on">In use</span>' : `<button type="button" class="soft" data-do="asrUse:${m.file}">Use</button>`}<button type="button" class="icon" data-do="asrDel:${m.file}" aria-label="Delete ${esc(m.name)} model">${icon('trash')}</button>`;
    } else {
      right = `<button type="button" class="soft installBtn" data-do="asrInstall:${m.file}">${icon('download')}Install · ${m.mb} MB</button>`;
    }
    return `<div class="asrRow${on ? ' on' : ''}" data-asr-row="${esc(m.file)}"><span class="asrIcon">${icon(on ? 'check' : 'mic')}</span><div class="grow"><strong>${esc(m.name)}</strong><small>${esc(m.sub)}</small></div><div class="asrRight">${right}</div></div>`;
  }).join('');
}
function openAsrSheet() {
  openSheet('Speech to text', `<p class="hint" style="margin-top:2px">On-device dictation with <b>tinyasr</b>. Install a model once (about 30–38 MB); it runs fully on this phone and your voice never leaves it. Tap the mic in the message box to dictate.</p><div id="asrList" class="asrList">${asrListHTML()}</div><p class="mut" style="font-size:12px;margin:12px 2px 0">Models: dkaraush/tinyasr · Apache-2.0. Language is set by the model.</p>`);
}
const asrRefresh = () => {
  const list = dlg.open && dlg.querySelector('#asrList');
  if (list) { const top = list.scrollTop; list.innerHTML = asrListHTML(); list.scrollTop = top; }
  const sm = $('#asrSummary'); if (sm) sm.textContent = asrSummary();
};
window.Asr?.onChange?.(asrRefresh);
App.actions.asrSheet = () => openAsrSheet();
App.actions.asrInstall = ([file]) => {
  const A = window.Asr, m = A?.modelInfo(file); if (!A || !m) return;
  if (!A.native() && !window.DecompressionStream) return toast('Model install needs the Android app');
  A.install(file).catch(e => toast('Speech model: ' + (e.message || 'failed')));
};
App.actions.asrUse = ([file]) => {
  const A = window.Asr; if (!A?.isInstalled(file)) return toast('Install this model first');
  prefs.asrModel = file; save(); asrRefresh(); toast(A.modelLabel(file) + ' is used for dictation');
};
App.actions.asrDel = ([file]) => {
  const A = window.Asr; if (!A?.isInstalled(file)) return;
  confirmSheet('Delete speech model?', A.modelLabel(file) + ' will be removed from this phone. You can install it again later.', () => {
    A.remove(file); closeSheet(); toast('Speech model deleted');
    if (App.page === 'settings') openAsrSheet();
  }, 'Delete');
};
App.actions.modelmode = ([mode]) => {
  const next = mode === 'manual' ? 'manual' : 'auto';
  if (next === 'manual') {
    const cur = App.autoModelSelection?.() || App.modelSelection?.();
    const def = App.db.providers.find(p => p.id === prefs.defaultProviderId && p.models?.includes(prefs.defaultModelId));
    if (!def && cur) { prefs.defaultProviderId = cur.provider.id; prefs.defaultModelId = cur.model; }
  }
  prefs.modelMode = next; save(); paint(); App.chat?.updateComposer?.();
  if (App.page === 'settings') render();
  toast(next === 'auto' ? 'Chat model · Auto (fastest)' : 'Chat model · Manual');
};
App.actions.choosemodel = () => App.openModelPicker?.();

/* ================= Settings ================= */
const prefSwitch = (k, label, desc = '') => `<label><span>${esc(label)}${desc ? `<small>${esc(desc)}</small>` : ''}</span><input class="switch" type="checkbox" data-pref="${k}" ${prefs[k] ? 'checked' : ''}></label>`;
const prefSelect = (k, label, values) => `<label><span>${esc(label)}</span><select data-pref="${k}">${values.map(v => opt(v, v, prefs[k])).join('')}</select></label>`;
const TONE_PREVIEW = {
  Default: ['#ffffff', '#8b8e99', '#e6e6ed'], Aurora: ['#eef0ff', '#7c3aed', '#06b6d4'], Midnight: ['#070b14', '#3b82f6', '#a78bfa'],
  Sepia: ['#f7f1e5', '#b0804c', '#3a2f22'], Rose: ['#fdf5f8', '#e0528a', '#3a2630'], Forest: ['#f4f9f5', '#2f7d57', '#1e2e24'], AMOLED: ['#000000', '#3a3a44', '#f5f5f7'],
};
const TONE_DESC = { Default: 'Clean white and charcoal', Aurora: 'Soft violet and cyan', Midnight: 'Deep blue night', Sepia: 'Warm paper and ink', Rose: 'Soft pink tint', Forest: 'Calm green', AMOLED: 'True black for dark screens' };
function toneTilesHTML() {
  return `<div class="toneGrid">${App.TONES.map(t => { const c = TONE_PREVIEW[t] || TONE_PREVIEW.Default; return `<button type="button" class="toneTile${prefs.tone === t ? ' on' : ''}" data-do="settone:${t}" aria-pressed="${prefs.tone === t}" title="${esc(TONE_DESC[t] || t)}"><span class="tonePreview" style="background:linear-gradient(135deg,${c[0]} 0 46%,${c[1]} 46% 72%,${c[2]} 72%)"></span><span>${esc(t)}</span></button>`; }).join('')}</div>`;
}
function bgTilesHTML() {
  const labels = { Default: 'Plain', Glow: 'Glow', Aurora: 'Aurora', Mesh: 'Mesh', Dots: 'Dots', Grid: 'Grid', Image: 'Photo' };
  return `<div class="bgGrid">${App.BACKGROUNDS.map(b => `<button type="button" class="bgTile${prefs.background === b ? ' on' : ''}" data-do="setbg:${b}" aria-pressed="${prefs.background === b}"><span class="bgPreview bg-prev-${b.toLowerCase()}"></span><span>${esc(labels[b] || b)}</span></button>`).join('')}</div>`;
}
App.pages.settings = {
  render() {
    const glass = Number(prefs.glass) || 72, blur = Number(prefs.blur ?? 22);
    main.innerHTML = `<section class="narrow">${head('Settings', 'tools')}
      <p class="mut">Changes save automatically on this device.</p>
      <h4 class="groupTitle">Appearance</h4>
      <div class="preferenceRows" style="padding-top:12px;padding-bottom:6px">
        <div class="settingBlock"><div class="miniLabel">Theme</div><div class="themeRow" role="group" aria-label="Theme" style="margin-bottom:4px">${['Light', 'Dark', 'System'].map((t, j) => B('theme:' + t, t, ['sun', 'moon', 'system'][j], prefs.theme === t ? 'current' : '')).join('')}</div></div>
        <div class="settingBlock"><div class="miniLabel">Color theme</div>${toneTilesHTML()}</div>
        <div class="settingBlock"><div class="miniLabel">Accent · ${prefs.accent === 'Mono' ? 'white / monochrome' : esc(prefs.accent)}</div><div class="colors">${Object.keys(App.ACCENTS).map(n => `<button type="button" data-do="setaccent:${n}" aria-label="${n} accent" aria-pressed="${prefs.accent === n}" style="background:${n === 'Mono' ? 'linear-gradient(135deg,#18181b 50%,#f4f4f5 50%)' : `linear-gradient(135deg,${App.ACCENTS[n][0]} 50%,${App.ACCENTS[n][1]} 50%)`}"></button>`).join('')}</div></div>
        ${prefSelect('fontSize', 'Text size', ['Small', 'Default', 'Large'])}
        ${prefSelect('density', 'Density', ['Comfortable', 'Compact'])}
      </div>
      <h4 class="groupTitle">Background &amp; effects</h4>
      <div class="preferenceRows" style="padding-top:12px;padding-bottom:6px">
        <div class="settingBlock"><div class="miniLabel">Background</div>${bgTilesHTML()}
          <div class="row wrap" style="margin-top:10px">${B('bgPick', prefs.bgImage ? 'Change background image' : 'Choose a background image', 'upload', 'soft')}${prefs.bgImage ? B('bgClear', 'Remove image', 'trash', 'soft danger') : ''}</div>
          <p class="hint" style="margin:10px 0 4px">Backgrounds sit behind the chat and glass bars. A photo is resized on this phone and saved only on this device.</p>
        </div>
        ${prefSwitch('effectsGlow', 'Color glow', 'Tint the glow of floating bars with your accent color.')}
        ${prefSwitch('effectsGradient', 'Accent gradients', 'Use a richer accent gradient on buttons and the active tab.')}
        ${prefSwitch('effectsMotion', 'Background motion', 'Slowly move Aurora and Mesh backgrounds.')}
        <label><span>Glass opacity <small><b id="glassVal">${glass}%</b></small></span><input type="range" class="rangeInput" min="35" max="100" step="1" data-pref="glass" value="${glass}"></label>
        <label><span>Glass blur <small><b id="blurVal">${blur} px</b></small></span><input type="range" class="rangeInput" min="0" max="36" step="1" data-pref="blur" value="${blur}"></label>
      </div>
      <h4 class="groupTitle" id="set-model">Chat model</h4>
      ${(App.db.providers || []).some(p => p.free || p.id === 'pollinations') ? '' : `<div class="row" style="margin-bottom:10px">${B('freeadd', 'Add 0vo Free model (no key needed)', 'plus', 'soft grow')}</div>`}
      ${modelSectionHTML()}
      <h4 class="groupTitle" id="set-smart">Smart features</h4>
      <div class="preferenceRows">
        ${prefSwitch('smartDetail', 'Adapt answer length', 'Short answers for simple questions. More detail for hard ones.')}
        ${prefSwitch('autoMemory', 'Auto memories', 'Save important facts from chats to Memories by itself.')}
        ${B('go:connections', 'Connections', 'web', 'full')}
      </div>
      <h4 class="groupTitle">Speech to text <span class="badge">tinyasr</span></h4>
      <div class="settingsGroup">
        <button type="button" data-do="asrSheet"><span class="symbol">${icon('mic')}</span><span class="grow"><strong>Dictation models</strong><small id="asrSummary">${esc(asrSummary())}</small></span>${icon('next')}</button>
      </div>
      <h4 class="groupTitle">Chat</h4>
      <div class="preferenceRows">
        ${prefSwitch('enterToSend', 'Enter to send', 'On keyboards. Shift+Enter adds a new line.')}
        ${prefSwitch('autoScroll', 'Auto-scroll', 'Follow new text while a response streams.')}
        ${prefSwitch('showReasoning', 'Show reasoning and tools', 'Show the steps the agent takes.')}
        ${prefSwitch('agentTools', 'Agent tools', 'Allow web search, page reading and calculator (OpenAI-compatible and Anthropic).')}
        ${prefSwitch('timestamps', 'Show timestamps', 'Show the date and time above chats.')}
        ${prefSwitch('useMemories', 'Use memories', 'Share your saved memories with the model in every chat.')}
      </div>
      <h4 class="groupTitle">Custom instructions</h4>
      <div class="preferenceRows" style="padding-top:4px"><label style="display:block"><span>System prompt<small>Added to every conversation.</small></span><textarea data-pref="systemPrompt" rows="3" placeholder="e.g. Always answer in Persian. Keep replies short." style="margin-top:8px">${esc(prefs.systemPrompt || '')}</textarea></label></div>
      <h4 class="groupTitle">Data</h4>
      <div class="settingsGroup">
        ${B('go:update', 'Check for updates', 'download', 'full')}
        ${B('export', 'Export backup', 'download', 'full')}
        ${B('import', 'Import backup', 'upload', 'full')}
        ${B('clear', 'Erase all data', 'trash', 'full danger')}
      </div>
      <p class="mut">Backups include chats, workspace items and provider settings without API keys. API keys stay only in this app on this device.</p>
      <p class="mut center" style="margin-top:18px">0vo · v${esc(App.VERSION || '1.5.0')}</p>
    </section>`;
    paint();
  },
};
App.actions.freeadd = () => {
  let p = App.db.providers.find(x => x.id === 'pollinations' || x.free || x.baseUrl === 'https://text.pollinations.ai/openai');
  if (!p) { p = App.freeProvider ? App.freeProvider() : { id: 'pollinations', name: '0vo Free', kind: 'openai', baseUrl: 'https://text.pollinations.ai/openai', auth: 'none', apiKey: '', headers: {}, models: ['openai-fast'], defaultModel: 'openai-fast', free: true, createdAt: Date.now(), updatedAt: Date.now() }; App.db.providers.unshift(p); }
  prefs.defaultProviderId = p.id; prefs.defaultModelId = p.defaultModel || p.models?.[0] || 'openai-fast';
  save(); toast('0vo Free is the default model'); render();
};
App.actions.setaccent = ([n]) => { if (!App.ACCENTS[n]) return; prefs.accent = n; save(); paint(); App.pages.settings.render(); toast(n === 'Mono' ? 'Accent · White' : 'Accent · ' + n); };
App.actions.settone = ([t]) => {
  if (!App.TONES.includes(t)) return;
  prefs.tone = t;
  if (t === 'AMOLED' && prefs.theme !== 'Dark') prefs.theme = 'Dark';
  save(); paint(); if (App.page === 'settings') render(); toast('Color theme · ' + t);
};
App.actions.setbg = ([b]) => {
  if (!App.BACKGROUNDS.includes(b)) return;
  if (b === 'Image' && !prefs.bgImage) { $('#bgFile').click(); return; }
  prefs.background = b; save(); paint(); if (App.page === 'settings') render(); toast('Background · ' + b);
};
App.actions.bgPick = () => $('#bgFile').click();
App.actions.bgClear = async () => { await App.setBgImage(''); prefs.bgImage = false; prefs.background = 'Default'; save(); paint(); if (App.page === 'settings') render(); toast('Background image removed'); };
function readBgImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 1280, h = img.naturalHeight || 1280;
      const s = Math.min(1, 1400 / Math.max(w, h)); w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
      try { resolve(cv.toDataURL('image/jpeg', 0.76)); } catch (e) { reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this image')); };
    img.src = url;
  });
}
$('#bgFile').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  if (!f.type.startsWith('image/')) return toast('Choose an image file');
  try {
    toast('Preparing background…');
    const dataUrl = await readBgImage(f);
    await App.setBgImage(dataUrl);
    prefs.background = 'Image'; save(); paint(); if (App.page === 'settings') render();
    toast('Background image saved');
  } catch (err) { toast('Background: ' + (err.message || 'could not read image')); }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset?.pref; if (!k || t.type !== 'range') return;
  prefs[k] = +t.value; save(); paint();
  const out = t.closest('label')?.querySelector('small b'); if (out) out.textContent = k === 'glass' ? prefs.glass + '%' : prefs.blur + ' px';
});
document.addEventListener('change', e => {
  const t = e.target, k = t.dataset?.pref; if (!k) return;
  prefs[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value;
  save(); paint();
  if (k === 'showReasoning' && App.page === 'Chat') render();
});
App.actions.export = () => {
  const data = { app: '0vo', version: 2, exportedAt: new Date().toISOString(), prefs, chats: App.db.chats, library: App.db.library, ideas: App.db.ideas, goals: App.db.goals, projects: App.db.projects, memories: App.db.memories, automations: App.db.automations, tasks: App.db.tasks || [], events: App.db.events || [], providers: App.db.providers.map(({ apiKey, ...rest }) => ({ ...rest, apiKey: '' })) };
  const text = JSON.stringify(data, null, 2);
  const name = `0vo-backup-${new Date().toLocaleDateString('sv-SE')}.json`;
  if (window.OvoNative?.saveFile) { try { window.OvoNative.saveFile(name, text); toast('Backup saved to Downloads'); return; } catch {} }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Backup downloaded');
};
App.actions.import = () => $('#importFile').click();
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || typeof data !== 'object' || !Array.isArray(data.chats)) throw new Error('Not a 0vo backup file');
    const currentProviders = App.db.providers;
    const merged = { ...App.blank(), ...data, prefs: { ...App.prefs, ...(data.prefs || {}) } };
    // keep existing keys when the backup has an empty key for the same provider
    if (Array.isArray(data.providers)) merged.providers = data.providers.map(p => { const old = currentProviders.find(x => x.id === p.id || (x.name === p.name && x.baseUrl === p.baseUrl)); return { ...p, apiKey: p.apiKey || old?.apiKey || '', lastTest: old?.lastTest || p.lastTest || null }; });
    App.setDB(merged); save(); paint(); go('Chat'); toast('Backup imported');
  } catch (err) { toast('Import failed: ' + (err.message || 'invalid file')); }
});
App.actions.clear = () => confirmSheet('Erase all data?', 'All chats, providers, API keys and workspace items on this device will be deleted. This cannot be undone.', () => { try { localStorage.removeItem(App.STORE); } catch {} location.reload(); }, 'Erase everything');

/* ================= Appearance ================= */
App.pages.appearance = {
  render() {
    const p = prefs;
    const swatches = ['#ffffff', '#e5e7eb', '#111114', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
    const moods = ['idle', 'happy', 'think', 'work', 'listen', 'speak', 'excited', 'wink', 'love', 'wow', 'sleep', 'sad', 'error', 'angry', 'dizzy'];
    main.innerHTML = `<section class="narrow">${head('Assistant Appearance', 'tools', B('go:tools', 'Done', 'check', 'primary'))}
      <div class="avStage"><div class="avHero"><agent-buddy data-pinned mood="${esc(p.expression || 'idle')}"></agent-buddy></div><h2 id="previewName">${esc(p.name || 'Ovo')}</h2>
        <div class="moodChips" role="group" aria-label="Preview mood">${moods.map(x => `<button type="button" data-avmood="${x}" class="${x === p.expression ? 'on' : ''}">${x}</button>`).join('')}</div></div>
      <div class="preferenceRows">
        <label><span>Name</span><input data-av="name" type="text" maxlength="24" value="${esc(p.name || 'Ovo')}" style="max-width:46%"></label>
        <label><span>Default mood</span><select data-av="expression">${moods.map(x => opt(x, x, p.expression)).join('')}</select></label>
        <label style="display:block"><span>Color</span><div class="colors" style="margin-top:9px">${swatches.map(c => `<button type="button" data-avcolor="${c}" aria-label="${c}" aria-pressed="${(p.color || '#ffffff').toLowerCase() === c}" style="background:${c}"></button>`).join('')}<input type="color" data-av="color" value="${esc(p.color || '#ffffff')}"></div></label>
        <label><span>Header size <small>${p.size || 84} px</small></span><input data-av="size" type="range" min="52" max="112" value="${p.size || 84}"></label>
        <label><span>Motion intensity <small>${p.intensity ?? 80}%</small></span><input data-av="intensity" type="range" min="0" max="100" value="${p.intensity ?? 80}"></label>
      </div>
      <div class="preferenceRows">
        ${avSwitch('animations', 'Animations')}
        ${avSwitch('idleAnimations', 'Idle animations')}
        ${avSwitch('particles', 'Particle effects')}
        ${avSwitch('sleepWhenIdle', 'Sleep when idle')}
        ${avSwitch('showInHeader', 'Show in header')}
      </div>
      ${B('avReset', 'Reset to defaults', 'retry', 'soft')}
    </section>`;
    paint(); bindAppearance();
  },
};
function avSwitch(k, label) { return `<label><span>${esc(label)}</span><input class="switch" type="checkbox" data-av="${k}" ${prefs[k] ? 'checked' : ''}></label>`; }
function bindAppearance() {
  $$('[data-av]').forEach(el => {
    const k = el.dataset.av;
    el.oninput = el.onchange = () => {
      prefs[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
      if (k === 'name') { prefs.name = prefs.name.trim() || 'Ovo'; if ($('#previewName')) $('#previewName').textContent = prefs.name; }
      save(); paint();
      if (el.type === 'range') { const s = el.closest('label')?.querySelector('small'); if (s) s.textContent = k === 'size' ? prefs.size + ' px' : prefs.intensity + '%'; }
      if (k === 'color') $$('[data-avcolor]').forEach(b => b.setAttribute('aria-pressed', b.dataset.avcolor === prefs.color));
      if (k === 'size' || k === 'showInHeader') App.measureChrome?.();
    };
  });
  $$('[data-avcolor]').forEach(b => b.onclick = () => { prefs.color = b.dataset.avcolor; save(); paint(); $$('[data-avcolor]').forEach(x => x.setAttribute('aria-pressed', x.dataset.avcolor === prefs.color)); const ci = $('[data-av=color]'); if (ci) ci.value = prefs.color; });
  $$('[data-avmood]').forEach(b => b.onclick = () => {
    const bd = $('.avHero agent-buddy'); if (bd) bd.setAttribute('mood', b.dataset.avmood);
    $$('[data-avmood]').forEach(x => x.classList.toggle('on', x === b));
  });
}
App.actions.avReset = () => { Object.assign(prefs, { name: 'Ovo', color: '#ffffff', expression: 'idle', size: 84, intensity: 80, animations: true, idleAnimations: true, particles: true, sleepWhenIdle: false, showInHeader: true }); save(); App.pages.appearance.render(); App.measureChrome?.(); toast('Appearance reset'); };

/* ================= Profile, Help, About ================= */
App.pages.profile = {
  render() {
    const sel = App.modelSelection?.();
    main.innerHTML = `<section class="narrow">${head('Profile', null)}
      <div class="center" style="margin:6px 0 12px"><div class="avHero"><agent-buddy></agent-buddy></div><h2 style="margin:10px 0 2px">${esc(prefs.name || 'Ovo')}</h2><p class="mut">Personal agent on this device</p></div>
      <div class="settingsGroup">
        ${B('go:appearance', 'Assistant appearance', 'person', 'full')}
        ${B('go:providers', sel ? 'Model · ' + sel.model : 'Connect a model provider', 'key', 'full')}
        ${B('go:settings', 'Settings', 'Settings', 'full')}
      </div>
      <p class="mut center">Account-free. All data stays on this device.</p>
    </section>`;
    paint();
  },
};
App.pages.help = {
  render() {
    main.innerHTML = `<section class="narrow">${head('Help & Support', 'tools')}
      <div class="card" style="border:1px solid var(--line);border-radius:18px;padding:16px;background:var(--lift);margin-bottom:12px"><h3>1 · Connect a provider</h3><p class="mut">Open Model Providers, choose a provider such as OpenAI, Anthropic or Google Gemini, paste your API key, then tap Test &amp; fetch models. Pick the models you want and save.</p>${B('go:providers', 'Open Model Providers', 'key', 'soft')}</div>
      <div class="card" style="border:1px solid var(--line);border-radius:18px;padding:16px;background:var(--lift);margin-bottom:12px"><h3>2 · Chat with agent tools</h3><p class="mut">Ask questions, attach images or text files, and let the agent search the web, read pages and calculate. Choose Auto or Manual chat model in Settings → Chat model.</p>${B('newchat', 'Start a new chat', 'plus', 'soft')}</div>
      <div class="card" style="border:1px solid var(--line);border-radius:18px;padding:16px;background:var(--lift);margin-bottom:12px"><h3>3 · Voice and dictation</h3><p class="mut">Tap Call in the top bar to talk with your agent. For dictation, install a tinyasr speech model in Settings → Speech to text, then tap the mic in the message box. Calls use your phone's speech service.</p>${B('call', 'Start a voice call', 'Call', 'soft')}</div>
      <div class="card" style="border:1px solid var(--line);border-radius:18px;padding:16px;background:var(--lift)"><h3>4 · Privacy</h3><p class="mut">API keys stay in this app on this device. Requests go directly to the provider you selected. Export a backup from Settings to keep your chats and workspace.</p></div>
    </section>`;
    paint();
  },
};
App.pages.about = {
  render() {
    main.innerHTML = `<section class="narrow">${head('About', 'tools')}<div class="about"><agent-buddy></agent-buddy><h2>0vo</h2><p>Personal agent for Android</p><p class="mut">One place for providers, API keys and models. Real streaming chat, agent tools, voice and a workspace that stays on your phone.</p><small>Version ${esc(App.VERSION || '1.3.0')} · Built for Android</small></div></section>`;
    paint();
  },
};

/* ================= Workspace search ================= */
App.search = function () {
  openSheet('Search workspace', `<input id="globalFind" type="search" placeholder="Search chats, models, notes, goals…" aria-label="Search workspace" autocomplete="off"><div id="globalResults" style="margin-top:8px"></div>`, {
    after(el) {
      const inp = el.querySelector('#globalFind'), out = el.querySelector('#globalResults');
      const run = () => {
        const q = inp.value.trim().toLowerCase();
        if (!q) { out.innerHTML = `<small class="mut" style="display:block;padding:10px 4px">Type to search across 0vo.</small>`; return; }
        const groups = [];
        const add = (title, items, goAct) => { if (items.length) groups.push(`<div class="providerGroup">${title}</div>` + items.slice(0, 6).map(goAct).join('')); };
        add('Chats', App.db.chats.filter(c => !c.archived && (c.name || '').toLowerCase().includes(q)), c => B('chat:' + c.id, c.name, 'Chat', 'full'));
        add('Models', App.db.providers.flatMap(p => (p.models || []).filter(m => (m + ' ' + p.name).toLowerCase().includes(q)).map(m => ({ p, m }))), ({ p, m }) => B('usemodel:' + encodeURIComponent(p.id + '|' + m), m + ' · ' + p.name, 'key', 'full'));
        add('Library', App.db.library.filter(x => (x.name + ' ' + (x.content || '')).toLowerCase().includes(q)), x => B('lib:open:' + x.id, x.name, 'Library', 'full'));
        add('Ideas', App.db.ideas.filter(x => (x.name + ' ' + (x.desc || '')).toLowerCase().includes(q)), x => B('idea:edit:' + x.id, x.name, 'Ideas', 'full'));
        add('Goals', App.db.goals.filter(x => (x.name + ' ' + (x.desc || '')).toLowerCase().includes(q)), x => B('goal:edit:' + x.id, x.name, 'Goals', 'full'));
        add('Memories', App.db.memories.filter(x => (x.name + ' ' + (x.desc || '')).toLowerCase().includes(q)), x => B('mem:edit:' + x.id, x.name, 'Memories', 'full'));
        add('Projects', App.db.projects.filter(x => (x.name + ' ' + (x.desc || '')).toLowerCase().includes(q)), x => B('proj:edit:' + x.id, x.name, 'Projects', 'full'));
        out.innerHTML = groups.join('') || '<p class="mut" style="padding:10px 4px">Nothing found.</p>';
      };
      inp.oninput = run; run(); setTimeout(() => inp.focus(), 80);
    },
  });
};
App.actions.search = () => App.search();
})();
