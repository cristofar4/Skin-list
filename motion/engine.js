/* Motion engine: a deterministic, time driven DOM renderer.
   Every visual is a pure function of t (seconds), so frames can be
   rendered in any order by tools/render.cjs. */
(() => {
  const W = 1920, H = 1080;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const E = {
    lin: (x) => x,
    in: (x) => x * x * x,
    out: (x) => 1 - Math.pow(1 - x, 3),
    out5: (x) => 1 - Math.pow(1 - x, 5),
    inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    inOut5: (x) => (x < 0.5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2),
    outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
    inExpo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)),
    inOutExpo: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2),
    outBack: (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    inBack: (x) => { const c1 = 1.70158, c3 = c1 + 1; return c3 * x * x * x - c1 * x * x; },
    sine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
  };
  /* damped spring step response, 0 at dt<=0, settles to 1 */
  const spring = (dt, f = 2.2, z = 0.38) => {
    if (dt <= 0) return 0;
    const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * dt) * (Math.cos(wd * dt) + ((z * w) / wd) * Math.sin(wd * dt));
  };
  /* a decaying wobble that starts at 0, peaks, and dies: for presses and punches */
  const kick = (dt, f = 3, z = 0.3) => (dt <= 0 ? 0 : Math.exp(-z * 2 * Math.PI * f * dt) * Math.sin(2 * Math.PI * f * Math.sqrt(1 - z * z) * dt));
  /* keyframes: [[t, v], [t, v, ease], ...] values may be numbers or arrays */
  function kf(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1, e] = keys[i];
      if (t <= t1) {
        const [t0, v0] = keys[i - 1];
        const p = (e || E.inOut)((t - t0) / (t1 - t0 || 1));
        return Array.isArray(v0) ? v0.map((a, j) => lerp(a, v1[j], p)) : lerp(v0, v1, p);
      }
    }
    return keys[keys.length - 1][1];
  }
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise1 = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i + seed * 57), hash(i + 1 + seed * 57), u) * 2 - 1; };
  const hex = (h) => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
  const mix = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
  const rgba = (h, a) => `rgba(${hex(h).join(',')},${a.toFixed(3)})`;

  /* ------------------------------------------------------------ DOM */
  const $ = (s, r = document) => r.querySelector(s);
  function el(tag, cls, parent, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  /* cached style writes: only touch the DOM when a value changes */
  function S(e, k, v) {
    const c = e.__s || (e.__s = {});
    if (c[k] !== v) { c[k] = v; e.style[k] = v; }
  }
  function show(e, on) { S(e, 'display', on ? '' : 'none'); return on; }
  function attr(e, k, v) { const c = e.__a || (e.__a = {}); if (c[k] !== v) { c[k] = v; e.setAttribute(k, v); } }
  function html(e, v) { if (e.__h !== v) { e.__h = v; e.innerHTML = v; } }
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* ------------------------------------------------------------ camera
     look at world point (cx, cy) with zoom z; rotations pivot on that point */
  function camT(c) {
    const sx = c.sx || 0, sy = c.sy || 0;
    return `translate3d(${(W / 2 + sx).toFixed(2)}px,${(H / 2 + sy).toFixed(2)}px,0) rotateX(${(c.rx || 0).toFixed(3)}deg) rotateY(${(c.ry || 0).toFixed(3)}deg) rotateZ(${(c.rz || 0).toFixed(3)}deg) scale(${c.z.toFixed(4)}) translate3d(${(-c.cx).toFixed(2)}px,${(-c.cy).toFixed(2)}px,0)`;
  }
  /* handheld drift so a locked camera still breathes */
  function drift(t, amt = 1, seed = 1) {
    return { sx: noise1(t * 0.35, seed) * 6 * amt, sy: noise1(t * 0.3, seed + 3) * 5 * amt, rz: noise1(t * 0.25, seed + 7) * 0.35 * amt };
  }
  /* screen velocity of the camera centre in px per frame, for motion blur */
  function camVel(fn, t, fps = 60) {
    const a = fn(t), b = fn(t - 1 / fps);
    const z = (a.z + b.z) / 2;
    let dx = (a.cx - b.cx) * z - ((a.sx || 0) - (b.sx || 0));
    let dy = (a.cy - b.cy) * z - ((a.sy || 0) - (b.sy || 0));
    // rotation sweeps the frame edges too
    dx += ((a.ry || 0) - (b.ry || 0)) * 18 + ((a.rz || 0) - (b.rz || 0)) * 6;
    dy += ((a.rx || 0) - (b.rx || 0)) * 18;
    return [dx, dy];
  }

  /* screen space directional blur through an SVG filter */
  function MotionBlur(target) {
    const id = 'mb' + Math.random().toString(36).slice(2, 7);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', 0); svg.setAttribute('height', 0); svg.style.position = 'absolute';
    svg.innerHTML = `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0"/></filter>`;
    document.body.appendChild(svg);
    const g = svg.querySelector('feGaussianBlur');
    return (dx, dy, extra = '') => {
      const k = (v) => { v = Math.abs(v); return v < 3 ? 0 : Math.min(60, (v - 3) * 0.24); };
      const sx = k(dx), sy = k(dy);
      if (sx < 0.5 && sy < 0.5) { S(target, 'filter', extra || 'none'); return; }
      attr(g, 'stdDeviation', `${sx.toFixed(1)} ${sy.toFixed(1)}`);
      S(target, 'filter', `url(#${id})${extra ? ' ' + extra : ''}`);
    };
  }

  /* ------------------------------------------------------------ kinetic words
     list: [{w, t, out, ink?, size?}] laid out on one line; the line glides so
     the words on screen stay centred, like the reference edit */
  function Words(parent, list, o = {}) {
    const glow = o.glow || '#10a37f', ink = o.ink || '#0d0d0d';
    const line = el('div', 'kw-line', parent);
    line.style.cssText = `position:absolute;left:${W / 2}px;top:${H / 2 + (o.y || 0)}px;white-space:nowrap;`;
    const words = list.map((d) => {
      const s = el('span', 'kw ' + (d.cls || ''), line, esc(d.w));
      s.style.cssText = `position:absolute;top:0;left:0;font:${o.weight || 800} ${d.size || o.size || 132}px ${o.font || "'Inter Display', Inter, sans-serif"};letter-spacing:-0.035em;transform-origin:50% 60%;will-change:transform,filter,opacity`;
      return { ...d, s };
    });
    let laid = false;
    function layout() {
      let x = 0;
      const gap = (o.size || 132) * 0.26;
      words.forEach((w, i) => {
        const r = w.s.getBoundingClientRect();
        w.wd = r.width; w.ht = r.height;
        if (w.br) x += 0; // explicit break groups handled by separate Words
        w.x = x; w.xc = x + w.wd / 2;
        x += w.wd + gap;
        w.s.style.left = w.x + 'px';
        w.s.style.top = -w.ht / 2 + 'px';
      });
      laid = true;
    }
    function render(t) {
      if (!laid) layout();
      let sum = 0, acc = 0;
      words.forEach((w, i) => {
        const nxt = words[i + 1];
        const inkAt = w.inkAt != null ? w.inkAt : nxt && nxt.t < w.out ? nxt.t + 0.05 : w.t + 0.75;
        const pin = E.outExpo(seg(t, w.t, w.t + 0.55));
        const pout = E.inOut(seg(t, w.out, w.out + 0.42));
        const vis = t >= w.t - 0.01 && t <= w.out + 0.45;
        show(w.s, vis);
        // centring weight uses a slower curve so the line glides
        const cw = E.inOut(seg(t, w.t - 0.05, w.t + 0.5)) * (1 - E.inOut(seg(t, w.out - 0.05, w.out + 0.45)));
        sum += cw; acc += cw * w.xc;
        if (!vis) return;
        const g = 1 - E.inOut(seg(t, inkAt, inkAt + 0.4));
        const op = clamp(pin * 2.2) * (1 - pout);
        const bl = (1 - pin) * 22 + pout * 18;
        const sc = 1 + (1 - pin) * 0.32 - pout * 0.08;
        const ty = (1 - pin) * 26;
        const tx = -pout * 36;
        const col = mix(w.glow || glow, w.ink || ink, 1 - g);
        S(w.s, 'opacity', op.toFixed(3));
        S(w.s, 'filter', bl > 0.2 ? `blur(${bl.toFixed(1)}px)` : 'none');
        S(w.s, 'transform', `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${sc.toFixed(4)})`);
        S(w.s, 'color', col);
        const gc = w.glow || glow;
        S(w.s, 'textShadow', g > 0.01 ? `0 0 10px ${rgba(gc, 0.85 * g)}, 0 0 34px ${rgba(gc, 0.75 * g)}, 0 0 90px ${rgba(gc, 0.55 * g)}` : 'none');
      });
      const c = sum > 0.001 ? acc / sum : 0;
      S(line, 'transform', `translateX(${(-c).toFixed(2)}px)`);
      return sum;
    }
    return { render, words, line };
  }

  /* ------------------------------------------------------------ cursor */
  const ARROW = `<svg viewBox="0 0 22 30" width="30" height="41"><path d="M2 1.8 L2 24 L7.3 18.9 L11.2 27.6 L14.9 26 L11.1 17.4 L18.4 17.4 Z" fill="#111" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
  const HAND = `<svg viewBox="0 0 26 30" width="36" height="41"><path d="M9.2 2.2c1.2 0 2.1.9 2.1 2.1V12c.4-.6 1.1-1 1.9-1 1.1 0 2 .8 2.1 1.8.4-.5 1-.8 1.7-.8 1.1 0 2.1.9 2.1 2v.4c.3-.3.8-.5 1.4-.5 1.1 0 2 .9 2 2v4.9c0 4.3-3.4 7.7-7.7 7.7h-1.5c-2.5 0-4.8-1.2-6.2-3.3l-4.5-6.4c-.7-1-.5-2.3.5-3 .9-.6 2.1-.5 2.8.3L7 18.4V4.3c0-1.2 1-2.1 2.2-2.1z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/><path d="M11.3 12v5.2M15.2 12.8v4.6M19 13.9v3.6" stroke="#111" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  /* keys: [{t, x, y, hand}] world coords; clicks: [t]; returns render(t) */
  function Cursor(parent, keys, clicks = [], o = {}) {
    const ring = o.ring || '#10a37f';
    const root = el('div', 'cur-root', parent);
    root.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:900;pointer-events:none';
    const rips = clicks.map(() => {
      const r = el('div', '', root);
      r.style.cssText = `position:absolute;left:-60px;top:-60px;width:120px;height:120px;border-radius:50%;border:3px solid ${ring};box-shadow:0 0 24px ${rgba(ring, 0.6)}, inset 0 0 18px ${rgba(ring, 0.35)};display:none`;
      const f = el('div', '', root);
      f.style.cssText = `position:absolute;left:-34px;top:-34px;width:68px;height:68px;border-radius:50%;background:radial-gradient(circle, ${rgba(ring, 0.45)}, ${rgba(ring, 0)} 70%);display:none`;
      return [r, f];
    });
    const ghosts = [0, 1, 2, 3].map(() => { const g = el('div', '', root); g.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;display:none'; g.innerHTML = ARROW; return g; });
    const c = el('div', '', root);
    c.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;filter:drop-shadow(0 4px 6px rgba(0,0,0,.28))';
    const a = el('div', '', c, ARROW), h = el('div', '', c, HAND);
    h.style.cssText = 'position:absolute;left:-12px;top:-2px';
    a.style.cssText = 'position:absolute;left:-3px;top:-2px';
    const scl = o.scale || 1.25;
    function pos(t) {
      if (t <= keys[0].t) return [keys[0].x, keys[0].y, keys[0].hand];
      for (let i = 1; i < keys.length; i++) {
        const k1 = keys[i];
        if (t <= k1.t) {
          const k0 = keys[i - 1];
          const p = (k1.e || E.inOut5)(seg(t, k0.t, k1.t));
          const dx = k1.x - k0.x, dy = k1.y - k0.y;
          const arc = Math.sin(Math.PI * p) * (k1.arc != null ? k1.arc : 0.14);
          return [k0.x + dx * p - dy * arc, k0.y + dy * p + dx * arc, p > 0.75 ? k1.hand : k0.hand];
        }
      }
      const k = keys[keys.length - 1];
      return [k.x, k.y, k.hand];
    }
    function render(t) {
      const vis = t >= (o.from ?? -1e9) && t <= (o.to ?? 1e9);
      if (!show(root, vis)) return;
      const [x, y, hand] = pos(t);
      let press = 0;
      clicks.forEach((ct, i) => {
        const d = t - ct;
        press = Math.max(press, d > -0.07 && d < 0 ? E.out(seg(d, -0.07, 0)) : d >= 0 ? Math.exp(-d * 14) : 0);
        const [r, f] = rips[i];
        const on = d >= 0 && d < 0.7;
        show(r, on); show(f, on);
        if (on) {
          const p = E.out(seg(d, 0, 0.7));
          S(r, 'transform', `translate(${x}px,${y}px) scale(${(0.2 + p * 1.1).toFixed(3)})`);
          S(r, 'opacity', ((1 - p) * 0.9).toFixed(3));
          S(f, 'transform', `translate(${x}px,${y}px) scale(${(0.6 + p * 0.9).toFixed(3)})`);
          S(f, 'opacity', (Math.exp(-d * 6)).toFixed(3));
        }
      });
      const s = scl * (1 - 0.2 * press);
      S(c, 'transform', `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${s.toFixed(3)})`);
      show(a, !hand); show(h, !!hand);
      // ghost trail = cheap motion blur for fast moves
      const [px, py] = pos(t - 1 / 60);
      const sp = Math.hypot(x - px, y - py);
      ghosts.forEach((g, j) => {
        const on = sp > 6;
        show(g, on);
        if (!on) return;
        const [gx, gy] = pos(t - (j + 1) / 300);
        S(g, 'transform', `translate(${gx.toFixed(2)}px,${gy.toFixed(2)}px) scale(${s.toFixed(3)})`);
        S(g, 'opacity', (clamp((sp - 6) / 30) * 0.22 * (1 - j / 4)).toFixed(3));
      });
      return [x, y, sp];
    }
    return { render, pos };
  }

  /* ------------------------------------------------------------ typing */
  function typeTimes(text, t0, avg = 0.08, seed = 3) {
    const out = [];
    let t = t0;
    for (let i = 0; i < text.length; i++) {
      out.push(t);
      const ch = text[i];
      let d = avg * (0.6 + hash(i * 3.1 + seed) * 0.8);
      if (ch === ' ') d *= 1.35;
      t += d;
    }
    return out;
  }
  function count(t, times) { let n = 0; while (n < times.length && times[n] <= t) n++; return n; }
  /* typed text with a little pop on the newest letters and a caret */
  function typed(e, text, times, t, o = {}) {
    const n = count(t, times);
    let s = '';
    const fresh = 3;
    for (let i = 0; i < n; i++) {
      const age = t - times[i];
      const ch = esc(text[i]);
      if (age < 0.12 && i >= n - fresh) {
        const p = E.out(age / 0.12);
        s += `<span style="display:inline-block;white-space:pre;opacity:${(0.3 + p * 0.7).toFixed(2)};transform:translateY(${((1 - p) * 0.18).toFixed(3)}em) scale(${(1.25 - 0.25 * p).toFixed(3)});filter:blur(${((1 - p) * 2).toFixed(1)}px)">${ch}</span>`;
      } else s += ch;
    }
    const typing = n > 0 && n < times.length + 1 && t - (times[n - 1] || -9) < 0.5;
    const blink = typing || Math.floor((t - (o.caretFrom || 0)) / 0.53) % 2 === 0;
    if (o.caret !== false && t >= (o.caretFrom ?? -1e9) && t <= (o.caretTo ?? 1e9)) s += `<span class="caret" style="opacity:${blink ? 1 : 0}"></span>`;
    html(e, s);
    return n;
  }
  /* streamed words: earlier words solid, newest fade in */
  function stream(e, text, t0, wps, t) {
    const tok = text.split(/(\s+)/);
    let s = '';
    let k = 0;
    for (const w of tok) {
      if (/^\s+$/.test(w)) { s += w; continue; }
      const at = t0 + k / wps;
      k++;
      if (t < at) break;
      const age = t - at;
      if (age < 0.35) s += `<span style="opacity:${E.out(age / 0.35).toFixed(2)};filter:blur(${((1 - E.out(age / 0.35)) * 3).toFixed(1)}px)">${esc(w)}</span>`;
      else s += esc(w);
    }
    html(e, s);
    return k;
  }
  /* confetti with linear drag, analytic so any t can be drawn */
  function Confetti(parent, n, x0, y0, t0, colors, seed = 1, o = {}) {
    const ps = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (hash(i + seed) - 0.5) * (o.spread || 2.6);
      const v = (o.v || 1300) * (0.45 + hash(i * 7 + seed) * 0.75);
      const p = el('div', '', parent);
      const w = 10 + hash(i * 3 + seed) * 10, h = hash(i * 5 + seed) > 0.5 ? w * 0.45 : w;
      p.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;background:${colors[i % colors.length]};border-radius:${hash(i * 9 + seed) > 0.6 ? '50%' : '2px'};display:none;z-index:800`;
      ps.push({ p, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: (hash(i * 11 + seed) - 0.5) * 1400, ph: hash(i * 13 + seed) * 6 });
    }
    const g = o.g || 1900, k = 1.9, life = o.life || 2.2;
    return (t) => {
      const a = t - t0;
      ps.forEach((q) => {
        const on = a > 0 && a < life;
        show(q.p, on);
        if (!on) return;
        const ek = 1 - Math.exp(-k * a);
        const x = x0 + (q.vx * ek) / k + Math.sin(a * 6 + q.ph) * 14;
        const y = y0 + (g / k) * a + ((q.vy - g / k) * ek) / k;
        S(q.p, 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${(q.vr * a).toFixed(0)}deg) rotateX(${(a * 600 + q.ph * 50).toFixed(0)}deg)`);
        S(q.p, 'opacity', (1 - seg(a, life - 0.5, life)).toFixed(2));
      });
    };
  }

  /* rect of an element relative to a world element, measured with transforms off */
  function rel(e, world) {
    const a = e.getBoundingClientRect(), b = world.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, cx: a.left - b.left + a.width / 2, cy: a.top - b.top + a.height / 2 };
  }


  /* camera from keyframes [[t, {cx,cy,z,rx,ry,rz}, ease]]: missing fields carry over */
  function kcam(keys) {
    const F = ['cx', 'cy', 'z', 'rx', 'ry', 'rz'];
    let prev = { cx: 960, cy: 540, z: 1, rx: 0, ry: 0, rz: 0 };
    const full = keys.map(([t, o, e]) => { prev = { ...prev, ...o }; return [t, prev, e]; });
    return (t) => {
      if (t <= full[0][0]) return { ...full[0][1] };
      for (let i = 1; i < full.length; i++) {
        const [t1, v1, e] = full[i];
        if (t <= t1) {
          const [t0, v0] = full[i - 1];
          const p = (e || E.inOut)((t - t0) / (t1 - t0 || 1));
          const r = {};
          F.forEach((f) => (r[f] = lerp(v0[f], v1[f], p)));
          return r;
        }
      }
      return { ...full[full.length - 1][1] };
    };
  }
  /* gaussian smoothing of any camera fn: rounds corners like a real operator */
  function smooth(fn, sigma = 0.07, n = 7) {
    const ws = [], os = [];
    for (let i = -n; i <= n; i++) { const o = (i / n) * 2.2 * sigma; os.push(o); ws.push(Math.exp(-(o * o) / (2 * sigma * sigma))); }
    const wsum = ws.reduce((a, b) => a + b, 0);
    return (t) => {
      const r = { cx: 0, cy: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0 };
      os.forEach((o, i) => { const c = fn(t + o); for (const k in r) r[k] += (c[k] || 0) * ws[i]; });
      for (const k in r) r[k] /= wsum;
      return r;
    };
  }
  /* screen point of a world point for an unrotated camera */
  const proj = (c, x, y) => [W / 2 + (c.sx || 0) + c.z * (x - c.cx), H / 2 + (c.sy || 0) + c.z * (y - c.cy)];
  const ctx2d = document.createElement('canvas').getContext('2d');
  const tw = (s, font) => { ctx2d.font = font; return ctx2d.measureText(s).width; };

  window.M = { W, H, clamp, lerp, seg, E, spring, kick, kf, hash, noise1, mix, rgba, hex, $, el, S, show, attr, html, esc, camT, drift, camVel, MotionBlur, Words, Cursor, typeTimes, count, typed, stream, Confetti, rel, kcam, smooth, proj, tw };
})();
