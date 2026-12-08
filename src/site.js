import * as THREE from 'three';
import { SKINS, byId } from './skins.js';
import { Cutout, loadCutout } from './cutout.js';

{
  // ------------------------------------------------------------ utilities
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ord = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${ord(d)}, ${y}`; };
  const fmtNum = (n) => n.toLocaleString('en-US');
  const shards = (n) => `${fmtNum(n)} Shards`;
  const starIcons = (n) => Array.from({ length: 5 }, (_, i) => `<svg class="${i < n ? '' : 'off'}"><use href="#i-star"/></svg>`).join('');
  const store = {
    get(k, d) { try { const v = localStorage.getItem('skinslist.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('skinslist.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
  };
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has('capture');
  // rec: the trailer recorder drives a virtual clock; hold: wait for __site.go() before the intro
  const REC = params.has('rec'), HOLD = params.has('hold');
  if (CAPTURE) document.documentElement.classList.add('cap');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------ state
  const state = {
    sel: 0,
    cart: store.get('cart', []).filter((id) => byId[id]),
    owned: store.get('owned', ['flynight', 'ridge']).filter((id) => byId[id]),
    balance: store.get('balance', 5000),
    sound: store.get('sound', true),
    idle: store.get('idle', true),
    calm: store.get('calm', reduced),
    alerts: store.get('alerts', true),
    filter: 'All',
    q: '',
    sort: 0, // 0 default, 1 price up, 2 price down
    method: 'shards',
    card: '4853'
  };
  const AVATAR = byId.flynight.art;
  const imgCls = (s) => (s.bust ? 'bust' : 'full');

  // ------------------------------------------------------------ sound effects (tiny WebAudio synth)
  let actx = null;
  function audio() {
    if (!state.sound) return null;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { return null; }
    return actx;
  }
  function noise(ctx, dur) {
    const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b; return s;
  }
  const sfx = {
    whoosh() {
      const c = audio(); if (!c) return;
      const n = noise(c, 0.5), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, c.currentTime); f.frequency.exponentialRampToValueAtTime(2800, c.currentTime + 0.35);
      g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.45);
      n.connect(f).connect(g).connect(c.destination); n.start();
    },
    thump() {
      const c = audio(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(140, c.currentTime); o.frequency.exponentialRampToValueAtTime(42, c.currentTime + 0.3);
      g.gain.setValueAtTime(0.5, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.45);
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.5);
      const n = noise(c, 0.25), f = c.createBiquadFilter(), ng = c.createGain(); f.type = 'lowpass'; f.frequency.value = 900;
      ng.gain.setValueAtTime(0.25, c.currentTime); ng.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.22);
      n.connect(f).connect(ng).connect(c.destination); n.start();
    },
    shimmer() {
      const c = audio(); if (!c) return;
      [1318.5, 1760, 2093, 2637].forEach((fr, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = fr; const t = c.currentTime + 0.15 + i * 0.09; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.6); });
      const n = noise(c, 0.8), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(800, c.currentTime); f.frequency.exponentialRampToValueAtTime(6000, c.currentTime + 0.7);
      g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.06, c.currentTime + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.8);
      n.connect(f).connect(g).connect(c.destination); n.start();
    },
    pop() {
      const c = audio(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(380, c.currentTime); o.frequency.exponentialRampToValueAtTime(900, c.currentTime + 0.08);
      g.gain.setValueAtTime(0.18, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.16);
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.2);
    },
    chime() {
      const c = audio(); if (!c) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; const t = c.currentTime + i * 0.07; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.7); });
    },
    tick() {
      const c = audio(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = 1200;
      g.gain.setValueAtTime(0.03, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.04);
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.05);
    }
  };

  // ------------------------------------------------------------ toast + confetti
  const toastEl = $('#toast');
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }
  const conf = $('#confetti'), cctx = conf.getContext('2d');
  let bits = [], confRaf = 0;
  function confetti(x = innerWidth / 2, y = innerHeight / 2, n = 140) {
    if (state.calm) return;
    conf.width = innerWidth * devicePixelRatio; conf.height = innerHeight * devicePixelRatio;
    const cols = ['#45d6d9', '#7ff0ef', '#ffd27a', '#ff6f61', '#eef4f4'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, c: cols[i % cols.length], life: 1 });
    }
    if (!confRaf) confRaf = requestAnimationFrame(confStep);
  }
  function confStep() {
    const d = devicePixelRatio;
    cctx.clearRect(0, 0, conf.width, conf.height);
    bits = bits.filter((b) => b.life > 0);
    for (const b of bits) {
      b.vy += 0.28; b.vx *= 0.985; b.x += b.vx; b.y += b.vy; b.r += b.vr; b.life -= 0.008;
      cctx.save(); cctx.translate(b.x * d, b.y * d); cctx.rotate(b.r); cctx.globalAlpha = Math.min(1, b.life * 2);
      cctx.fillStyle = b.c; cctx.fillRect((-b.w / 2) * d, (-b.h / 2) * d, b.w * d, b.h * d * Math.abs(Math.cos(b.r * 2))); cctx.restore();
    }
    confRaf = bits.length ? requestAnimationFrame(confStep) : 0;
    if (!bits.length) cctx.clearRect(0, 0, conf.width, conf.height);
  }

  // ------------------------------------------------------------ hero title words
  {
    const h1 = $('.hero h1');
    h1.setAttribute('aria-label', h1.textContent.replace(/\s+/g, ' ').trim());
    let i = 0;
    $$('.ln', h1).forEach((ln) => { ln.innerHTML = ln.textContent.split(' ').map((w) => `<span class="w" style="--i:${i++}" aria-hidden="true">${esc(w)}</span>`).join(' '); });
  }

  // ------------------------------------------------------------ hero stage: skins step out of the phones
  const canvas = $('#stageCanvas');
  const heroEl = $('#home');
  const phMain = $('#phMain'), phSide = $('#phSide');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
  renderer.setPixelRatio(Math.min(devicePixelRatio, CAPTURE ? 2 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  // a soft round sprite for motes and sparks
  const dotTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const motes = (() => {
    const n = 180, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.3) * 9; p[i * 3 + 1] = (Math.random() - 0.5) * 6; p[i * 3 + 2] = (Math.random() - 0.5) * 3; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: '#9ff6f4', map: dotTex, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(m); return m;
  })();
  // sparks that rise off a skin while it materialises
  const sparks = (() => {
    const N = 260, g = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.07, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts);
    const P = Array.from({ length: N }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color() }));
    let next = 0;
    return {
      emit(x, y, z, c, n = 1, spread = 0.3) {
        for (let i = 0; i < n; i++) {
          const q = P[next++ % N];
          q.life = 1; q.x = x + (Math.random() - 0.5) * spread; q.y = y + (Math.random() - 0.5) * 0.04; q.z = z + (Math.random() - 0.5) * 0.1;
          q.vx = (Math.random() - 0.5) * 0.25; q.vy = 0.25 + Math.random() * 0.55; q.vz = (Math.random() - 0.5) * 0.2; q.c.copy(c);
        }
      },
      step(dt) {
        for (let i = 0; i < N; i++) {
          const q = P[i];
          if (q.life > 0) { q.life -= dt * 1.1; q.vy *= 0.985; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
          const k = Math.max(0, q.life);
          pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
          col[i * 3] = q.c.r * k; col[i * 3 + 1] = q.c.g * k; col[i * 3 + 2] = q.c.b * k;
        }
        g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      }
    };
  })();

  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 80);
  const CAM_D = 12;
  camera.position.set(0, 0, CAM_D);
  camera.lookAt(0, 0, 0);

  const texLoader = new THREE.TextureLoader();
  const texCache = {};
  const texOf = (id) => texCache[id] || (texCache[id] = loadCutout(byId[id].cut, texLoader));
  const cache = {};
  async function getChar(id) {
    if (cache[id]) return cache[id];
    const t = await texOf(id);
    if (!cache[id]) {
      const c = new Cutout(byId[id], t, { depth: 0.06, relight: 0.6 });
      c.onEvent = onCharEvent;
      c.base = { pos: new THREE.Vector3(), scale: 1, roll: 0 };
      c.root.visible = false;
      scene.add(c.root);
      cache[id] = c;
    }
    return cache[id];
  }
  let main = null, buddy = null, dragYaw = 0;
  const swap = { t: -10, from: null, bt: -10 };
  const anchors = { main: null, side: null };
  const BUDDY = 'gilded';
  const buddyFor = (id) => (id === BUDDY ? 'azure' : BUDDY);
  // size a cutout for its phone: full figures stand on the sheet, busts tuck in behind it
  function fit(ch, slot) {
    const A = anchors[slot]; if (!A) return;
    const s = ch.skin;
    let h = s.bust ? A.ph * (slot === 'main' ? 0.78 : 0.72) : A.ph * (slot === 'main' ? 0.76 : 0.76);
    const maxW = A.pw * (s.bust ? 1.18 : 1.05);
    if (h * ch.aspect > maxW) h = maxW / ch.aspect;
    const drop = s.bust ? A.ph * (slot === 'main' ? 0.2 : 0.16) : 0;
    ch.base.pos.copy(A.pos).addScaledVector(A.down, drop);
    ch.base.pos.z = slot === 'main' ? 0.4 : 0;
    ch.base.scale = h;
    ch.base.roll = A.roll * 0.55;
    ch.slot = slot;
  }
  function place(ch, slot) {
    fit(ch, slot);
    ch.root.position.copy(ch.base.pos); ch.root.scale.setScalar(ch.base.scale); ch.root.rotation.set(0, 0, ch.base.roll);
    ch.root.visible = true;
  }
  let skinToken = 0;
  async function setSkin(i, opts = {}) {
    state.sel = (i + SKINS.length) % SKINS.length;
    const s = SKINS[state.sel];
    updateSheet();
    const token = ++skinToken;
    const nbId = buddyFor(s.id);
    const [next, nb] = await Promise.all([getChar(s.id), getChar(nbId)]);
    if (token !== skinToken) return;
    const t = now();
    const buddyChanged = buddy && buddy !== nb;
    if (main && main !== next && !opts.instant) swap.from = main;
    for (const id in cache) if (cache[id] !== next && cache[id] !== nb && cache[id] !== swap.from) cache[id].root.visible = false;
    if (main !== next || opts.intro) { swap.t = opts.instant ? -10 : t + (opts.intro ? 0.7 : 0); next.reveal(opts.instant ? 1 : 0); }
    if (buddyChanged || opts.intro) { swap.bt = opts.instant ? -10 : t + (opts.intro ? 1.05 : 0.25); nb.reveal(opts.instant ? 1 : 0); }
    main = next; buddy = nb;
    dragYaw = 0;
    place(main, 'main');
    place(buddy, 'side');
    if (!opts.instant && !opts.quiet) sfx.shimmer();
    if (!opts.quiet) setTimeout(() => main && !main.busy(now()) && emote('hello', true), opts.instant ? 0 : 950);
    // warm up the neighbours so the arrows feel instant
    texOf(SKINS[(state.sel + 1) % SKINS.length].id); texOf(SKINS[(state.sel + SKINS.length - 1) % SKINS.length].id);
  }
  function updateSheet() {
    const s = SKINS[state.sel];
    const sheet = $('#sheet');
    sheet.classList.remove('swap'); void sheet.offsetWidth; sheet.classList.add('swap');
    $('#sName').textContent = s.name;
    $('#sStars').innerHTML = starIcons(s.stars);
    $('#sType').textContent = s.type;
    $('#sRelease').textContent = fmtDate(s.release);
    $('#sAvail').textContent = s.availability;
    $('#sPrice').textContent = shards(s.price);
    $('#dots').innerHTML = SKINS.map((_, i) => `<i class="${i === state.sel ? 'on' : ''}"></i>`).join('');
    const owned = state.owned.includes(s.id);
    $('#chooseBtn').textContent = owned ? 'Equipped' : state.cart.includes(s.id) ? 'In your cart' : 'Choose skin';
    const b = byId[buddyFor(s.id)];
    $('#bName').textContent = b.name; $('#bStars').innerHTML = starIcons(b.stars);
    heroEl.style.setProperty('--acc', s.accent || '#45d6d9');
  }

  // time base (frozen in capture mode for deterministic screenshots)
  let frozen = null;
  const now = () => (frozen != null ? frozen : performance.now() / 1000);

  // character events -> ui
  const bubble = $('#bubble');
  const _p = new THREE.Vector3();
  let bubbleFor = null, bubbleUntil = 0;
  function screenOf(ch, dy = 0.14) {
    ch.headWorld(_p, dy);
    _p.project(camera);
    return { x: (_p.x * 0.5 + 0.5) * W, y: (-_p.y * 0.5 + 0.5) * H };
  }
  function onCharEvent(name, act, info) {
    const ch = Object.values(cache).find((c) => c.actions.includes(act));
    if (!ch) return;
    if (name === 'say') {
      bubble.textContent = info;
      bubbleFor = ch; bubbleUntil = now() + Math.min(act.dur * 0.8, 1.9);
      bubble.classList.add('show');
      sfx.pop();
    }
    if (name === 'pulse') {
      if (act.name === 'pose') { sfx.thump(); heroEl.classList.remove('jolt'); void heroEl.offsetWidth; if (!state.calm) heroEl.classList.add('jolt'); burst(ch, 26); }
      else if (act.name === 'spin') sfx.whoosh();
      else if (act.name === 'dance' && info % 2 === 0) sfx.tick();
    }
  }
  function burst(ch, n) {
    const b = ch.base, w = b.scale * ch.aspect;
    for (let i = 0; i < n; i++) sparks.emit(b.pos.x + (Math.random() - 0.5) * w * 0.8, b.pos.y + 0.02, b.pos.z + 0.1, ch.u.uRimC.value, 1, 0.05);
  }

  // emotes
  let lastInput = performance.now();
  function emote(name, auto = false, who = null) {
    const ch = who || main;
    if (!ch) return;
    const t = now();
    if (ch.busy(t) || (ch === main && swap.t + 1.1 > t)) return;
    ch.play(name, t);
    if (!auto) lastInput = performance.now();
  }
  $('#dock').addEventListener('click', (e) => { const b = e.target.closest('button[data-emote]'); if (b) emote(b.dataset.emote); });
  $('#prevSkin').addEventListener('click', () => { setSkin(state.sel - 1); sfx.tick(); lastInput = performance.now(); });
  $('#nextSkin').addEventListener('click', () => { setSkin(state.sel + 1); sfx.tick(); lastInput = performance.now(); });
  $('#chooseBtn').addEventListener('click', () => {
    const s = SKINS[state.sel];
    if (state.owned.includes(s.id)) { toast(`${s.name} is already in your locker.`); emote('pose'); return; }
    addToCart(s.id);
    emote('pose');
    const r = $('#chooseBtn').getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top, 90);
    sfx.chime();
  });

  // pointer: the key light and the skins follow the cursor, drag to turn, click to react
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, down: false, sx: 0, moved: 0, yaw0: 0 };
  const ray = new THREE.Raycaster();
  addEventListener('pointermove', (e) => {
    ptr.tx = (e.clientX / innerWidth) * 2 - 1;
    ptr.ty = -((e.clientY / innerHeight) * 2 - 1);
    if (ptr.down) { const dx = e.clientX - ptr.sx; ptr.moved = Math.max(ptr.moved, Math.abs(dx)); dragYaw = THREE.MathUtils.clamp(ptr.yaw0 + dx * 0.008, -0.75, 0.75); }
  }, { passive: true });
  function hitChar(e) {
    if (!main) return null;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    if (main.hit(ray)) return main;
    if (buddy.hit(ray)) return buddy;
    return null;
  }
  // the canvas covers the hero, so only grab the pointer when it lands on a character
  canvas.addEventListener('pointerdown', (e) => {
    const ch = hitChar(e);
    if (!ch) return;
    ptr.down = ch; ptr.sx = e.clientX; ptr.moved = 0; ptr.yaw0 = dragYaw; canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => { if (!ptr.down) canvas.style.cursor = hitChar(e) ? 'grab' : 'default'; }, { passive: true });
  addEventListener('pointerup', () => {
    if (!ptr.down) return;
    const ch = ptr.down;
    ptr.down = false; canvas.style.cursor = '';
    if (ptr.moved > 6) { lastInput = performance.now(); return; }
    emote(['hello', 'wave', 'spin', 'dance', 'salute', 'pose'][Math.floor(Math.random() * 6)], false, ch);
  });

  // layout: anchor each phone slot so the skins pop out of the screens
  let W = 1, H = 1;
  const worldAt = (sx, sy) => {
    const v = new THREE.Vector3((sx / W) * 2 - 1, -(sy / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    return camera.position.clone().add(v.multiplyScalar(-camera.position.z / v.z));
  };
  function anchorTo(el, slot, feet = 0.2) {
    const cr = canvas.getBoundingClientRect(), r = el.getBoundingClientRect();
    const m = getComputedStyle(el).transform;
    let th = 0;
    if (m && m !== 'none') { const v = m.match(/matrix\(([^)]+)\)/); if (v) { const [a, b] = v[1].split(',').map(Number); th = Math.atan2(b, a); } }
    const hh = el.offsetHeight, ww = el.offsetWidth;
    const cx = r.left + r.width / 2 - cr.left, cy = r.top + r.height / 2 - cr.top;
    const fx = cx - Math.sin(th) * feet * hh, fy = cy + Math.cos(th) * feet * hh;
    const ppm = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * CAM_D);
    anchors[slot] = { pos: worldAt(fx, fy), ph: hh / ppm, pw: ww / ppm, roll: -th, down: new THREE.Vector3(-Math.sin(th), -Math.cos(th), 0) };
  }
  function layout() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    camera.position.set(0, 0, CAM_D); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    anchorTo(phMain, 'main', 0.16);
    anchorTo(phSide, 'side', 0.3);
    for (const id in cache) { const c = cache[id]; if (c.slot) fit(c, c.slot); }
  }
  function reanchor() {
    anchorTo(phMain, 'main', 0.16);
    anchorTo(phSide, 'side', 0.3);
    for (const id in cache) { const c = cache[id]; if (c.slot) fit(c, c.slot); }
  }
  let anchorUntil = 0;
  const ro = new ResizeObserver(layout);
  ro.observe(heroEl);
  layout();

  // render loop (paused when off-screen)
  let visible = true, raf = 0, lastT = 0;
  const io = new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }, { threshold: 0 });
  io.observe(heroEl);
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  let lastBuddy = 0, buddyMove = 0;
  function materialise(ch, k, sparkle) {
    const r = THREE.MathUtils.clamp(k, 0, 1);
    ch.reveal(ease(r));
    if (sparkle && r > 0 && r < 1 && !state.calm) {
      const b = ch.base, w = b.scale * ch.aspect, y = b.pos.y + ease(r) * b.scale * 1.05;
      sparks.emit(b.pos.x + (Math.random() - 0.5) * w * 0.7, y, b.pos.z + 0.12, ch.u.uRimC.value, 2, 0.1);
    }
  }
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
    ptr.x += (ptr.tx - ptr.x) * 0.06; ptr.y += (ptr.ty - ptr.y) * 0.06;
    const drift = state.calm ? 0 : 1;
    camera.position.set(ptr.x * 0.14 * drift, ptr.y * 0.07 * drift, CAM_D);
    camera.lookAt(ptr.x * 0.14 * drift, ptr.y * 0.07 * drift, 0);
    if (!ptr.down) dragYaw *= 0.9;
    if (t < anchorUntil) reanchor();
    if (main) {
      // key light follows the cursor (with a slow orbit when it rests)
      const lx = ptr.x * 1.3 + Math.sin(t * 0.4) * 0.25 * drift, ly = ptr.y * 0.9 + 0.55;
      main.setLight(lx, ly, 0.75); buddy.setLight(lx - 0.3, ly, 0.75);
      main.setLook(THREE.MathUtils.clamp(ptr.x * 0.34 * drift + dragYaw, -0.8, 0.8), THREE.MathUtils.clamp(-ptr.y * 0.1 * drift, -0.15, 0.15));
      buddy.setLook(THREE.MathUtils.clamp(ptr.x * 0.24 * drift - 0.12 + (ptr.down === buddy ? dragYaw : 0), -0.7, 0.7), 0);
      // swap: the old skin dissolves out, the new one is scanned in
      const k = t - swap.t;
      if (swap.from && swap.from !== main) {
        const out = 1 - k / 0.4;
        if (out <= 0) { swap.from.root.visible = false; swap.from.reveal(1); swap.from = null; }
        else { swap.from.reveal(Math.max(0, out)); swap.from.root.visible = true; }
      }
      materialise(main, (k - 0.2) / 0.8, true);
      materialise(buddy, (t - swap.bt) / 0.8, true);
      for (const ch of [main, buddy]) { ch.root.scale.setScalar(ch.base.scale); ch.root.position.copy(ch.base.pos); ch.root.rotation.z = ch.base.roll; }
      // the friend in the side phone says hi now and then, like in the poster
      if (!CAPTURE && !buddy.busy(t) && t - lastBuddy > 7 && !state.calm && t - swap.bt > 1) { lastBuddy = t; buddy.play(['salute', 'wave', 'dance'][buddyMove++ % 3], t); }
      buddy.evaluate(t);
      main.evaluate(t);
      if (swap.from && swap.from.root.visible) swap.from.evaluate(t);
    }
    sparks.step(dt);
    motes.rotation.y = t * 0.02;
    motes.position.y = Math.sin(t * 0.3) * 0.05;
    renderer.render(scene, camera);
    if (bubbleFor) {
      if (t > bubbleUntil) { bubble.classList.remove('show'); bubbleFor = null; }
      else {
        const s = screenOf(bubbleFor, 0.05), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
        bubble.style.left = THREE.MathUtils.clamp(s.x, 12 + bw * 0.1, W - bw * 0.9 - 12) + 'px';
        bubble.style.top = Math.max(s.y, bh * 1.2 + 76) + 'px';
      }
    }
    const act = main && main.current(t);
    $$('#dock button').forEach((bt) => { bt.classList.toggle('on', !!act && act.name === bt.dataset.emote); bt.disabled = !!act && act.name !== bt.dataset.emote; });
    if (!CAPTURE && state.idle && !state.calm && performance.now() - lastInput > 9000 && main && !main.busy(t) && Math.random() < 0.004) {
      emote(['wave', 'hello', 'dance', 'salute', 'spin', 'pose'][Math.floor(Math.random() * 6)], true, main);
    }
  }
  function loop() {
    raf = 0;
    if (!visible || document.hidden) return;
    if (frozen == null) frame(now());
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) raf = requestAnimationFrame(loop); });

  // ------------------------------------------------------------ cart
  function saveCart() { store.set('cart', state.cart); $('#cartCount').textContent = state.cart.length; $('#cartCount').dataset.n = state.cart.length; renderCart(); updateSheet(); }
  function addToCart(id) {
    const s = byId[id];
    if (state.owned.includes(id)) { toast(`${s.name} is already in your locker.`); return; }
    if (!state.cart.includes(id)) state.cart.push(id);
    saveCart();
    const b = $('#cartCount'); b.style.setProperty('--bump', 1.5); setTimeout(() => b.style.setProperty('--bump', 1), 180);
    toast(`${s.name} is in your cart`);
  }
  function renderCart() {
    const list = $('#cartList');
    if (!state.cart.length) list.innerHTML = '<li class="cart-empty">Your cart is empty. Pick a skin and press Choose skin.</li>';
    else list.innerHTML = state.cart.map((id) => { const s = byId[id]; return `<li><img class="${imgCls(s)}" src="${s.thumb}" alt=""><div><b>${esc(s.name)}</b><small>${esc(s.rarity)} · ${esc(s.series)}</small></div><span class="amt"><svg><use href="#i-shard"/></svg>${fmtNum(s.price)}</span><button class="icon-btn rm" type="button" data-rm="${id}" aria-label="Remove ${esc(s.name)}"><svg><use href="#i-close"/></svg></button></li>`; }).join('');
    const sub = state.cart.reduce((a, id) => a + byId[id].price, 0);
    $('#tSub').textContent = shards(sub);
    $('#tBal').textContent = shards(state.balance);
    const after = state.method === 'shards' ? state.balance - sub : state.balance;
    $('#tAfter').textContent = shards(after);
    $('#tAfter').parentElement.classList.toggle('neg', after < 0);
  }
  $('#cartList').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; state.cart = state.cart.filter((x) => x !== b.dataset.rm); saveCart(); sfx.tick(); });
  $('#methods').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    state.method = b.dataset.m;
    $$('#methods button').forEach((x) => x.setAttribute('aria-checked', x === b));
    $('#cards').classList.toggle('off', state.method !== 'card');
    renderCart(); sfx.tick();
  });
  $('#cards').addEventListener('click', (e) => {
    const b = e.target.closest('.pcard'); if (!b) return;
    state.card = b.dataset.c;
    $$('#cards .pcard').forEach((x) => x.setAttribute('aria-checked', x === b));
    sfx.tick();
  });
  $('#cards').classList.add('off');
  $('#payBtn').addEventListener('click', () => {
    if (!state.cart.length) { toast('Your cart is empty. Choose a skin first.'); return; }
    const sub = state.cart.reduce((a, id) => a + byId[id].price, 0);
    if (state.method === 'shards' && sub > state.balance) { toast('Not enough Shards for this cart. Pick a card or wallet instead.'); return; }
    if (state.method === 'shards') state.balance -= sub;
    const n = state.cart.length;
    state.owned = [...new Set([...state.owned, ...state.cart])];
    state.cart = [];
    store.set('owned', state.owned); store.set('balance', state.balance);
    // the history list above grows and the cart empties; keep the pay button where the pointer is
    const y0 = $('#payBtn').getBoundingClientRect().top;
    saveCart(); renderProfile();
    const dy = $('#payBtn').getBoundingClientRect().top - y0;
    if (Math.abs(dy) > 1) window.scrollBy({ top: dy, behavior: 'instant' });
    const r = $('#payBtn').getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top, 180);
    sfx.chime();
    toast(`Purchase complete. ${n} ${n === 1 ? 'skin' : 'skins'} added to your locker.`);
  });

  // ------------------------------------------------------------ grid + filters
  const RAR = ['All', 'Legendary', 'Epic', 'Rare'];
  $('#chips').innerHTML = RAR.map((r) => `<button class="chip" role="tab" type="button" data-r="${r}" aria-selected="${r === 'All'}">${r}<b>${r === 'All' ? SKINS.length : SKINS.filter((s) => s.rarity === r).length}</b></button>`).join('');
  $('#chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; state.filter = b.dataset.r; $$('#chips .chip').forEach((c) => c.setAttribute('aria-selected', c === b)); renderGrid(); });
  $('#q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); renderGrid(); });
  $('#sortBtn').addEventListener('click', () => {
    state.sort = (state.sort + 1) % 3;
    const b = $('#sortBtn');
    b.setAttribute('aria-pressed', state.sort > 0);
    b.setAttribute('aria-label', ['Sort by price', 'Sorted by price, low to high', 'Sorted by price, high to low'][state.sort]);
    b.style.transform = state.sort === 2 ? 'scaleY(-1)' : '';
    toast(['Default order', 'Price: low to high', 'Price: high to low'][state.sort]);
    renderGrid();
  });
  const GLOW = { Legendary: 'rgba(255,210,122,.22)', Epic: 'rgba(69,214,217,.24)', Rare: 'rgba(160,180,255,.2)' };
  function cardHTML(s, extraCls = '', big = false) {
    const word = s.name.split(' ').pop().toUpperCase();
    return `<button class="card ${extraCls}" type="button" data-id="${s.id}" style="--glow:${GLOW[s.rarity]};--acc:${s.accent};--len:${Math.max(5, word.length)}" aria-label="${esc(s.name)}, ${esc(s.rarity)}, ${fmtNum(s.price)} Shards">
      <span class="ghost-word" aria-hidden="true">${esc(word)}</span>
      <img class="${imgCls(s)}" src="${big ? s.cut : s.thumb}" alt="" loading="${CAPTURE || REC ? 'eager' : 'lazy'}" decoding="${REC ? 'sync' : 'async'}">
      <span class="tag ${s.rarity}">${s.rarity}</span>
      <span class="price"><svg><use href="#i-shard"/></svg>${fmtNum(s.price)}</span>
      <span class="lab"><em class="ser">${esc(s.series)}</em><b>${esc(s.name)}</b><span class="stars">${starIcons(s.stars)}</span><span class="bio">${esc(s.bio)}</span></span>
      <span class="foil" aria-hidden="true"></span>
    </button>`;
  }
  // bento packing: every row is always full. A big feature card and a few wide
  // cards soak up the leftover cells, whatever the filter or search leaves.
  const gridEl = $('#grid');
  const colsOf = () => getComputedStyle(gridEl).gridTemplateColumns.split(' ').filter(Boolean).length || 4;
  function pack(n, cols, feature, wides) {
    const occ = [], spans = [];
    const free = (r, c, w, h) => { if (c + w > cols) return false; for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (occ[y] && occ[y][x]) return false; return true; };
    for (let i = 0; i < n; i++) {
      let w = 1, h = 1;
      if (i === 0 && feature) { w = Math.min(2, cols); h = 2; } else if (wides.has(i)) w = wides.get(i);
      let r = 0, c = 0;
      for (;; r++) { c = 0; while (c < cols && !free(r, c, w, h)) c++; if (c < cols) break; }
      for (let y = r; y < r + h; y++) { occ[y] = occ[y] || []; for (let x = c; x < c + w; x++) occ[y][x] = 1; }
      spans.push({ r, c, w, h });
    }
    const full = occ.every((row) => row && row.filter(Boolean).length === cols);
    return full ? spans : null;
  }
  function bento(n, cols) {
    const extraA = (cols - (n % cols)) % cols;
    const canFeat = n > cols && cols >= 2;
    const extraB = canFeat ? (cols - ((n + 3) % cols)) % cols : Infinity;
    const feature = canFeat && extraB <= extraA;
    const extra = feature ? extraB : extraA;
    if (!extra) return pack(n, cols, feature, new Map());
    // try spreading the leftover over the last cards first, then anywhere
    const idx = [...Array(n).keys()].filter((i) => !(feature && i === 0)).reverse();
    if (n - (feature ? 1 : 0) < extra) { const m = new Map([[idx[0], 1 + extra]]); return pack(n, cols, feature, m); }
    const pick = (k, from, acc) => {
      if (!k) { const m = new Map(acc.map((i) => [i, 2])); return pack(n, cols, feature, m); }
      for (let j = from; j < idx.length; j++) { const r = pick(k - 1, j + 1, [...acc, idx[j]]); if (r) return r; }
      return null;
    };
    return pick(extra, 0, []) || pack(n, cols, false, new Map([[n - 1, 1 + extraA]]));
  }
  function sizeGrid() {
    const cols = colsOf(), gap = parseFloat(getComputedStyle(gridEl).columnGap) || 0;
    const cw = (gridEl.clientWidth - gap * (cols - 1)) / cols;
    gridEl.style.setProperty('--rowh', `${Math.round(cw * 1.25)}px`);
    return cols;
  }
  let gridCols = 0, gridList = [];
  function layoutGrid() {
    const cols = sizeGrid();
    const spans = bento(gridList.length, cols) || [];
    $$('.card', gridEl).forEach((el, i) => {
      const sp = spans[i];
      el.classList.toggle('feature', !!sp && sp.h === 2);
      el.classList.toggle('wide', !!sp && sp.h === 1 && sp.w > 1);
      el.style.gridArea = sp ? `${sp.r + 1} / ${sp.c + 1} / span ${sp.h} / span ${sp.w}` : '';
      const im = $('img', el), s = byId[el.dataset.id];
      if (sp && (sp.h > 1 || sp.w > 1) && im.getAttribute('src') !== s.cut) im.src = s.cut;
    });
    gridCols = cols;
  }
  function renderGrid() {
    let list = SKINS.filter((s) => (state.filter === 'All' || s.rarity === state.filter) && (!state.q || `${s.name} ${s.series} ${s.rarity} ${s.type}`.toLowerCase().includes(state.q)));
    if (state.sort === 1) list = [...list].sort((a, b) => a.price - b.price);
    if (state.sort === 2) list = [...list].sort((a, b) => b.price - a.price);
    gridList = list;
    gridEl.innerHTML = list.map((s) => cardHTML(s, 'reveal')).join('');
    $('#empty').hidden = list.length > 0;
    layoutGrid();
  }
  new ResizeObserver(() => { if (colsOf() !== gridCols) layoutGrid(); else sizeGrid(); }).observe(gridEl);
  // tilt
  document.addEventListener('pointermove', (e) => {
    const c = e.target.closest && e.target.closest('.card');
    if (c && !state.calm) {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      const k = c.classList.contains('feature') ? 5 : c.classList.contains('wide') ? 6 : 10;
      c.style.setProperty('--ry', `${x * k}deg`); c.style.setProperty('--rx', `${-y * k}deg`);
      c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`);
      c.style.setProperty('--fx', `${(x + 0.5) * 100}%`);
      c.classList.add('tilting');
    }
    const g = e.target.closest && e.target.closest('.glass');
    if (g) { const r = g.getBoundingClientRect(); g.style.setProperty('--mx', `${e.clientX - r.left}px`); g.style.setProperty('--my', `${e.clientY - r.top}px`); }
  }, { passive: true });
  document.addEventListener('pointerout', (e) => { const c = e.target.closest && e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg'); c.classList.remove('tilting'); } });

  // detail dialog
  const dlg = $('#detail');
  let dlgId = null;
  function openDetail(id) {
    const s = byId[id]; dlgId = id;
    $('#dImg').src = s.art; $('#dImg').alt = `${s.name} skin`;
    $('#dTag').textContent = s.rarity; $('#dTag').className = 'tag ' + s.rarity;
    $('#dName').textContent = s.name; $('#dStars').innerHTML = starIcons(s.stars);
    $('#dBio').textContent = s.bio; $('#dType').textContent = s.type; $('#dRelease').textContent = fmtDate(s.release);
    $('#dSeries').textContent = s.series; $('#dPrice').textContent = shards(s.price);
    $('#dCart').textContent = state.owned.includes(id) ? 'Owned' : state.cart.includes(id) ? 'In cart' : 'Add to cart';
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    sfx.pop();
  }
  $('#dClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('#dPreview').addEventListener('click', () => { dlg.close(); setSkin(SKINS.findIndex((s) => s.id === dlgId)); $('#home').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); });
  $('#dCart').addEventListener('click', () => { addToCart(dlgId); $('#dCart').textContent = state.owned.includes(dlgId) ? 'Owned' : 'In cart'; sfx.chime(); });
  $('#grid').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) openDetail(c.dataset.id); });

  // ------------------------------------------------------------ trending carousel
  const TREND = [...SKINS].sort((a, b) => b.release.localeCompare(a.release));
  const track = $('#track');
  let tIdx = 0;
  function renderTrack() { track.innerHTML = TREND.map((s, i) => `<div class="tcard" data-i="${i}">${cardHTML(s)}</div>`).join(''); onTrack(); }
  function onTrack() {
    const r = track.getBoundingClientRect(), mid = r.left + r.width / 2;
    let best = 0, bd = 1e9;
    $$('.tcard', track).forEach((el, i) => {
      const b = el.getBoundingClientRect(); const d = Math.abs(b.left + b.width / 2 - mid);
      const k = Math.min(1, d / (b.width * 1.1));
      el.style.setProperty('--s', 1 - k * 0.2); el.style.setProperty('--o', 1 - k * 0.6); el.style.setProperty('--sat', 1 - k * 0.5);
      if (d < bd) { bd = d; best = i; }
    });
    if (best !== tIdx) { tIdx = best; }
    $('#tPrice').innerHTML = `${esc(TREND[tIdx].name)} · Price: <b>${shards(TREND[tIdx].price)}</b>`;
  }
  function goTrack(i) {
    i = Math.max(0, Math.min(TREND.length - 1, i));
    const el = $$('.tcard', track)[i]; if (!el) return;
    track.scrollTo({ left: el.offsetLeft - (track.clientWidth - el.clientWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
  }
  track.addEventListener('scroll', () => requestAnimationFrame(onTrack), { passive: true });
  addEventListener('resize', () => requestAnimationFrame(onTrack));
  $('#tPrev').addEventListener('click', () => goTrack(tIdx - 1));
  $('#tNext').addEventListener('click', () => goTrack(tIdx + 1));
  track.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); goTrack(tIdx - 1); } if (e.key === 'ArrowRight') { e.preventDefault(); goTrack(tIdx + 1); } });
  track.addEventListener('click', (e) => { const t = e.target.closest('.tcard'); if (!t) return; e.stopPropagation(); const i = +t.dataset.i; if (i === tIdx) openDetail(TREND[i].id); else goTrack(i); });

  // ------------------------------------------------------------ next drop
  const DROP_AT = new Date(2026, 11, 18, 18, 0, 0); // local time, sample date
  function tickCount() {
    let ms = Math.max(0, DROP_AT - new Date());
    const d = Math.floor(ms / 864e5); ms -= d * 864e5;
    const h = Math.floor(ms / 36e5); ms -= h * 36e5;
    const m = Math.floor(ms / 6e4); ms -= m * 6e4;
    const s = Math.floor(ms / 1e3);
    const pad = (n) => String(n).padStart(2, '0');
    $('#count').innerHTML = [[d, 'days'], [pad(h), 'hours'], [pad(m), 'min'], [pad(s), 'sec']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  }
  tickCount(); setInterval(tickCount, 1000);
  {
    const counts = ['Legendary', 'Epic', 'Rare'].map((r) => [r, SKINS.filter((s) => s.rarity === r).length]);
    const max = Math.max(...counts.map((c) => c[1]));
    $('#bars').innerHTML = counts.map(([r, n]) => `<div class="bar"><span>${r}</span><span class="tr ${r}"><i style="width:${(n / max) * 100}%"></i></span><b>${n}</b></div>`).join('') +
      `<p class="note">Average price ${shards(Math.round(SKINS.reduce((a, s) => a + s.price, 0) / SKINS.length / 10) * 10)} across ${SKINS.length} skins.</p>`;
  }

  // ------------------------------------------------------------ phone mockups
  function renderPhones() {
    const im = (id) => byId[id].thumb;
    const tab = (on) => `<div class="tabbar">${['home', 'grid', 'pad', 'user'].map((k) => `<svg class="${k === on ? 'on' : ''}"><use href="#i-${k}"/></svg>`).join('')}</div>`;
    const mini = (id) => { const s = byId[id]; return `<div class="mini"><img class="${imgCls(s)}" src="${im(id)}" alt=""><span>${esc(s.name)}<i>${'★'.repeat(s.stars)}</i></span></div>`; };
    const sheet = (s) => `<div class="p-sheet"><b>${esc(s.name)}</b><div class="stars">${starIcons(s.stars)}</div><dl><div><dt>Type:</dt><dd>${s.type}</dd></div><div><dt>Release date:</dt><dd>${fmtDate(s.release)}</dd></div><div><dt>Availability:</dt><dd>${s.availability}</dd></div><div><dt>Price:</dt><dd>${shards(s.price)}</dd></div></dl><span class="p-btn">CHOOSE SKIN</span></div>`;
    const phones = [
      `<div class="phone"><div class="scr"><div class="bar-top"><svg><use href="#i-left"/></svg>My Profile<svg><use href="#i-grid"/></svg></div>
        <img class="prof-ava" src="${AVATAR}" alt=""><div class="center" style="font-size:13px">Flynight</div><div class="center tiny">Pro gamer</div>
        <dl class="trio3"><div><dt>Joined:</dt><dd>Mar 18th, 2018</dd></div><div><dt>Rating:</dt><dd>8.2/10</dd></div><div><dt>Rarity:</dt><dd>Shadow series</dd></div></dl>
        ${[['info', 'Personal info'], ['progress', 'Game progress'], ['card', 'Billing methods'], ['gear', 'Settings'], ['logout', 'Logout']].map(([i, l]) => `<div class="mrow ${i === 'card' ? 'on' : ''}"><svg><use href="#i-${i}"/></svg>${l}<svg class="chev"><use href="#i-right"/></svg></div>`).join('')}
        ${tab('user')}</div></div>`,
      `<div class="phone hero-ph"><div class="scr"><img class="pop full" src="${byId.drifter.cut}" alt="">${sheet(byId.drifter)}</div></div>`,
      `<div class="phone"><div class="scr"><div class="bar-top">Skins List</div><div class="p-search"><svg><use href="#i-search"/></svg>Search</div><div class="p-h">Most popular skins</div><div class="p-grid">${['drifter', 'kitwire', 'azure', 'courier'].map(mini).join('')}</div>${tab('grid')}</div></div>`,
      `<div class="phone hero-ph"><div class="scr"><img class="pop bust" src="${byId.ridge.cut}" alt="">${sheet(byId.ridge)}</div></div>`,
      `<div class="phone"><div class="scr"><div class="bar-top">Skins List</div><div class="p-search"><svg><use href="#i-search"/></svg>Search</div><div class="p-h center">Trending skins</div><div class="tc"><div class="mini side"><img class="bust" src="${im('void')}" alt=""></div>${mini('kitwire')}<div class="mini side"><img class="bust" src="${im('glacier')}" alt=""></div></div><div class="center tiny" style="margin-top:12px">Price:<br><span style="color:#c9d4d6">${shards(byId.kitwire.price)}</span></div>${tab('grid')}</div></div>`,
      `<div class="phone"><div class="scr"><div class="bar-top"><svg><use href="#i-right"/></svg><span></span></div><div style="font-size:13px;margin-top:20px">Select your payment method</div><div class="pm"><span><svg><use href="#i-shard"/></svg></span><span><svg><use href="#i-wallet"/></svg></span><span class="on"><svg><use href="#i-card"/></svg></span></div><div style="font-size:13px;margin-bottom:10px">Your card details</div><div class="ccard on"><span class="simchip" style="display:block;width:22px;height:15px"></span><b>•••• •••• •••• 4853</b>Expiry 09/2028<span class="tk"><svg><use href="#i-check"/></svg></span></div><div class="ccard"><span style="font-size:9px;letter-spacing:2px">DEBIT</span><b>•••• •••• •••• 2915</b>Expiry 01/2029</div></div></div>`
    ];
    $('#phones').innerHTML = phones.map((p, i) => p.replace('class="phone', `style="--ry:${[10, 0, -10, 10, 0, -10][i]}deg" class="phone reveal`)).join('');
  }
  function renderMini() {
    $('#phMini').innerHTML = `<div class="scr"><div class="t"><svg><use href="#i-left"/></svg>My Profile<svg><use href="#i-grid"/></svg></div><img src="${AVATAR}" alt=""><div class="n">Flynight</div>${[['info', 'Personal info'], ['progress', 'Game progress'], ['card', 'Billing methods'], ['gear', 'Settings'], ['logout', 'Logout']].map(([i, l]) => `<div class="r ${i === 'card' ? 'on' : ''}"><svg><use href="#i-${i}"/></svg>${l}</div>`).join('')}</div>`;
  }
  renderMini();
  // phone parallax
  $('#app').addEventListener('pointermove', (e) => {
    if (state.calm) return;
    $$('.phone').forEach((p, i) => {
      const r = p.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / innerWidth, y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      p.style.setProperty('--ry', `${x * 22}deg`); p.style.setProperty('--rx', `${6 - y * 14}deg`);
    });
  });

  // ------------------------------------------------------------ profile tabs
  let tab = 'billing';
  function renderProfile() {
    const body = $('#profBody');
    $$('.menu button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
    if (tab === 'info') body.innerHTML = `<h3>Personal info</h3><p class="sub">How you appear to other collectors.</p>
      <form class="fields" id="infoForm"><div class="field"><label for="fName">Display name</label><input id="fName" value="Flynight" autocomplete="nickname"></div>
      <div class="field"><label for="fTag">Gamer tag</label><input id="fTag" value="flynight" autocomplete="username"></div>
      <div class="field"><label for="fRegion">Region</label><select id="fRegion"><option>Europe</option><option selected>North America</option><option>Africa</option><option>Asia Pacific</option><option>South America</option></select></div>
      <div class="field"><label for="fPlat">Main platform</label><select id="fPlat"><option selected>PC</option><option>Console</option><option>Mobile</option></select></div>
      <div><button class="btn" type="submit">Save changes</button></div></form>`;
    if (tab === 'progress') {
      const own = state.owned.length;
      const rows = [['Season level', 74, 100], ['Skins owned', own, SKINS.length], ['Weekly challenges', 5, 7], ['Emotes mastered', 6, 6]];
      body.innerHTML = `<h3>Game progress</h3><p class="sub">Season 6 ends in 23 days.</p><div class="prog">${rows.map(([l, v, m]) => `<div class="row"><span>${l}</span><b>${v} / ${m}</b><span class="tr"><i style="width:${(v / m) * 100}%"></i></span></div>`).join('')}</div>
        <div class="owned">${SKINS.map((s) => `<img src="${s.thumb}" alt="${esc(s.name)}${state.owned.includes(s.id) ? '' : ' (not owned)'}" title="${esc(s.name)}" class="${imgCls(s)} ${state.owned.includes(s.id) ? '' : 'no'}">`).join('')}</div>`;
    }
    if (tab === 'billing') body.innerHTML = `<h3>Billing methods</h3><p class="sub">Saved for one tap checkout. Balance: ${shards(state.balance)}.</p>
      <div class="cards" style="max-width:460px"><div class="pcard" aria-checked="true" style="cursor:default"><span class="simchip"></span><span class="num">•••• •••• •••• 4853</span><span class="exp">Expiry 09/2028 · Default</span><svg class="tick"><use href="#i-check"/></svg></div>
      <div class="pcard" style="cursor:default"><span class="brand-tag">DEBIT</span><span class="num">•••• •••• •••• 2915</span><span class="exp">Expiry 01/2029</span></div></div><a class="btn-ghost" href="#checkout">Go to checkout</a>
      <ul class="activity">${state.owned.map((id) => byId[id]).map((s) => `<li>${esc(s.name)}<span>${fmtDate(s.release)}</span><b>${shards(s.price)}</b></li>`).join('')}</ul>`;
    if (tab === 'settings') {
      const rows = [['sound', 'Sound effects', 'Shimmers, whooshes and chimes when you play with the skins.'], ['idle', 'Idle emotes', 'Skins wave, dance and strike a pose on their own when you are away.'], ['calm', 'Calm motion', 'Turns off camera drift, confetti and screen shake.'], ['alerts', 'Drop alerts', 'Show a reminder when a new skin is about to drop.']];
      body.innerHTML = `<h3>Settings</h3><p class="sub">Saved in this browser.</p><div class="toggles">${rows.map(([k, l, d]) => `<div class="tog"><div><b>${l}</b><p>${d}</p></div><button class="switch" type="button" role="switch" data-k="${k}" aria-checked="${!!state[k]}" aria-label="${l}"></button></div>`).join('')}</div>`;
    }
    if (tab === 'logout') body.innerHTML = `<h3>Log out?</h3><p class="sub">Your cart and locker stay saved in this browser.</p><div class="d-actions"><button class="btn-ghost" type="button" data-stay>Stay</button><button class="btn" type="button" data-out>Log out</button></div>`;
  }
  $('.menu').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab; renderProfile(); sfx.tick(); });
  $('#profBody').addEventListener('submit', (e) => { e.preventDefault(); toast('Profile saved'); sfx.chime(); });
  $('#profBody').addEventListener('click', (e) => {
    const sw = e.target.closest('.switch');
    if (sw) { const k = sw.dataset.k; state[k] = !state[k]; store.set(k, state[k]); sw.setAttribute('aria-checked', state[k]); if (k === 'sound') syncSound(); sfx.tick(); }
    if (e.target.closest('[data-stay]')) { tab = 'billing'; renderProfile(); }
    if (e.target.closest('[data-out]')) { toast('Logged out of the demo. See you soon, Flynight.'); tab = 'info'; renderProfile(); }
  });

  // ------------------------------------------------------------ nav
  const nav = $('#nav'), links = $('#links'), pill = $('#navPill');
  const onScroll = () => nav.classList.toggle('solid', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  function movePill(a) {
    if (!a || innerWidth <= 1000) return;
    pill.style.width = a.offsetWidth + 'px';
    pill.style.transform = `translateX(${a.offsetLeft}px)`;
  }
  const secIO = new IntersectionObserver((en) => {
    for (const e of en) if (e.isIntersecting) {
      const id = { drop: 'trending', checkout: 'profile', trailer: 'contact', faq: 'contact' }[e.target.id] || e.target.id;
      $$('a', links).forEach((a) => a.classList.toggle('on', a.dataset.s === id));
      movePill($(`a[data-s="${id}"]`, links));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['home', 'app', 'skins', 'trending', 'drop', 'profile', 'checkout', 'trailer', 'faq', 'contact'].forEach((id) => secIO.observe(document.getElementById(id)));
  addEventListener('resize', () => movePill($('a.on', links)));
  $('#menuBtn').addEventListener('click', () => { const o = links.classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', o); });
  links.addEventListener('click', (e) => { if (e.target.closest('a')) { links.classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false'); } });
  function syncSound() { const b = $('#soundBtn'); b.setAttribute('aria-pressed', state.sound); b.setAttribute('aria-label', state.sound ? 'Sound effects on' : 'Sound effects off'); b.innerHTML = `<svg><use href="#i-${state.sound ? 'sound' : 'mute'}"/></svg>`; }
  $('#soundBtn').addEventListener('click', () => { state.sound = !state.sound; store.set('sound', state.sound); syncSound(); sfx.pop(); if (tab === 'settings') renderProfile(); });
  syncSound();
  // ------------------------------------------------------------ motion + interaction layer
  function ui() {
    const html = document.documentElement;
    // headings rise word by word out of a mask
    $$('.sec-head h2, .drop-copy h2, .final-in h2, .faq-side h2, .pay-cart h2').forEach((h) => {
      if (h.dataset.split) return;
      h.dataset.split = 1;
      h.setAttribute('aria-label', h.textContent.trim());
      let i = 0;
      h.innerHTML = h.textContent.trim().split(/\s+/).map((w) => `<span class="wm" aria-hidden="true"><span style="--i:${i++}">${esc(w)}</span></span>`).join(' ');
      h.classList.add('reveal-h');
    });
    // scroll reveals with a stagger between siblings
    const rio = new IntersectionObserver((en) => {
      for (const e of en) if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    const watch = () => {
      $$('.reveal:not([data-w]), .reveal-h:not([data-w])').forEach((el) => {
        el.dataset.w = 1;
        if (el.classList.contains('reveal')) {
          const sib = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
          el.style.setProperty('--d', `${Math.min(sib.indexOf(el), 9) * 65}ms`);
        }
        if (CAPTURE) el.classList.add('in'); else rio.observe(el);
      });
    };
    watch();
    new MutationObserver(watch).observe($('main'), { childList: true, subtree: true });
    // cursor light along the edges of every glass panel
    $$('.glass').forEach((g) => g.classList.add('lit'));
    // magnetic call to action buttons
    $$('.cta-row .btn, .cta-row .btn-ghost, .final-in .btn, .nav .start, .twin .btn').forEach((b) => {
      b.classList.add('magnet');
      b.addEventListener('pointermove', (e) => {
        if (state.calm) return;
        const r = b.getBoundingClientRect();
        b.style.translate = `${((e.clientX - r.left) / r.width - 0.5) * 10}px ${((e.clientY - r.top) / r.height - 0.5) * 8}px`;
      });
      b.addEventListener('pointerleave', () => { b.style.translate = ''; });
    });
    // reading progress under the nav
    const bar = $('#progress');
    const prog = () => { const m = document.documentElement.scrollHeight - innerHeight; bar.style.setProperty('--p', m > 0 ? Math.min(1, scrollY / m).toFixed(4) : 0); };
    addEventListener('scroll', prog, { passive: true }); addEventListener('resize', prog); prog();
    // marquee of every name in the case
    const item = (s) => `<span><b>${esc(s.name)}</b>${esc(s.series)}<svg><use href="#i-shard"/></svg></span>`;
    const run = SKINS.map(item).join('');
    $('#mq').innerHTML = run + run;
    // trailer: a poster cover with a big play button
    const vid = $('#video'), cover = $('#playCover');
    cover.addEventListener('click', () => { vid.controls = true; cover.classList.add('gone'); vid.play().catch(() => {}); });
    vid.addEventListener('ended', () => { cover.classList.remove('gone'); vid.controls = false; vid.currentTime = 0; });
    // the preloader never blocks the page for long
    setTimeout(() => html.classList.add('loaded'), 6000);
  }
  // reveal classes
  $$('.prof-card, .prof-body, .pay-cart, .pay-method, .drop-in, .video, .final-in, .faq details').forEach((el) => el.classList.add('reveal'));
  ui();

  // ------------------------------------------------------------ boot
  renderGrid(); renderTrack(); renderPhones(); renderProfile(); saveCart();
  if (!raf) raf = requestAnimationFrame(loop);
  $('#avatar').src = AVATAR; $('#dropImg').src = byId.glacier.cut; $('#faqImg').src = byId.kitwire.cut;
  setTimeout(() => goTrack(Math.floor(TREND.length / 2) - 1), 80);
  let goNow = null;
  const warm = Promise.all([texOf(SKINS[0].id), texOf(buddyFor(SKINS[0].id))]);
  const held = HOLD ? warm.then(() => new Promise((r) => { goNow = r; })) : Promise.resolve();
  const heroReady = held.then(() => setSkin(0, CAPTURE ? { instant: true, quiet: true } : { intro: true, quiet: true }));
  heroReady.then(() => {
    document.documentElement.classList.add('loaded');
    anchorUntil = now() + 2.2;
    if (!CAPTURE) setTimeout(() => emote('hello', true), 1400);
  });

  // hooks for the trailer capture script
  window.__site = {
    ready: HOLD ? warm.then(() => Promise.all([...document.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); }))))) : heroReady.then(() => Promise.race([
      Promise.all([...document.images].filter((im) => im.loading !== 'lazy').map((im) => (im.complete ? 0 : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); })))),
      new Promise((r) => setTimeout(r, 4000))
    ])).then(() => new Promise((r) => setTimeout(r, 120))),
    setSkin: (i) => setSkin(i, { instant: true, quiet: true }),
    play: (name, t, who) => { (who === 'buddy' ? buddy : main).play(name, t); },
    pointer: (x, y) => { ptr.tx = ptr.x = x; ptr.ty = ptr.y = y; },
    freeze: (t) => { frozen = t; frame(t); },
    images: () => ({}),
    go: () => { if (goNow) goNow(); return heroReady; }
  };
}
