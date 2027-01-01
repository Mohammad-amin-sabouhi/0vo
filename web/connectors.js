// Connections: link Google services with an OAuth access token. Tokens stay on this device.
(() => {
'use strict';
const { main, esc, icon, B, I, toast, openSheet, closeSheet, confirmSheet, render, save, paint, logActivity, emptyPage, uid } = App;
const CONNECTORS = [
  { id: 'gmail', name: 'Gmail', ic: 'web', sub: 'Search and read your email', scope: 'gmail.readonly', help: 'In Google Cloud Console create an OAuth client, then get an access token with the https://www.googleapis.com/auth/gmail.readonly scope.' },
  { id: 'gtasks', name: 'Google Tasks', ic: 'check', sub: 'Read and add Google Tasks', scope: 'tasks', help: 'Get an access token with the https://www.googleapis.com/auth/tasks scope.' },
  { id: 'gsheets', name: 'Google Sheets', ic: 'file', sub: 'Read and add rows in a sheet', scope: 'spreadsheets', help: 'Get an access token with the https://www.googleapis.com/auth/spreadsheets scope.' },
  { id: 'gcal', name: 'Google Calendar', ic: 'Upcoming', sub: 'See upcoming events', scope: 'calendar.readonly', help: 'Get an access token with the https://www.googleapis.com/auth/calendar.readonly scope.' },
  { id: 'gdrive', name: 'Google Drive', ic: 'Projects', sub: 'Search your files', scope: 'drive.readonly', help: 'Get an access token with the https://www.googleapis.com/auth/drive.readonly scope.' },
];
const CONN = Object.fromEntries(CONNECTORS.map(c => [c.id, c]));
const TOOLS = {
  gmail: [{ name: 'gmail_search', label: 'Searching Gmail', description: 'Search the user Gmail messages. Use for questions about email.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Gmail search query, e.g. from:ali invoice' }, max: { type: 'number', description: 'Max results, 1 to 10' } }, required: ['query'] } },
    { name: 'gmail_read', label: 'Reading email', description: 'Read one Gmail message by id (from gmail_search).', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } }],
  gtasks: [{ name: 'gtasks_list', label: 'Reading Google Tasks', description: 'List open tasks in Google Tasks.', parameters: { type: 'object', properties: {} } },
    { name: 'gtasks_add', label: 'Adding Google Task', description: 'Add a task to Google Tasks.', parameters: { type: 'object', properties: { title: { type: 'string' }, notes: { type: 'string' }, due: { type: 'string', description: 'Due date YYYY-MM-DD' } }, required: ['title'] } }],
  gsheets: [{ name: 'gsheets_read', label: 'Reading Google Sheet', description: 'Read a range of cells from a Google Sheet. Needs the spreadsheet id from its URL.', parameters: { type: 'object', properties: { id: { type: 'string' }, range: { type: 'string', description: 'e.g. Sheet1!A1:D20' } }, required: ['id'] } },
    { name: 'gsheets_append', label: 'Writing to Google Sheet', description: 'Append rows to a Google Sheet range.', parameters: { type: 'object', properties: { id: { type: 'string' }, range: { type: 'string' }, rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } } }, required: ['id', 'range', 'rows'] } }],
  gcal: [{ name: 'gcal_upcoming', label: 'Reading Google Calendar', description: 'List upcoming Google Calendar events.', parameters: { type: 'object', properties: { days: { type: 'number', description: 'Look ahead days, default 7' } } } }],
  gdrive: [{ name: 'gdrive_search', label: 'Searching Google Drive', description: 'Search files in Google Drive by name or content.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }],
};
const DEFS = window.Ovo.TOOL_DEFS;
const LABELS = {};
function syncTools() {
  const ids = new Set(Object.values(TOOLS).flat().map(t => t.name));
  for (let i = DEFS.length - 1; i >= 0; i--) if (ids.has(DEFS[i].name)) DEFS.splice(i, 1);
  for (const c of CONNECTORS) if (getConn(c.id)) for (const t of TOOLS[c.id]) { DEFS.push({ name: t.name, description: t.description, parameters: t.parameters }); LABELS[t.name] = t.label; }
  if (App.toolLabels) Object.assign(App.toolLabels, LABELS);
}
function getConn(id) { return (App.db.connections || []).find(c => c.provider === id); }
async function api(provider, url, opts = {}) {
  const c = getConn(provider); if (!c) throw new Error(CONN[provider].name + ' is not connected');
  const res = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + c.token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const msg = data?.error?.message || data?.error_description || text || ('HTTP ' + res.status);
    if (res.status === 401) throw new Error(CONN[provider].name + ' token expired or invalid. Reconnect it in Tools > Connections.');
    throw new Error(CONN[provider].name + ' error: ' + String(msg).slice(0, 200));
  }
  return data;
}
const TR = App.toolRunners = App.toolRunners || {};
const hdr = (m, k) => (m.payload?.headers || []).find(h => h.name.toLowerCase() === k)?.value || '';
TR.gmail_search = async ({ query, max }) => {
  const n = Math.max(1, Math.min(10, Number(max) || 5));
  const list = await api('gmail', 'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=' + n + '&q=' + encodeURIComponent(query || ''));
  const ids = (list.messages || []).map(m => m.id);
  if (!ids.length) return 'No email found.';
  const out = [];
  for (const id of ids) {
    const m = await api('gmail', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + id + '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date');
    out.push(`- id:${id} · ${hdr(m, 'from')} · ${hdr(m, 'date')} · ${hdr(m, 'subject') || '(no subject)'}\n  ${String(m.snippet || '').slice(0, 220)}`);
  }
  return out.join('\n');
};
TR.gmail_read = async ({ id }) => {
  const m = await api('gmail', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?format=full');
  const b64 = s => { try { return decodeURIComponent(escape(atob(String(s || '').replace(/-/g, '+').replace(/_/g, '/')))); } catch { return ''; } };
  let body = '';
  const walk = p => { if (!p) return; if (p.mimeType === 'text/plain' && p.body?.data) body += b64(p.body.data); (p.parts || []).forEach(walk); };
  walk(m.payload);
  if (!body) body = String(m.snippet || '');
  return `From: ${hdr(m, 'from')}\nDate: ${hdr(m, 'date')}\nSubject: ${hdr(m, 'subject')}\n\n${body.slice(0, 4000)}`;
};
TR.gtasks_list = async () => {
  const d = await api('gtasks', 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=30');
  const items = d.items || []; if (!items.length) return 'No open Google Tasks.';
  return items.map(t => `- ${t.title}${t.due ? ' · due ' + String(t.due).slice(0, 10) : ''}${t.notes ? ' · ' + t.notes : ''}`).join('\n');
};
TR.gtasks_add = async ({ title, notes, due }) => {
  const body = { title: String(title || '').slice(0, 200) };
  if (notes) body.notes = String(notes).slice(0, 1000);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(due || ''))) body.due = due + 'T00:00:00.000Z';
  const t = await api('gtasks', 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', { method: 'POST', body: JSON.stringify(body) });
  return `Added Google Task: ${t.title}${t.due ? ' (due ' + String(t.due).slice(0, 10) + ')' : ''}.`;
};
TR.gsheets_read = async ({ id, range }) => {
  const d = await api('gsheets', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(range || 'A1:Z50'));
  const rows = d.values || []; if (!rows.length) return 'The range is empty.';
  return `Range ${d.range || range}:\n` + rows.slice(0, 60).map(r => r.join(' | ')).join('\n');
};
TR.gsheets_append = async ({ id, range, rows }) => {
  const values = (Array.isArray(rows) ? rows : []).map(r => Array.isArray(r) ? r.map(String) : [String(r)]);
  if (!values.length) return 'No rows to add.';
  const d = await api('gsheets', 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) + ':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS', { method: 'POST', body: JSON.stringify({ values }) });
  return `Appended ${d.updates?.updatedRows ?? values.length} row(s) to ${d.updates?.updatedRange || range}.`;
};
TR.gcal_upcoming = async ({ days }) => {
  const n = Math.max(1, Math.min(60, Number(days) || 7));
  const now = new Date(), end = new Date(now.getTime() + n * 86400e3);
  const d = await api('gcal', 'https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=20&timeMin=' + encodeURIComponent(now.toISOString()) + '&timeMax=' + encodeURIComponent(end.toISOString()));
  const items = d.items || []; if (!items.length) return 'No events in the next ' + n + ' days.';
  return items.map(e => `- ${e.start?.dateTime || e.start?.date} · ${e.summary || '(no title)'}${e.location ? ' · ' + e.location : ''}`).join('\n');
};
TR.gdrive_search = async ({ query }) => {
  const q = "name contains '" + String(query || '').replace(/'/g, '') + "' and trashed = false";
  const d = await api('gdrive', 'https://www.googleapis.com/drive/v3/files?pageSize=10&fields=files(id,name,mimeType,modifiedTime,webViewLink)&q=' + encodeURIComponent(q));
  const items = d.files || []; if (!items.length) return 'No files found.';
  return items.map(f => `- ${f.name} · ${f.mimeType} · modified ${String(f.modifiedTime || '').slice(0, 10)} · ${f.webViewLink || f.id}`).join('\n');
};
App.connectors = { list: CONNECTORS, get: getConn, syncTools };
App.actions.conn = ([sub, id]) => {
  const c = CONN[id]; if (!c) return;
  if (sub === 'connect') {
    openSheet('Connect ' + c.name, `<p class="mut" style="margin-bottom:12px">0vo needs a Google OAuth access token. It is stored only on this device. ${esc(c.help)}</p><label>Access token<input id="cnToken" type="password" placeholder="ya29..." autocomplete="off" spellcheck="false"></label><p class="hint">Access tokens usually last about one hour. When it expires, connect again with a new token.</p>`,
      { foot: `<button class="primary grow" type="button" id="cnSave">Verify and connect</button>`, after(el) {
        el.querySelector('#cnToken').focus();
        el.querySelector('#cnSave').onclick = async () => {
          const token = el.querySelector('#cnToken').value.trim(); if (!token) return toast('Paste an access token');
          const btn = el.querySelector('#cnSave'); btn.disabled = true; btn.textContent = 'Checking...';
          try {
            const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + token } });
            if (!res.ok) throw new Error(res.status === 401 ? 'Google did not accept this token' : 'Google returned HTTP ' + res.status);
            const info = await res.json().catch(() => ({}));
            const list = App.db.connections = App.db.connections || [];
            const old = list.find(x => x.provider === id);
            const rec = { id: old?.id || uid(), provider: id, name: c.name, token, account: info.email || info.name || 'Google account', connectedAt: Date.now() };
            if (old) Object.assign(old, rec); else list.unshift(rec);
            save(); syncTools(); closeSheet(); logActivity('Connected ' + c.name); render(); toast(c.name + ' connected');
          } catch (e) { btn.disabled = false; btn.textContent = 'Verify and connect'; toast(e.message || 'Could not verify the token'); }
        };
      } });
  }
  if (sub === 'disconnect') {
    confirmSheet('Disconnect ' + c.name + '?', '0vo will stop using this connection and delete the stored token.', () => {
      App.db.connections = (App.db.connections || []).filter(x => x.provider !== id);
      save(); syncTools(); closeSheet(); logActivity('Disconnected ' + c.name); render(); toast('Disconnected');
    }, 'Disconnect');
  }
};
App.pages.connections = {
  render() {
    const list = App.db.connections || [];
    const connected = CONNECTORS.filter(c => getConn(c.id)).length;
    main.innerHTML = `<section class="narrow"><div class="bar"><div class="row" style="gap:6px"><button class="icon" type="button" data-do="go:tools" aria-label="Back">${icon('back')}</button><h1>Connections</h1></div></div>
      <p class="mut">Connect Google services so 0vo can use them in chat. ${connected ? connected + ' of ' + CONNECTORS.length + ' connected.' : 'Nothing is connected yet.'}</p>
      <div class="connList">${CONNECTORS.map(c => { const x = getConn(c.id); return `<article class="connCard ${x ? 'on' : ''}"><span class="mark">${icon(c.ic)}</span><div class="grow"><div class="connTop"><strong>${esc(c.name)}</strong><span class="badge ${x ? 'ok' : ''}">${x ? 'Connected' : 'Not connected'}</span></div><small>${x ? 'Account: ' + esc(x.account || 'Google') : esc(c.sub)}</small></div>${x ? I('conn:disconnect:' + c.id, 'close', 'Disconnect') : B('conn:connect:' + c.id, 'Connect', 'plus', 'soft')}</article>`; }).join('')}</div>
      <p class="hint" style="margin-top:14px">Tokens are saved only on this device. They are not included in exports or backups. Connected tools appear to the model in chat when Agent tools is on.</p></section>`;
    paint();
  },
};
App.pages.Connections = App.pages.connections;
document.addEventListener('DOMContentLoaded', () => { syncTools(); if (App.page === 'connections') render(); });
try { syncTools(); } catch (e) { console.warn('Connections init failed', e); }
})();
