// Workspace pages: Library, Ideas, Goals, Projects, Memories, Automation, Upcoming, Activity, Tools.
(() => {
'use strict';
const { $, $$, main, esc, uid, icon, B, I, opt, prefs, toast, openSheet, closeSheet, confirmSheet, render, go, save, paint, logActivity, fmtDate, fmtRelative, copyText, shareText, emptyPage, head } = App;
function upsert(list, item) { const i = list.findIndex(x => x.id === item.id); if (i >= 0) { list[i] = { ...list[i], ...item }; return list[i]; } list.unshift(item); return item; }
const todayISO = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toLocaleDateString('sv-SE'); };
const nlInput = (id, label, value = '', placeholder = '') => `<label>${esc(label)}<input id="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" maxlength="120"></label>`;
const areaInput = (id, label, value = '', rows = 3, placeholder = '') => `<label>${esc(label)}<textarea id="${id}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`;

/* ---------- shared list page ---------- */
function listPage(cfg) {
  return {
    render() {
      const add = cfg.add ? B(cfg.add, cfg.addLabel || 'New', 'plus', 'primary') : '';
      main.innerHTML = `<section><div class="bar"><div class="row" style="gap:6px;min-width:0">${cfg.back ? I('go:' + cfg.back, 'back', 'Back') : ''}<h1>${esc(cfg.title)}</h1></div><div class="headActions">${cfg.headActions || ''}${add}</div></div>
        ${cfg.intro ? `<p class="mut">${esc(cfg.intro)}</p>` : ''}
        ${cfg.tools === false ? '' : `<div class="toolbar"><input id="query" type="search" placeholder="Search ${esc(cfg.title.toLowerCase())}" aria-label="Search" value="${esc(uiSearch(cfg))}" autocomplete="off">${typeof cfg.filters === 'function' || (cfg.filters && cfg.filters.length) ? '<select id="filter" aria-label="Filter"></select>' : ''}<select id="sort" aria-label="Sort">${['Recent', 'A–Z', 'Oldest'].map(s => opt(s, s, uiSort())).join('')}</select>${cfg.layoutToggle ? I('lib:layout', 'Tools', 'Switch layout') : ''}</div>`}
        <div class="count" id="listCount"></div><div id="listBody"></div></section>`;
      paint(); bindList(cfg);
    },
  };
}
const uiSearch = () => App.uiState?.q || '';
const uiSort = () => App.uiState?.sort || 'Recent';
function bindList(cfg) {
  const q = $('#query'), f = $('#filter'), s = $('#sort');
  if (f) {
    const opts = ['All', ...(typeof cfg.filters === 'function' ? cfg.filters() : cfg.filters || [])];
    f.innerHTML = opts.map(o => opt(o, o, App.uiState.filter || 'All')).join('');
    f.onchange = () => { App.uiState.filter = f.value; refreshList(cfg); };
  }
  if (q) q.oninput = () => { App.uiState.q = q.value; refreshList(cfg); };
  if (s) s.onchange = () => { App.uiState.sort = s.value; refreshList(cfg); };
  refreshList(cfg);
}
function matchQ(hay, q) { return !q || String(hay || '').toLowerCase().includes(q.toLowerCase()); }
function sortItems(items, get) {
  const s = App.uiState.sort;
  return items.slice().sort((a, b) => s === 'A–Z' ? get(a).name.localeCompare(get(b).name) : s === 'Oldest' ? (a.createdAt || 0) - (b.createdAt || 0) : (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
}
function refreshList(cfg) {
  const wrap = $('#listBody'), count = $('#listCount'); if (!wrap) return;
  const { rows, text } = cfg.build(App.uiState.q || '', App.uiState.filter || 'All');
  wrap.innerHTML = rows || `<p class="empty" style="margin:6vh auto">${esc(text || 'Nothing here yet.')}</p>`;
  count.innerHTML = `<span>${cfg.count ? cfg.count() : ''}</span>`;
}

/* ---------- Library ---------- */
const libraryCfg = {
  title: 'Library', add: 'libAdd', addLabel: 'Add file', layoutToggle: true,
  intro: 'Saved responses and files you add. Everything stays on this device.',
  filters: () => { const k = new Set(App.db.library.map(x => x.collection || 'Personal')); return ['Saved responses', 'Files', ...k].filter((v, i, a) => a.indexOf(v) === i); },
  count: () => `${App.db.library.length} item${App.db.library.length === 1 ? '' : 's'}`,
  build(q, filter) {
    let items = App.db.library.filter(x => matchQ([x.name, x.content, x.format, x.collection].join(' '), q));
    if (filter && filter !== 'All') items = items.filter(x => x.collection === filter || (filter === 'Files' && x.kind === 'file') || (filter === 'Saved responses' && x.kind === 'response'));
    items = sortItems(items, x => x);
    if (!items.length) return { rows: '', text: q || (filter !== 'All' && filter) ? 'No items match.' : 'Nothing saved yet. Tap the bookmark on a response to save it here, or add a file.' };
    const grid = App.uiState.grid && !q && filter === 'All';
    if (grid) {
      return { rows: `<div class="catalog tiles">${items.map(x => `<article class="entry"><div class="entryTop"><span class="mark t${x.kind === 'file' ? 3 : 0}">${icon(x.kind === 'file' ? 'file' : 'Library')}</span><div class="grow"><strong>${esc(x.name)}</strong><small>${esc(x.format || 'TXT')} · ${esc(x.collection || 'Personal')} · ${esc(fmtDate(x.createdAt))}</small><small>${esc((x.content || '').replace(/\s+/g, ' ').slice(0, 110))}</small></div></div><div class="entryActions"><span class="signal">${x.kind === 'response' ? 'Saved response' : 'File'}</span>${B('lib:open:' + x.id, 'Open', 'next', 'direct')}${I('lib:del:' + x.id, 'trash', 'Delete')}</div></article>`).join('')}</div>` };
    }
    return { rows: `<div class="records">${items.map(x => `<article class="record"><button class="read" data-do="lib:open:${x.id}"><span class="mark t${x.kind === 'file' ? 3 : 0}">${icon(x.kind === 'file' ? 'file' : 'Library')}</span><span class="grow"><em>${esc(x.format || 'TXT')} · ${esc(x.collection || 'Personal')}</em><strong>${esc(x.name)}</strong><span class="desc">${esc(x.content || '')}</span><small>${esc(fmtDate(x.createdAt))}</small></span></button><div class="options">${I('lib:del:' + x.id, 'trash', 'Delete')}</div></article>`).join('')}</div>` };
  },
};
App.uiState = App.uiState || { q: '', filter: 'All', sort: 'Recent', grid: true };
App.pages.Library = listPage(libraryCfg);
const rebuildLibraryList = () => { if (App.page === 'Library') refreshList(libraryCfg); };
App.actions['lib:layout'] = () => { App.uiState.grid = !App.uiState.grid; rebuildLibraryList(); };
App.actions.libAdd = () => {
  App.onPickFiles = async files => {
    let added = 0;
    for (const f of files) {
      const text = await f.text().catch(() => '');
      if (!text) { toast('Could not read ' + f.name); continue; }
      App.db.library.unshift({ id: uid(), name: f.name, kind: 'file', format: (f.name.split('.').pop() || 'TXT').toUpperCase().slice(0, 6), content: text.slice(0, 200000), mime: f.type || 'text/plain', collection: 'Files', createdAt: Date.now() });
      added++;
    }
    save(); if (App.page === 'Library') render(); toast(added ? added + ' file' + (added > 1 ? 's' : '') + ' added' : 'No readable text files');
  };
  $('#pick').accept = '.txt,.md,.json,.csv,.js,.ts,.py,.html,.css,.xml,.yml,.yaml,.log,.sql,.sh';
  $('#pick').click();
};
App.actions.lib = ([sub, id]) => {
  const x = App.db.library.find(i => i.id === id); if (!x) return;
  if (sub === 'open') {
    const body = `<p class="mut" style="margin-bottom:8px">${esc(x.format || 'TXT')} · ${esc(x.collection || 'Personal')} · ${esc(fmtDate(x.createdAt))}</p><div class="card" style="border:1px solid var(--line);border-radius:16px;padding:14px;background:var(--surface)"><div class="prose">${x.kind === 'response' ? window.MD.render(x.content || '') : `<pre style="white-space:pre-wrap;margin:0;font:13px/1.6 ui-monospace,monospace">${esc((x.content || '').slice(0, 30000))}</pre>`}</div></div>`;
    openSheet(x.name, body, { foot: `${B('libcopy:' + id, 'Copy', 'copy', 'soft')}${B('libshare:' + id, 'Share', 'share', 'soft')}${B('libdel:' + id, 'Delete', 'trash', 'danger')}` });
  }
};
App.actions.libcopy = ([id]) => { const x = App.db.library.find(i => i.id === id); if (x) copyText(x.content || ''); };
App.actions.libshare = ([id]) => { const x = App.db.library.find(i => i.id === id); if (x) shareText(x.content || '', x.name); };
App.actions.libdel = ([id]) => {
  confirmSheet('Delete item?', 'This removes the item from your Library.', () => {
    App.db.library = App.db.library.filter(i => i.id !== id);
    App.db.chats.forEach(c => c.messages.forEach(m => { if (m.savedId === id) m.savedId = ''; }));
    save(); closeSheet(); render(); toast('Deleted');
  }, 'Delete');
};

/* ---------- Ideas ---------- */
const ideasCfg = {
  title: 'Ideas', add: 'idea:new', addLabel: 'New idea', filters: ['Saved', 'Unsaved'],
  intro: 'Quick notes and sparks. Save the ones worth keeping.',
  build(q, filter) {
    let items = App.db.ideas.filter(x => matchQ([x.name, x.desc, x.category].join(' '), q));
    if (filter === 'Saved') items = items.filter(x => x.saved); if (filter === 'Unsaved') items = items.filter(x => !x.saved);
    items = sortItems(items, x => x);
    if (!items.length) return { rows: '', text: q ? 'No ideas match.' : 'No ideas yet. Capture the next one.' };
    return { rows: `<div class="records ideas">${items.map(x => `<article class="record"><button class="read" data-do="idea:edit:${x.id}"><span class="mark t${x.saved ? 0 : 2}">${icon('Ideas')}</span><span class="grow"><em>${esc(x.category || 'Idea')}</em><strong>${esc(x.name)}</strong>${x.desc ? `<span class="desc">${esc(x.desc)}</span>` : ''}<small>${esc(fmtDate(x.createdAt))}</small></span></button><div class="options">${I('idea:toggle:' + x.id, 'star', x.saved ? 'Unsave' : 'Save', x.saved ? 'active filled' : '')}${I('idea:del:' + x.id, 'trash', 'Delete')}</div></article>`).join('')}</div>` };
  },
};
App.pages.Ideas = listPage(ideasCfg);
App.actions.idea = ([sub, id]) => {
  const x = App.db.ideas.find(i => i.id === id);
  if (sub === 'new' || sub === 'edit') {
    const g = x || { name: '', desc: '', category: 'Idea', saved: false };
    openSheet(x ? 'Edit idea' : 'New idea', nlInput('idName', 'Title', g.name) + areaInput('idDesc', 'Details', g.desc, 4) + `<label>Category<select id="idCat">${['Idea', 'Project', 'Learning', 'Content', 'Life'].map(c => opt(c, c, g.category)).join('')}</select></label>`,
      { foot: `${x ? B('idea:del:' + id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="idSave">Save</button>`, after(el) { el.querySelector('#idName').focus(); el.querySelector('#idSave').onclick = () => { const name = el.querySelector('#idName').value.trim(); if (!name) return toast('Enter a title'); upsert(App.db.ideas, { id: x?.id || uid(), name, desc: el.querySelector('#idDesc').value.trim(), category: el.querySelector('#idCat').value, saved: x?.saved || false, createdAt: x?.createdAt || Date.now(), updatedAt: Date.now() }); save(); closeSheet(); render(); toast('Idea saved'); }; } });
  }
};
App.actions['idea:toggle'] = ([id]) => { const x = App.db.ideas.find(i => i.id === id); if (!x) return; x.saved = !x.saved; save(); render(); };
App.actions['idea:del'] = ([id]) => { confirmSheet('Delete idea?', 'This cannot be undone.', () => { App.db.ideas = App.db.ideas.filter(i => i.id !== id); save(); render(); toast('Deleted'); }, 'Delete'); };

/* ---------- Goals ---------- */
function goalProgress(g) { return g.tasks?.length ? Math.round(100 * g.tasks.filter(t => t.done).length / g.tasks.length) : (g.done ? 100 : 0); }
const goalsCfg = {
  title: 'Goals', add: 'goal:new', addLabel: 'New goal', filters: ['Active', 'Completed'],
  intro: 'Track outcomes with small, checkable steps.',
  build(q, filter) {
    let items = App.db.goals.filter(x => matchQ([x.name, x.desc].join(' '), q));
    if (filter === 'Active') items = items.filter(x => !x.done); if (filter === 'Completed') items = items.filter(x => x.done);
    items = sortItems(items, x => x);
    if (!items.length) return { rows: '', text: q || filter !== 'All' ? 'No goals match.' : 'No goals yet. Add one and break it into steps.' };
    return { rows: `<div class="records goals">${items.map(x => { const pr = goalProgress(x); const steps = x.tasks || []; return `<article class="record ${x.done ? 'done' : ''}"><button class="read" data-do="goal:edit:${x.id}"><span class="mark">${icon('check')}</span><span class="grow"><em>${esc(x.done ? 'Completed' : (x.priority || 'Medium') + ' priority')} · Due ${esc(fmtDate(x.due))}</em><strong>${esc(x.name)}</strong>${x.desc ? `<span class="desc">${esc(x.desc)}</span>` : ''}<div class="progress"><i style="width:${pr}%"></i></div><small>${pr}% complete · ${steps.filter(t => t.done).length}/${steps.length} steps</small></span></button><div class="options">${I('goal:toggle:' + x.id, 'check', x.done ? 'Reopen' : 'Complete')}${I('goal:del:' + x.id, 'trash', 'Delete')}</div></article>`; }).join('')}</div>` };
  },
};
App.pages.Goals = listPage(goalsCfg);
function goalSheet(x) {
  const g = x ? JSON.parse(JSON.stringify(x)) : { id: uid(), name: '', desc: '', due: todayISO(7), priority: 'Medium', tasks: [], done: false, createdAt: Date.now() };
  const isNew = !x;
  function draw() {
    const body = nlInput('glName', 'Goal', g.name, 'e.g. Launch my portfolio') + areaInput('glDesc', 'Why it matters', g.desc, 2) +
      `<div class="setupGrid"><label>Due date<input id="glDue" type="date" value="${esc(g.due)}"></label><label>Priority<select id="glPrio">${['High', 'Medium', 'Low'].map(p => opt(p, p, g.priority)).join('')}</select></label></div>
      <h4 style="margin-left:0">Steps</h4><div id="glTasks">${g.tasks.map((t, i) => `<label class="checkboxRow"><input type="checkbox" data-gtask="${i}" ${t.done ? 'checked' : ''}><span class="${t.done ? 'mut' : ''}" style="${t.done ? 'text-decoration:line-through' : ''}">${esc(t.name)}</span></label>`).join('') || '<small class="mut">No steps yet.</small>'}</div>
      <div class="row" style="margin-top:8px"><input id="glNewTask" placeholder="Add a step" autocomplete="off"><button type="button" class="soft" id="glAddTask">Add</button></div>`;
    openSheet(isNew ? 'New goal' : g.name || 'Goal', body, {
      foot: `${x ? B('goal:del:' + x.id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="glSave">Save goal</button>`,
      after(el) {
        const readTop = () => { const n = el.querySelector('#glName'); if (n) { g.name = n.value; g.desc = el.querySelector('#glDesc').value; g.due = el.querySelector('#glDue').value; g.priority = el.querySelector('#glPrio').value; } };
        el.querySelector('#glAddTask').onclick = () => {
          readTop(); const nt = el.querySelector('#glNewTask'); const v = nt.value.trim(); if (!v) return; g.tasks.push({ name: v, done: false }); g.done = false; draw();
        };
        el.querySelectorAll('[data-gtask]').forEach(cb => cb.onchange = () => { readTop(); g.tasks[+cb.dataset.gtask].done = cb.checked; g.done = g.tasks.length && g.tasks.every(t => t.done); draw(); });
        el.querySelector('#glSave').onclick = () => {
          readTop(); if (!g.name.trim()) return toast('Enter a goal name');
          g.tasks.forEach((t, i) => { const cb = el.querySelector(`[data-gtask="${i}"]`); if (cb) t.done = cb.checked; });
          g.done = g.tasks.length ? g.tasks.every(t => t.done) : false; g.updatedAt = Date.now();
          upsert(App.db.goals, { ...g, name: g.name.trim() }); save(); closeSheet(); render(); toast('Goal saved');
        };
      },
    });
  }
  draw();
}
App.actions.goal = ([sub, id]) => {
  const x = App.db.goals.find(i => i.id === id);
  if (sub === 'new') goalSheet(null);
  else if (sub === 'edit' && x) goalSheet(x);
};
App.actions['goal:toggle'] = ([id]) => { const g = App.db.goals.find(i => i.id === id); if (!g) return; g.done = !g.done; (g.tasks || []).forEach(t => t.done = g.done); g.updatedAt = Date.now(); save(); render(); toast(g.done ? 'Goal completed' : 'Goal reopened'); };
App.actions['goal:del'] = ([id]) => { confirmSheet('Delete goal?', 'The goal and its steps will be removed.', () => { App.db.goals = App.db.goals.filter(i => i.id !== id); save(); closeSheet(); render(); toast('Deleted'); }, 'Delete'); };

/* ---------- Memories ---------- */
const memoriesCfg = {
  title: 'Memories', add: 'mem:new', addLabel: 'New memory', back: 'tools',
  intro: 'Your assistant remembers these facts and preferences in every chat. 0vo saves important facts on its own; you can edit or delete any of them.',
  filters: ['Pinned', 'Preferences', 'Facts', 'Projects'],
  build(q, filter) {
    let items = App.db.memories.filter(x => matchQ([x.name, x.desc, x.category].join(' '), q));
    if (filter === 'Pinned') items = items.filter(x => x.pinned); else if (['Preferences', 'Facts', 'Projects'].includes(filter)) items = items.filter(x => x.category === filter);
    items = sortItems(items, x => x).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    if (!items.length) return { rows: '', text: q ? 'No memories match.' : 'No memories yet. 0vo will add important facts after a chat, or tap New memory.' };
    return { rows: `<div class="records memories">${items.map(x => `<article class="record"><button class="read" data-do="mem:edit:${x.id}"><span class="grow"><em>${esc(x.category || 'Facts')}${x.source === 'ai' ? ' · <span class="aiTag">AI</span>' : ''}</em><strong>${esc(x.name)}</strong>${x.desc ? `<span class="desc">${esc(x.desc)}</span>` : ''}<small>${esc(fmtDate(x.createdAt))}</small></span></button><div class="options">${I('mem:pin:' + x.id, 'pin', 'Pin', x.pinned ? 'active' : '')}${I('mem:del:' + x.id, 'trash', 'Delete')}</div></article>`).join('')}</div>` };
  },
};
App.pages.memories = listPage(memoriesCfg);
App.actions.mem = ([sub, id]) => {
  const x = App.db.memories.find(i => i.id === id);
  if (sub === 'new' || sub === 'edit') {
    const m = x || { name: '', desc: '', category: 'Facts', pinned: false };
    openSheet(x ? 'Edit memory' : 'New memory', nlInput('mmName', 'Title', m.name, 'e.g. Prefer short answers') + areaInput('mmDesc', 'Detail', m.desc, 3) + `<label>Category<select id="mmCat">${['Preferences', 'Facts', 'Projects'].map(c => opt(c, c, m.category)).join('')}</select></label><label class="checkboxRow"><input id="mmPin" type="checkbox" ${m.pinned ? 'checked' : ''}>Pin this memory</label><p class="hint">Memories are shared with the model in every chat. You can turn this off in Settings → Chat.</p>`,
      { foot: `${x ? B('mem:del:' + id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="mmSave">Save memory</button>`, after(el) { el.querySelector('#mmName').focus(); el.querySelector('#mmSave').onclick = () => { const name = el.querySelector('#mmName').value.trim(); if (!name) return toast('Enter a title'); upsert(App.db.memories, { id: x?.id || uid(), name, desc: el.querySelector('#mmDesc').value.trim(), category: el.querySelector('#mmCat').value, pinned: el.querySelector('#mmPin').checked, source: x?.source || 'you', createdAt: x?.createdAt || Date.now(), updatedAt: Date.now() }); save(); closeSheet(); render(); toast('Memory saved'); }; } });
  }
};
App.actions['mem:pin'] = ([id]) => { const m = App.db.memories.find(i => i.id === id); if (!m) return; m.pinned = !m.pinned; save(); render(); };
App.actions['mem:del'] = ([id]) => { confirmSheet('Delete memory?', 'The assistant will no longer see it.', () => { App.db.memories = App.db.memories.filter(i => i.id !== id); save(); render(); toast('Deleted'); }, 'Delete'); };

/* ---------- Projects ---------- */
function projectChats(p) { return App.db.chats.filter(c => !c.archived && (c.projectId === p.id || p.chatId === c.id)); }
const projectsCfg = {
  title: 'Projects', add: 'proj:new', addLabel: 'New project', back: 'tools',
  intro: 'Group chats, files and instructions for a piece of work. Project instructions and files are shared with every chat in the project.',
  build(q) {
    let items = App.db.projects.filter(x => matchQ([x.name, x.desc, x.instructions].join(' '), q));
    items = sortItems(items, x => x);
    if (!items.length) return { rows: '', text: q ? 'No projects match.' : 'No projects yet. Create one to give a chat shared context.' };
    return { rows: `<div class="catalog cols">${items.map(x => { const chats = projectChats(x); return `<article class="entry"><div class="entryTop"><span class="mark brandMark">${icon('Projects')}</span><div class="grow"><strong>${esc(x.name)}</strong><small>${esc(x.desc || 'No description')}</small><small>${chats.length} chat${chats.length === 1 ? '' : 's'} · ${(x.files || []).length} file${(x.files || []).length === 1 ? '' : 's'}</small></div></div><div class="entryActions"><span class="signal">${esc(fmtDate(x.createdAt))}</span>${I('proj:chat:' + x.id, 'plus', 'New chat in project')}${B('proj:edit:' + x.id, 'Open', 'next', 'direct')}${I('proj:del:' + x.id, 'trash', 'Delete')}</div></article>`; }).join('')}</div>` };
  },
};
App.pages.projects = listPage(projectsCfg);
App.actions.proj = ([sub, id]) => {
  const x = App.db.projects.find(i => i.id === id);
  if (sub === 'chat' && x) {
    const c = { id: uid(), name: 'New chat', messages: [], projectId: x.id, createdAt: Date.now(), updatedAt: Date.now() };
    App.db.chats.unshift(c); App.db.currentChatId = c.id; save(); go('Chat'); toast('New chat in ' + x.name); return;
  }
  if (sub === 'new' || sub === 'edit') {
    const p = x || { name: '', desc: '', instructions: '', chatId: '', files: [] };
    const chats = App.db.chats.filter(c => !c.archived).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const linked = new Set(chats.filter(c => c.projectId === p.id || (p.chatId && c.id === p.chatId)).map(c => c.id));
    const lib = App.db.library.filter(l => l.content);
    const body = nlInput('pjName', 'Project name', p.name) + areaInput('pjDesc', 'Description', p.desc, 2) + areaInput('pjInstr', 'Instructions for the assistant', p.instructions, 3, 'Shared with every chat in this project') +
      `<h4 style="margin-left:0">Chats in this project</h4>${chats.length ? `<div class="modelPickList">${chats.slice(0, 80).map(c => `<label><input type="checkbox" data-pjchat="${c.id}" ${linked.has(c.id) ? 'checked' : ''}><span>${esc(c.name || 'New chat')}</span></label>`).join('')}</div>` : '<small class="mut">No chats yet. Save the project, then tap the plus button on its card.</small>'}` +
      `<h4 style="margin-left:0">Files</h4>${lib.length ? `<div class="modelPickList">${lib.slice(0, 60).map(l => `<label><input type="checkbox" data-pjfile="${l.id}" ${p.files?.includes(l.id) ? 'checked' : ''}><span>${esc(l.name)}</span></label>`).join('')}</div>` : '<small class="mut">Add files in Library first.</small>'}${x ? `<div class="row" style="margin-top:10px">${B('proj:chat:' + x.id, 'Start a chat in this project', 'plus', 'soft grow')}</div>` : ''}`;
    openSheet(x ? 'Project' : 'New project', body, {
      foot: `${x ? B('proj:del:' + x.id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="pjSave">Save project</button>`,
      after(el) {
        el.querySelector('#pjName').focus();
        el.querySelector('#pjSave').onclick = () => {
          const name = el.querySelector('#pjName').value.trim(); if (!name) return toast('Enter a project name');
          const pid = x?.id || uid();
          const pickedChats = new Set([...el.querySelectorAll('[data-pjchat]:checked')].map(c => c.dataset.pjchat));
          const files = [...el.querySelectorAll('[data-pjfile]:checked')].map(c => c.dataset.pjfile);
          for (const c of App.db.chats) {
            if (pickedChats.has(c.id)) { c.projectId = pid; App.db.projects.forEach(o => { if (o.id !== pid && o.chatId === c.id) o.chatId = ''; }); }
            else if (c.projectId === pid || (x?.chatId && c.id === x.chatId)) delete c.projectId;
          }
          upsert(App.db.projects, { id: pid, name, desc: el.querySelector('#pjDesc').value.trim(), instructions: el.querySelector('#pjInstr').value.trim(), chatId: [...pickedChats][0] || '', files, createdAt: x?.createdAt || Date.now(), updatedAt: Date.now() });
          save(); closeSheet(); render(); toast('Project saved');
        };
      },
    });
  }
};
App.actions['proj:del'] = ([id]) => { confirmSheet('Delete project?', 'Linked chats stay in your history.', () => { App.db.projects = App.db.projects.filter(i => i.id !== id); save(); closeSheet(); render(); toast('Deleted'); }, 'Delete'); };

/* ---------- Automations ---------- */
const AUTO_TRIGGERS = [
  ['Manual', 'Manual only'], ['Daily', 'Daily'], ['Every 6 hours', 'Every 6 hours when 0vo opens'], ['Every 12 hours', 'Every 12 hours when 0vo opens'],
];
const AUTO_LABEL = Object.fromEntries(AUTO_TRIGGERS);
const describeAuto = a => (AUTO_LABEL[a.trigger] || a.trigger || 'Manual') + (a.trigger === 'Daily' && a.time ? ' at ' + a.time : '');
const autoCfg = {
  title: 'Automation', add: 'auto:new', addLabel: 'New automation', back: 'tools',
  intro: 'Run a saved prompt in a new chat. Daily and timed automations run while 0vo is open and the time is due. Ask in chat to create or cancel one.',
  build(q) {
    let items = App.db.automations.filter(x => matchQ([x.name, x.prompt].join(' '), q));
    items = sortItems(items, x => x);
    if (!items.length) return { rows: '', text: q ? 'No automations match.' : 'No automations yet. Save a prompt you run often, or schedule a daily briefing.' };
    return { rows: `<div class="records automation">${items.map(x => `<article class="record"><button class="read" data-do="auto:edit:${x.id}"><span class="mark t1">${icon('bolt')}</span><span class="grow"><em>${x.enabled ? 'Enabled' : 'Disabled'} · ${esc(describeAuto(x))}</em><strong>${esc(x.name)}</strong><span class="desc">${esc(x.prompt || '')}</span><small>${x.lastRun ? 'Last run ' + esc(fmtRelative(x.lastRun)) : 'Never run'}</small></span></button><div class="options">${I('auto:run:' + x.id, 'play', 'Run now')}${I('auto:toggle:' + x.id, 'pause', x.enabled ? 'Disable' : 'Enable')}${I('auto:del:' + x.id, 'trash', 'Delete')}</div></article>`).join('')}</div>` };
  },
};
App.pages.automation = listPage(autoCfg);
App.actions.auto = ([sub, id]) => {
  const x = App.db.automations.find(i => i.id === id);
  if (sub === 'new' || sub === 'edit') {
    const a = x || { name: '', prompt: '', trigger: 'Manual', time: '', enabled: true };
    openSheet(x ? 'Edit automation' : 'New automation', nlInput('auName', 'Name', a.name, 'e.g. Morning briefing') + areaInput('auPrompt', 'Prompt', a.prompt, 4, 'What should the assistant do?') + `<label>Trigger<select id="auTrig">${AUTO_TRIGGERS.map(([v, l]) => opt(v, l, a.trigger)).join('')}</select></label><label>Time for daily runs (optional)<input id="auTime" type="time" value="${esc(a.time || '')}"></label><label class="checkboxRow"><input id="auEnabled" type="checkbox" ${a.enabled ? 'checked' : ''}>Enabled</label><p class="hint">Daily runs once a day: at the set time if 0vo is open, or next time you open it. Tap the play button on the card to run it now.</p>`,
      { foot: `${x ? B('auto:del:' + x.id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="auSave">Save automation</button>`, after(el) { el.querySelector('#auName').focus(); el.querySelector('#auSave').onclick = () => { const name = el.querySelector('#auName').value.trim(), prompt = el.querySelector('#auPrompt').value.trim(); if (!name || !prompt) return toast('Enter a name and a prompt'); const trig = el.querySelector('#auTrig').value; upsert(App.db.automations, { id: x?.id || uid(), name, prompt, trigger: trig, time: trig === 'Daily' ? el.querySelector('#auTime').value : '', enabled: el.querySelector('#auEnabled').checked, lastRun: x?.lastRun || 0, createdAt: x?.createdAt || Date.now(), updatedAt: Date.now() }); save(); closeSheet(); render(); toast('Automation saved'); }; } });
  }
};
App.actions['auto:run'] = ([id]) => runAutomation(id);
App.actions['auto:toggle'] = ([id]) => { const a = App.db.automations.find(i => i.id === id); if (!a) return; a.enabled = !a.enabled; save(); render(); toast(a.enabled ? 'Enabled' : 'Disabled'); };
App.actions['auto:del'] = ([id]) => { confirmSheet('Delete automation?', 'This cannot be undone.', () => { App.db.automations = App.db.automations.filter(i => i.id !== id); save(); closeSheet(); render(); toast('Deleted'); }, 'Delete'); };
function runAutomation(id, silent = false) {
  const a = App.db.automations.find(i => i.id === id); if (!a) return;
  if (!a.enabled) { if (!silent) toast('Enable the automation first'); return; }
  if (App.active) { if (!silent) toast('Finish the current response first'); return; }
  if (!App.modelSelection()) { if (!silent) { toast('Add a model provider first'); go('providers'); } return; }
  if (!silent) closeSheet();
  const c = { id: uid(), name: a.name, messages: [], automationId: a.id, createdAt: Date.now(), updatedAt: Date.now() };
  App.db.chats.unshift(c); App.db.currentChatId = c.id; a.lastRun = Date.now(); save();
  logActivity('Automation · ' + a.name);
  go('Chat');
  setTimeout(() => App.chat.send(a.prompt, []), 80);
}
App.runAutomation = runAutomation;
function automationDue(a) {
  if (!a.enabled || !a.trigger || a.trigger === 'Manual') return false;
  if (!a.lastRun) return true;
  if (a.trigger === 'Daily') {
    const ranToday = new Date(a.lastRun).toLocaleDateString('sv-SE') === todayISO();
    if (ranToday) return false;
    if (!a.time) return true;
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() >= (+a.time.split(':')[0]) * 60 + (+a.time.split(':')[1] || 0);
  }
  const every = a.trigger === 'Every 6 hours' ? 6 * 3600e3 : a.trigger === 'Every 12 hours' ? 12 * 3600e3 : 0;
  return every > 0 && Date.now() - a.lastRun >= every;
}
App.automationDue = automationDue;
function refreshRepeatTasks() {
  const today = todayISO();
  let changed = false;
  for (const t of App.db.tasks || []) {
    if (!t.repeat || t.repeat === 'none') continue;
    if (t.done && t.due && t.due <= today) { t.done = false; changed = true; }
    if (t.done && !t.due && t.lastDone && new Date(t.lastDone).toLocaleDateString('sv-SE') !== today) { t.done = false; changed = true; }
  }
  if (changed) save();
  return changed;
}
App.refreshRepeatTasks = refreshRepeatTasks;
App.runDueAutomations = () => {
  refreshRepeatTasks();
  for (const a of App.db.automations) if (automationDue(a)) { runAutomation(a.id, true); break; }
};
App.runDailyAutomations = App.runDueAutomations;
setInterval(() => { if (document.hidden || document.querySelector('dialog[open]')) return; refreshRepeatTasks(); App.runDueAutomations(); }, 60000);

/* ---------- Tasks ---------- */
const taskMeta = t => { const over = !t.done && t.due && t.due < todayISO(); const parts = []; if (t.due) parts.push((over ? 'Overdue · ' : t.done ? '' : 'Due ') + fmtDate(t.due)); if (t.repeat && t.repeat !== 'none') parts.push(t.repeat === 'daily' ? 'Every day' : 'Every week'); return { over, text: parts.filter(Boolean).join(' · ') || 'No due date' }; };
function taskSheet(x) {
  const t = x || { name: '', due: '', repeat: 'none', note: '', done: false };
  const body = nlInput('tkName', 'Task', t.name, 'e.g. Send the weekly report') +
    `<div class="setupGrid"><label>Due date<input id="tkDue" type="date" value="${esc(t.due || '')}"></label><label>Repeat<select id="tkRepeat">${opt('none', 'Does not repeat', t.repeat || 'none')}${opt('daily', 'Every day', t.repeat || 'none')}${opt('weekly', 'Every week', t.repeat || 'none')}</select></label></div>` +
    areaInput('tkNote', 'Note (optional)', t.note || '', 2) +
    `<p class="hint">Repeating tasks come back on their own. To run a daily prompt in a new chat, use Automation.</p>`;
  openSheet(x ? 'Edit task' : 'New task', body, {
    foot: `${x ? B('task:del:' + x.id, 'Delete', 'trash', 'danger') : ''}<button class="primary grow" type="button" id="tkSave">Save task</button>`,
    after(el) {
      el.querySelector('#tkName').focus();
      el.querySelector('#tkSave').onclick = () => {
        const name = el.querySelector('#tkName').value.trim(); if (!name) return toast('Enter a task name');
        const rep = el.querySelector('#tkRepeat').value; let due = el.querySelector('#tkDue').value;
        if (!due && rep !== 'none') due = todayISO();
        upsert(App.db.tasks, { id: x?.id || uid(), name, due, repeat: rep, note: el.querySelector('#tkNote').value.trim(), done: x?.done || false, lastDone: x?.lastDone || 0, createdAt: x?.createdAt || Date.now(), updatedAt: Date.now() });
        save(); closeSheet(); render(); toast('Task saved');
      };
    },
  });
}
function finishTask(t) {
  if (t.repeat && t.repeat !== 'none') {
    const d = new Date(); d.setDate(d.getDate() + (t.repeat === 'daily' ? 1 : 7));
    t.due = d.toLocaleDateString('sv-SE'); t.done = true;
  } else t.done = true;
  t.lastDone = Date.now(); t.updatedAt = Date.now();
  return t.repeat && t.repeat !== 'none' ? `Done. Next on ${t.due}.` : 'Done.';
}
App.finishTask = finishTask;
const tasksCfg = {
  title: 'Tasks', add: 'task:new', addLabel: 'New task', back: 'tools', filters: ['Open', 'Done', 'Repeating'],
  intro: 'Small things to do. Ask 0vo in chat to add or complete a task. Repeating tasks come back on their own.',
  build(q, filter) {
    let items = App.db.tasks.filter(x => matchQ([x.name, x.note].join(' '), q));
    if (filter === 'Open') items = items.filter(x => !x.done);
    if (filter === 'Done') items = items.filter(x => x.done);
    if (filter === 'Repeating') items = items.filter(x => x.repeat && x.repeat !== 'none');
    items = items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31')) || (b.createdAt || 0) - (a.createdAt || 0));
    if (!items.length) return { rows: '', text: q || filter !== 'All' ? 'No tasks match.' : 'No tasks yet. Add one, or ask 0vo in chat.' };
    return { rows: `<div class="records tasks">${items.map(x => { const m = taskMeta(x); return `<article class="record task ${x.done ? 'done' : ''}"><button class="read" data-do="task:edit:${x.id}"><span class="mark ${x.done ? 'tDone' : 'tTask'}">${icon(x.done ? 'check' : 'time')}</span><span class="grow"><em class="${m.over ? 'over' : ''}">${esc(m.text)}</em><strong class="${x.done ? 'mut' : ''}">${esc(x.name)}</strong>${x.note ? `<span class="desc">${esc(x.note)}</span>` : ''}</span></button><div class="options">${I('task:toggle:' + x.id, 'check', x.done ? 'Reopen' : 'Complete', x.done ? 'active' : '')}${I('task:del:' + x.id, 'trash', 'Delete')}</div></article>`; }).join('')}</div>` };
  },
};
App.pages.tasks = listPage(tasksCfg);
App.actions.task = ([sub, id]) => { const x = App.db.tasks.find(i => i.id === id); if (sub === 'new') taskSheet(null); else if (sub === 'edit' && x) taskSheet(x); };
App.actions['task:toggle'] = ([id]) => {
  const t = App.db.tasks.find(i => i.id === id); if (!t) return;
  if (t.done) { t.done = false; if (t.repeat && t.repeat !== 'none' && t.due && t.due > todayISO()) t.due = todayISO(); t.updatedAt = Date.now(); }
  else finishTask(t);
  save(); render();
};
App.actions['task:del'] = ([id]) => { confirmSheet('Delete task?', 'This cannot be undone.', () => { App.db.tasks = App.db.tasks.filter(i => i.id !== id); save(); closeSheet(); render(); toast('Deleted'); }, 'Delete'); };

/* ---------- Upcoming & Activity ---------- */
App.pages.upcoming = {
  render() {
    refreshRepeatTasks();
    const today = todayISO();
    const tasks = App.db.tasks.filter(t => !t.done).sort((a, b) => String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31')));
    const goals = App.db.goals.filter(g => !g.done).sort((a, b) => String(a.due).localeCompare(String(b.due)));
    const events = (App.db.events || []).filter(e => String(e.endDate || e.date) >= today).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 8);
    main.innerHTML = `<section class="narrow"><div class="bar"><div class="row" style="gap:6px"><button class="icon" type="button" data-do="go:tools" aria-label="Back">${icon('back')}</button><h1>Upcoming</h1></div><div class="headActions">${I('task:new', 'plus', 'New task')}${I('go:calendar', 'Upcoming', 'Calendar')}</div></div>
      ${!tasks.length && !goals.length && !events.length ? emptyPage('All caught up', 'No open tasks, goals or events.', B('task:new', 'New task', 'plus', 'soft')) : ''}
      ${events.length ? `<h4 class="groupTitle">Calendar<span class="badge">${events.length}</span></h4><div class="calAgenda">${events.map(e => `<button type="button" class="calAgendaRow" data-do="cal:event:${e.id}"><span class="calStripe" style="background:var(--a)"></span><span class="grow" style="text-align:left"><strong>${esc(e.title)}</strong><small>${e.allDay ? 'All day' : esc(String(e.startTime || '').slice(0, 5))} · ${esc(fmtDate(new Date(e.date + 'T12:00:00')))}</small></span></button>`).join('')}</div>` : ''}
      ${tasks.length ? `<h4 class="groupTitle">Tasks<span class="badge">${tasks.length}</span></h4><div class="records tasks">${tasks.map(t => { const m = taskMeta(t); return `<article class="record task"><button class="read" data-do="task:edit:${t.id}"><span class="mark tTask">${icon('time')}</span><span class="grow"><em class="${m.over ? 'over' : ''}">${esc(m.text)}</em><strong>${esc(t.name)}</strong>${t.note ? `<span class="desc">${esc(t.note)}</span>` : ''}</span></button><div class="options">${I('task:toggle:' + t.id, 'check', 'Complete')}</div></article>`; }).join('')}</div>` : ''}
      ${goals.length ? `<h4 class="groupTitle">Goals<span class="badge">${goals.length}</span></h4>${goals.map(g => `<div class="card" style="border:1px solid var(--line);border-radius:18px;padding:15px;margin:10px 0;background:var(--lift)"><b style="font-size:12px;color:var(--mut)">Due ${esc(fmtDate(g.due))} · ${esc(g.priority || 'Medium')}</b>${B('goal:edit:' + g.id, g.name, 'Upcoming', 'full')}<small>${esc((g.tasks || []).filter(t => !t.done).map(t => t.name).join(' · ') || 'No open steps')}</small></div>`).join('')}` : ''}
      ${tasks.length && !goals.length ? `<div class="row" style="margin-top:12px">${B('go:goals', 'Open Goals', 'Goals', 'soft grow')}</div>` : ''}
      <div class="row" style="margin-top:12px">${B('go:calendar', 'Open Calendar', 'Upcoming', 'soft grow')}</div></section>`;
    paint();
  },
};
App.pages.activity = {
  render() {
    const rows = App.db.activity;
    main.innerHTML = `<section><div class="bar"><div class="row" style="gap:6px"><button class="icon" type="button" data-do="go:tools" aria-label="Back">${icon('back')}</button><h1>Recent Activity</h1></div></div>
      ${rows.length ? rows.map(x => `<div class="card" style="border:0;border-bottom:1px solid var(--line);border-radius:0;padding:12px 2px;display:flex;gap:10px;align-items:center"><span class="mark" style="width:34px;height:34px;border-radius:11px">${icon('time')}</span><div class="grow"><div style="font-size:14.5px">${esc(x.text)}</div><small>${esc(fmtDate(x.ts))} · ${esc(App.fmtTime(x.ts))}</small></div></div>`).join('') : emptyPage('No activity yet', 'Your recent actions will appear here.')}</section>`;
    paint();
  },
};

/* ---------- Tools home ---------- */
const toolGroups = [
  ['AI', [['providers', 'Model Providers', 'API keys, providers and models', 'key']]],
  ['Workspace', [
    ['calendar', 'Calendar', 'Plan events on a month, week and day view', 'Upcoming'],
    ['projects', 'Projects', 'Shared context for chats and files', 'Projects'],
    ['memories', 'Memories', 'What your assistant remembers', 'Memories'],
    ['tasks', 'Tasks', 'To-dos with due dates and repeats', 'check'],
    ['automation', 'Automation', 'Run saved prompts as new chats', 'bolt'],
    ['goals', 'Goals', 'Track outcomes with steps', 'Goals'],
    ['upcoming', 'Upcoming', 'Open tasks and goals by due date', 'Upcoming'],
    ['activity', 'Recent Activity', 'What you did in 0vo', 'time'],
  ]],
  ['Assistant', [
    ['appearance', 'Assistant Appearance', `${prefs.name || 'Ovo'} · ${prefs.expression || 'idle'}`, 'person'],
    ['__call', 'Voice call', 'Talk to your agent with real speech', 'Call'],
  ]],
  ['Connect', [
    ['connections', 'Connections', 'Gmail, Google Tasks, Sheets, Calendar and Drive', 'web'],
  ]],
  ['App', [
    ['update', 'App Updates', 'Check GitHub releases and install a new version', 'download'],
    ['settings', 'Settings', 'Theme, chat behaviour and data', 'Settings'],
    ['help', 'Help & Support', 'How to connect and use 0vo', 'info'],
    ['about', 'About 0vo', 'Version and credits', 'Memories'],
  ]],
];
App.pages.Tools = {
  render() {
    const configured = App.db.providers.length;
    main.innerHTML = `<section class="narrow"><div class="bar"><h1>Tools</h1><div class="headActions">${I('search', 'search', 'Search')}</div></div>
      <p class="mut">Your agent, your keys, your data. Everything runs directly from this device.</p>
      ${toolGroups.map(([group, items]) => `<h4 class="groupTitle">${group}${group === 'AI' ? `<span class="badge">${configured ? configured + ' provider' + (configured > 1 ? 's' : '') : 'Not configured'}</span>` : ''}</h4><div class="settingsGroup">${items.map(([k, title, sub, ic]) => `<button type="button" data-do="${k === '__call' ? 'call' : 'go:' + k}"><span class="symbol">${icon(ic)}</span><span class="grow"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>${icon('next')}</button>`).join('')}</div>`).join('')}
      <p class="mut center" style="margin-top:20px">0vo · v${esc(App.VERSION || '1.5.0')}</p></section>`;
    paint();
  },
};

/* ---------- AI tool runners for workspace ---------- */
const norm = s => String(s || '').toLowerCase().replace(/[\s\u200c]+/g, ' ').trim();
const rerenderIf = names => { if (names.includes(App.page) && !document.querySelector('dialog[open]')) render(); };
const TR = App.toolRunners = App.toolRunners || {};
const MEM_CATS = ['Preferences', 'Facts', 'Projects'];
const memCat = c => MEM_CATS.includes(c) ? c : /^pref/i.test(c || '') ? 'Preferences' : /^proj/i.test(c || '') ? 'Projects' : 'Facts';
TR.save_memory = ({ name, desc, category, pinned }) => {
  name = String(name || '').trim().slice(0, 80); desc = String(desc || '').trim().slice(0, 400);
  if (!name && !desc) return 'Nothing saved: name or desc is required.';
  if (!name) name = desc.slice(0, 40);
  const cat = memCat(category), list = App.db.memories;
  const dup = list.find(m => norm(m.name) === norm(name) || (desc && norm(m.desc) === norm(desc)));
  if (dup) { dup.desc = desc || dup.desc; dup.category = cat; dup.updatedAt = Date.now(); save(); rerenderIf(['memories']); return `Updated memory: ${dup.name}.`; }
  list.unshift({ id: uid(), name, desc, category: cat, pinned: !!pinned, source: 'ai', createdAt: Date.now(), updatedAt: Date.now() });
  if (list.length > 80) list.length = 80;
  save(); logActivity('Memory saved by AI · ' + name); rerenderIf(['memories']);
  return `Saved memory: ${name}.`;
};
TR.create_automation = ({ name, prompt, trigger, time }) => {
  name = String(name || '').trim().slice(0, 80); prompt = String(prompt || '').trim();
  if (!name && !prompt) return 'Automation needs a name and a prompt.';
  if (!prompt) prompt = name; if (!name) name = prompt.slice(0, 40);
  const raw = String(trigger || '').toLowerCase();
  const trig = /manual|once|now|دستی/.test(raw) ? 'Manual' : /6/.test(raw) ? 'Every 6 hours' : /12/.test(raw) ? 'Every 12 hours' : /daily|every day|day|روز/.test(raw) || !raw ? 'Daily' : 'Manual';
  let t = ''; const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(time || '').trim());
  if (m && +m[1] < 24 && +m[2] < 60) t = String(+m[1]).padStart(2, '0') + ':' + m[2];
  const dup = App.db.automations.find(x => norm(x.name) === norm(name));
  if (dup) { Object.assign(dup, { prompt, trigger: trig, time: trig === 'Daily' ? t : '', enabled: true, updatedAt: Date.now() }); save(); rerenderIf(['automation']); return `Updated automation "${dup.name}" (${describeAuto(dup)}).`; }
  const a = { id: uid(), name, prompt, trigger: trig, time: trig === 'Daily' ? t : '', enabled: true, lastRun: 0, createdAt: Date.now(), updatedAt: Date.now() };
  App.db.automations.unshift(a); save(); logActivity('Automation created by AI · ' + name); rerenderIf(['automation']);
  return `Created automation "${name}" (${describeAuto(a)}). It runs in a new chat automatically.`;
};
TR.cancel_automation = ({ name, query, remove }) => {
  const q = norm(name || query || ''); const list = App.db.automations;
  if (!q) return 'Automation name is required. Existing: ' + (list.map(a => a.name).join(', ') || 'none') + '.';
  let matches = list.filter(a => norm(a.name) === q);
  if (!matches.length) matches = list.filter(a => { const n = norm(a.name); return n && (n.includes(q) || q.includes(n) || norm(a.prompt).includes(q)); });
  if (!matches.length) { const words = q.split(' ').filter(w => w.length > 2); matches = list.filter(a => words.some(w => norm(a.name + ' ' + a.prompt).includes(w))); }
  if (!matches.length) return `No automation matches "${name}". Existing: ${list.map(a => a.name).join(', ') || 'none'}.`;
  if (matches.length > 1) return `Several automations match: ${matches.map(a => a.name).join(', ')}. Nothing changed. Call cancel_automation again with the exact name.`;
  const a = matches[0];
  if (remove === true) { App.db.automations = list.filter(x => x.id !== a.id); save(); rerenderIf(['automation']); return `Deleted automation "${a.name}".`; }
  a.enabled = false; a.updatedAt = Date.now(); save(); rerenderIf(['automation']); logActivity('Automation cancelled by AI · ' + a.name);
  return `Cancelled automation "${a.name}" (${describeAuto(a)}). It will not run again.`;
};
TR.list_automations = () => App.db.automations.length ? App.db.automations.map(a => `- ${a.name} · ${a.enabled ? 'enabled' : 'disabled'} · ${describeAuto(a)}${a.lastRun ? ' · last run ' + new Date(a.lastRun).toLocaleString() : ' · never run'}`).join('\n') : 'No automations yet.';
TR.add_task = ({ name, due, repeat, note }) => {
  name = String(name || '').trim().slice(0, 120); if (!name) return 'Task needs a name.';
  const rawRep = String(repeat || '').toLowerCase();
  const rep = ['none', 'daily', 'weekly'].includes(rawRep) ? rawRep : /daily|every ?day|هر روز|روزانه/.test(rawRep + ' ' + name) ? 'daily' : /weekly|every ?week|هر هفته|هفتگی/.test(rawRep + ' ' + name) ? 'weekly' : 'none';
  let d = /^\d{4}-\d{2}-\d{2}$/.test(String(due || '')) ? due : '';
  if (!d && rep !== 'none') d = todayISO();
  const nte = String(note || '').trim().slice(0, 300);
  const dup = App.db.tasks.find(x => !x.done && norm(x.name) === norm(name));
  if (dup) { Object.assign(dup, { due: d || dup.due, repeat: rep, note: nte || dup.note, updatedAt: Date.now() }); save(); rerenderIf(['tasks', 'upcoming']); return `Updated task "${dup.name}"${dup.due ? ' (due ' + dup.due + ')' : ''}${dup.repeat !== 'none' ? ', repeats ' + dup.repeat : ''}.`; }
  const t = { id: uid(), name, due: d, repeat: rep, note: nte, done: false, lastDone: 0, createdAt: Date.now(), updatedAt: Date.now() };
  App.db.tasks.unshift(t); save(); logActivity('Task added by AI · ' + name); rerenderIf(['tasks', 'upcoming']);
  return `Added task "${name}"${d ? ' (due ' + d + ')' : ''}${rep !== 'none' ? ', repeats ' + rep : ''}.`;
};
TR.complete_task = ({ name, query }) => {
  const q = norm(name || query || ''); const openTasks = App.db.tasks.filter(t => !t.done);
  if (!q) return 'Task name is required. Open tasks: ' + (openTasks.map(t => t.name).join(', ') || 'none') + '.';
  let matches = openTasks.filter(t => norm(t.name) === q);
  if (!matches.length) matches = openTasks.filter(t => { const n = norm(t.name); return n.includes(q) || q.includes(n); });
  if (!matches.length) { const words = q.split(' ').filter(w => w.length > 2); matches = openTasks.filter(t => words.some(w => norm(t.name).includes(w))); }
  if (!matches.length) return `No open task matches "${name}". Open tasks: ${openTasks.map(t => t.name).join(', ') || 'none'}.`;
  if (matches.length > 1) return `Several tasks match: ${matches.map(t => t.name).join(', ')}. Nothing changed. Call complete_task again with the exact name.`;
  const t = matches[0]; const msg = finishTask(t); save(); rerenderIf(['tasks', 'upcoming']); logActivity('Task completed by AI · ' + t.name);
  return `Task "${t.name}": ${msg}`;
};
TR.list_tasks = ({ filter } = {}) => {
  refreshRepeatTasks();
  const f = String(filter || 'open').toLowerCase();
  let items = App.db.tasks; if (f === 'open') items = items.filter(t => !t.done); else if (f === 'done') items = items.filter(t => t.done);
  items = items.slice().sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31')));
  return items.length ? items.map(t => `- ${t.done ? '[done] ' : ''}${t.name}${t.due ? ' · due ' + t.due : ''}${t.repeat && t.repeat !== 'none' ? ' · repeats ' + t.repeat : ''}${t.note ? ' · ' + t.note : ''}`).join('\n') : 'No tasks.';
};
TR.save_goal = ({ name, desc, due, priority, tasks }) => {
  name = String(name || '').trim().slice(0, 100); if (!name) return 'Goal needs a name.';
  const pr = ['High', 'Medium', 'Low'].includes(priority) ? priority : /high|زیاد/.test(String(priority || '').toLowerCase()) ? 'High' : /low|کم/.test(String(priority || '').toLowerCase()) ? 'Low' : 'Medium';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(due || '')) ? due : todayISO(7);
  const steps = (Array.isArray(tasks) ? tasks : []).map(t => typeof t === 'string' ? { name: t.slice(0, 120), done: false } : { name: String(t?.name || '').slice(0, 120), done: !!t?.done }).filter(t => t.name);
  const dup = App.db.goals.find(g => !g.done && norm(g.name) === norm(name));
  if (dup) { Object.assign(dup, { desc: String(desc || dup.desc || '').slice(0, 400), due: d, priority: pr, tasks: steps.length ? steps : (dup.tasks || []), updatedAt: Date.now() }); save(); rerenderIf(['goals', 'upcoming']); return `Updated goal "${dup.name}".`; }
  const g = { id: uid(), name, desc: String(desc || '').slice(0, 400), due: d, priority: pr, tasks: steps, done: false, createdAt: Date.now(), updatedAt: Date.now() };
  App.db.goals.unshift(g); save(); logActivity('Goal saved by AI · ' + name); rerenderIf(['goals', 'upcoming']);
  return `Saved goal "${name}"${steps.length ? ' with ' + steps.length + ' steps' : ''} (due ${d}).`;
};
})();
