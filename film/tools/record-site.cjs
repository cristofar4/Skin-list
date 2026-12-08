// Records the live website as frame sequences for the trailer.
// A virtual clock replaces timers, requestAnimationFrame, Date and
// performance.now, and every CSS animation or transition is seeked to it,
// so each frame is exact: the WebGL hero, scroll reveals, hovers, the
// countdown, confetti and a drawn cursor all advance together.
//
// usage: node record-site.cjs <repoRoot> <outDir> [clip,clip,...]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve } = require('./capture-site.cjs');

// ------------------------------------------------------------------ in page: virtual clock + cursor
function pageInit() {
  const realTimeout = window.setTimeout.bind(window);
  window.__realTimeout = realTimeout;
  let vt = 0;
  const D0 = new Date(2026, 11, 8, 9, 46, 30).getTime();
  // seeded random so idle motion and sparks are repeatable
  let seed = 0x5eed1234;
  Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  performance.now = () => vt;
  const RD = Date;
  class VDate extends RD { constructor(...a) { if (a.length) super(...a); else super(D0 + vt); } static now() { return D0 + vt; } }
  window.Date = VDate;
  const timers = new Map(); let tid = 1;
  window.setTimeout = (cb, ms = 0, ...args) => { const id = tid++; timers.set(id, { at: vt + Math.max(0, +ms || 0), cb, args }); return id; };
  window.setInterval = (cb, ms = 0, ...args) => { const e = Math.max(1, +ms || 0), id = tid++; timers.set(id, { at: vt + e, cb, args, every: e }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  let rq = new Map(), rid = 1;
  window.requestAnimationFrame = (cb) => { const id = rid++; rq.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { rq.delete(id); };
  const flush = () => new Promise((r) => realTimeout(r, 0));
  // smooth scrolling normally runs on the compositor's real clock; drive it from the virtual one
  const smooth = (el, o) => {
    const win = el === window, se = document.scrollingElement;
    const x0 = win ? se.scrollLeft : el.scrollLeft, y0 = win ? se.scrollTop : el.scrollTop;
    const x1 = o.left ?? x0, y1 = o.top ?? y0, t0 = vt;
    const dist = Math.hypot(x1 - x0, y1 - y0), dur = Math.min(700, 320 + dist * 0.25);
    const host = win ? se : el, snap = host.style.scrollSnapType;
    host.style.scrollSnapType = 'none';
    const step = () => {
      const k = Math.min(1, (vt - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      host.scrollLeft = x0 + (x1 - x0) * e; host.scrollTop = y0 + (y1 - y0) * e;
      if (k < 1) window.requestAnimationFrame(step); else host.style.scrollSnapType = snap;
    };
    window.requestAnimationFrame(step);
  };
  const oScroll = Element.prototype.scrollTo, oWin = window.scrollTo.bind(window), oInto = Element.prototype.scrollIntoView;
  Element.prototype.scrollTo = function (...a) { const o = a[0]; if (o && typeof o === 'object' && o.behavior === 'smooth') return smooth(this, o); return oScroll.apply(this, a); };
  window.scrollTo = (...a) => { const o = a[0]; if (o && typeof o === 'object' && o.behavior === 'smooth') return smooth(window, o); return oWin(...a); };
  Element.prototype.scrollIntoView = function (...a) {
    const o = a[0];
    if (o && typeof o === 'object' && o.behavior === 'smooth') { const r = this.getBoundingClientRect(); return smooth(window, { top: scrollY + r.top }); }
    return oInto.apply(this, a);
  };
  const syncAnims = () => {
    for (const a of document.getAnimations()) {
      if (a.__v0 === undefined) {
        if (a.playState === 'paused') continue; // paused by CSS (waits for a class)
        a.__v0 = vt; a.pause();
      }
      const ct = Math.max(0, vt - a.__v0);
      const end = a.effect && a.effect.getComputedTiming().endTime;
      if (Number.isFinite(end) && ct >= end) { try { a.finish(); } catch (e) { a.currentTime = end; } } else a.currentTime = ct;
    }
  };
  window.__vt = {
    now: () => vt,
    async to(target, steps = 1) {
      const start = vt;
      for (let s = 1; s <= steps; s++) {
        const tt = start + ((target - start) * s) / steps;
        for (let guard = 0; guard < 5000; guard++) {
          let best = null;
          for (const [id, x] of timers) if (x.at <= tt && (!best || x.at < best.x.at)) best = { id, x };
          if (!best) break;
          vt = Math.max(vt, best.x.at);
          if (best.x.every) best.x.at += best.x.every; else timers.delete(best.id);
          try { if (typeof best.x.cb === 'function') best.x.cb(...best.x.args); } catch (e) { console.error(e); }
          await flush();
        }
        vt = tt;
        const q = rq; rq = new Map();
        for (const cb of q.values()) { try { cb(vt); } catch (e) { console.error(e); } }
        await flush();
      }
      syncAnims();
    },
    sync: syncAnims
  };
  // the cursor, the click ring and the touch dot live in the top layer so dialogs never cover them
  const css = `#rec-ui{position:fixed;inset:0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;width:100vw;height:100vh;max-width:none;max-height:none;z-index:2147483647}
#rec-cur{position:absolute;left:0;top:0;width:30px;height:30px;transform-origin:4px 3px;transition:scale .14s cubic-bezier(.3,1.6,.5,1);filter:drop-shadow(0 4px 8px rgba(0,0,0,.45))}
#rec-cur.down{scale:.84}
#rec-cur.hide{opacity:0}
.rec-ring{position:absolute;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:2px solid rgba(127,240,239,.95);box-shadow:0 0 18px rgba(69,214,217,.7),inset 0 0 12px rgba(69,214,217,.4);animation:recRing .6s cubic-bezier(.2,.8,.2,1) forwards}
.rec-touch{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.8);animation:recTouch .5s ease-out forwards}
@keyframes recRing{from{scale:.2;opacity:1}to{scale:1.35;opacity:0}}
@keyframes recTouch{0%{scale:.6;opacity:0}25%{scale:1;opacity:1}100%{scale:1.5;opacity:0}}`;
  const arrow = '<svg viewBox="0 0 30 30" width="30" height="30"><path d="M4 3l0 21 5.6-5.3 3.7 8.5 3.7-1.6-3.7-8.4 7.9-.2z" fill="#fff" stroke="#0d1416" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  window.__rec = {
    init() {
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      const ui = document.createElement('div'); ui.id = 'rec-ui'; ui.setAttribute('popover', 'manual');
      ui.innerHTML = `<div id="rec-cur" class="hide">${arrow}</div>`;
      document.body.appendChild(ui);
      ui.showPopover();
      this.ui = ui; this.cur = ui.querySelector('#rec-cur');
    },
    raise() { this.ui.hidePopover(); this.ui.showPopover(); },
    move(x, y, show = true) { this.cur.style.translate = `${x - 4}px ${y - 3}px`; this.cur.classList.toggle('hide', !show); },
    down(on) { this.cur.classList.toggle('down', on); },
    ring(x, y, touch) { const r = document.createElement('div'); r.className = touch ? 'rec-touch' : 'rec-ring'; r.style.left = x + 'px'; r.style.top = y + 'px'; this.ui.appendChild(r); setTimeout(() => r.remove(), 900); }
  };
}

// ------------------------------------------------------------------ clips
// times are seconds of clip time; move: cursor arrives at t after dur seconds;
// at: a selector (with fx, fy inside its box) or [x, y]
const sel = (s, fx = 0.5, fy = 0.5) => ({ s, fx, fy });
const CLIPS = {
  // the hero playing live: preloader, entrance, then every emote
  hero: {
    dur: 24.5, fps: 30, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: 0.8,
    cursor: [
      { t: 0, at: [1500, 880], hide: true },
      { t: 4.7, dur: 1.2, at: sel('#dock button[data-emote="wave"]') },
      { t: 7.25, dur: 0.9, at: sel('#dock button[data-emote="dance"]') },
      { t: 9.6, dur: 1.4, at: sel('#phMain', 0.55, 0.12) },
      { t: 11.0, dur: 0.9, at: sel('#dock button[data-emote="spin"]') },
      { t: 12.65, dur: 0.8, at: sel('#dock button[data-emote="pose"]') },
      { t: 15.45, dur: 1.2, at: sel('#nextSkin') },
      { t: 18.95, dur: 1.2, at: sel('#dock button[data-emote="salute"]') },
      { t: 21.35, dur: 1.2, at: sel('#chooseBtn') },
      { t: 24.5, dur: 1.6, at: sel('#phMain', 0.5, 0.2) }
    ],
    events: [[4.75, 'click'], [7.3, 'click'], [11.05, 'click'], [12.7, 'click'], [15.5, 'click'], [19.0, 'click'], [21.4, 'click']]
  },
  // scroll from the hero to the bento grid, hover the cards, search and filter
  grid: {
    dur: 14, fps: 60, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -3.0, preroll: 3.2,
    scroll: [{ t0: 2.0, t1: 4.6, to: { s: '#skins', off: -70 } }],
    cursor: [
      { t: -3, at: [1180, 760], hide: true },
      { t: 5.6, dur: 1.0, at: sel('#grid .card.feature', 0.62, 0.36) },
      { t: 6.5, dur: 0.9, at: sel('#grid .card.feature', 0.4, 0.62) },
      { t: 7.6, dur: 0.9, at: sel('#grid .card[data-id="kitwire"]', 0.62, 0.4) },
      { t: 8.15, dur: 0.5, at: sel('#grid .card[data-id="kitwire"]', 0.4, 0.55) },
      { t: 8.55, dur: 0.4, at: sel('#q', 0.3, 0.5) },
      { t: 10.65, dur: 0.9, at: sel('#chips .chip[data-r="Legendary"]') },
      { t: 12.35, dur: 0.8, at: sel('#chips .chip[data-r="All"]') },
      { t: 14, dur: 1.4, at: sel('#grid .card.feature', 0.6, 0.4) }
    ],
    events: [[8.6, 'click'], [8.9, 'type', 'night', 0.17], [10.0, 'clear'], [10.7, 'click'], [12.4, 'click']]
  },
  // open a skin, add it to the cart, close
  detail: {
    dur: 5.4, fps: 30, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -3.0, preroll: 3.2,
    scroll: [{ t0: -2.6, t1: -2.5, to: { s: '#skins', off: -70 } }],
    cursor: [
      { t: -0.5, at: sel('#grid .card[data-id="courier"]', 0.3, 0.3), hide: false },
      { t: 0.55, dur: 0.6, at: sel('#grid .card[data-id="courier"]', 0.5, 0.45) },
      { t: 2.15, dur: 0.9, at: sel('#dCart') },
      { t: 3.9, dur: 0.8, at: sel('#dClose') },
      { t: 5.4, dur: 1.0, at: sel('#grid .card[data-id="courier"]', 0.7, 0.3) }
    ],
    events: [[0.6, 'click', null, 0, true], [2.2, 'click'], [4.0, 'click']]
  },
  // the trending carousel, then the next drop countdown
  trending: {
    dur: 7.4, fps: 30, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -3.0, preroll: 3.2,
    scroll: [{ t0: -2.6, t1: -2.5, to: { s: '#trending', off: -40 } }, { t0: 3.6, t1: 4.8, to: { s: '#drop', off: -170 } }],
    cursor: [
      { t: -0.5, at: [1300, 700] },
      { t: 0.75, dur: 0.7, at: sel('#tNext') },
      { t: 5.4, dur: 1.4, at: sel('#bars', 0.5, 0.5) },
      { t: 7.4, dur: 1.4, at: sel('#count', 0.6, 0.5) }
    ],
    events: [[0.8, 'click'], [1.75, 'click'], [2.7, 'click']]
  },
  // profile tabs
  profile: {
    dur: 6.0, fps: 30, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -3.0, preroll: 3.2,
    scroll: [{ t0: -2.6, t1: -2.5, to: { s: '#profile', off: -110 } }],
    cursor: [
      { t: -0.5, at: [900, 640] },
      { t: 0.85, dur: 0.8, at: sel('.menu button[data-tab="progress"]', 0.4) },
      { t: 2.35, dur: 0.7, at: sel('.menu button[data-tab="settings"]', 0.4) },
      { t: 3.35, dur: 0.8, at: sel('#profBody .switch', 0.5, 0.5) },
      { t: 4.55, dur: 0.9, at: sel('.menu button[data-tab="billing"]', 0.4) },
      { t: 6.0, dur: 1.2, at: sel('#profBody', 0.5, 0.5) }
    ],
    events: [[0.9, 'click'], [2.4, 'click'], [3.4, 'click'], [4.6, 'click']]
  },
  // checkout: method, card, confirm, confetti
  checkout: {
    dur: 6.4, fps: 30, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -3.0, preroll: 3.2, cart: true,
    scroll: [{ t0: -2.6, t1: -2.5, to: { s: '#checkout', off: -120 } }],
    cursor: [
      { t: -0.5, at: [800, 560] },
      { t: 0.75, dur: 0.7, at: sel('#methods button[data-m="card"]') },
      { t: 1.55, dur: 0.6, at: sel('#cards .pcard[data-c="2915"]', 0.5, 0.45) },
      { t: 2.95, dur: 0.9, at: sel('#payBtn', 0.5, 0.5) },
      { t: 6.4, dur: 1.6, at: sel('#payBtn', 0.62, 0.2) }
    ],
    events: [[0.8, 'click'], [1.6, 'click'], [3.0, 'click']]
  },
  // the whole page in one fast scroll (for the montage)
  fullscroll: {
    dur: 5.0, fps: 60, vp: [1600, 1000], dsf: 1.25, q: 'rec&hold', go: -9.0, preroll: 9.2, cart: true,
    scroll: [{ t0: -8.6, t1: -2.6, to: { bottom: true } }, { t0: -2.0, t1: -1.9, to: { y: 0 } }, { t0: 0.2, t1: 4.8, to: { bottom: true }, ease: 'io' }],
    cursor: [{ t: -9, at: [0, 0], hide: true }],
    events: []
  },
  // the phone layout, with taps
  mobile: {
    dur: 9.5, fps: 60, vp: [390, 844], dsf: 2, q: 'rec&hold', go: 0.5, touch: true, reveal: true,
    scroll: [{ t0: 5.6, t1: 7.4, to: { s: '#skins', off: -64 } }],
    cursor: [
      { t: 0, at: [200, 600], hide: true },
      { t: 4.5, dur: 0.01, at: sel('#dock button[data-emote="dance"]') },
      { t: 8.2, dur: 0.01, at: sel('#chips .chip[data-r="Legendary"]') }
    ],
    events: [[4.5, 'click'], [8.2, 'click']]
  }
};

// ------------------------------------------------------------------ driver
const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const eqi = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

async function resolve(p, at) {
  if (Array.isArray(at)) return { x: at[0], y: at[1] };
  return p.evaluate(({ s, fx, fy }) => {
    const el = document.querySelector(s); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.left + r.width * fx, y: r.top + r.height * fy };
  }, at);
}
async function scrollTarget(p, to) {
  return p.evaluate((to) => {
    if (to.bottom) return document.documentElement.scrollHeight - innerHeight;
    if (to.y != null) return to.y;
    const el = document.querySelector(to.s); return el.getBoundingClientRect().top + scrollY + (to.off || 0);
  }, to);
}

async function record(b, base, outDir, name) {
  const C = { ...CLIPS[name], ...(process.env.REC_DUR ? { dur: +process.env.REC_DUR } : {}) };
  const dir = path.join(outDir, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.startsWith('f_')) fs.unlinkSync(path.join(dir, f));
  const ctx = await b.newContext({ viewport: { width: C.vp[0], height: C.vp[1] }, deviceScaleFactor: C.dsf, hasTouch: !!C.touch, isMobile: !!C.touch });
  await ctx.addInitScript(pageInit);
  await ctx.addInitScript((cart) => {
    try {
      localStorage.clear();
      if (cart) { localStorage.setItem('skinslist.cart', JSON.stringify(['drifter', 'gilded'])); localStorage.setItem('skinslist.owned', JSON.stringify(['flynight', 'ridge'])); }
    } catch (e) { /* ignore */ }
  }, !!C.cart);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', name, e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console', name, m.text()); });
  await p.goto(`${base}/index.html?${C.q}`);
  await p.waitForFunction('window.__site && window.__rec');
  await p.evaluate(() => Promise.race([window.__site.ready, new Promise((r) => setTimeout(r, 1e9))]));
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => window.__rec.init());
  // show every scroll reveal up front, so a fast scroll never passes empty sections
  if (C.reveal) await p.evaluate(() => document.querySelectorAll('.reveal, .reveal-h').forEach((e) => { e.dataset.w = 1; e.classList.add('in'); }));
  await p.mouse.move(-10, -10);

  const fps = C.fps, t0 = -(C.preroll || 0), n = Math.round(C.dur * fps);
  const moves = (C.cursor || []).map((m) => ({ ...m }));
  const events = (C.events || []).map((e) => ({ t: e[0], kind: e[1], arg: e[2], step: e[3], raise: e[4], done: false }));
  const scrolls = (C.scroll || []).map((s) => ({ ...s }));
  let goDone = false, cur = null, shown = false, typing = null;
  const pre = Math.round(-t0 / 0.1);
  const tick = Date.now();
  let frame = 0;
  for (let i = 0; i < pre + n; i++) {
    const t = i < pre ? t0 + i * 0.1 : (i - pre) / fps;
    // the intro starts on cue
    if (!goDone && t >= C.go) { goDone = true; await p.evaluate(() => { window.__site.go(); }); }
    // scroll
    for (const s of scrolls) {
      if (t < s.t0) continue;
      if (s.from == null) { s.from = await p.evaluate(() => scrollY); s.y = await scrollTarget(p, s.to); }
      const k = Math.min(1, (t - s.t0) / Math.max(1e-3, s.t1 - s.t0));
      if (s.doneAt && k >= 1) continue;
      const e = s.ease === 'io' ? eqi(k) : eio(k);
      await p.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), s.from + (s.y - s.from) * e);
      if (k >= 1) s.doneAt = true;
    }
    // cursor
    for (const m of moves) {
      const start = m.t - (m.dur || 0);
      if (t < start || m.reached) continue;
      if (!m.p1) { m.p1 = await resolve(p, m.at); m.p0 = cur || m.p1; if (!m.p1) m.p1 = m.p0; }
      const k = m.dur ? Math.min(1, (t - start) / m.dur) : 1;
      const e = eio(k), dx = m.p1.x - m.p0.x, dy = m.p1.y - m.p0.y, arc = Math.sin(Math.PI * e) * 0.1;
      cur = { x: m.p0.x + dx * e - dy * arc, y: m.p0.y + dy * e + dx * arc };
      if (m.hide !== undefined) shown = !m.hide; else shown = true;
      if (k >= 1) m.reached = true;
    }
    if (cur) {
      await p.mouse.move(cur.x, cur.y);
      await p.evaluate(({ x, y, s, touch }) => window.__rec.move(x, y, s && !touch), { x: cur.x, y: cur.y, s: shown, touch: !!C.touch });
    }
    // events
    for (const ev of events) {
      if (ev.done || t < ev.t) continue;
      ev.done = true;
      if (ev.kind === 'click') {
        if (C.touch) { await p.evaluate(({ x, y }) => window.__rec.ring(x, y, true), cur); await p.touchscreen.tap(cur.x, cur.y); }
        else {
          await p.evaluate(() => window.__rec.down(true));
          await p.mouse.down(); await p.mouse.up();
          await p.evaluate(({ x, y }) => { window.__rec.ring(x, y); setTimeout(() => window.__rec.down(false), 120); }, cur);
        }
        if (ev.raise) await p.evaluate(() => window.__rec.raise());
      }
      if (ev.kind === 'type') typing = { text: ev.arg, step: ev.step, at: ev.t, i: 0 };
      if (ev.kind === 'clear') await p.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
    }
    if (typing) {
      while (typing && t >= typing.at + typing.i * typing.step) {
        await p.keyboard.type(typing.text[typing.i]);
        typing.i++;
        if (typing.i >= typing.text.length) typing = null;
      }
    }
    // advance the clock to this frame and capture it
    await p.evaluate((ms) => window.__vt.to(ms), t * 1000);
    if (t >= -1e-6) {
      await p.evaluate(() => Promise.race([
        Promise.all([...document.images].filter((im) => !im.complete).map((im) => new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); }))),
        new Promise((r) => window.__realTimeout ? window.__realTimeout(r, 3000) : r())
      ]));
      await p.screenshot({ path: path.join(dir, `f_${String(frame).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 86 });
      frame++;
      if (frame % 60 === 0) console.log(`${name} ${frame}/${n}  ${((Date.now() - tick) / frame / 1000).toFixed(2)} s/frame`);
    }
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ fps, dur: C.dur, frames: frame, w: C.vp[0] * C.dsf, h: C.vp[1] * C.dsf }));
  console.log(`${name}: ${frame} frames in ${((Date.now() - tick) / 1000).toFixed(0)} s`);
  await ctx.close();
}

if (require.main === module) (async () => {
  const [root, out, list] = process.argv.slice(2);
  const srv = await serve(path.resolve(root));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const names = list ? list.split(',') : Object.keys(CLIPS);
  for (const n of names) await record(b, base, out, n);
  await b.close();
  srv.close();
})();
module.exports = { CLIPS };
