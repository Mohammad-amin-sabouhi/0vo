// Agent Buddy: a morphing personal mascot. Self-contained custom element.
(() => {
const N = 60, TAU = Math.PI * 2, NS = 'http://www.w3.org/2000/svg';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => performance.now() / 1000;

function poly(v) {
  const len = v.map((p, i) => Math.hypot(v[(i+1) % v.length][0] - p[0], v[(i+1) % v.length][1] - p[1]));
  const total = len.reduce((a, b) => a + b);
  return Array.from({ length: N }, (_, i) => {
    let s = i / N * total, j = 0;
    while (s > len[j]) s -= len[j++];
    const p = v[j], q = v[(j+1) % v.length], k = len[j] ? s / len[j] : 0;
    return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  });
}
function pill(w, h, bend = 0) {
  const r = Math.min(w, h) / 2, a = w/2 - r, b = h/2 - r, v = [[0, -h/2]];
  [[a,-b,-.25], [a,b,0], [-a,b,.25], [-a,-b,.5]].forEach(([cx, cy, from]) => {
    for (let i = 0; i <= 10; i++) {
      const t = (from + i / 40) * TAU;
      v.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  });
  return poly(v).map(([x, y]) => [x, y + bend * ((2*x/w) ** 2 - .5)]);
}
const heart = Array.from({ length: N }, (_, i) => {
  const t = i / N * TAU;
  return [25.6 * Math.sin(t) ** 3, -1.6 * (13*Math.cos(t) - 5*Math.cos(2*t) - 2*Math.cos(3*t) - Math.cos(4*t))];
});
const star = poly(Array.from({ length: 10 }, (_, i) => {
  const a = i * Math.PI / 5, r = i % 2 ? 14 : 32;
  return [r * Math.sin(a), -r * Math.cos(a)];
}));
const cross = poly([[-7,-24],[7,-24],[7,-7],[24,-7],[24,7],[7,7],[7,24],[-7,24],[-7,7],[-24,7],[-24,-7],[-7,-7]]
  .map(([x, y]) => [(x - y) * .707, (x + y) * .707]));
const lid = (side, slope) => pill(30, 54).map(([x, y]) => [x, Math.max(y, -4 + side * slope * x)]);
const both = s => [s, s];
const SHAPES = {
  idle: both(pill(27, 56)), happy: both(pill(42, 15, 22)), wink: [pill(27, 56), pill(40, 13, 18)],
  love: both(heart), excited: both(star), wow: both(pill(42, 52)), think: [pill(26, 30), pill(27, 52)],
  angry: [lid(1, .8), lid(-1, .8)], sad: [lid(-1, .7), lid(1, .7)],
  sleep: both(pill(38, 9, -10)), dizzy: both(cross),
  // Live states used while 0vo works.
  wait: both(pill(28, 46)), work: both(pill(31, 40)), listen: both(pill(42, 56)),
  speak: both(pill(38, 24, 16)), error: [lid(-1, .9), lid(1, .9)],
};
const FX = {
  love: ['♥', null, .28], excited: ['✦', '#ffc53d', .18], dizzy: ['✦', '#ffc53d', .14],
  sleep: ['z', 'currentColor', .8], think: ['•', 'currentColor', .35], sad: ['●', '#62bfff', .8],
  wait: ['•', 'currentColor', .38], work: ['✧', null, .26], listen: ['•', 'currentColor', .22],
  speak: ['♪', null, .5], error: ['!', '#e5484d', .55],
};
const PARTICLE = {
  love:    { x: side => side * 220, y: -60 - Math.random() * 40, vx: side => side * 30, vy: -55, size: 30 },
  excited: { x: side => side * 260, y: -40 - Math.random() * 90, vx: side => side * 60, vy: -30, size: 24 },
  dizzy:   { x: side => side * 160, y: -115, vx: side => -side * 90, vy: side => side * 30, size: 22 },
  sleep:   { x: () => 75, y: -75, vx: () => 22, vy: -32, size: 30 },
  think:   { x: () => 70, y: -95, vx: () => 28, vy: -28, size: 34 },
  sad:     { x: side => side < 0 ? 0 : 50, y: 15, vx: () => 0, vy: 30, size: 18 },
  wait:    { x: side => side * 120, y: -100, vx: () => 0, vy: -20, size: 28 },
  work:    { x: side => side * 190, y: -105, vx: side => side * 22, vy: 16, size: 22 },
  listen:  { x: side => side * 205, y: -28 + Math.random() * 30, vx: side => side * 36, vy: -12, size: 26 },
  speak:   { x: side => side * 170, y: -72, vx: side => side * 28, vy: -40, size: 26 },
  error:   { x: () => 72, y: -70, vx: () => 6, vy: 24, size: 34 },
};
// Aura ring shown around the body for active moods. [dash, opacity, speed deg/s, color]
const RING = {
  think: { dash: '16 24', opacity: .42, speed: 70 },
  wait: { dash: '4 18', opacity: .45, speed: 55 },
  work: { dash: '5 15', opacity: .62, speed: -150 },
  listen: { dash: 'none', opacity: .38, speed: 0, pulse: true },
  speak: { dash: '2 12', opacity: .5, speed: 48 },
  error: { dash: 'none', opacity: .5, speed: 0, color: '#e5484d', blink: true },
};
const REST = { yaw: .437, pitch: .437 };

class AgentBuddy extends HTMLElement {
  static observedAttributes = ['color', 'mood'];
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display:inline-block; width:220px; max-width:80vw; aspect-ratio:1; cursor:pointer; touch-action:manipulation; user-select:none; vertical-align:middle; -webkit-tap-highlight-color:transparent; contain:layout style }
        svg { width:100%; height:100%; overflow:visible; filter:drop-shadow(0 4px 10px rgba(20,20,30,.14)) }
        #body { stroke:rgba(20,20,30,.10); stroke-width:1.5 }
        #ring { opacity:0; transition:opacity .35s ease; pointer-events:none }
      </style>
      <svg viewBox="-150 -160 300 300">
        <clipPath id="c"><circle r="100"/></clipPath>
        <circle id="ring" cx="0" cy="0" r="112" fill="none" stroke-width="3" stroke-linecap="round"/>
        <g id="all"><circle id="body" r="100"/><g clip-path="url(#c)"><path/><path/></g></g>
        <g id="fx" text-anchor="middle" font-weight="700"></g>
      </svg>`;
    const $ = s => this.shadowRoot.querySelector(s);
    this.all = $('#all'); this.body = $('#body'); this.fx = $('#fx'); this.ring = $('#ring');
    this.eyes = [...this.shadowRoot.querySelectorAll('path')];
    this.cur = SHAPES.idle.map(s => s.map(p => [...p]));
    Object.assign(this, { yaw: REST.yaw, pitch: REST.pitch, vYaw: 0, vPitch: 0, jump: 0, vJump: 0,
      aim: { ...REST }, parts: [], clicks: [], spinAt: -9, flashUntil: 0, petUntil: 0,
      blinkAt: 2, emitAt: 0, glanceAt: 0, moodPrev: 'idle', popAt: -9, shakeAt: -9 });
    this.addEventListener('pointerdown', () => this.poke());
    this.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.poke(); } });
    this.onMove = this.onMove.bind(this);
    this.tick = this.tick.bind(this);
  }
  connectedCallback() {
    this.lastMove = this.last = now();
    addEventListener('pointermove', this.onMove, { passive: true });
    this.paint();
    this.raf = requestAnimationFrame(this.tick);
    this.visibility = new IntersectionObserver(([entry]) => {
      if (!this.isConnected) return;
      this.visible = entry.isIntersecting;
      if (this.visible) this.resume(); else this.stopFrame();
    });
    this.visibility.observe(this);
  }
  stopFrame() { clearTimeout(this.slow); cancelAnimationFrame(this.raf); }
  resume() { this.stopFrame(); this.last = now(); this.raf = requestAnimationFrame(this.tick); }
  disconnectedCallback() {
    removeEventListener('pointermove', this.onMove);
    this.visibility?.disconnect(); this.stopFrame();
  }
  attributeChangedCallback() { this.paint(); if (this.isConnected && this.visible) this.resume(); }
  paint() {
    const c = this.getAttribute('color') || '#ffffff';
    this.body.setAttribute('fill', c);
    const n = parseInt(c.slice(1), 16);
    const light = .299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255);
    this.eyes.forEach(e => e.setAttribute('fill', light < 70 ? '#f5f2ef' : '#171514'));
  }
  flash(mood, ms = 1400) {
    this.flashMood = mood; this.flashUntil = now() + ms / 1000;
    if (this.dataset.motion === '0' || matchMedia('(prefers-reduced-motion:reduce)').matches) { this.cur = SHAPES[mood].map(s => s.map(p => [...p])); }
  }
  poke() {
    const t = now();
    this.lastMove = t;
    this.clicks = [...this.clicks.filter(c => t - c < 2), t];
    if (this.clicks.length >= 4) { this.clicks = []; return this.flash('dizzy', 2800); }
    this.spinAt = t; this.vJump = -420;
    this.flash(['happy', 'excited', 'love', 'wink'][Math.random() * 4 | 0]);
  }
  onMove(e) {
    if (this.visible === false || this.dataset.motion === '0') return;
    const t = now(), r = this.getBoundingClientRect();
    if (!r.width) return;
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * .53);
    if (t - this.lastMove > 20 && (this.getAttribute('mood') || 'idle') === 'idle') this.flash('wow', 900);
    this.lastMove = t;
    this.aim = { yaw: clamp(Math.atan2(dx, r.width), -.75, .75), pitch: clamp(Math.atan2(-dy, r.width), -.65, .65) };
    if (Math.hypot(dx, dy) < r.width / 3) this.petUntil = t + .5;
  }
  tick() {
    if (!this.isConnected) return;
    const t = now(), dt = Math.min(t - this.last, .033); this.last = t;
    const frozen = this.dataset.motion === '0' || matchMedia('(prefers-reduced-motion:reduce)').matches;
    const base = this.getAttribute('mood') || 'idle', idle = t - this.lastMove;
    const mood = t < this.flashUntil ? this.flashMood
      : base !== 'idle' ? base
      : this.dataset.sleep === 'yes' && idle > 20 ? 'sleep' : t < this.petUntil ? 'happy' : 'idle';
    const shape = SHAPES[mood] || SHAPES.idle;
    if (frozen && this.staticMood === mood) return;
    this.staticMood = frozen ? mood : null;
    if (mood !== this.moodPrev) {
      if (['happy', 'excited', 'love', 'wink'].includes(mood)) this.popAt = t;
      if (['sad', 'error', 'angry'].includes(mood)) this.shakeAt = t;
      this.moodPrev = mood;
    }
    let { yaw, pitch } = this.aim;
    if (idle > 4) {
      if (t > this.glanceAt) {
        this.glanceAt = t + 1.5 + Math.random() * 2;
        this.glance = Math.random() < .4 ? REST : { yaw: Math.random() - .5, pitch: Math.random() * .7 - .3 };
      }
      ({ yaw, pitch } = this.glance);
    }
    if (mood === 'think') { yaw = .4 + .2 * Math.sin(t * 1.6); pitch = .5; }
    if (mood === 'wait') { yaw = .42 * Math.sin(t * 1.3); pitch = .42; }
    if (mood === 'work') { yaw = .26 * Math.sin(t * 2.4); pitch = .34; }
    if (mood === 'listen') { yaw = .15 * Math.sin(t * 2.7); pitch = .16; }
    if (mood === 'speak') { yaw = .22 * Math.sin(t * 1.9); pitch = .28; }
    if (mood === 'error') { yaw = .45 * Math.sin(t * 1.5); pitch = -.25; }
    if (mood === 'sleep') { yaw = .1; pitch = -.25; }
    if (mood === 'sad') pitch = -.3;
    if (mood === 'dizzy') { yaw = .4 * Math.cos(t * 9); pitch = .4 * Math.sin(t * 9); }
    const power = frozen ? 0 : Number(this.dataset.motion || 1);
    yaw *= power; pitch *= power;
    if (frozen) { this.yaw = this.pitch = this.jump = this.vJump = 0; this.spinAt = -9; this.blinkAt = t + 2; }
    this.vYaw += (yaw - this.yaw) * 150 * dt; this.vYaw *= Math.exp(-16 * dt); this.yaw += this.vYaw * dt;
    this.vPitch += (pitch - this.pitch) * 150 * dt; this.vPitch *= Math.exp(-16 * dt); this.pitch += this.vPitch * dt;
    this.vJump += -this.jump * 220 * dt; this.vJump *= Math.exp(-7 * dt); this.jump += this.vJump * dt;
    // Motion extras per mood: springy pop on happy moods, a quick shake on error, a soft bob while working.
    const sincePop = t - this.popAt, sinceShake = t - this.shakeAt;
    const pop = !frozen && sincePop < .7 ? 1 + .13 * Math.exp(-sincePop * 6) * Math.sin(sincePop * 20) : 1;
    const sh = !frozen && sinceShake < .55 ? Math.sin(sinceShake * 55) * 3.2 * (1 - sinceShake / .55) : 0;
    const busy = mood === 'work' || mood === 'think' || mood === 'wait';
    const bob = frozen ? 0 : busy ? Math.sin(t * (mood === 'work' ? 3.4 : 2)) * (mood === 'work' ? 2.6 : 1.4) : 0;
    const breath = 1 + (frozen ? 0 : busy ? .028 * Math.sin(t * 2.6) : Math.sin(t * 2.4) * .012);
    const stretch = clamp(Math.abs(this.vJump) * .00035, 0, .14) + (breath - 1);
    const shake = mood === 'angry' ? Math.sin(t * 50) * 2.5 : 0;
    this.all.setAttribute('transform', `translate(${(this.yaw * 14 + shake + sh).toFixed(2)} ${(-this.pitch * 12 + this.jump + bob).toFixed(2)}) translate(0 100) scale(${((1 - stretch * .7) * pop).toFixed(4)} ${((1 + stretch) * pop).toFixed(4)}) translate(0 -100)`);
    this.ringMood(mood, t, frozen);
    let blink = 1;
    if (['idle', 'think', 'wait', 'work', 'angry', 'sad', 'wow', 'error'].includes(mood) && t > this.blinkAt) {
      const k = (t - this.blinkAt) / .16;
      if (k >= 1) this.blinkAt = t + 1.5 + Math.random() * 4;
      else blink = Math.max(.08, Math.abs(1 - 2 * k));
    }
    const k = clamp((t - this.spinAt) / .9, 0, 1);
    const spin = TAU * (k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
    const a = this.yaw + spin, p = this.pitch, roll = -1.78 * this.yaw * this.pitch;
    const rot = ([x, y, z]) => {
      [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
      [y, z] = [y * Math.cos(p) - z * Math.sin(p), y * Math.sin(p) + z * Math.cos(p)];
      return [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
    };
    const morph = frozen ? 1 : 1 - Math.exp(-18 * dt);
    this.eyes.forEach((el, i) => {
      const lon = i ? .31 : -.31;
      const c = rot([Math.sin(lon), 0, Math.cos(lon)]);
      const u = rot([Math.cos(lon), 0, -Math.sin(lon)]);
      const v = rot([0, 1, 0]);
      const d = this.cur[i].map((pt, n) => {
        pt[0] = lerp(pt[0], shape[i][n][0], morph);
        pt[1] = lerp(pt[1], shape[i][n][1], morph);
        return pt[0].toFixed(2) + ',' + pt[1].toFixed(2);
      });
      el.setAttribute('d', 'M' + d.join('L') + 'Z');
      el.setAttribute('transform', `matrix(${u[0]} ${u[1]} ${v[0]*blink} ${v[1]*blink} ${c[0]*100} ${c[1]*100})`);
      el.style.display = c[2] > 0 ? '' : 'none';
    });
    if (!frozen && this.dataset.fx !== 'off') this.particles(mood, t, dt);
    else if (this.parts.length) { this.parts = []; this.fx.replaceChildren(); }
    if (!frozen) this.raf = requestAnimationFrame(this.tick);
  }
  ringMood(mood, t, frozen) {
    const cfg = frozen ? null : RING[mood];
    if (!cfg) { if (this.ringOn) { this.ringOn = false; this.ring.style.opacity = 0; } return; }
    this.ringOn = true;
    this.ring.setAttribute('stroke', cfg.color || 'var(--a, #7a7a88)');
    this.ring.setAttribute('stroke-dasharray', cfg.dash);
    this.ring.setAttribute('r', cfg.pulse ? (108 + 5 * Math.sin(t * 3.2)).toFixed(2) : 110);
    const blink = cfg.blink ? .55 + .4 * Math.sin(t * 11) : 1;
    this.ring.style.opacity = (cfg.opacity * blink).toFixed(2);
    if (cfg.speed) this.ring.setAttribute('transform', `rotate(${(cfg.speed * t % 360).toFixed(1)})`);
    else this.ring.removeAttribute('transform');
  }
  particles(mood, t, dt) {
    const f = FX[mood];
    if (f && t > this.emitAt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.emitAt = t + f[2];
      const side = Math.random() - .5, g = PARTICLE[mood];
      if (g) {
        const q = {
          x: g.x(side), y: g.y, vx: g.vx(side), vy: typeof g.vy === 'function' ? g.vy(side) : g.vy, size: g.size,
        };
        q.el = document.createElementNS(NS, 'text');
        q.el.textContent = f[0];
        q.el.setAttribute('fill', f[1] || this.body.getAttribute('fill'));
        q.el.setAttribute('font-size', q.size);
        q.age = 0;
        this.fx.append(q.el);
        this.parts.push(q);
      }
    }
    this.parts = this.parts.filter(q => {
      q.age += dt; q.x += q.vx * dt; q.y += q.vy * dt;
      q.el.setAttribute('x', q.x); q.el.setAttribute('y', q.y);
      q.el.setAttribute('opacity', Math.max(0, 1 - q.age / 1.4));
      if (q.age < 1.4) return true;
      q.el.remove(); return false;
    });
  }
}
customElements.define('agent-buddy', AgentBuddy);
})();
