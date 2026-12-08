// Skins List trailer: a guided tour of the live website.
// The site itself is recorded frame by frame (film/tools/record-site.cjs);
// here those recordings play on glass devices floating in a dark studio.
// Every frame is a pure function of time: renderAt(t) stages the shot,
// moves the camera, loads the matching website frames, grades the image and
// draws the titles, so frames can be rendered in any order by many workers.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const Q = new URLSearchParams(location.search);
const CLEAN = Q.has('clean'); // no titles or callouts, for stills
const W = +Q.get('w') || 1920, H = +Q.get('h') || 1080;
const DUR = 66, FPS = 30;
const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const rise = (x, a, b) => smooth((x - a) / (b - a));
const env = (x, a, b, c, d) => rise(x, a, b) * (1 - rise(x, c, d));
const eio = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const eout = (x) => 1 - Math.pow(1 - clamp(x), 3);
const ein = (x) => Math.pow(clamp(x), 3);
const expo = (x) => { x = clamp(x); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); };
const lerpV = (a, b, t) => new THREE.Vector3().lerpVectors(a, b, t);
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; }
function fbm(x, seed) { return noise(x + seed * 17.3) * 0.6 + noise(x * 2.1 + seed * 5.1) * 0.28 + noise(x * 4.3 + seed * 9.7) * 0.12; }

// ------------------------------------------------------------------ renderer + studio
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#05090a', 0.035);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const camera = new THREE.PerspectiveCamera(32, W / H, 0.05, 200);
let focusDist = 4;

const skyU = { uTop: { value: new THREE.Color('#020405') }, uMid: { value: new THREE.Color('#081214') }, uGlow: { value: new THREE.Color('#0c3a3c') }, uAmt: { value: 1 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uTop, uMid, uGlow; uniform float uAmt; varying vec3 vP;
    void main(){ float y = vP.y; vec3 c = mix(uMid, uTop, smoothstep(-0.02, 0.55, y)); c = mix(c, uMid * 0.5, smoothstep(0.0, -0.5, y));
    float g = exp(-pow(y * 4.5, 2.0)) * (0.55 + 0.45 * smoothstep(-1.0, 1.0, -vP.z)); c += uGlow * g * uAmt; gl_FragColor = vec4(c, 1.0); }`
}));
scene.add(sky);
const mirror = new Reflector(new THREE.PlaneGeometry(90, 90), { textureWidth: W * 0.5, textureHeight: H * 0.5, color: 0x7d8a8f, clipBias: 0.003 });
mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.002;
scene.add(mirror);
const floorMat = new THREE.MeshStandardMaterial({ color: '#0a0f11', roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.82 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
floor.rotation.x = -Math.PI / 2; floor.renderOrder = 1;
scene.add(floor);
const hemi = new THREE.HemisphereLight('#cfe9ea', '#11161a', 0.6); scene.add(hemi);
const key = new THREE.DirectionalLight('#fff3e6', 2.0); key.position.set(3, 6, 5); scene.add(key);
const rimA = new THREE.DirectionalLight('#5ff0f0', 2.6); rimA.position.set(-5, 3, -4); scene.add(rimA);
const rimB = new THREE.DirectionalLight('#9fd8ff', 1.4); rimB.position.set(5, 2.5, -4); scene.add(rimB);
const sweep = new THREE.PointLight('#bff8ff', 0, 8, 1.6); scene.add(sweep);

function radialTex(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, size, size); return new THREE.CanvasTexture(c);
}
const glowTex = radialTex([[0, 'rgba(110,240,236,0.55)'], [0.35, 'rgba(60,190,200,0.18)'], [1, 'rgba(0,0,0,0)']]);
const shadowTex = radialTex([[0, 'rgba(0,0,0,0.8)'], [0.55, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);

// floating motes
const dust = (() => {
  const n = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = (hash(i * 3.1) - 0.5) * 16; p[i * 3 + 1] = hash(i * 7.7) * 6; p[i * 3 + 2] = (hash(i * 5.3) - 0.5) * 14; r[i] = hash(i * 11.9); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uT: { value: 0 }, uI: { value: 1 } },
    vertexShader: `attribute float aR; uniform float uT; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y + uT * (0.03 + aR * 0.05), 6.0); p.x += sin(uT * 0.3 + aR * 40.0) * 0.25; p.z += cos(uT * 0.23 + aR * 30.0) * 0.25;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = (0.25 + 0.75 * fract(aR * 7.0)) * smoothstep(30.0, 2.0, -mv.z);
      gl_PointSize = 14.0 * (0.4 + aR) / max(0.25, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform float uI; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.85, 1.0, 0.98) * a * vA * uI * 0.55, 1.0); }'
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 7; return pts;
})();
scene.add(dust);

// logo coin
function coinFace() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
  const g1 = x.createLinearGradient(0, 0, 1024, 1024); g1.addColorStop(0, '#e9fbfb'); g1.addColorStop(0.45, '#7fe3e5'); g1.addColorStop(1, '#1f8f96');
  x.fillStyle = g1; x.beginPath(); x.arc(512, 512, 506, 0, TAU); x.fill();
  const g2 = x.createLinearGradient(0, 136, 0, 888); g2.addColorStop(0, '#2fb8bf'); g2.addColorStop(1, '#145f66');
  x.fillStyle = g2; x.beginPath(); x.arc(512, 512, 376, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(191,243,243,0.55)'; x.lineWidth = 18; x.stroke();
  x.save(); x.scale(16, 16); x.strokeStyle = '#ffffff'; x.lineWidth = 5.2; x.lineCap = 'round';
  x.stroke(new Path2D('M40.5 22.5c-3.5-3.2-14.2-3.6-14.8 3.1-.6 7.6 15.6 5.4 14.8 13.2-.7 6.9-12.8 6.7-16.6 2.7')); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const coin = (() => {
  const g = new THREE.Group();
  const face = coinFace();
  const faceM = new THREE.MeshPhysicalMaterial({ map: face, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.05 });
  const edgeM = new THREE.MeshPhysicalMaterial({ color: '#46cfd3', metalness: 1, roughness: 0.22, clearcoat: 1 });
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, 128, 1, true), edgeM); edge.rotation.x = Math.PI / 2; g.add(edge);
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(1, 128), faceM); f.position.z = s * 0.08; if (s < 0) f.rotation.y = Math.PI; g.add(f);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.995, 0.03, 16, 128), edgeM); rim.position.z = s * 0.08; g.add(rim);
  }
  return g;
})();
scene.add(coin);

// ------------------------------------------------------------------ devices
function rrShape(w, h, r, S = THREE.Shape) {
  const s = new S(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const SCREEN = {
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
uniform sampler2D map; uniform vec2 uSize; uniform vec4 uR; uniform float uOn, uGlare, uGlareI, uDim;
varying vec2 vUv;
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 p = (vUv - 0.5) * uSize;
  float r = p.x < 0.0 ? (p.y > 0.0 ? uR.x : uR.w) : (p.y > 0.0 ? uR.y : uR.z);
  float d = sdRound(p, uSize * 0.5, r);
  float aa = fwidth(d);
  float a = 1.0 - smoothstep(-aa, aa, d);
  vec3 c = texture2D(map, vUv).rgb;
  // power on: the picture opens from a bright line in the middle
  float open = clamp(uOn, 0.0, 1.0);
  float band = abs(vUv.y - 0.5);
  float vis = smoothstep(open * 0.5 + 0.002, open * 0.5 - 0.004, band);
  float edge = exp(-abs(band - open * 0.5) * 90.0) * (1.0 - smoothstep(0.75, 1.0, open)) * step(0.001, open);
  c = c * vis * smoothstep(0.0, 0.35, open) + vec3(0.55, 1.0, 0.98) * edge * 1.6;
  // a soft glass reflection that drifts with the camera
  float g = exp(-pow((vUv.x * 0.75 + (1.0 - vUv.y) * 0.45 - uGlare) * 3.2, 2.0));
  c += vec3(0.75, 0.95, 1.0) * g * uGlareI * 0.07;
  gl_FragColor = vec4(c * uDim, a);
}`
};
function screenMat(w, h, radii) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, vertexShader: SCREEN.vertexShader, fragmentShader: SCREEN.fragmentShader,
    uniforms: { map: { value: null }, uSize: { value: new THREE.Vector2(w, h) }, uR: { value: new THREE.Vector4(...radii) }, uOn: { value: 1 }, uGlare: { value: 0.5 }, uGlareI: { value: 1 }, uDim: { value: 1 } }
  });
}
// glowing outline that can trace itself around the device
function edgeLine(w, h, r, t) {
  const s = rrShape(w + t, h + t, r + t / 2); s.holes.push(rrShape(w, h, r, THREE.Path));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTrace: { value: 1 }, uI: { value: 0.35 }, uC: { value: new THREE.Color('#45d6d9') } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTrace, uI; uniform vec3 uC; varying vec2 vP;
      void main(){ float a = fract(atan(vP.x, vP.y) / 6.2831853 + 1.0); float on = step(a, uTrace);
      float head = exp(-max(0.0, uTrace - a) * 26.0) * (1.0 - step(0.999, uTrace));
      gl_FragColor = vec4(uC * on * (uI + head * 3.0), 1.0); }`
  });
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(s, 12), m); mesh.renderOrder = 4; return mesh;
}
const bodyMat = new THREE.MeshPhysicalMaterial({ color: '#12181b', roughness: 0.28, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.1 });
function screenCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return { c, g: c.getContext('2d'), t }; }

function makeBrowser(w) {
  const h = w / 1.6, bar = w * 0.05;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(w + 0.07, h + bar + 0.07, 0.05, 6, 0.05), bodyMat);
  body.position.set(0, bar / 2, -0.027); g.add(body);
  // title bar
  const c = document.createElement('canvas'); c.width = 2048; c.height = Math.round(2048 * bar / w); const x = c.getContext('2d');
  x.fillStyle = '#151b1e'; x.fillRect(0, 0, c.width, c.height);
  [['#ff6f61', 54], ['#ffd27a', 100], ['#45d6d9', 146]].forEach(([col, cx]) => { x.fillStyle = col; x.globalAlpha = 0.9; x.beginPath(); x.arc(cx, c.height / 2, 14, 0, TAU); x.fill(); });
  x.globalAlpha = 1; x.fillStyle = '#20282b'; const uw = 640, ux = (c.width - uw) / 2; x.beginPath(); x.roundRect(ux, c.height / 2 - 27, uw, 54, 27); x.fill();
  x.fillStyle = '#45d6d9'; x.beginPath(); x.arc(ux + 34, c.height / 2, 7, 0, TAU); x.fill();
  x.fillStyle = '#a9bcbf'; x.font = '500 28px Inter'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('skinslist.app', c.width / 2, c.height / 2 + 1);
  const barT = new THREE.CanvasTexture(c); barT.colorSpace = THREE.SRGBColorSpace; barT.anisotropy = 8;
  const barM = new THREE.Mesh(new THREE.PlaneGeometry(w, bar), new THREE.MeshBasicMaterial({ map: barT })); barM.position.set(0, h / 2 + bar / 2, 0.0005); g.add(barM);
  const sc = screenCanvas(2000, 1250);
  const mat = screenMat(w, h, [0, 0, 0.035, 0.035]); mat.uniforms.map.value = sc.t;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); scr.position.z = 0.001; scr.renderOrder = 3; g.add(scr);
  const edge = edgeLine(w + 0.07, h + bar + 0.07, 0.05, 0.012); edge.position.set(0, bar / 2, 0.002); g.add(edge);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.4, h * 2.6), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
  glow.position.z = -0.6; glow.renderOrder = 0; g.add(glow);
  g.userData = { w, h, bar, mat, sc, edge, glow, want: null, kind: 'browser' };
  g.visible = false; scene.add(g);
  return g;
}
function makePhone(hgt) {
  const w = hgt * 390 / 844, g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(w + 0.07, hgt + 0.07, 0.07, 6, 0.1), bodyMat);
  body.position.z = -0.036; g.add(body);
  const sc = screenCanvas(780, 1688);
  const mat = screenMat(w, hgt, [0.085, 0.085, 0.085, 0.085]); mat.uniforms.map.value = sc.t;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), mat); scr.position.z = 0.001; scr.renderOrder = 3; g.add(scr);
  const isl = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(w * 0.3, 0.05, 0.025), 8), new THREE.MeshBasicMaterial({ color: '#000000' }));
  isl.position.set(0, hgt / 2 - 0.05, 0.003); isl.renderOrder = 5; g.add(isl);
  const edge = edgeLine(w + 0.07, hgt + 0.07, 0.1, 0.01); edge.position.z = 0.002; g.add(edge);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w * 3, hgt * 2.2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 }));
  glow.position.z = -0.5; g.add(glow);
  g.userData = { w, h: hgt, bar: 0, mat, sc, edge, glow, want: null, kind: 'phone' };
  g.visible = false; scene.add(g);
  return g;
}
// a page section as a glass sheet
function makeSlab(tex, w, px) {
  const h = w * px[1] / px[0], g = new THREE.Group();
  const back = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(w + 0.04, h + 0.04, 0.05), 8), new THREE.MeshPhysicalMaterial({ color: '#141b1e', roughness: 0.35, metalness: 0.3, clearcoat: 0.8, side: THREE.DoubleSide }));
  back.position.z = -0.01; g.add(back);
  const mat = screenMat(w, h, [0.035, 0.035, 0.035, 0.035]); mat.uniforms.map.value = tex; mat.uniforms.uGlareI.value = 0.6;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); scr.renderOrder = 3; g.add(scr);
  const edge = edgeLine(w + 0.04, h + 0.04, 0.05, 0.01); edge.position.z = 0.002; edge.material.uniforms.uI.value = 0.25; g.add(edge);
  g.userData = { w, h, mat, edge };
  g.visible = false; scene.add(g);
  return g;
}
// big words floating in the room
const words = {};
function word(text, opts = {}) {
  if (words[text]) return words[text];
  const c = document.createElement('canvas'), x = c.getContext('2d'), fs = 300;
  x.font = `700 ${fs}px Lexend`; const tw = Math.ceil(x.measureText(text).width) + 80;
  c.width = tw; c.height = fs * 1.3;
  x.font = `700 ${fs}px Lexend`; x.textBaseline = 'middle'; x.textAlign = 'center'; x.letterSpacing = '6px';
  x.lineWidth = 5; x.strokeStyle = 'rgba(127,240,239,0.95)'; x.strokeText(text, tw / 2, c.height / 2);
  x.fillStyle = 'rgba(69,214,217,0.10)'; x.fillText(text, tw / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const hgt = opts.h || 1, m = new THREE.Mesh(new THREE.PlaneGeometry(hgt * c.width / c.height, hgt), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1, fog: false }));
  m.renderOrder = 1; m.visible = false; scene.add(m);
  words[text] = m;
  return m;
}

// ------------------------------------------------------------------ overlays (2D)
const ovA = document.createElement('canvas'); ovA.width = W; ovA.height = H; const gA = ovA.getContext('2d');
const ovB = document.createElement('canvas'); ovB.width = W; ovB.height = H; const gB = ovB.getContext('2d');
const texA = new THREE.CanvasTexture(ovA); texA.premultiplyAlpha = true; texA.minFilter = THREE.LinearFilter; texA.generateMipmaps = false;
const texB = new THREE.CanvasTexture(ovB); texB.premultiplyAlpha = true; texB.minFilter = THREE.LinearFilter; texB.generateMipmaps = false;
const S = H / 1080;

// ------------------------------------------------------------------ post
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.5, 0.5, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, tOv: { value: texA }, tAdd: { value: texB }, uRes: { value: new THREE.Vector2(W, H) }, uTime: { value: 0 },
    uBlur: { value: new THREE.Vector2() }, uRadial: { value: 0 }, uDof: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) },
    uLetter: { value: 0 }, uFade: { value: 0 }, uWhite: { value: 0 }, uCA: { value: 0.0018 }, uVig: { value: 0.5 }, uGrain: { value: 0.024 },
    uZoom: { value: 1 }, uSat: { value: 1 }, uExpo: { value: 1 }, uContrast: { value: 1.04 }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, tOv, tAdd; uniform vec2 uRes, uBlur, uFocus; uniform float uTime, uRadial, uDof, uLetter, uFade, uWhite, uCA, uVig, uGrain, uZoom, uSat, uExpo, uContrast;
varying vec2 vUv;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 tap(vec2 uv, float ca){ vec2 dc = uv - 0.5; return vec3(texture2D(tDiffuse, uv + dc * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dc * ca).b); }
void main(){
  vec2 uv = (vUv - 0.5) / uZoom + 0.5;
  vec2 dc = uv - 0.5;
  float ca = uCA * (0.4 + dot(dc, dc) * 3.0);
  vec3 col;
  // motion blur: camera direction + push, and a soft depth of field away from the focus point
  float fd = length((uv - uFocus) * vec2(uRes.x / uRes.y, 1.0));
  float dofR = uDof * smoothstep(0.18, 0.75, fd);
  if (length(uBlur) + abs(uRadial) + dofR > 0.0004) {
    vec3 acc = vec3(0.0); float jit = h21(vUv * uRes + uTime) - 0.5;
    for (int i = 0; i < 14; i++) {
      float f = (float(i) + 0.5 + jit * 0.8) / 14.0 - 0.5;
      float ang = float(i) * 2.39996;
      vec2 o = uBlur * f + (uv - 0.5) * uRadial * f + vec2(cos(ang), sin(ang)) * dofR * sqrt(float(i) / 14.0) * vec2(uRes.y / uRes.x, 1.0);
      acc += texture2D(tDiffuse, uv + o).rgb;
    }
    col = acc / 14.0;
  } else col = tap(uv, ca);
  col *= uExpo;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += vec3(-0.004, 0.016, 0.026) * (1.0 - smoothstep(0.0, 0.45, l));
  col += vec3(0.03, 0.012, -0.016) * smoothstep(0.6, 1.0, l);
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uContrast + 0.5;
  vec4 o = texture2D(tOv, vUv); col = col * (1.0 - o.a) + o.rgb;
  col += texture2D(tAdd, vUv).rgb;
  vec2 vq = vUv - 0.5; col *= mix(1.0, smoothstep(0.92, 0.25, length(vq * vec2(1.0, 0.85))), uVig);
  float gr = h21(vUv * uRes + fract(uTime * 7.13) * vec2(91.7, 37.3)) - 0.5;
  col += gr * uGrain * (0.45 + 0.55 * (1.0 - l));
  col = mix(col, vec3(1.0), uWhite);
  col *= 1.0 - uFade;
  float bar = uLetter * (1.0 - (16.0 / 9.0) / 2.39) * 0.5;
  if (vUv.y < bar || vUv.y > 1.0 - bar) col = vec3(0.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`
};
const finalPass = new ShaderPass(FINAL);
composer.addPass(finalPass);
const FU = finalPass.uniforms;
FU.tOv.value = texA; FU.tAdd.value = texB; // ShaderPass clones textures; keep the live ones

// ------------------------------------------------------------------ website recordings
const META = {};
const D = {}; // devices and slabs
const imgCache = new Map();
function loadImg(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res, rej) => { const i = new Image(); i.onload = () => i.decode().then(() => res(i), () => res(i)); i.onerror = rej; i.src = src; });
  imgCache.set(src, p);
  if (imgCache.size > 40) imgCache.delete(imgCache.keys().next().value);
  return p;
}
const frameSrc = (clip, i) => `assets/rec/${clip}/f_${String(i).padStart(5, '0')}.jpg`;
// draw a clip at clip time ct into a device screen; fast motion blends frames like a 180 degree shutter
async function drawClip(dev, want) {
  const m = META[want.clip]; if (!m) return;
  const exp = (0.5 / FPS) * Math.max(1, want.speed || 1);
  const n = clamp(Math.round(exp * m.fps) + 1, 1, 5);
  const idx = [];
  for (let k = 0; k < n; k++) {
    const ts = n === 1 ? want.ct : want.ct + (k / (n - 1) - 0.5) * exp;
    idx.push(clamp(Math.round(ts * m.fps), 0, m.frames - 1));
  }
  const imgs = await Promise.all(idx.map((i) => loadImg(frameSrc(want.clip, i))));
  const { c, g, t } = dev.userData.sc;
  g.globalCompositeOperation = 'copy'; g.globalAlpha = 1; g.drawImage(imgs[0], 0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  for (let k = 1; k < imgs.length; k++) { g.globalAlpha = 1 / (k + 1); g.drawImage(imgs[k], 0, 0, c.width, c.height); }
  g.globalAlpha = 1;
  t.needsUpdate = true;
}

async function boot() {
  await Promise.all(['300', '400', '500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Lexend`)));
  await document.fonts.load('500 30px Inter');
  for (const n of ['hero', 'grid', 'detail', 'trending', 'profile', 'checkout', 'mobile']) {
    META[n] = await (await fetch(`assets/rec/${n}/meta.json`)).json();
  }
  D.browser = makeBrowser(3.2);
  D.browser2 = makeBrowser(3.2);
  D.phone = makePhone(1.7);
  const layout = await (await fetch('assets/rec/sections/layout.json')).json();
  const loader = new THREE.TextureLoader();
  D.slabs = await Promise.all(layout.map(async (L) => {
    const tex = await loader.loadAsync(`assets/rec/sections/${L.id}.jpg`); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const s = makeSlab(tex, 3.2, [1600, L.h]); s.userData.L = L; return s;
  }));
  ['WAVE', 'DANCE', 'SPIN', 'POSE', 'BROWSE', 'SEARCH', 'FILTER', 'TRENDING', 'CHECKOUT', 'SKINS', 'EMOTES', 'TRENDS', 'PROFILE'].forEach((w) => word(w));
  renderer.compile(scene, camera);
}

// ------------------------------------------------------------------ per frame helpers
let post;
const ov = []; // queued draw calls: fn(gA, gB)
function resetAll() {
  for (const k of ['browser', 'browser2', 'phone']) {
    const d = D[k]; d.visible = false; d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.setScalar(1);
    const u = d.userData; u.want = null; u.mat.uniforms.uOn.value = 1; u.mat.uniforms.uDim.value = 1; u.edge.material.uniforms.uTrace.value = 1; u.edge.material.uniforms.uI.value = 0.35; u.glow.material.opacity = 0.5;
  }
  D.slabs.forEach((s) => { s.visible = false; s.position.set(0, 0, 0); s.rotation.set(0, 0, 0); });
  for (const k in words) words[k].visible = false;
  coin.visible = false;
  sweep.intensity = 0;
  hemi.intensity = 0.6; key.intensity = 2.0; rimA.intensity = 2.6; rimB.intensity = 1.4;
  scene.environmentIntensity = 0.45; skyU.uAmt.value = 1; scene.fog.density = 0.035;
  dust.visible = true; dust.material.uniforms.uI.value = 1;
  mirror.visible = true; floor.visible = true;
  post = { blur: [0, 0], radial: 0, whip: [0, 0], dof: 0, focus: [0.5, 0.5], letter: 0, fade: 0, white: 0, ca: 0.0018, vig: 0.5, grain: 0.024, zoom: 1, sat: 1, expo: 1, contrast: 1.04, bloom: 0.42, bloomR: 0.5, bloomT: 0.93, exposure: 1 };
  ov.length = 0;
}
// place a device standing in the room: screen centre at (x, y, z)
function place(dev, x, y, z, yaw = 0, pitch = 0) {
  dev.visible = true; dev.position.set(x, y, z); dev.rotation.set(pitch, yaw, 0, 'YXZ'); dev.updateMatrixWorld(true);
  return dev;
}
function screenPt(dev, u, v, z = 0) { return dev.localToWorld(V((u - 0.5) * dev.userData.w, (0.5 - v) * dev.userData.h, z)); }
// camera looking at a point of a screen: from distance d, turned yaw/pitch away from its normal
function camAt(dev, o, t = 0, shake = 0.35, seed = 1) {
  const tgt = screenPt(dev, o.u, o.v);
  const yaw = o.yaw + fbm(t * 0.5, seed) * 0.012 * shake, pitch = (o.pitch || 0) + fbm(t * 0.6, seed + 3) * 0.008 * shake;
  const n = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(dev.quaternion);
  camera.position.copy(tgt).addScaledVector(n, o.d);
  camera.fov = o.fov || 32; camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0); camera.lookAt(tgt);
  camera.rotateZ((o.roll || 0) + fbm(t * 0.4, seed + 7) * 0.003 * shake);
  camera.updateMatrixWorld();
  focusDist = o.d;
  // glass reflection follows the viewing angle
  dev.userData.mat.uniforms.uGlare.value = 0.62 + Math.sin(yaw) * 0.9 + (o.u - 0.5) * 0.4;
}
function cam(pos, tgt, fov = 32, roll = 0) {
  camera.position.copy(pos); camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.lookAt(tgt); camera.rotateZ(roll); camera.updateMatrixWorld();
  focusDist = pos.distanceTo(tgt);
}
// keyframed camera parameters
function kf(t, keys, ease = eio) {
  if (t <= keys[0][0]) return { ...keys[0][1] };
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, A] = keys[i], [b, B] = keys[i + 1];
    if (t <= b) { const k = (keys[i + 1][2] || ease)((t - a) / (b - a)); const o = {}; for (const p in A) o[p] = lerp(A[p], B[p] ?? A[p], k); return o; }
  }
  return { ...keys[keys.length - 1][1] };
}
function proj(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, z: p.z }; }
function play(dev, clip, ct, speed = 1) { dev.userData.want = { clip, ct, speed }; }
function powerOn(dev, k) { dev.userData.mat.uniforms.uOn.value = k; }
// whip pans at the cuts: yaw offset in the last / first moments of a shot
const whipOut = (lt, dur, amt, len = 0.16) => amt * ein((lt - (dur - len)) / len);
const whipIn = (lt, amt, len = 0.2) => amt * (1 - eout(lt / len));
function showWord(text, dev, x, y, z, a, h = 1.1, yaw = 0) {
  const m = word(text); if (a <= 0.001) return;
  m.visible = true; m.material.opacity = a; m.scale.setScalar(h);
  m.position.copy(dev.localToWorld(V(x, y, z))); m.quaternion.copy(dev.quaternion); m.rotateY(yaw);
}

// ------------------------------------------------------------------ overlay drawing
function txt(g, s, x, y, { size = 40, weight = 500, color = '#fff', align = 'center', track = 0, alpha = 1, font = 'Lexend', base = 'alphabetic', shadow = 0, shadowColor = 'rgba(0,0,0,0.6)' } = {}) {
  g.save(); g.globalAlpha = alpha; g.font = `${weight} ${size * S}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.letterSpacing = `${track * size * S}px`;
  if (shadow) { g.shadowColor = shadowColor; g.shadowBlur = shadow * S; }
  const dx = align === 'center' ? (track * size * S) / 2 : 0;
  g.fillText(s, x + dx, y); g.restore();
}
// section title, bottom left: index, rule, title rising out of a mask, subtitle
function kicker(t, t0, t1, num, title, sub) {
  const a = env(t, t0, t0 + 0.2, t1 - 0.25, t1); if (a <= 0 || CLEAN) return;
  const kin = eout((t - t0) / 0.55), kout = ein((t - (t1 - 0.3)) / 0.3);
  ov.push((g) => {
    const x = 120 * S, y = H * 0.86;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.0)';
    txt(g, num, x, y - 92 * S, { size: 17, weight: 500, color: '#7ff0ef', align: 'left', track: 0.35, alpha: a });
    g.fillStyle = '#45d6d9'; g.globalAlpha = a; g.fillRect(x + 44 * S, y - 98 * S, 70 * S * kin * (1 - kout), 2 * S);
    g.globalAlpha = 1;
    // mask: the title slides up into view
    g.beginPath(); g.rect(x - 10 * S, y - 80 * S, W * 0.7, 98 * S); g.clip();
    txt(g, title, x, y + (1 - kin) * 90 * S + kout * -90 * S, { size: 64, weight: 600, align: 'left', track: 0.02, shadow: 30 });
    g.restore();
    if (sub) txt(g, sub, x, y + 44 * S, { size: 22, weight: 400, color: '#b5c7c9', align: 'left', alpha: a * rise(t, t0 + 0.2, t0 + 0.6), shadow: 16 });
  });
}
// a callout: dot on the interface, a line, a glass label
function callout(t, t0, t1, p3, text, side = 1, len = 170) {
  const a = env(t, t0, t0 + 0.15, t1 - 0.25, t1); if (a <= 0 || CLEAN) return;
  const p = proj(p3); if (p.z > 1) return;
  const k = eout((t - t0) / 0.45);
  ov.push((g, gb) => {
    const ex = p.x + side * len * S * k, ey = p.y - 70 * S * k;
    g.save(); g.globalAlpha = a;
    const pulse = (t - t0) % 1.2 / 1.2;
    g.strokeStyle = `rgba(127,240,239,${0.7 * (1 - pulse)})`; g.lineWidth = 2 * S; g.beginPath(); g.arc(p.x, p.y, (10 + pulse * 22) * S, 0, TAU); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(p.x, p.y, 6 * S, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(220,252,250,0.85)'; g.lineWidth = 1.6 * S; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + side * 40 * S * k, ey); g.lineTo(ex, ey); g.stroke();
    g.font = `500 ${24 * S}px Lexend`; const tw = g.measureText(text).width, bw = tw + 40 * S, bh = 50 * S;
    const bx = side > 0 ? ex : ex - bw, by = ey - bh / 2;
    g.globalAlpha = a * rise(t, t0 + 0.2, t0 + 0.45);
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 24 * S;
    g.fillStyle = 'rgba(22,30,33,0.82)'; g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fill();
    g.shadowColor = 'transparent'; g.strokeStyle = 'rgba(127,240,239,0.45)'; g.lineWidth = 1.4 * S; g.stroke();
    g.fillStyle = '#eefcfb'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, bx + 20 * S, by + bh / 2 + 1 * S);
    g.restore();
  });
}
function flare(x, y, s, a, col = [140, 245, 240]) {
  if (a <= 0.002) return;
  ov.push((g, gb) => {
    gb.save(); gb.globalCompositeOperation = 'lighter';
    const len = 900 * S * s;
    const lg = gb.createLinearGradient(x - len, 0, x + len, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${0.55 * a})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = lg; gb.fillRect(x - len, y - 2.2 * S, len * 2, 4.4 * S);
    const rg = gb.createRadialGradient(x, y, 0, x, y, 120 * S * s);
    rg.addColorStop(0, `rgba(255,255,255,${0.75 * a})`); rg.addColorStop(0.25, `rgba(${col[0]},${col[1]},${col[2]},${0.3 * a})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = rg; gb.fillRect(x - 130 * S * s, y - 130 * S * s, 260 * S * s, 260 * S * s);
    gb.restore();
  });
}
// light leak sweeping across a cut
function leak(t, tc, dir = 1, a0 = 1) {
  const a = env(t, tc - 0.18, tc - 0.02, tc + 0.05, tc + 0.4) * a0; if (a <= 0) return;
  const k = (t - (tc - 0.2)) / 0.6;
  ov.push((g, gb) => {
    gb.save(); gb.globalCompositeOperation = 'lighter';
    const x = W * (dir > 0 ? lerp(-0.2, 1.2, k) : lerp(1.2, -0.2, k));
    const rg = gb.createRadialGradient(x, H * 0.45, 0, x, H * 0.45, W * 0.55);
    rg.addColorStop(0, `rgba(170,255,250,${0.5 * a})`); rg.addColorStop(0.3, `rgba(60,200,210,${0.22 * a})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = rg; gb.fillRect(0, 0, W, H);
    const rg2 = gb.createRadialGradient(W - x, H * 0.7, 0, W - x, H * 0.7, W * 0.35);
    rg2.addColorStop(0, `rgba(255,214,150,${0.18 * a})`); rg2.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = rg2; gb.fillRect(0, 0, W, H);
    gb.restore();
  });
}
// shockwave ring on the picture
function ring(t, t0, p, scale = 1) {
  const k = (t - t0) / 0.7; if (k < 0 || k > 1) return;
  ov.push((g, gb) => {
    gb.save(); gb.globalCompositeOperation = 'lighter';
    const r = (40 + eout(k) * 520) * S * scale;
    gb.strokeStyle = `rgba(150,255,250,${0.8 * (1 - k)})`; gb.lineWidth = (14 * (1 - k) + 2) * S;
    gb.beginPath(); gb.ellipse(p.x, p.y, r, r * 0.32, 0, 0, TAU); gb.stroke();
    gb.restore();
  });
}
// edge ticks on the beat during the montage
function beatBars(t, t0, t1) {
  const a = env(t, t0, t0 + 0.1, t1 - 0.1, t1); if (a <= 0) return;
  ov.push((g) => {
    g.save(); g.globalAlpha = a * 0.85; g.fillStyle = '#45d6d9';
    const k = ((t - t0) / 0.3) % 1;
    for (let i = 0; i < 24; i++) { const hgt = (6 + 30 * Math.abs(Math.sin(i * 1.7 + Math.floor((t - t0) / 0.3) * 2.1))) * (1 - k * 0.6) * S; g.fillRect(70 * S + i * 9 * S, H - 70 * S - hgt, 4 * S, hgt); }
    g.restore();
  });
}

// ------------------------------------------------------------------ shots
// each: { t0, t1, fn(t, lt, dur) }
const shots = [];
const shot = (t0, t1, fn) => shots.push({ t0, t1, fn });
const B = D; // shorthand inside shots

// ---- 0: cold open. The coin, the title, then a browser rises out of the dark (0 to 12)
const OPEN = (lt) => kf(lt, [
  [2.6, { u: 0.5, v: 0.62, d: 9.0, yaw: 0.85, pitch: 0.32, fov: 30 }],
  [4.8, { u: 0.5, v: 0.5, d: 6.2, yaw: 0.55, pitch: 0.07, fov: 32 }],
  [7.4, { u: 0.55, v: 0.48, d: 4.6, yaw: 0.14, pitch: 0.03, fov: 31 }]
]);
shot(0, 2.6, (t, lt) => {
  coin.visible = true;
  const k = expo(lt / 1.6);
  coin.position.set(0, 1.62 + Math.sin(lt * 1.3) * 0.02, 0);
  coin.rotation.set(0.04, -12 * (1 - k) + Math.sin(lt * 0.8) * 0.06, 0);
  coin.scale.setScalar(0.34 * (0.85 + 0.15 * k));
  sweep.position.set(lerp(-2.4, 2.4, rise(lt, 0.05, 1.6)), 2.0, 1.6); sweep.intensity = 6 * env(lt, 0, 0.2, 1.5, 2.3);
  hemi.intensity = 0.25; key.intensity = 1.0; rimA.intensity = 3; scene.environmentIntensity = 0.6;
  cam(lerpV(V(0, 1.56, 3.6), V(0, 1.6, 3.05), eio(lt / 2.6)), V(0, 1.55, 0), 30);
  const c0 = proj(V(0, 1.62, 0));
  flare(c0.x + lerp(-260, 260, rise(lt, 0.1, 1.5)) * S, c0.y - 130 * S, 1.1, env(lt, 0.12, 0.45, 1.2, 1.8) * 0.85);
  const ta = env(t, 0.75, 1.05, 2.3, 2.6);
  if (ta > 0) {
    const tr = lerp(0.7, 0.36, eout((t - 0.75) / 1.6));
    ov.push((g) => {
      txt(g, 'SKINS LIST', W / 2, H * 0.79, { size: 76, weight: 600, track: tr, alpha: ta, shadow: 40, shadowColor: 'rgba(69,214,217,0.55)' });
      g.save(); g.globalAlpha = ta * 0.8; g.fillStyle = '#45d6d9'; const lw = 200 * S * eout((t - 0.85) / 0.9); g.fillRect(W / 2 - lw / 2, H * 0.79 + 30 * S, lw, 2 * S); g.restore();
    });
  }
  post.fade = 1 - rise(t, 0.0, 0.6);
  post.letter = 1;
});
shot(2.6, 7.4, (t, lt) => {
  const b = place(B.browser, 0, 1.62, 0);
  // the coin lifts away as the camera cranes back
  if (t < 3.6) { coin.visible = true; const k = eio(rise(t, 2.6, 3.6)); coin.position.set(lerp(0, -0.4, k), lerp(1.62, 4.2, k), lerp(0, -1.2, k)); coin.rotation.set(0.04 + k * 1.4, k * 3, 0); coin.scale.setScalar(0.34 * (1 - k * 0.5)); }
  b.userData.edge.material.uniforms.uTrace.value = eio(rise(t, 3.0, 4.6));
  b.userData.edge.material.uniforms.uI.value = 0.35 + 0.5 * env(t, 4.4, 4.8, 5.2, 6.4);
  b.userData.glow.material.opacity = 0.5 * rise(t, 3.6, 5.0);
  powerOn(b, rise(t, 4.8, 5.3));
  play(b, 'hero', Math.max(0, t - 4.8));
  camAt(b, OPEN(t), t, 0.3, 2);
  // the camera is framed on where the browser ends up; it rises out of the floor into that frame
  b.position.y = lerp(-1.25, 1.62, eio(rise(t, 2.7, 4.6))); b.updateMatrixWorld(true);
  hemi.intensity = lerp(0.25, 0.6, rise(t, 3, 5)); key.intensity = lerp(1.0, 2.0, rise(t, 3, 5));
  post.letter = 1 - eio(rise(t, 4.6, 5.4));
  post.white = 0.22 * env(t, 4.78, 4.82, 4.9, 5.3);
  post.bloom = 0.5 + 0.5 * env(t, 4.75, 4.85, 5.0, 5.8);
  const top = proj(screenPt(b, 0.5, -0.06));
  flare(top.x, top.y, 1.0, env(t, 4.75, 4.82, 4.95, 5.6) * 0.9);
  kicker(t, 5.4, 9.2, '01', 'Live skins', 'Every character steps out of the screen in 3D light');
  dust.material.uniforms.uI.value = 0.8;
});
// push in on the skin standing out of its phone
shot(7.4, 9.4, (t, lt) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'hero', t - 4.8);
  camAt(b, kf(lt, [[0, { u: 0.64, v: 0.44, d: 3.3, yaw: 0.16, pitch: 0.02, fov: 31 }], [2.0, { u: 0.66, v: 0.4, d: 2.6, yaw: -0.06, pitch: 0.03, fov: 30 }]]), t, 0.35, 3);
  callout(t, 7.7, 9.3, screenPt(b, 0.665, 0.18), 'Real time 3D, right in the page', -1, 210);
  post.dof = 0.006; post.focus = [0.5, 0.5];
});
// the dock: make it wave
shot(9.4, 12.0, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'hero', t - 4.8);
  const o = kf(lt, [[0, { u: 0.36, v: 0.56, d: 2.75, yaw: -0.44, pitch: 0.08, fov: 31 }], [2.6, { u: 0.39, v: 0.52, d: 2.35, yaw: -0.3, pitch: 0.05, fov: 30 }]]);
  o.yaw += whipIn(lt, -0.25) + whipOut(lt, dur, 0.35);
  camAt(b, o, t, 0.4, 4);
  showWord('WAVE', b, -1.9, 0.25, -1.4, env(t, 9.5, 9.9, 11.6, 12.0), 1.0, 0.35);
  callout(t, 9.7, 11.8, screenPt(b, 0.18, 0.7), 'Six emotes, one tap away', 1, 150);
});

// ---- 2: emotes (12 to 19.2)
shot(12.0, 14.4, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'hero', 7.2 + lt);
  const o = kf(lt, [[0, { u: 0.63, v: 0.36, d: 2.5, yaw: 0.52, pitch: -0.08, roll: 0.025, fov: 30 }], [2.4, { u: 0.64, v: 0.36, d: 2.15, yaw: 0.3, pitch: -0.05, roll: 0.01, fov: 30 }]]);
  o.yaw += whipIn(lt, 0.3) + whipOut(lt, dur, -0.3);
  camAt(b, o, t, 0.5, 5);
  showWord('DANCE', b, 1.9, 0.3, -1.6, env(t, 12.0, 12.25, 14.1, 14.4), 1.1, -0.3);
  kicker(t, 12.2, 14.3, '02', 'Emotes', 'Wave, dance, spin, salute and pose');
});
shot(14.4, 16.2, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'hero', 10.95 + lt);
  const o = kf(lt, [[0, { u: 0.63, v: 0.38, d: 2.3, yaw: -0.38, pitch: 0.06, roll: -0.05, fov: 30 }], [1.8, { u: 0.63, v: 0.38, d: 1.95, yaw: -0.16, pitch: 0.04, roll: 0.03, fov: 29 }]]);
  o.yaw += whipIn(lt, -0.3) + whipOut(lt, dur, 0.3);
  camAt(b, o, t, 0.5, 6);
  showWord('SPIN', b, -1.8, 0.3, -1.5, env(t, 14.4, 14.6, 15.9, 16.2), 1.1, 0.3);
});
shot(16.2, 19.2, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'hero', 12.72 + lt);
  const land = 17.4, sh = t > land ? Math.exp(-(t - land) * 5) : 0;
  const o = kf(lt, [[0, { u: 0.62, v: 0.42, d: 3.0, yaw: 0.06, pitch: 0.04, fov: 31 }], [3.0, { u: 0.6, v: 0.44, d: 2.55, yaw: -0.04, pitch: 0.03, fov: 30 }]]);
  o.yaw += whipIn(lt, 0.25) + whipOut(lt, dur, 0.5, 0.2) + Math.sin(t * 70) * 0.01 * sh;
  o.pitch += Math.cos(t * 63) * 0.008 * sh;
  camAt(b, o, t, 0.4, 7);
  showWord('POSE', b, 1.8, 0.35, -1.5, env(t, 16.3, 16.6, 18.9, 19.2), 1.2, -0.25);
  post.zoom = 1 + 0.035 * sh; post.white = 0.25 * sh * sh; post.bloom = 0.5 + 0.6 * sh;
  ring(t, land, proj(screenPt(b, 0.625, 0.79)), 0.8);
});

// ---- 3: browse, search, filter (19.2 to 28.8)
shot(19.2, 21.8, (t, lt) => {
  const k = eio(rise(lt, 0, 2.4));
  const b = place(B.browser, 0, 1.62, 0, 0, lerp(-0.42, 0, k));
  play(b, 'grid', 2.0 + lt);
  const o = kf(lt, [[0, { u: 0.5, v: 0.5, d: 5.0, yaw: -0.3, pitch: 0.5, roll: 0.05, fov: 32 }], [2.6, { u: 0.5, v: 0.46, d: 4.3, yaw: -0.06, pitch: 0.08, roll: 0, fov: 31 }]]);
  o.yaw += whipIn(lt, 0.4, 0.25);
  camAt(b, o, t, 0.3, 8);
  kicker(t, 19.5, 21.7, '03', 'Browse', 'Thirteen skins in a bento grid');
  leak(t, 19.2, 1, 0.8);
});
shot(21.8, 25.4, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'grid', 4.6 + lt);
  const o = kf(lt, [[0, { u: 0.3, v: 0.6, d: 2.7, yaw: 0.36, pitch: 0.06, fov: 31 }], [3.6, { u: 0.58, v: 0.56, d: 2.45, yaw: 0.12, pitch: 0.04, fov: 30 }]]);
  o.yaw += whipOut(lt, dur, -0.3);
  camAt(b, o, t, 0.35, 9);
  callout(t, 22.2, 24.4, screenPt(b, 0.47, 0.42), 'Every row full, whatever you filter', 1, 140);
  showWord('BROWSE', b, 0.4, 1.55, -1.8, env(t, 21.9, 22.3, 25.0, 25.4) * 0.7, 0.9, 0);
  post.dof = 0.005; post.focus = [0.5, 0.48];
});
shot(25.4, 28.8, (t, lt) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'grid', 8.2 + lt);
  const o = kf(lt, [[0, { u: 0.74, v: 0.27, d: 2.15, yaw: -0.32, pitch: 0.1, fov: 30 }], [1.9, { u: 0.72, v: 0.29, d: 1.95, yaw: -0.2, pitch: 0.08, fov: 30 }], [2.5, { u: 0.36, v: 0.36, d: 2.4, yaw: 0.18, pitch: 0.06, fov: 30 }], [3.4, { u: 0.34, v: 0.4, d: 2.5, yaw: 0.22, pitch: 0.06, fov: 30 }]]);
  o.yaw += whipIn(lt, 0.3);
  camAt(b, o, t, 0.35, 10);
  kicker(t, 25.6, 28.6, '04', 'Search & filter', 'Results reshape as you type');
  callout(t, 25.7, 27.3, screenPt(b, 0.69, 0.235), 'Live search', -1, 150);
  showWord(t < 27.3 ? 'SEARCH' : 'FILTER', b, t < 27.3 ? 1.6 : -1.5, 0.9, -1.7, t < 27.3 ? env(t, 25.5, 25.8, 27.0, 27.3) : env(t, 27.4, 27.7, 28.5, 28.8), 0.9, t < 27.3 ? -0.3 : 0.3);
  post.dof = 0.006; post.focus = [0.5, 0.5];
});

// ---- 4: up close (28.8 to 33.6)
shot(28.8, 33.6, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'detail', 0.3 + lt);
  const o = kf(lt, [[0, { u: 0.5, v: 0.5, d: 4.3, yaw: 0.3, pitch: 0.04, fov: 31 }], [1.4, { u: 0.52, v: 0.5, d: 3.0, yaw: 0.06, pitch: 0.03, fov: 30 }], [2.3, { u: 0.56, v: 0.47, d: 3.0, yaw: 0.0, pitch: 0.03, fov: 30 }], [3.3, { u: 0.64, v: 0.36, d: 3.1, yaw: -0.12, pitch: -0.01, fov: 30 }], [4.8, { u: 0.6, v: 0.4, d: 3.4, yaw: -0.16, pitch: 0.0, fov: 30 }]]);
  o.yaw += whipIn(lt, -0.35) + whipOut(lt, dur, 0.3);
  camAt(b, o, t, 0.3, 11);
  kicker(t, 29.0, 31.6, '05', 'Up close', 'A full sheet for every skin');
  callout(t, 31.0, 33.2, screenPt(b, 0.793, 0.046), 'Cart updates instantly', -1, 200);
  leak(t, 28.8, -1, 0.7);
});

// ---- 5: trending, then the next drop (33.6 to 38.4)
shot(33.6, 35.9, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'trending', 0.5 + lt);
  const o = kf(lt, [[0, { u: 0.64, v: 0.5, d: 3.1, yaw: -0.48, pitch: 0.05, fov: 31 }], [2.3, { u: 0.42, v: 0.5, d: 3.0, yaw: -0.2, pitch: 0.05, fov: 30 }]], (x) => x);
  o.yaw += whipIn(lt, -0.3) + whipOut(lt, dur, 0.3);
  camAt(b, o, t, 0.35, 12);
  kicker(t, 33.8, 35.8, '06', 'Trending', 'The newest drops, front and centre');
  showWord('TRENDS', b, 0.0, 1.5, -1.8, env(t, 33.7, 34.0, 35.6, 35.9) * 0.7, 0.9, 0);
});
shot(35.9, 38.4, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'trending', 4.7 + lt);
  const o = kf(lt, [[0, { u: 0.47, v: 0.5, d: 2.4, yaw: 0.32, pitch: 0.0, fov: 30 }], [2.5, { u: 0.47, v: 0.52, d: 2.0, yaw: 0.12, pitch: 0.02, fov: 29 }]]);
  o.yaw += whipIn(lt, 0.3) + whipOut(lt, dur, -0.3);
  camAt(b, o, t, 0.3, 13);
  kicker(t, 36.0, 38.3, '07', 'Next drop', 'A live countdown to every release');
  callout(t, 36.3, 38.2, screenPt(b, 0.6, 0.562), 'Ticking live', 1, 120);
  post.dof = 0.007; post.focus = [0.5, 0.5];
});

// ---- 6: profile (38.4 to 43.2)
shot(38.4, 43.2, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'profile', 0.6 + lt);
  const o = kf(lt, [[0, { u: 0.36, v: 0.5, d: 3.6, yaw: 0.46, pitch: 0.06, fov: 31 }], [4.8, { u: 0.56, v: 0.5, d: 3.15, yaw: 0.1, pitch: 0.04, fov: 30 }]]);
  o.yaw += whipIn(lt, 0.3) + whipOut(lt, dur, -0.35);
  camAt(b, o, t, 0.35, 14);
  kicker(t, 38.6, 41.4, '08', 'Profile', 'Progress, settings and billing in one place');
  showWord('PROFILE', b, -0.2, 1.55, -1.8, env(t, 38.5, 38.9, 42.8, 43.2) * 0.7, 0.9, 0);
});

// ---- 7: one tap checkout (43.2 to 48)
shot(43.2, 45.6, (t, lt) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'checkout', 0.6 + lt);
  const o = kf(lt, [[0, { u: 0.62, v: 0.5, d: 3.6, yaw: -0.42, pitch: 0.06, fov: 31 }], [2.4, { u: 0.71, v: 0.62, d: 2.2, yaw: -0.15, pitch: 0.05, fov: 30 }]]);
  o.yaw += whipIn(lt, -0.3);
  camAt(b, o, t, 0.35, 15);
  kicker(t, 43.4, 45.5, '09', 'One tap checkout', 'Pick a method, confirm, done');
  post.dof = 0.006; post.focus = [0.5, 0.52];
});
shot(45.6, 48.0, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, 'checkout', 3.0 + lt);
  const sh = Math.exp(-lt * 5);
  const o = kf(lt, [[0, { u: 0.7, v: 0.6, d: 2.25, yaw: -0.14, pitch: 0.05, fov: 30 }], [2.4, { u: 0.58, v: 0.5, d: 3.8, yaw: 0.12, pitch: 0.04, fov: 31 }]], eout);
  o.yaw += Math.sin(t * 70) * 0.012 * sh + whipOut(lt, dur, 0.35);
  o.pitch += Math.cos(t * 61) * 0.01 * sh;
  camAt(b, o, t, 0.35, 16);
  post.zoom = 1 + 0.03 * sh; post.white = 0.3 * sh * sh; post.bloom = 0.5 + 0.5 * sh;
  showWord('CHECKOUT', b, 0.2, 1.5, -1.8, env(t, 45.7, 46.0, 47.7, 48.0) * 0.75, 0.9, 0);
  const bp = proj(screenPt(b, 0.71, 0.703));
  flare(bp.x, bp.y, 1.0, env(t, 45.6, 45.62, 45.7, 46.2) * 0.9);
});

// ---- 8: desktop and phone (48 to 52.8)
shot(48.0, 52.8, (t, lt) => {
  const b = place(B.browser, -0.95, 1.62, -0.7, 0.32);
  play(b, 'hero', 15.3 + lt);
  const ph = place(B.phone, 1.5, 1.08, 0.55, -0.32);
  play(ph, 'mobile', 3.8 + lt);
  const k = eio(lt / 4.8);
  const a = lerp(0.75, -0.25, k), r = lerp(6.0, 5.2, k);
  cam(V(0.25 + Math.sin(a) * r, lerp(1.9, 1.5, k), Math.cos(a) * r), V(lerp(0.5, 0.15, k), 1.42, 0), 32, lerp(0.03, -0.01, k));
  kicker(t, 48.3, 52.2, '10', 'Desktop & mobile', 'The same glass, everywhere');
  leak(t, 48.0, 1, 0.8);
  dust.material.uniforms.uI.value = 1.2;
});

// ---- 9: montage, one cut per beat (52.8 to 55.2)
const MONT = [
  [{ u: 0.52, v: 0.5, d: 3.4, yaw: 0.62, pitch: 0.1, roll: 0.05, fov: 30 }, { u: 0.52, v: 0.5, d: 3.2, yaw: 0.36, pitch: 0.08, roll: 0.03, fov: 30 }, 'SKINS', 'grid', 7.0],
  [{ u: 0.6, v: 0.5, d: 3.0, yaw: -0.56, pitch: -0.06, roll: -0.06, fov: 30 }, { u: 0.6, v: 0.5, d: 2.9, yaw: -0.3, pitch: -0.04, roll: -0.03, fov: 30 }, 'EMOTES', 'hero', 19.05],
  [{ u: 0.5, v: 0.48, d: 4.2, yaw: 0.2, pitch: 0.46, roll: 0.0, fov: 31 }, { u: 0.5, v: 0.48, d: 3.9, yaw: 0.12, pitch: 0.24, roll: 0.0, fov: 31 }, 'TRENDS', 'trending', 1.65],
  [{ u: 0.66, v: 0.55, d: 3.0, yaw: -0.12, pitch: 0.02, roll: 0.0, fov: 30 }, { u: 0.6, v: 0.52, d: 4.2, yaw: 0.0, pitch: 0.02, roll: 0.0, fov: 30 }, 'CHECKOUT', 'checkout', 3.3]
];
MONT.forEach(([A, Bk, wd, clip, c0], i) => shot(52.8 + i * 0.6, 53.4 + i * 0.6, (t, lt, dur) => {
  const b = place(B.browser, 0, 1.62, 0);
  play(b, clip, c0 + lt);
  const o = kf(lt, [[0, A], [dur, Bk]], eout);
  o.yaw += (i < 3 ? whipOut(lt, dur, (i % 2 ? -0.4 : 0.4), 0.12) : 0) + whipIn(lt, (i % 2 ? 0.35 : -0.35), 0.14);
  camAt(b, o, t, 0.4, 20 + i);
  showWord(wd, b, 0, 0.1, -1.6, env(lt, 0, 0.06, dur - 0.1, dur), 1.3, 0);
  post.white = 0.18 * (1 - rise(lt, 0, 0.12));
  post.zoom = 1 + 0.03 * (1 - eout(lt / 0.3));
  beatBars(t, 52.8, 55.2);
}));

// ---- 10: the whole page, exploded (55.2 to 60)
shot(55.2, 60.0, (t, lt) => {
  const k = eio(rise(lt, 0.2, 3.6));
  let y = 1.62 + B.slabs[0].userData.h / 2;
  B.slabs.forEach((s, i) => {
    const hh = s.userData.h;
    const cy = y - hh / 2;
    y -= hh + 0.04 + k * 0.45;
    s.visible = true;
    s.position.set(Math.sin(i * 1.3) * 0.35 * k, cy, -i * 0.55 * k);
    s.rotation.set(0, Math.sin(i * 0.9) * 0.06 * k, 0);
    s.userData.mat.uniforms.uGlare.value = 0.4 + lt * 0.25 - i * 0.05;
  });
  const total = B.slabs.reduce((a, s) => a + s.userData.h, 0) + B.slabs.length * (0.04 + k * 0.45);
  const midY = 1.62 + B.slabs[0].userData.h / 2 - total * 0.5;
  const kc = eio(lt / 4.8);
  const tgt = lerpV(V(0, 1.62, 0), V(0.1, midY, -1.6), kc);
  const pos = lerpV(V(0, 1.62, 3.4), V(9.5, midY + 4.5, 19.5), kc);
  cam(pos, tgt, lerp(30, 34, kc), lerp(0, -0.05, kc));
  mirror.visible = false; floor.visible = false; scene.fog.density = 0.012;
  skyU.uAmt.value = 1.3;
  post.fade = rise(t, 59.4, 60.0);
  post.bloom = 0.55;
  const top = proj(V(0, 1.62 + B.slabs[0].userData.h / 2 + 0.05, 0));
  flare(top.x, top.y, 1.2, env(t, 56.0, 56.6, 58.2, 59.4) * 0.6);
});

// ---- 11: end card (60 to 66)
shot(60.0, 66.0, (t, lt) => {
  coin.visible = true;
  coin.position.set(0, 1.74, 0);
  const k = expo(lt / 1.2);
  coin.rotation.set(0.03, -8 * (1 - k) + Math.sin(lt * 0.7) * 0.12, 0);
  coin.scale.setScalar(0.42 * (0.8 + 0.2 * k));
  sweep.position.set(lerp(-2, 2, rise(lt, 1.6, 3.2)), 2.1, 1.4); sweep.intensity = 5 * env(lt, 1.5, 1.9, 2.9, 3.4);
  hemi.intensity = 0.3; key.intensity = 1.2; rimA.intensity = 3; scene.environmentIntensity = 0.6;
  cam(lerpV(V(0, 1.52, 4.9), V(0, 1.52, 4.6), eio(lt / 6)), V(0, 1.4, 0), 30);
  const a1 = rise(t, 60.4, 60.85), a2 = rise(t, 60.8, 61.25), a3 = rise(t, 61.2, 61.65);
  const y1 = H * 0.645;
  ov.push((g, gb) => {
    txt(g, 'Skins List', W / 2, y1 + (1 - eout(a1)) * 24 * S, { size: 104, weight: 700, alpha: a1, shadow: 40, shadowColor: 'rgba(69,214,217,0.45)' });
    txt(g, 'All Characters & Outfits!', W / 2, y1 + 62 * S + (1 - eout(a2)) * 18 * S, { size: 36, weight: 400, color: '#cfe0e2', alpha: a2 });
    g.save(); g.globalAlpha = a3; const pw = 250 * S, ph = 62 * S, px = W / 2 - pw / 2, py = y1 + 104 * S;
    g.strokeStyle = '#45d6d9'; g.lineWidth = 2.5 * S; g.shadowColor = 'rgba(69,214,217,0.6)'; g.shadowBlur = 24 * S; g.beginPath(); g.roundRect(px, py, pw, ph, ph / 2); g.stroke(); g.restore();
    txt(g, 'START NOW', W / 2, y1 + 104 * S + 41 * S, { size: 22, weight: 600, color: '#7ff0ef', track: 0.12, alpha: a3 });
    txt(g, 'skinslist.app', W / 2, y1 + 222 * S, { size: 20, weight: 400, color: '#8aa0a3', track: 0.2, alpha: rise(t, 61.6, 62.2) });
    const sh = rise(t, 62.0, 63.0);
    if (sh > 0 && sh < 1) {
      gb.save(); gb.globalCompositeOperation = 'lighter'; const sx = lerp(W * 0.3, W * 0.7, sh);
      const lg = gb.createLinearGradient(sx - 120 * S, 0, sx + 120 * S, 0); lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, 'rgba(160,255,250,0.35)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      gb.fillStyle = lg; gb.fillRect(sx - 120 * S, y1 - 100 * S, 240 * S, 120 * S); gb.restore();
    }
  });
  const c0 = proj(V(0, 1.74, 0));
  flare(c0.x, c0.y, 1.2, env(lt, 0.0, 0.1, 0.3, 1.0));
  post.fade = Math.max(1 - rise(t, 60.0, 60.5), rise(t, 64.7, 65.9));
  post.letter = 1;
  post.bloom = 0.5; post.bloomT = 0.9;
});

function shotAt(t) { for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].t0) return shots[i]; return shots[0]; }

// ------------------------------------------------------------------ render
const prevCam = new THREE.PerspectiveCamera();
async function renderAt(t) {
  const sh = shotAt(t);
  // where was the camera a moment ago (same shot)? gives the motion blur
  const dt = 1 / 60;
  resetAll(); sh.fn(t - dt, t - dt - sh.t0, sh.t1 - sh.t0);
  prevCam.copy(camera); prevCam.updateMatrixWorld(); prevCam.updateProjectionMatrix();
  const fd = focusDist;
  resetAll(); sh.fn(t, t - sh.t0, sh.t1 - sh.t0);
  {
    const dir = new THREE.Vector3(); prevCam.getWorldDirection(dir);
    const P = prevCam.position.clone().addScaledVector(dir, fd);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(prevCam.quaternion);
    const P2 = P.clone().addScaledVector(right, fd * 0.3);
    const a0 = P.clone().project(prevCam), a1 = P2.clone().project(prevCam);
    const b0 = P.clone().project(camera), b1 = P2.clone().project(camera);
    let bx = (b0.x - a0.x) * 0.5, by = (b0.y - a0.y) * 0.5;
    const s = Math.hypot(b1.x - b0.x, b1.y - b0.y) / Math.max(1e-6, Math.hypot(a1.x - a0.x, a1.y - a0.y));
    const len = Math.hypot(bx, by), cap = 0.07;
    if (len > cap) { bx *= cap / len; by *= cap / len; }
    post.blur = [bx, by];
    post.radial = clamp((s - 1) * 1.0, -0.06, 0.06);
  }
  // the website frames for every screen in the shot
  const devs = ['browser', 'browser2', 'phone'].map((k) => D[k]).filter((d) => d.visible && d.userData.want);
  await Promise.all(devs.map((d) => drawClip(d, d.userData.want)));
  dust.material.uniforms.uT.value = t;
  gA.clearRect(0, 0, W, H); gB.clearRect(0, 0, W, H);
  for (const f of ov) f(gA, gB);
  texA.needsUpdate = true; texB.needsUpdate = true;
  FU.uTime.value = t;
  FU.uBlur.value.set(post.blur[0] + post.whip[0], post.blur[1] + post.whip[1]); FU.uRadial.value = post.radial; FU.uDof.value = post.dof; FU.uFocus.value.set(post.focus[0], post.focus[1]);
  FU.uLetter.value = post.letter; FU.uFade.value = post.fade; FU.uWhite.value = post.white; FU.uCA.value = post.ca; FU.uVig.value = post.vig; FU.uGrain.value = post.grain;
  FU.uZoom.value = post.zoom; FU.uSat.value = post.sat; FU.uExpo.value = post.expo; FU.uContrast.value = post.contrast;
  bloom.strength = post.bloom; bloom.radius = post.bloomR; bloom.threshold = post.bloomT;
  renderer.toneMappingExposure = post.exposure;
  composer.render();
  return true;
}

window.FILM = { DUR, W, H, shots: shots.map((s) => [s.t0, s.t1]) };
window.ready = boot().then(() => { window.renderAt = renderAt; return true; });
