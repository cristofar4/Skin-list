// Cutout characters: each skin picture is a plane with a deform shader, so it
// can breathe, wave, hop, dance, spin, get bonked and throw a real 3D slipper
// at a friend. Shared by the site hero and the trailer.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const rise = (p, a, b) => smooth((p - a) / (b - a));
const env = (p, a, b, c, d) => rise(p, a, b) * (1 - rise(p, c, d));

export const EMOTES = {
  wave: { dur: 2.4, say: 'Hey there!', sayAt: 0.08 },
  hello: { dur: 2.4, sayAt: 0.1 },
  salute: { dur: 2.2, say: 'Reporting in!', sayAt: 0.12 },
  dance: { dur: 3.6, say: '♪ ♫ ♪', sayAt: 0.05 },
  spin: { dur: 1.4 },
  slipper: { dur: 3.4, grab: 0.14, release: 0.34, hit: 0.56, say: 'Heads up!', sayAt: 0.28 },
  bonk: { dur: 2.4, say: 'Ow!', sayAt: 0.06 }
};

// ---------------------------------------------------------------- props
export function makeSlipper(colors = {}) {
  const g = new THREE.Group();
  const soleM = new THREE.MeshStandardMaterial({ color: colors.sole || '#ff6f61', roughness: 0.55 });
  const topM = new THREE.MeshStandardMaterial({ color: colors.top || '#f3f6f6', roughness: 0.7 });
  const strapM = new THREE.MeshStandardMaterial({ color: colors.strap || '#45d6d9', roughness: 0.4, emissive: colors.strap || '#45d6d9', emissiveIntensity: 0.25 });
  const sole = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.09, 1, 3, 0.04), soleM);
  const top = new THREE.Mesh(new RoundedBoxGeometry(0.37, 0.04, 0.95, 3, 0.018), topM);
  top.position.y = 0.06;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.065, 10, 28, Math.PI), strapM);
  strap.position.set(0, 0.07, 0.18);
  strap.scale.set(1, 0.8, 1.4);
  g.add(sole, top, strap);
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

function starGeo(r = 0.5) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: r * 0.35, bevelEnabled: true, bevelSize: r * 0.08, bevelThickness: r * 0.08, bevelSegments: 2 });
  g.center();
  return g;
}

// ---------------------------------------------------------------- shader
const VS = /* glsl */`
uniform float uBend, uSquash, uLean, uHop;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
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
uniform sampler2D map;
uniform vec2 uTexel;
uniform vec3 uRimC, uTint;
uniform float uRim, uFlash, uFade, uBustFade, uSil, uSheen, uSheenPos;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(map, vUv);
  float a = c.a;
  vec2 d = uTexel * 3.0;
  float m = min(min(texture2D(map, vUv + vec2(d.x, 0.0)).a, texture2D(map, vUv - vec2(d.x, 0.0)).a),
                min(texture2D(map, vUv + vec2(0.0, d.y)).a, texture2D(map, vUv - vec2(0.0, d.y)).a));
  float edge = clamp(a - m, 0.0, 1.0);
  vec3 col = c.rgb * uTint;
  col = mix(col, vec3(0.012, 0.018, 0.02), uSil);
  col += uRimC * edge * uRim * (0.55 + 0.45 * vUv.y);
  // a diagonal glass sheen that can sweep across the figure
  float band = exp(-pow((vUv.x * 0.6 + vUv.y - uSheenPos) * 9.0, 2.0));
  col += vec3(0.75, 1.0, 1.0) * band * uSheen * a;
  col = mix(col, vec3(1.0), uFlash);
  a *= uFade;
  if (uBustFade > 0.0) a *= smoothstep(0.0, uBustFade, vUv.y);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

// load a cutout texture and keep a small alpha map for precise picking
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
      res(tex);
    }, undefined, rej);
  });
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Cutout {
  constructor(skin, tex, opts = {}) {
    this.skin = skin;
    this.tex = tex;
    this.aspect = tex.image.width / tex.image.height;
    this.root = new THREE.Group();
    this.root.name = skin.id;
    this.body = new THREE.Group();
    this.root.add(this.body);
    const geo = new THREE.PlaneGeometry(this.aspect, 1, 8, 32);
    geo.translate(0, 0.5, 0);
    this.u = {
      map: { value: tex }, uTexel: { value: new THREE.Vector2(1 / tex.image.width, 1 / tex.image.height) },
      uBend: { value: 0 }, uSquash: { value: 1 }, uLean: { value: 0 }, uHop: { value: 0 },
      uRimC: { value: new THREE.Color(opts.rim || skin.accent || '#45d6d9') }, uRim: { value: opts.rimAmt ?? 0.9 },
      uTint: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uFade: { value: 1 },
      uBustFade: { value: skin.bust ? (opts.bustFade ?? 0.12) : 0 }, uSil: { value: 0 }, uSheen: { value: 0 }, uSheenPos: { value: -1 }
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 2;
    this.body.add(this.mesh);
    this.actions = [];
    this.onEvent = null;
    this._fired = new Set();
    this.lookYaw = 0; this.lookPitch = 0;
    this.seed = (skin.id.charCodeAt(0) * 13 + skin.id.length * 7) % 10;
    this.P = { bend: 0, squash: 1, lean: 0, hop: 0, flash: 0, spin: 0 };
    this.handSlipper = makeSlipper();
    this.handSlipper.visible = false;
    this.projectile = makeSlipper();
    this.projectile.visible = false;
    this.stars = new THREE.Group();
    const sm = new THREE.MeshStandardMaterial({ color: '#ffd76a', emissive: '#ffb627', emissiveIntensity: 1.4, roughness: 0.4 });
    const sg = starGeo(0.5);
    for (let i = 0; i < 4; i++) this.stars.add(new THREE.Mesh(sg, sm));
    this.stars.visible = false;
    this.slipScale = opts.slipScale ?? (skin.bust ? 0.1 : 0.12);
  }

  attachFx(scene) { scene.add(this.projectile, this.handSlipper, this.stars); }

  play(name, start, opts = {}) {
    const d = EMOTES[name];
    if (!d) return null;
    const act = { name, start, dur: d.dur / (opts.speed || 1), def: d, target: opts.target || null, from: opts.from || 0, id: Math.random() };
    this.actions.push(act);
    if (this.actions.length > 12) this.actions.shift();
    if (name === 'slipper' && act.target) {
      act.target.play('bonk', start + act.dur * d.hit, { from: this._dirTo(act.target) });
    }
    return act;
  }
  busy(t) { return !!this.current(t); }
  current(t) {
    for (let i = this.actions.length - 1; i >= 0; i--) { const a = this.actions[i]; if (t >= a.start && t < a.start + a.dur) return a; }
    return null;
  }
  setLook(yaw, pitch) { this.lookYaw = yaw; this.lookPitch = pitch; }
  _dirTo(other) {
    this.root.getWorldPosition(_a); other.root.getWorldPosition(_b);
    return _b.x >= _a.x ? 1 : -1;
  }

  // same maths as the vertex shader, for points that must follow the figure
  deform(x, y, out = new THREE.Vector3()) {
    const P = this.P;
    const yn = clamp(y);
    x += P.bend * yn * yn;
    y *= P.squash;
    x *= 1 + (1 - P.squash) * 0.7;
    const c = Math.cos(P.lean), s = Math.sin(P.lean);
    out.set(c * x - s * y, s * x + c * y + P.hop, 0.02);
    return out;
  }
  // face position in world space (dy: extra height in figure units)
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
    }
    const u = this.u;
    u.uBend.value = P.bend; u.uSquash.value = P.squash; u.uLean.value = P.lean; u.uHop.value = P.hop; u.uFlash.value = P.flash;
    this.body.rotation.set(this.lookPitch, this.lookYaw + P.spin, 0);
    this.root.updateMatrixWorld(true);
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
  _spin(p, P) {
    const k = clamp((p - 0.05) / 0.9);
    P.spin += TAU * (k < 0.5 ? 16 * k ** 5 : 1 - Math.pow(-2 * k + 2, 5) / 2);
    P.hop += Math.sin(p * Math.PI) * 0.08;
    P.squash += Math.sin(p * Math.PI) * 0.03;
  }
  _slipper(p, P, a) {
    const dir = a.target ? this._dirTo(a.target) : 1;
    a.dir = dir;
    P.squash -= 0.1 * env(p, 0, 0.08, 0.13, 0.2);
    P.bend -= dir * 0.03 * env(p, 0, 0.08, 0.13, 0.2);
    // wind up: lean away from the target
    P.lean += dir * 0.14 * env(p, 0.14, 0.26, 0.29, 0.35);
    P.bend -= dir * 0.07 * env(p, 0.14, 0.26, 0.29, 0.35);
    // throw: snap towards it
    P.lean -= dir * 0.17 * env(p, 0.29, 0.35, 0.42, 0.56);
    P.bend += dir * 0.1 * env(p, 0.29, 0.35, 0.42, 0.56);
    // gloat
    const g = env(p, 0.6, 0.66, 0.9, 1);
    P.hop += Math.abs(Math.sin((p - 0.6) * a.dur * TAU * 2.2)) * 0.022 * g;
    P.squash += 0.03 * g;
  }
  _bonk(p, P, a) {
    const from = a.from || 1;
    P.flash = 0.85 * env(p, 0, 0.005, 0.03, 0.08);
    P.squash -= 0.15 * env(p, 0, 0.025, 0.06, 0.22);
    P.lean += from * -0.16 * Math.exp(-p * 5) * Math.cos(p * a.dur * TAU * 2.3);
    P.bend += from * -0.05 * Math.exp(-p * 4) * Math.sin(p * a.dur * TAU * 2.3);
  }

  // ---- slipper, stars
  _hand(dir, p, out) {
    // where the hand would be: beside the shoulder, pulled back on the wind up
    const s = this.skin, wind = env(p, 0.14, 0.26, 0.29, 0.35);
    const x = (s.hx - 0.5) * this.aspect + dir * 0.14 - dir * 0.3 * wind, y = s.hy - 0.3 + 0.16 * wind;
    this.deform(x, y, out);
    out.z = 0.08;
    return this.body.localToWorld(out);
  }
  _fx(t, act, p) {
    const sc = this.scaleWorld();
    const d = act && act.def;
    // stars circle the head while bonked
    const bonk = act && act.name === 'bonk' && p > 0.04 && p < 0.86;
    this.stars.visible = !!bonk;
    if (bonk) {
      const k = rise(p, 0.04, 0.1) * (1 - rise(p, 0.78, 0.86));
      this.headWorld(_v, 0.1);
      this.stars.position.copy(_v);
      this.stars.children.forEach((s, i) => {
        const ang = t * 5 + (i / 4) * TAU;
        s.position.set(Math.cos(ang) * 0.17 * sc, Math.sin(ang * 2) * 0.015 * sc, Math.sin(ang) * 0.17 * sc);
        s.rotation.set(0, -ang, t * 3);
        s.scale.setScalar(0.065 * sc * k);
      });
    }
    let inHand = false, flying = false;
    if (act && act.name === 'slipper') {
      inHand = p >= d.grab && p < d.release;
      flying = p >= d.release && p < 0.95;
      const ev = act.id + ':';
      if (p >= d.release && !this._fired.has(ev + 'throw')) { this._fired.add(ev + 'throw'); this.onEvent && this.onEvent('throw', act); }
      if (p >= d.hit && !this._fired.has(ev + 'hit')) { this._fired.add(ev + 'hit'); this.onEvent && this.onEvent('hit', act); }
    }
    this.handSlipper.visible = inHand;
    this.projectile.visible = flying;
    if (inHand) {
      const dir = act.dir || 1;
      this._hand(dir, p, this.handSlipper.position);
      const grow = rise(p, d.grab, d.grab + 0.05);
      this.handSlipper.scale.setScalar(this.slipScale * sc * grow);
      this.handSlipper.rotation.set(-1.1 + dir * 0.3, dir * 0.4, dir * (0.6 + 1.2 * env(p, 0.14, 0.26, 0.3, 0.34)));
    }
    if (flying) this._fly(act, p, sc);
  }
  _fly(act, p, sc) {
    const d = act.def, dir = act.dir || 1, pr = this.projectile;
    const start = this._hand(dir, d.release, _a.set(0, 0, 0));
    let end;
    if (act.target) end = act.target.headWorld(_b, 0.04);
    else end = _b.copy(start).add(_v.set(dir * 2 * sc, 0, 0));
    if (p < d.hit) {
      const k = (p - d.release) / (d.hit - d.release);
      pr.position.lerpVectors(start, end, k);
      pr.position.y += Math.sin(k * Math.PI) * 0.12 * sc;
      pr.position.z += Math.sin(k * Math.PI) * 0.1 * sc;
      pr.rotation.set(k * TAU * 2.4, k * 1.4, dir * k * TAU * 0.6);
      pr.scale.setScalar(this.slipScale * sc);
    } else {
      // bounce off the head, tumble and drop to the floor
      const k = clamp((p - d.hit) / (0.95 - d.hit)), tt = k * 1.15;
      const floor = (act.target ? act.target.root : this.root).getWorldPosition(_v).y;
      let y = end.y + (0.9 * tt - 2.6 * tt * tt) * sc;
      const x = end.x + dir * 0.35 * tt * sc, z = end.z + 0.2 * tt * sc;
      let rx = TAU * 2.4 + tt * 10;
      if (y < floor + 0.02 * sc) { y = floor + 0.02 * sc + Math.abs(Math.sin((tt - 0.8) * 10)) * 0.04 * sc * (1 - k); rx = TAU * 3; }
      pr.position.set(x, y, z);
      pr.rotation.set(rx, 0.8, 0);
      pr.scale.setScalar(this.slipScale * sc * Math.max(0.001, 1 - rise(k, 0.82, 1)));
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
