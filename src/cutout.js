// Cutout characters. Each skin picture becomes a relief: a plane pushed into
// depth by a height map built from its silhouette, lit by a moving key light,
// so it reads as a figure rather than a flat card. It can breathe, wave, say
// hi, salute, dance, spin (with afterimages) and land a hero pose, and it can
// materialise in and out with a scanning dissolve. Shared by the site and the
// trailer.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const rise = (p, a, b) => smooth((p - a) / (b - a));
const env = (p, a, b, c, d) => rise(p, a, b) * (1 - rise(p, c, d));
const eoutBack = (x) => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };

export const EMOTES = {
  wave: { dur: 2.4, say: 'Hey there!', sayAt: 0.08 },
  hello: { dur: 2.4, sayAt: 0.1 },
  salute: { dur: 2.2, say: 'Reporting in!', sayAt: 0.12 },
  dance: { dur: 3.6, say: '♪ ♫ ♪', sayAt: 0.05, pulses: [0.1, 0.24, 0.38, 0.52, 0.66, 0.8] },
  spin: { dur: 1.5, pulses: [0.93] },
  pose: { dur: 2.6, say: 'Ready.', sayAt: 0.58, pulses: [0.47] }
};

// ---------------------------------------------------------------- shaders
const VS = /* glsl */`
uniform float uBend, uSquash, uLean, uHop, uDepth;
uniform sampler2D uRelief;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += texture2D(uRelief, uv).b * uDepth;
  float yn = clamp(p.y, 0.0, 1.0);
  p.x += uBend * yn * yn;
  p.y *= uSquash;
  p.x *= 1.0 + (1.0 - uSquash) * 0.7;
  float c = cos(uLean), s = sin(uLean);
  p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  p.y += uHop;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FS = /* glsl */`
uniform sampler2D map, uRelief;
uniform vec2 uTexel;
uniform vec3 uRimC, uTint, uLight;
uniform float uRim, uFlash, uFade, uBustFade, uSil, uSheen, uSheenPos, uRelight, uReveal, uTime, uGhost;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec4 c = texture2D(map, vUv);
  float a = c.a;
  vec2 d = uTexel * 3.0;
  float m = min(min(texture2D(map, vUv + vec2(d.x, 0.0)).a, texture2D(map, vUv - vec2(d.x, 0.0)).a),
                min(texture2D(map, vUv + vec2(0.0, d.y)).a, texture2D(map, vUv - vec2(0.0, d.y)).a));
  float edge = clamp(a - m, 0.0, 1.0);
  vec3 col = c.rgb * uTint;
  // relief lighting: the picture keeps its own shading, the key light adds form
  vec4 r = texture2D(uRelief, vUv);
  vec3 n = normalize(vec3(r.xy * 2.0 - 1.0, 0.55));
  vec3 L = normalize(uLight);
  float lam = max(dot(n, L), 0.0);
  col *= mix(1.0, 0.62 + 0.62 * lam, uRelight);
  float side = pow(clamp(1.0 - n.z, 0.0, 1.0), 1.4) * max(dot(normalize(n.xy + 1e-4), normalize(L.xy + 1e-4)), 0.0);
  col += uRimC * side * uRelight * 0.55;
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  col += vec3(0.9, 1.0, 1.0) * pow(max(dot(n, H), 0.0), 36.0) * 0.14 * uRelight;
  col = mix(col, vec3(0.012, 0.018, 0.02), uSil);
  col += uRimC * edge * uRim * (0.55 + 0.45 * vUv.y);
  float band = exp(-pow((vUv.x * 0.6 + vUv.y - uSheenPos) * 9.0, 2.0));
  col += vec3(0.75, 1.0, 1.0) * band * uSheen * a;
  // materialise: a scanning dissolve that climbs the figure
  if (uReveal < 0.999) {
    float th = uReveal * 1.3 - 0.12;
    float f = vUv.y + (vn(vUv * vec2(24.0, 48.0)) - 0.5) * 0.12;
    float vis = smoothstep(th + 0.012, th - 0.012, f);
    float glow = smoothstep(0.07, 0.0, abs(f - th));
    float scan = 0.5 + 0.5 * sin(vUv.y * 420.0 - uTime * 30.0);
    col = mix(col, uRimC * 1.4, (1.0 - uReveal) * 0.35 * vis);
    col += uRimC * (glow * 2.4 + scan * 0.18 * vis * (1.0 - uReveal));
    a *= max(vis, glow * 0.85);
  }
  if (uGhost > 0.0) { col = mix(col, uRimC * 1.2, 0.55); a *= uGhost; }
  col = mix(col, vec3(1.0), uFlash);
  a *= uFade;
  if (uBustFade > 0.0) a *= smoothstep(0.0, uBustFade, vUv.y);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- relief map
// height from the silhouette (distance to the edge, domed), plus a little
// detail from the picture itself, then normals from the height gradient
function buildRelief(img) {
  const H = 256, W = Math.max(8, Math.round((H * img.width) / img.height));
  const data = new Uint8Array(W * H * 4);
  try {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, H);
    const px = x.getImageData(0, 0, W, H).data;
    const INF = 1e9, dist = new Float32Array(W * H), lum = new Float32Array(W * H), al = new Float32Array(W * H);
    // texture rows run bottom to top
    for (let ty = 0; ty < H; ty++) for (let i = 0; i < W; i++) {
      const s = ((H - 1 - ty) * W + i) * 4, k = ty * W + i;
      al[k] = px[s + 3] / 255;
      lum[k] = (px[s] * 0.3 + px[s + 1] * 0.59 + px[s + 2] * 0.11) / 255;
      dist[k] = al[k] > 0.5 ? INF : 0;
    }
    // two pass chamfer distance (3, 4)
    for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
      const k = y * W + i; let v = dist[k]; if (!v) continue;
      if (i > 0) v = Math.min(v, dist[k - 1] + 3);
      if (y > 0) { v = Math.min(v, dist[k - W] + 3); if (i > 0) v = Math.min(v, dist[k - W - 1] + 4); if (i < W - 1) v = Math.min(v, dist[k - W + 1] + 4); }
      dist[k] = v;
    }
    for (let y = H - 1; y >= 0; y--) for (let i = W - 1; i >= 0; i--) {
      const k = y * W + i; let v = dist[k]; if (!v) continue;
      if (i < W - 1) v = Math.min(v, dist[k + 1] + 3);
      if (y < H - 1) { v = Math.min(v, dist[k + W] + 3); if (i < W - 1) v = Math.min(v, dist[k + W + 1] + 4); if (i > 0) v = Math.min(v, dist[k + W - 1] + 4); }
      dist[k] = v;
    }
    // edges of the picture frame (busts cut by the frame) are not silhouette
    const R = 3 * Math.max(6, Math.min(W, H) * 0.16);
    let ht = new Float32Array(W * H);
    for (let k = 0; k < W * H; k++) {
      const q = Math.min(1, dist[k] / R);
      ht[k] = al[k] > 0.02 ? Math.sqrt(1 - (1 - q) * (1 - q)) * al[k] : 0;
    }
    // blur, then add fine detail (high pass of luminance)
    const blur = (src, r) => {
      const t = new Float32Array(W * H), o = new Float32Array(W * H);
      for (let y = 0; y < H; y++) { let s = 0; for (let i = -r; i <= r; i++) s += src[y * W + clamp(i, 0, W - 1)];
        for (let i = 0; i < W; i++) { t[y * W + i] = s / (2 * r + 1); s += src[y * W + Math.min(W - 1, i + r + 1)] - src[y * W + Math.max(0, i - r)]; } }
      for (let i = 0; i < W; i++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, H - 1) * W + i];
        for (let y = 0; y < H; y++) { o[y * W + i] = s / (2 * r + 1); s += t[Math.min(H - 1, y + r + 1) * W + i] - t[Math.max(0, y - r) * W + i]; } }
      return o;
    };
    ht = blur(blur(ht, 3), 2);
    const lb = blur(lum, 4);
    for (let k = 0; k < W * H; k++) ht[k] = clamp(ht[k] + (lum[k] - lb[k]) * 0.35 * al[k], 0, 1);
    for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
      const k = y * W + i;
      const dx = ht[y * W + Math.min(W - 1, i + 1)] - ht[y * W + Math.max(0, i - 1)];
      const dy = ht[Math.min(H - 1, y + 1) * W + i] - ht[Math.max(0, y - 1) * W + i];
      let nx = -dx * 6, ny = -dy * 6, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l;
      data[k * 4] = (nx * 0.5 + 0.5) * 255; data[k * 4 + 1] = (ny * 0.5 + 0.5) * 255; data[k * 4 + 2] = ht[k] * 255; data[k * 4 + 3] = 255;
    }
  } catch {
    for (let k = 0; k < W * H; k++) { data[k * 4] = data[k * 4 + 1] = 128; data[k * 4 + 2] = 0; data[k * 4 + 3] = 255; }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// load a cutout texture with a small alpha map (picking) and its relief map
export function loadCutout(url, loader = new THREE.TextureLoader()) {
  return new Promise((res, rej) => {
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const img = tex.image, w = 64, h = Math.max(1, Math.round((64 * img.height) / img.width));
      let alpha = null;
      try {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data; alpha = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) alpha[i] = d[i * 4 + 3];
      } catch { /* tainted canvas: fall back to the plane */ }
      tex.userData.alpha = alpha; tex.userData.aw = w; tex.userData.ah = h;
      tex.userData.relief = buildRelief(img);
      res(tex);
    }, undefined, rej);
  });
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const RING_GEO = new THREE.RingGeometry(0.4, 0.5, 72);

export class Cutout {
  constructor(skin, tex, opts = {}) {
    this.skin = skin;
    this.tex = tex;
    this.aspect = tex.image.width / tex.image.height;
    this.root = new THREE.Group();
    this.root.name = skin.id;
    this.body = new THREE.Group();
    this.root.add(this.body);
    const geo = new THREE.PlaneGeometry(this.aspect, 1, Math.max(12, Math.round(80 * this.aspect)), 80);
    geo.translate(0, 0.5, 0);
    const accent = new THREE.Color(opts.rim || skin.accent || '#45d6d9');
    this.u = {
      map: { value: tex }, uRelief: { value: tex.userData.relief }, uTexel: { value: new THREE.Vector2(1 / tex.image.width, 1 / tex.image.height) },
      uBend: { value: 0 }, uSquash: { value: 1 }, uLean: { value: 0 }, uHop: { value: 0 }, uDepth: { value: opts.depth ?? 0.07 },
      uRimC: { value: accent }, uRim: { value: opts.rimAmt ?? 0.9 },
      uTint: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uFade: { value: 1 },
      uBustFade: { value: skin.bust ? (opts.bustFade ?? 0.12) : 0 }, uSil: { value: 0 }, uSheen: { value: 0 }, uSheenPos: { value: -1 },
      uLight: { value: new THREE.Vector3(0.5, 0.6, 0.65) }, uRelight: { value: opts.relight ?? 0.55 },
      uReveal: { value: 1 }, uTime: { value: 0 }, uGhost: { value: 0 }
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 2;
    this.body.add(this.mesh);
    // afterimages for the spin: same uniforms, own opacity
    this.ghosts = [0, 1].map(() => {
      const gu = { ...this.u, uGhost: { value: 0 }, uRelight: { value: 0 } };
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: gu, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending }));
      m.renderOrder = 1; m.visible = false; this.root.add(m); return m;
    });
    // a light ring on the floor that pulses on beats and landings
    this.ring = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.004; this.ring.visible = false; this.ring.renderOrder = 1;
    this.ringOn = opts.ring ?? !skin.bust;
    this.root.add(this.ring);
    this.actions = [];
    this.onEvent = null;
    this._fired = new Set();
    this.lookYaw = 0; this.lookPitch = 0;
    this.light = new THREE.Vector3(0.5, 0.6, 0.65); // world space key light direction
    this.seed = (skin.id.charCodeAt(0) * 13 + skin.id.length * 7) % 10;
    this.P = { bend: 0, squash: 1, lean: 0, hop: 0, flash: 0, spin: 0 };
  }

  attachFx() { /* kept for callers: effects now live inside root */ }

  play(name, start, opts = {}) {
    const d = EMOTES[name];
    if (!d) return null;
    const act = { name, start, dur: d.dur / (opts.speed || 1), def: d, id: Math.random() };
    this.actions.push(act);
    if (this.actions.length > 12) this.actions.shift();
    return act;
  }
  busy(t) { return !!this.current(t); }
  current(t) {
    for (let i = this.actions.length - 1; i >= 0; i--) { const a = this.actions[i]; if (t >= a.start && t < a.start + a.dur) return a; }
    return null;
  }
  setLook(yaw, pitch) { this.lookYaw = yaw; this.lookPitch = pitch; }
  setLight(x, y, z) { this.light.set(x, y, z); }
  reveal(v) { this.u.uReveal.value = v; }

  // same maths as the vertex shader, for points that must follow the figure
  deform(x, y, out = new THREE.Vector3()) {
    const P = this.P;
    const yn = clamp(y);
    x += P.bend * yn * yn;
    y *= P.squash;
    x *= 1 + (1 - P.squash) * 0.7;
    const c = Math.cos(P.lean), s = Math.sin(P.lean);
    out.set(c * x - s * y, s * x + c * y + P.hop, 0.04);
    return out;
  }
  headWorld(out = new THREE.Vector3(), dy = 0) {
    const s = this.skin;
    this.deform((s.hx - 0.5) * this.aspect, s.hy + dy, out);
    return this.body.localToWorld(out);
  }
  scaleWorld() { return this.root.getWorldScale(_v).y; }

  evaluate(t) {
    const P = this.P;
    P.bend = 0; P.squash = 1; P.lean = 0; P.hop = 0; P.flash = 0; P.spin = 0;
    const sd = this.seed;
    // idle: breathing, a slow weight shift
    P.squash += Math.sin(t * 1.7 + sd) * 0.006;
    P.bend += Math.sin(t * 0.55 + sd) * 0.012;
    P.lean += Math.sin(t * 0.37 + sd * 2) * 0.006;
    const act = this.current(t);
    let p = 0;
    if (act) {
      p = (t - act.start) / act.dur;
      this[`_${act.name}`](p, P, act);
      const d = act.def;
      if (d.sayAt != null && p >= d.sayAt && !this._fired.has(act.id + 'say')) {
        this._fired.add(act.id + 'say');
        this.onEvent && this.onEvent('say', act, d.say || this.skin.line);
      }
      (d.pulses || []).forEach((q, i) => {
        if (p >= q && !this._fired.has(act.id + 'p' + i)) { this._fired.add(act.id + 'p' + i); this.onEvent && this.onEvent('pulse', act, i); }
      });
    }
    const u = this.u;
    u.uBend.value = P.bend; u.uSquash.value = P.squash; u.uLean.value = P.lean; u.uHop.value = P.hop; u.uFlash.value = P.flash; u.uTime.value = t;
    this.body.rotation.set(this.lookPitch, this.lookYaw + P.spin, 0);
    this.root.updateMatrixWorld(true);
    // key light into picture space
    this.body.getWorldQuaternion(_q).invert();
    _v.copy(this.light).applyQuaternion(_q).normalize();
    u.uLight.value.copy(_v);
    this._fx(t, act, p);
  }

  // ---- emotes
  _wave(p, P, a) {
    const e = env(p, 0, 0.12, 0.85, 1), w = p * a.dur * TAU * 1.6;
    P.lean += Math.sin(w) * 0.07 * e;
    P.bend += Math.sin(w - 0.6) * 0.05 * e;
    P.hop += Math.abs(Math.sin(w)) * 0.008 * e;
  }
  _hello(p, P, a) {
    P.squash -= 0.08 * env(p, 0, 0.07, 0.08, 0.14);
    const air = clamp((p - 0.12) / 0.22);
    if (p > 0.12 && p < 0.34) { P.hop += Math.sin(air * Math.PI) * 0.12; P.squash += Math.sin(air * Math.PI) * 0.05; }
    P.squash -= 0.06 * env(p, 0.33, 0.37, 0.38, 0.46);
    const talk = env(p, 0.4, 0.5, 0.85, 0.95);
    P.lean += Math.sin(p * a.dur * 9) * 0.025 * talk;
    P.bend += Math.sin(p * a.dur * 4.5) * 0.03 * talk;
  }
  _salute(p, P) {
    const e = env(p, 0, 0.12, 0.8, 1);
    P.squash += 0.04 * e;
    P.hop += 0.018 * env(p, 0.06, 0.12, 0.12, 0.22);
    P.lean += Math.sin(p * 40) * 0.01 * env(p, 0.1, 0.13, 0.16, 0.24);
  }
  _dance(p, P, a) {
    const e = env(p, 0, 0.06, 0.9, 1), b = p * a.dur * TAU * 1.9;
    P.hop += Math.abs(Math.sin(b / 2)) * 0.045 * e;
    P.lean += Math.sin(b / 2) * 0.09 * e;
    P.bend += Math.sin(b / 2 + 0.8) * 0.07 * e;
    P.squash += (0.02 - Math.abs(Math.cos(b / 2)) * 0.045) * e;
  }
  _spinAngle(p) {
    const k = clamp((p - 0.05) / 0.88);
    return TAU * (k < 0.5 ? 16 * k ** 5 : 1 - Math.pow(-2 * k + 2, 5) / 2);
  }
  _spin(p, P) {
    P.spin += this._spinAngle(p);
    P.hop += Math.sin(clamp(p / 0.93) * Math.PI) * 0.09;
    P.squash += Math.sin(p * Math.PI) * 0.03 - 0.07 * env(p, 0.92, 0.95, 0.95, 1);
  }
  // hero landing: crouch, leap, hang, land hard, settle
  _pose(p, P) {
    P.squash -= 0.1 * env(p, 0, 0.1, 0.12, 0.18);
    if (p > 0.14 && p < 0.47) {
      const k = (p - 0.14) / 0.33;
      P.hop += Math.sin(k * Math.PI) * 0.2;
      P.squash += Math.sin(k * Math.PI) * 0.05;
      P.lean += Math.sin(k * Math.PI) * 0.05;
    }
    const land = clamp((p - 0.47) / 0.4);
    if (p >= 0.47) {
      P.squash -= 0.16 * Math.exp(-land * 7) * Math.cos(land * 9);
      P.flash = 0.22 * Math.exp(-land * 18);
      P.bend += 0.04 * Math.exp(-land * 4) * Math.sin(land * 10);
    }
    P.lean -= 0.03 * env(p, 0.55, 0.65, 0.9, 1);
  }

  _fx(t, act, p) {
    // spin afterimages
    const spinning = act && act.name === 'spin' && p > 0.08 && p < 0.92;
    this.ghosts.forEach((g, i) => {
      g.visible = !!spinning;
      if (!spinning) return;
      const lag = (i + 1) * 0.045;
      const ang = this._spinAngle(Math.max(0, p - lag));
      g.rotation.set(this.lookPitch, this.lookYaw + ang, 0);
      const speed = Math.abs(this._spinAngle(p) - ang) / (TAU * 0.25);
      g.material.uniforms.uGhost.value = clamp(speed, 0, 1) * (i ? 0.16 : 0.28);
    });
    // floor ring: the most recent pulse expands and fades
    let last = -1;
    if (this.ringOn && act && act.def.pulses) for (const q of act.def.pulses) if (p >= q) last = act.start + q * act.dur;
    const age = last >= 0 ? t - last : 9;
    const on = age < 0.9;
    this.ring.visible = on;
    if (on) {
      const s = this.aspect * 0.75 * (0.7 + eoutBack(age / 0.6) * 0.9);
      this.ring.scale.set(s, s, 1);
      this.ring.material.opacity = Math.max(0, 1 - age / 0.9) * (act.name === 'pose' ? 1 : 0.65);
    }
  }

  // pick test against the visible pixels (undeformed plane)
  hit(ray) {
    const h = ray.intersectObject(this.mesh, false)[0];
    if (!h || !h.uv) return false;
    const al = this.tex.userData.alpha;
    if (!al) return true;
    const { aw, ah } = this.tex.userData;
    const x = Math.min(aw - 1, Math.floor(h.uv.x * aw)), y = Math.min(ah - 1, Math.floor((1 - h.uv.y) * ah));
    return al[y * aw + x] > 60;
  }
}
