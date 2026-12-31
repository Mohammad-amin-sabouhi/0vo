// Voice call: real speech recognition, streaming model replies and text-to-speech.
(() => {
'use strict';
const { $, dlg, esc, icon, prefs, toast, closeSheet, paint, go } = App;
const { streamChat } = window.Ovo;
const fmtDur = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

const Call = window.Call = {
  active: false, busy: false, muted: false, started: 0, timer: 0, history: [], listening: false,
  start() {
    const sel = App.modelSelection?.();
    if (!sel) { toast('Add a model provider first'); go('providers'); return; }
    if (App.active) return toast('Stop the current response first');
    if (App.dictating) App.chat?.stopDictation?.();
    Object.assign(this, { active: true, busy: false, muted: false, listening: false, started: Date.now(), history: [], sel, partial: '', rec: null });
    try { App.input?.blur?.(); } catch {}
    const wave = Array.from({ length: 23 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
    const html = `<div class="callScreen" data-state="connecting">
      <div class="callTop">
        <span class="callTag"><i></i>Voice call</span>
        <span class="callModel">${esc(sel.provider.name)} · ${esc(sel.model)}</span>
      </div>
      <div class="callHero">
        <div class="callOrb"><span class="orbPulse"></span><agent-buddy data-pinned mood="listen"></agent-buddy></div>
        <h2>${esc(prefs.name || 'Ovo')}</h2>
        <div id="callStatus" class="callState" role="status">Connecting…</div>
        <div id="callDuration" class="callTime">00:00</div>
      </div>
      <div class="callWave" aria-hidden="true">${wave}</div>
      <div id="callTranscript" class="callTranscript" aria-live="polite"></div>
      <div class="callControls">
        <button type="button" class="callCtl" id="callMuteBtn" data-do="callMute" aria-pressed="false" aria-label="Mute microphone"><span class="ctlIcon">${icon('mic')}</span><small id="callMuteLabel">Mute</small></button>
        <button type="button" class="callCtl end" data-do="callEnd" aria-label="End call"><span class="ctlIcon">${icon('Call')}</span><small>End</small></button>
      </div>
    </div>`;
    App.openOverlay(html, 'callDlg');
    dlg.onclick = null;
    dlg.oncancel = e => { e.preventDefault(); Call.end(); };
    clearInterval(this.timer);
    this.timer = setInterval(() => { const el = $('#callDuration'); if (el) el.textContent = fmtDur(Date.now() - this.started); }, 500);
    paint();
    setTimeout(() => { if (this.active) this.listen(); }, 350);
  },
  setState(state) { const el = dlg.querySelector('.callScreen'); if (el) el.dataset.state = state; },
  setStatus(t) { const el = $('#callStatus'); if (el) el.textContent = t; },
  setMood(m) { const b = dlg.querySelector('.callOrb agent-buddy'); if (b) b.setAttribute('mood', m); },
  addBubble(role, text, pending = false) {
    const box = $('#callTranscript'); if (!box) return null;
    if (!box.children.length) box.classList.add('hasBubbles');
    const el = document.createElement('div'); el.className = 'bubble ' + role + (pending ? ' pending' : ''); el.textContent = text;
    box.appendChild(el); box.scrollTop = box.scrollHeight; return el;
  },
  updateBubble(text) {
    const box = $('#callTranscript'); const last = box?.lastElementChild;
    if (last) { last.textContent = text || '…'; last.classList.toggle('pending', (text || '').length < 2); box.scrollTop = box.scrollHeight; }
  },
  listen() {
    if (!this.active || this.busy || this.muted) return;
    this.listening = true;
    this.setState('listen'); this.setStatus('Listening…'); this.setMood('listen');
    if (window.OvoNative?.startListening) {
      try { window.OvoNative.startListening(); } catch { this.setStatus('Microphone unavailable'); this.setState('error'); this.listening = false; }
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { this.listening = false; this.setStatus('Voice input is available in the Android app'); this.setState('error'); return; }
    try {
      const rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
      this.rec = rec;
      rec.onresult = e => { const t = e.results?.[0]?.[0]?.transcript || ''; this.onSpeechResult(t); };
      rec.onerror = e => this.onSpeechError(e.error || 'microphone error');
      rec.onend = () => { this.listening = false; };
      rec.start();
    } catch { this.listening = false; this.setStatus('Microphone unavailable'); this.setState('error'); }
  },
  stopListening() {
    this.listening = false;
    try { window.OvoNative?.stopListening?.(); } catch {}
    try { this.rec?.stop?.(); } catch {}
  },
  onSpeechResult(text) {
    if (!this.active) return;
    this.listening = false;
    const t = String(text || '').trim();
    if (!t || this.busy) return;
    this.busy = true;
    this.addBubble('user', t);
    this.ask(t);
  },
  onSpeechEnd() { this.listening = false; },
  onSpeechError(msg) {
    if (!this.active || this.busy) return;
    this.listening = false;
    if (this.muted) return;
    this.setState('listen');
    this.setStatus('Didn\'t catch that — listening again…');
    setTimeout(() => { if (this.active && !this.busy && !this.muted) this.listen(); }, 1200);
  },
  async ask(text) {
    const sel = this.sel = this.sel || App.modelSelection();
    this.setState('think'); this.setStatus('Thinking…'); this.setMood('think');
    this.history.push({ role: 'user', content: text });
    this.addBubble('bot', '…', true);
    let answer = '';
    try {
      const system = `You are ${prefs.name || '0vo'}, a personal assistant on a live voice call. Reply in 1 to 3 short conversational sentences. Do not use Markdown, lists, headings or code unless the user explicitly asks. Today is ${new Date().toDateString()}.`;
      const res = await streamChat(sel.provider, sel.model, this.history.slice(-12), {
        system,
        onDelta: t => {
          if (!answer) { this.setState('speak'); this.setStatus('Speaking…'); this.setMood('speak'); }
          answer += t; this.updateBubble(answer);
        },
      });
      if (!answer.trim()) answer = (res.text || '').trim();
      if (!answer) answer = 'Sorry, I did not get an answer.';
      this.history.push({ role: 'assistant', content: answer });
      this.updateBubble(answer);
      this.setState('speak'); this.setStatus('Speaking…'); this.setMood('speak');
      this.speak(answer);
    } catch (e) {
      this.history.pop();
      this.updateBubble('Sorry, I could not reach the model. ' + (e.message || 'Connection error'));
      this.setState('error'); this.setStatus('Connection error'); this.setMood('sad');
      this.busy = false;
      setTimeout(() => { if (this.active && !this.muted) this.listen(); }, 2400);
    }
  },
  speak(text) {
    const clean = String(text).replace(/```[\s\S]*?```/g, ' code block omitted ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
    if (window.OvoNative?.speak) { try { window.OvoNative.speak(clean); return; } catch {} }
    if ('speechSynthesis' in window) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean); u.onend = () => this.onTtsDone(); u.onerror = () => this.onTtsDone(); u.lang = document.documentElement.lang || navigator.language || 'en-US';
        speechSynthesis.speak(u); return;
      } catch {}
    }
    setTimeout(() => this.onTtsDone(), 700);
  },
  onTtsDone() {
    if (!this.active) return;
    this.busy = false;
    this.setMood(prefs.expression || 'idle');
    if (!this.muted) this.listen();
  },
  toggleMute() {
    if (!this.active) return;
    this.muted = !this.muted;
    const b = $('#callMuteBtn'); if (b) { b.classList.toggle('active', this.muted); b.setAttribute('aria-pressed', String(this.muted)); }
    const lbl = $('#callMuteLabel'); if (lbl) lbl.textContent = this.muted ? 'Unmute' : 'Mute';
    const ic = b?.querySelector('.ctlIcon'); if (ic) ic.innerHTML = icon(this.muted ? 'mic' : 'mic');
    if (this.muted) {
      this.stopListening(); try { window.OvoNative?.stopSpeaking?.(); } catch {} try { speechSynthesis?.cancel?.(); } catch {}
      this.setState('muted'); this.setStatus('Muted'); this.setMood('idle');
    } else { this.busy = false; this.listen(); }
  },
  end() {
    if (!this.active) return;
    this.active = false; this.busy = false;
    clearInterval(this.timer);
    this.stopListening();
    try { window.OvoNative?.stopSpeaking?.(); } catch {} try { speechSynthesis?.cancel?.(); } catch {}
    closeSheet(); paint();
  },
};
App.actions.call = () => Call.start();
App.actions.callEnd = () => Call.end();
App.actions.callMute = () => Call.toggleMute();
})();
