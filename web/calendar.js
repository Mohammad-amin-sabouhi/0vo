// Calendar: a month / week / day planner like Google Calendar.
// Events are stored in App.db.events and can be created by the user or the AI.
(() => {
'use strict';
const { $, main, esc, uid, icon, B, I, opt, prefs, toast, openSheet, closeSheet, confirmSheet, paint, save, logActivity, fmtDate } = App;
if (!Array.isArray(App.db.events)) App.db.events = [];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const COLORS = ['Lavender', 'Sage', 'Grape', 'Flamingo', 'Banana', 'Tangerine', 'Peacock', 'Graphite'];
const COLOR_HEX = {
  Lavender: ['#7986cb', '#c3c9f0'], Sage: ['#33b679', '#a8e6c8'], Grape: ['#8e24aa', '#d5aee8'], Flamingo: ['#e67c73', '#f5b8b3'],
  Banana: ['#f6bf26', '#fbe59e'], Tangerine: ['#f4511e', '#f8b09a'], Peacock: ['#039be5', '#a3dcf5'], Graphite: ['#616161', '#bdbdbd'],
};
const iso = d => d.toLocaleDateString('sv-SE');
const pad = n => String(n).padStart(2, '0');
const state = App.calendar = { mode: 'month', cursor: new Date(), selected: iso(new Date()) };

function evColor(e) { return COLOR_HEX[e.color || 'Lavender'] || COLOR_HEX.Lavender; }
function sortEvents(list) {
  return list.slice().sort((a, b) => (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || String(a.start || '').localeCompare(String(b.start || '')) || String(a.title || '').localeCompare(String(b.title || '')));
}
function eventsOn(dateISO) {
  return sortEvents(App.db.events.filter(e => dateISO >= String(e.date || '') && dateISO <= String(e.endDate || e.date || '')));
}
function monday(d) { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function timeLabel(t) { const [h, m] = String(t || '').split(':'); const H = +h || 0; const ampm = H >= 12 ? 'PM' : 'AM'; const h12 = H % 12 || 12; return h12 + ':' + (m || '00') + ' ' + ampm; }

/* ---------- AI tool ---------- */
const TR = App.toolRunners = App.toolRunners || {};
const norm = s => String(s || '').toLowerCase().replace(/[\s\u200c]+/g, ' ').trim();
function dateLabel(isoDate) {
  const t = todayISO(), y = isoOf(addDays(new Date(), -1)), tm = isoOf(addDays(new Date(), 1));
  if (isoDate === t) return 'today'; if (isoDate === tm) return 'tomorrow'; if (isoDate === y) return 'yesterday';
  return isoDate;
}
function isoOf(d) { return d.toLocaleDateString('sv-SE'); }
function todayISO() { return isoOf(new Date()); }
TR.add_event = ({ title, date, end_date, start_time, end_time, all_day, color, note }) => {
  title = String(title || '').trim().slice(0, 120);
  if (!title) return 'Event needs a title.';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? date : todayISO();
  const ed = /^\d{4}-\d{2}-\d{2}$/.test(String(end_date || '')) && end_date >= d ? end_date : d;
  const allDay = all_day === true || all_day === 'true' || (!start_time && !end_time);
  const st = /^\d{1,2}:\d{2}$/.test(String(start_time || '')) ? pad(+String(start_time).split(':')[0]) + ':' + String(start_time).split(':')[1] : '09:00';
  const en = /^\d{1,2}:\d{2}$/.test(String(end_time || '')) ? pad(+String(end_time).split(':')[0]) + ':' + String(end_time).split(':')[1] : (allDay ? '' : (st < '23:00' ? pad(Math.min(23, +st.split(':')[0] + 1)) + ':' + st.split(':')[1] : '23:59'));
  const col = COLORS.includes(color) ? color : 'Lavender';
  const dup = App.db.events.find(e => norm(e.title) === norm(title) && e.date === d);
  if (dup) { Object.assign(dup, { endDate: ed, startTime: st, endTime: en, allDay, color: col, note: String(note || dup.note || '').slice(0, 500), updatedAt: Date.now() }); save(); rerender(); return `Updated event "${dup.title}" on ${d}.`; }
  const e = { id: uid(), title, date: d, endDate: ed, startTime: st, endTime: en, allDay, color: col, note: String(note || '').slice(0, 500), createdAt: Date.now(), updatedAt: Date.now() };
  App.db.events.unshift(e); save(); logActivity('Event added by AI · ' + title); rerender();
  return `Added event "${title}" on ${dateLabel(d)}${allDay ? '' : ' at ' + st}` + (ed !== d ? ` through ${ed}` : '') + '.';
};
TR.list_events = ({ from, days } = {}) => {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? from : todayISO();
  const n = Math.max(1, Math.min(90, Number(days) || 14));
  const end = isoOf(addDays(new Date(start + 'T12:00:00'), n));
  const rows = App.db.events.filter(e => String(e.endDate || e.date) >= start && e.date <= end);
  if (!rows.length) return `No events between ${start} and ${end}.`;
  return sortEvents(rows).map(e => `- ${e.title} · ${e.date}${e.endDate && e.endDate !== e.date ? ' to ' + e.endDate : ''}${e.allDay ? ' · all day' : ' · ' + e.startTime + (e.endTime ? '-' + e.endTime : '')}${e.note ? ' · ' + e.note : ''}`).join('\n');
};
TR.delete_event = ({ title, date }) => {
  const q = norm(title || '');
  let rows = App.db.events.filter(e => norm(e.title).includes(q) || q.includes(norm(e.title)));
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) rows = rows.filter(e => e.date === date);
  if (!rows.length) return `No event matches "${title}".`;
  if (rows.length > 1) return `Several events match: ${rows.map(e => e.title + ' (' + e.date + ')').join(', ')}. Call delete_event again with the exact title and date.`;
  const e = rows[0];
  App.db.events = App.db.events.filter(x => x.id !== e.id);
  save(); rerender();
  return `Deleted event "${e.title}" on ${e.date}.`;
};
function rerender() { if (App.page === 'calendar' && !document.querySelector('dialog[open]')) render(); }

/* ---------- pages ---------- */
App.pages.calendar = { render };
function render() {
  const cur = state.cursor;
  if (state.mode === 'month') renderMonth(cur);
  else if (state.mode === 'week') renderWeek(cur);
  else renderDay(state.selected || iso(cur));
}
function bar(title, extra = '') {
  return `<div class="bar"><div class="row" style="gap:6px;min-width:0">${I('go:tools', 'back', 'Back')}<h1 style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</h1></div><div class="headActions">${extra}${B('cal:new', 'New', 'plus', 'primary')}</div></div>`;
}
function segButtons() {
  return `<div class="segmented calSeg" role="group" aria-label="Calendar view">${['month', 'week', 'day'].map(m => `<button type="button" data-do="cal:view:${m}" class="${state.mode === m ? 'on' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>`;
}
function evDot(e) { const [c] = evColor(e); return `<i class="calDot" style="background:${c}"></i>`; }

/* ---------- month grid ---------- */
function renderMonth(anchor) {
  const y = anchor.getFullYear(), m = anchor.getMonth();
  const first = new Date(y, m, 1);
  const gridStart = monday(first);
  const today = todayISO();
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i), key = iso(d);
    const outside = d.getMonth() !== m;
    const list = eventsOn(key);
    const maxShow = 3;
    const chips = list.slice(0, maxShow).map(e => `<button type="button" class="calChip${e.allDay ? '' : ' timed'}" data-do="cal:event:${e.id}" style="background:${evColor(e)[1]}55;color:${evColor(e)[0]}">${e.allDay ? '' : `<b>${esc(timeLabel(e.startTime).replace(':00', ''))}</b>`}${esc(e.title)}</button>`).join('');
    const more = list.length > maxShow ? `<button type="button" class="calMore" data-do="cal:day:${key}">+${list.length - maxShow} more</button>` : '';
    cells += `<div class="calCell${outside ? ' out' : ''}${key === today ? ' today' : ''}${key === state.selected ? ' sel' : ''}">
      <button type="button" class="calDayNum" data-do="cal:day:${key}">${d.getDate()}</button>
      <div class="calChips">${chips}${more}</div></div>`;
  }
  const upcoming = sortEvents(App.db.events.filter(e => String(e.endDate || e.date) >= today)).slice(0, 6);
  main.innerHTML = `<section class="narrow">${bar(MONTHS[m] + ' ' + y, I('cal:next:-1', 'back', 'Previous month') + I('cal:today', 'Upcoming', 'Today') + I('cal:next:1', 'next', 'Next month'))}
    <div class="calHead">${segButtons()}<button type="button" class="soft" data-do="cal:agenda">Agenda</button></div>
    <div class="calDow">${DOW.map(d => `<span>${d}</span>`).join('')}</div>
    <div class="calGrid">${cells}</div>
    ${upcoming.length ? `<h4 class="groupTitle">Coming up</h4><div class="calAgenda">${upcoming.map(agendaRow).join('')}</div>` : ''}
    <p class="hint">Tap a day to plan it. Ask 0vo in chat: "Add event Dentist on 2027-01-05 at 14:30".</p>
  </section>`;
  paint();
}
function agendaRow(e) {
  const [c] = evColor(e);
  const span = e.endDate && e.endDate !== e.date ? ' → ' + fmtDate(new Date(e.endDate + 'T12:00:00')) : '';
  return `<button type="button" class="calAgendaRow" data-do="cal:event:${e.id}"><span class="calStripe" style="background:${c}"></span><span class="grow" style="text-align:left"><strong>${esc(e.title)}</strong><small>${e.allDay ? 'All day' : esc(timeLabel(e.startTime) + (e.endTime ? ' – ' + timeLabel(e.endTime) : ''))} · ${fmtDate(new Date(e.date + 'T12:00:00'))}${span}${e.note ? ' · ' + esc(e.note) : ''}</small></span>${I('cal:del:' + e.id, 'trash', 'Delete')}</button>`;
}

/* ---------- week view ---------- */
function renderWeek(anchor) {
  const start = monday(anchor), today = todayISO();
  let cols = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i), key = iso(d);
    const list = eventsOn(key);
    cols += `<div class="calCol${key === today ? ' today' : ''}"><div class="calColHead"><button type="button" data-do="cal:day:${key}"><b>${DOW[i]}</b><span>${d.getDate()}</span></button></div>
      <div class="calColBody">${list.map(e => `<button type="button" class="calChip full" data-do="cal:event:${e.id}" style="background:${evColor(e)[1]}66;color:${evColor(e)[0]}">${e.allDay ? '' : `<b>${esc(timeLabel(e.startTime).replace(':00', ''))}</b>`}${esc(e.title)}</button>`).join('') || '<span class="mut" style="font-size:11px">—</span>'}</div></div>`;
  }
  main.innerHTML = `<section class="narrow">${bar('Week of ' + MONTHS_SHORT[start.getMonth()] + ' ' + start.getDate(), I('cal:next:-1', 'back', 'Previous week') + I('cal:today', 'Upcoming', 'Today') + I('cal:next:1', 'next', 'Next week'))}
    <div class="calHead">${segButtons()}<button type="button" class="soft" data-do="cal:agenda">Agenda</button></div>
    <div class="calWeek">${cols}</div>
    <p class="hint">Tap a day for details, or tap an event to edit it.</p>
  </section>`;
  paint();
}

/* ---------- day view ---------- */
function renderDay(dateISO) {
  state.selected = dateISO;
  const d = new Date(dateISO + 'T12:00:00');
  const list = eventsOn(dateISO);
  const hours = [];
  for (let h = 0; h < 24; h++) hours.push(pad(h) + ':00');
  const timed = list.filter(e => !e.allDay);
  const allDay = list.filter(e => e.allDay);
  const rows = hours.map(h => {
    const inHour = timed.filter(e => String(e.startTime || '').startsWith(h.slice(0, 2)));
    return `<div class="calHour"><span class="calHourLabel">${h}</span><div class="calHourBody">${inHour.map(e => `<button type="button" class="calChip full" data-do="cal:event:${e.id}" style="background:${evColor(e)[1]}66;color:${evColor(e)[0]}">${esc(e.title)}${e.endTime ? ' · until ' + esc(timeLabel(e.endTime)) : ''}</button>`).join('')}</div></div>`;
  }).join('');
  main.innerHTML = `<section class="narrow">${bar(DOW[(d.getDay() + 6) % 7] + ', ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate(), I('cal:next:-1', 'back', 'Previous day') + I('cal:today', 'Upcoming', 'Today') + I('cal:next:1', 'next', 'Next day'))}
    <div class="calHead">${segButtons()}</div>
    ${allDay.length ? `<div class="calAllDay">${allDay.map(e => `<button type="button" class="calChip full" data-do="cal:event:${e.id}" style="background:${evColor(e)[1]}66;color:${evColor(e)[0]}">${esc(e.title)} · all day</button>`).join('')}</div>` : ''}
    ${list.length ? '' : `<p class="mut" style="text-align:center;margin:18px 0">Nothing planned on this day.</p><div class="row center" style="margin-bottom:10px">${B('cal:new', 'Plan something', 'plus', 'soft')}</div>`}
    <div class="calDay">${rows}</div>
  </section>`;
  paint();
}

/* ---------- agenda ---------- */
App.actions['cal:agenda'] = () => {
  const today = todayISO();
  const rows = sortEvents(App.db.events.filter(e => String(e.endDate || e.date) >= today));
  openSheet('Agenda', rows.length ? `<div class="calAgenda">${rows.slice(0, 60).map(agendaRow).join('')}</div>` : `<p class="mut">No upcoming events.</p>`);
};

/* ---------- event editor ---------- */
function eventSheet(existing, presetDate) {
  const isNew = !existing;
  const e = existing ? { ...existing } : { id: uid(), title: '', date: presetDate || state.selected || todayISO(), endDate: presetDate || state.selected || todayISO(), startTime: '09:00', endTime: '10:00', allDay: false, color: COLORS[App.db.events.length % COLORS.length] || 'Lavender', note: '' };
  function draw() {
    const body = `<label>Title<input id="evTitle" value="${esc(e.title)}" maxlength="120" autocomplete="off" placeholder="e.g. Team meeting"></label>
      <div class="setupGrid">
        <label>Start date<input id="evDate" type="date" value="${esc(e.date)}"></label>
        <label>End date<input id="evEnd" type="date" value="${esc(e.endDate || e.date)}"></label>
      </div>
      <label class="checkboxRow"><input type="checkbox" id="evAllDay" ${e.allDay ? 'checked' : ''}>All day</label>
      <div class="setupGrid" id="evTimes" style="${e.allDay ? 'opacity:.4;pointer-events:none' : ''}">
        <label>Start time<input id="evStart" type="time" value="${esc(e.startTime || '09:00')}"></label>
        <label>End time<input id="evEndTime" type="time" value="${esc(e.endTime || '10:00')}"></label>
      </div>
      <label>Color<select id="evColor">${COLORS.map(c => opt(c, c, e.color)).join('')}</select></label>
      <label>Note (optional)<textarea id="evNote" rows="2" placeholder="Location, people, links...">${esc(e.note || '')}</textarea></label>`;
    openSheet(isNew ? 'New event' : 'Edit event', body, {
      foot: `${existing ? B('cal:del:' + existing.id, 'Delete', 'trash', 'danger') : ''}<button type="button" class="soft" data-do="close">Cancel</button><button type="button" class="primary grow" id="evSave">${isNew ? 'Add to calendar' : 'Save'}</button>`,
      after(el) {
        el.querySelector('#evTitle').focus();
        el.querySelector('#evAllDay').onchange = ev => { const t = el.querySelector('#evTimes'); if (t) t.style.cssText = ev.target.checked ? 'opacity:.4;pointer-events:none' : ''; };
        el.querySelector('#evSave').onclick = () => {
          const title = el.querySelector('#evTitle').value.trim();
          if (!title) return toast('Enter a title');
          const date = el.querySelector('#evDate').value || e.date;
          let end = el.querySelector('#evEnd').value || date;
          if (end < date) end = date;
          const allDay = el.querySelector('#evAllDay').checked;
          const ev = {
            ...e, title, date, endDate: end, allDay,
            startTime: el.querySelector('#evStart').value || '09:00',
            endTime: el.querySelector('#evEndTime').value || '',
            color: el.querySelector('#evColor').value,
            note: el.querySelector('#evNote').value.trim().slice(0, 500),
            updatedAt: Date.now(), createdAt: e.createdAt || Date.now(),
          };
          const i = App.db.events.findIndex(x => x.id === ev.id);
          if (i >= 0) App.db.events[i] = ev; else App.db.events.unshift(ev);
          save(); if (isNew) logActivity('Event added · ' + title);
          closeSheet(); state.selected = date; state.cursor = new Date(date + 'T12:00:00');
          render(); toast(isNew ? 'Event added' : 'Event saved');
        };
      },
    });
  }
  draw();
}

/* ---------- actions ---------- */
App.actions['cal:view'] = ([m]) => { state.mode = ['month', 'week', 'day'].includes(m) ? m : 'month'; render(); };
App.actions['cal:next'] = ([dir]) => {
  const d = state.mode === 'week' ? addDays(state.cursor, +dir * 7) : state.mode === 'day' ? addDays(new Date((state.selected || iso(state.cursor)) + 'T12:00:00'), +dir) : new Date(state.cursor.getFullYear(), state.cursor.getMonth() + +dir, 1);
  state.cursor = d; if (state.mode === 'day') state.selected = iso(d);
  render();
};
App.actions['cal:today'] = () => { state.cursor = new Date(); state.selected = todayISO(); state.mode = 'day'; render(); };
App.actions['cal:day'] = ([key]) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) return; state.selected = key; state.cursor = new Date(key + 'T12:00:00'); state.mode = 'day'; render(); };
App.actions['cal:new'] = () => eventSheet(null, state.mode === 'day' ? state.selected : state.selected);
App.actions['cal:event'] = ([id]) => { const e = App.db.events.find(x => x.id === id); if (e) eventSheet(e); };
App.actions['cal:del'] = ([id]) => {
  const e = App.db.events.find(x => x.id === id); if (!e) return;
  confirmSheet('Delete event?', `"${e.title}" on ${e.date} will be removed.`, () => {
    App.db.events = App.db.events.filter(x => x.id !== id);
    save(); closeSheet(); render(); toast('Event deleted');
  }, 'Delete');
};
// Quick add from the day view: tap an empty hour.
document.addEventListener('click', e => {
  const hour = e.target.closest('.calHourBody');
  if (hour && !hour.children.length && App.page === 'calendar') eventSheet(null, state.selected);
});
})();
