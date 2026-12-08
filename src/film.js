// Skins List trailer. Every frame is a pure function of time: renderAt(t)
// stages the shot, moves the camera, grades the image and draws the titles,
// so frames can be rendered in any order by several workers.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SKINS, byId } from './skins.js';
import { Cutout, loadCutout } from './cutout.js';

const Q = new URLSearchParams(location.search);
const W = +Q.get('w') || 1920, H = +Q.get('h') || 1080;
const DUR = 82;
const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const rise = (x, a, b) => smooth((x - a) / (b - a));
const env = (x, a, b, c, d) => rise(x, a, b) * (1 - rise(x, c, d));
const eio = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const eout = (x) => 1 - Math.pow(1 - clamp(x), 3);
const expo = (x) => { x = clamp(x); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); };
const lerpV = (a, b, t) => new THREE.Vector3().lerpVectors(a, b, t);
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; }
function fbm(x, seed) { return noise(x + seed * 17.3) * 0.6 + noise(x * 2.1 + seed * 5.1) * 0.28 + noise(x * 4.3 + seed * 9.7) * 0.12; }
const A = (p) => '../' + p;

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#060a0b', 0.03);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(35, W / H, 0.05, 200);

// sky dome with a soft teal horizon glow
const skyU = { uTop: { value: new THREE.Color('#030506') }, uMid: { value: new THREE.Color('#0a1417') }, uGlow: { value: new THREE.Color('#0d3b3d') }, uAmt: { value: 1 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uTop, uMid, uGlow; uniform float uAmt; varying vec3 vP;
    void main(){ float y = vP.y; vec3 c = mix(uMid, uTop, smoothstep(-0.02, 0.55, y)); c = mix(c, uMid * 0.5, smoothstep(0.0, -0.5, y));
    float g = exp(-pow(y * 4.5, 2.0)) * (0.55 + 0.45 * smoothstep(-1.0, 1.0, -vP.z)); c += uGlow * g * uAmt; gl_FragColor = vec4(c, 1.0); }`
}));
scene.add(sky);

// glossy floor: a mirror under a dark tinted sheet
const mirror = new Reflector(new THREE.PlaneGeometry(90, 90), { textureWidth: W * 0.5, textureHeight: H * 0.5, color: 0x7d8a8f, clipBias: 0.003 });
mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.002;
scene.add(mirror);
const floorMat = new THREE.MeshStandardMaterial({ color: '#0a0f11', roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.8 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
floor.rotation.x = -Math.PI / 2; floor.renderOrder = 1;
scene.add(floor);

// lights
const hemi = new THREE.HemisphereLight('#cfe9ea', '#11161a', 0.6); scene.add(hemi);
const key = new THREE.DirectionalLight('#fff3e6', 2.2); key.position.set(3, 6, 5); scene.add(key);
const rimA = new THREE.DirectionalLight('#5ff0f0', 2.5); rimA.position.set(-5, 3, -4); scene.add(rimA);
const rimB = new THREE.DirectionalLight('#9fd8ff', 1.4); rimB.position.set(5, 2.5, -4); scene.add(rimB);
const sweep = new THREE.PointLight('#bff8ff', 0, 8, 1.6); scene.add(sweep);

// volumetric light shaft + pool of light on the floor
function makeShaft() {
  const g = new THREE.CylinderGeometry(0.28, 1.6, 7, 64, 1, true); g.translate(0, -3.5, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: new THREE.Color('#a8f7f3') }, uI: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vY = position.y; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform vec3 uColor; uniform float uI, uT; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.4); float fall = smoothstep(0.0, -0.9, vY) * (0.3 + 0.7 * smoothstep(-7.0, -2.0, vY));
      float n = 0.82 + 0.18 * sin(vY * 2.7 + uT * 0.6) * sin(vY * 1.3 - uT * 0.4); gl_FragColor = vec4(uColor * f * fall * uI * 0.2 * n, 1.0); }`
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 6; mesh.position.y = 7; return mesh;
}
const shaft = makeShaft(); scene.add(shaft);
function radialTex(inner, outer, stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, inner, 128, 128, outer); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); return t;
}
const poolTex = radialTex(0, 128, [[0, 'rgba(160,250,245,0.55)'], [0.4, 'rgba(90,220,220,0.18)'], [1, 'rgba(0,0,0,0)']]);
const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
pool.rotation.x = -Math.PI / 2; pool.position.y = 0.004; pool.renderOrder = 2; scene.add(pool);
const shadowTex = radialTex(0, 128, [[0, 'rgba(0,0,0,0.75)'], [0.55, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']]);

// dust motes that only show up inside the light
function makeDust(n, spread, sizePx, color, axisR) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = (hash(i * 3.1) - 0.5) * spread; p[i * 3 + 1] = hash(i * 7.7) * 4.5; p[i * 3 + 2] = (hash(i * 5.3) - 0.5) * spread; r[i] = hash(i * 11.9); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uT: { value: 0 }, uSize: { value: sizePx }, uColor: { value: new THREE.Color(color) }, uI: { value: 1 }, uAxis: { value: new THREE.Vector3() }, uRad: { value: axisR } },
    vertexShader: `attribute float aR; uniform float uT, uSize, uRad; uniform vec3 uAxis; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y + uT * (0.025 + aR * 0.05), 4.5); p.x += sin(uT * 0.3 + aR * 40.0) * 0.22; p.z += cos(uT * 0.23 + aR * 30.0) * 0.22;
      vec4 wp = modelMatrix * vec4(p, 1.0); float d = length(wp.xz - uAxis.xz); vA = mix(0.12, 1.0, 1.0 - smoothstep(uRad * 0.35, uRad, d)) * (0.35 + 0.65 * fract(aR * 7.0));
      vec4 mv = viewMatrix * wp; gl_PointSize = uSize * (0.5 + aR) / max(0.2, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 uColor; uniform float uI; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(uColor * a * vA * uI, 1.0); }'
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 7; return pts;
}
const dust = makeDust(1600, 9, 16, '#e9fffd', 1.6); scene.add(dust);
// soft bokeh discs for the memory shots
const bokeh = (() => {
  const n = 70, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = (hash(i * 1.7) - 0.5) * 16; p[i * 3 + 1] = 0.3 + hash(i * 2.9) * 4; p[i * 3 + 2] = -5 - hash(i * 4.3) * 8; r[i] = hash(i * 9.1); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uI: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'attribute float aR; uniform float uT; varying float vR; void main(){ vR = aR; vec3 p = position; p.x += sin(uT * 0.2 + aR * 20.0) * 0.4; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (40.0 + aR * 80.0) * 6.0 / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uI; varying float vR; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.86, d) * (0.55 + 0.45 * smoothstep(0.5, 0.95, d)); vec3 c = mix(vec3(1.0, 0.78, 0.5), vec3(0.6, 0.95, 1.0), vR); gl_FragColor = vec4(c * a * uI * (0.025 + 0.045 * vR), 1.0); }'
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 0; return pts;
})();
scene.add(bokeh);

// ------------------------------------------------------------------ props
const darkGloss = new THREE.MeshPhysicalMaterial({ color: '#141b1e', roughness: 0.25, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.12 });
function makeStand(glow, column) {
  const g = new THREE.Group();
  const r = 0.42;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, 0.08, 64), darkGloss); base.position.y = 0.04; g.add(base);
  const ringM = new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: 2.2 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.01, 10, 96), ringM); ring.rotation.x = Math.PI / 2; ring.position.y = 0.082; g.add(ring);
  if (column > 0.1) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, column - 0.08, 48), darkGloss); col.position.y = 0.08 + (column - 0.08) / 2; g.add(col);
    const top = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.012, 10, 80), ringM); top.rotation.x = Math.PI / 2; top.position.y = column; g.add(top);
    const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.27, 48), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = column + 0.002; g.add(glowDisc);
  }
  g.userData.ringM = ringM;
  return g;
}
// glass display case: fresnel glass + glowing edges
const glassMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTint: { value: new THREE.Color('#7fe9ea') }, uI: { value: 1 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
  fragmentShader: `uniform vec3 uTint; uniform float uI; varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0); float s = sin((vW.x * 0.7 + vW.y * 1.1 + vW.z * 0.5) * 2.2);
    float streak = smoothstep(0.93, 1.0, s) * 0.35 + smoothstep(0.985, 1.0, sin((vW.x - vW.y * 0.8) * 5.0)) * 0.15;
    vec3 c = uTint * 0.05 + vec3(0.75, 1.0, 1.0) * (f * 0.6 + streak); gl_FragColor = vec4(c * uI, (0.035 + f * 0.4 + streak) * uI); }`
});
const edgeMat = new THREE.MeshStandardMaterial({ color: '#2ad0d4', emissive: '#2ad0d4', emissiveIntensity: 1.3, roughness: 0.4 });
function makeCase() {
  const g = new THREE.Group(), w = 0.95, h = 2.35, d = 0.95, t = 0.012;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat); glass.position.y = h / 2; glass.renderOrder = 4; g.add(glass);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(t, h, t), edgeMat); b.position.set(sx * w / 2, h / 2, sz * d / 2); g.add(b); }
  for (const [x, z, rw, rd] of [[0, d / 2, w, t], [0, -d / 2, w, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(rw, t, rd), edgeMat); b.position.set(x, h, z); g.add(b); }
  return g;
}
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
  const faceM = new THREE.MeshPhysicalMaterial({ map: face, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.04 });
  const edgeM = new THREE.MeshPhysicalMaterial({ color: '#46cfd3', metalness: 1, roughness: 0.22, clearcoat: 1 });
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, 128, 1, true), edgeM); edge.rotation.x = Math.PI / 2; g.add(edge);
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(1, 128), faceM); f.position.z = s * 0.08; if (s < 0) f.rotation.y = Math.PI; g.add(f);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.995, 0.03, 16, 128), edgeM); rim.position.z = s * 0.08; g.add(rim);
  }
  g.userData.faceM = faceM;
  return g;
})();
scene.add(coin);

// ------------------------------------------------------------------ website panels
const texL = new THREE.TextureLoader();
const loadTex = (url) => new Promise((res, rej) => texL.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 8);
}
const backMat = new THREE.MeshPhysicalMaterial({ color: '#192124', roughness: 0.35, metalness: 0.2, clearcoat: 0.6, transparent: true, opacity: 0.94 });
// an image panel (transparent glass capture) with a dark glass backing; crop = [v0, v1] from the top
function makePanel(tex, width, crop = [0, 1], radius = 0.08) {
  const img = tex.image, ch = (crop[1] - crop[0]) * img.height, aspect = img.width / ch, h = width / aspect;
  const t = tex.clone(); t.needsUpdate = true; t.repeat.set(1, crop[1] - crop[0]); t.offset.set(0, 1 - crop[1]);
  const g = new THREE.Group();
  const back = new THREE.Mesh(roundRect(width * 0.985, h * 0.975, radius), backMat); back.position.z = -0.004; g.add(back);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  face.renderOrder = 3; g.add(face);
  g.userData = { w: width, h, face };
  g.visible = false; scene.add(g);
  return g;
}
// browser window showing the live site
function makeBrowser(w) {
  const bar = 0.16, h = w / 1.6;
  const g = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 2048; c.height = Math.round(2048 * bar / w); const x = c.getContext('2d');
  x.fillStyle = '#161c1f'; x.fillRect(0, 0, c.width, c.height);
  [['#ff6f61', 60], ['#ffd27a', 110], ['#45d6d9', 160]].forEach(([col, cx]) => { x.fillStyle = col; x.globalAlpha = 0.85; x.beginPath(); x.arc(cx, c.height / 2, 16, 0, TAU); x.fill(); });
  x.globalAlpha = 1; x.fillStyle = '#232b2e'; const uw = 720, ux = (c.width - uw) / 2; x.beginPath(); x.roundRect(ux, c.height / 2 - 30, uw, 60, 30); x.fill();
  x.fillStyle = '#9fb2b5'; x.font = '500 30px Inter'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('skinslist.app', c.width / 2, c.height / 2 + 1);
  const barT = new THREE.CanvasTexture(c); barT.colorSpace = THREE.SRGBColorSpace;
  const frame = new THREE.Mesh(roundRect(w + 0.08, h + bar + 0.08, 0.07), new THREE.MeshPhysicalMaterial({ color: '#12181a', roughness: 0.3, metalness: 0.4, clearcoat: 1 }));
  frame.position.set(0, bar / 2, -0.01); g.add(frame);
  const barM = new THREE.Mesh(new THREE.PlaneGeometry(w, bar), new THREE.MeshBasicMaterial({ map: barT, toneMapped: false })); barM.position.set(0, h / 2 + bar / 2, 0); g.add(barM);
  const screenT = new THREE.Texture(); screenT.colorSpace = THREE.SRGBColorSpace;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: screenT, toneMapped: false })); g.add(scr);
  g.userData = { screenT, scr, w, h };
  g.visible = false; scene.add(g);
  return g;
}
// a phone mockup: dark slab + the captured screen with alpha
function makePhone(tex) {
  const img = tex.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
  for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) if (d[(y * c.width + xx) * 4 + 3] > 200) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const ph = 1.35, k = ph / (y1 - y0), pw = (x1 - x0) * k;
  const g = new THREE.Group();
  const slab = new THREE.Mesh(new RoundedBoxGeometry(pw * 0.99, ph * 0.99, 0.045, 4, 0.06), new THREE.MeshPhysicalMaterial({ color: '#1a2124', roughness: 0.3, metalness: 0.5, clearcoat: 1 }));
  slab.position.z = -0.025; g.add(slab);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(img.width * k, img.height * k), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  face.position.set((img.width / 2 - (x0 + x1) / 2) * k, -(img.height / 2 - (y0 + y1) / 2) * k, 0.001); face.renderOrder = 3; g.add(face);
  g.visible = false; scene.add(g);
  return g;
}

// ------------------------------------------------------------------ skins on stage
// film sizes: [height of the picture in metres, height it stands at]
const FS = {
  drifter: [1.92, 0.08], azure: [1.86, 0.08], gilded: [1.92, 0.08], courier: [1.42, 0.62], void: [1.62, 0.36], carbon: [1.25, 0.72],
  ridge: [1.0, 0.98], wraith: [1.06, 0.9], kitwire: [0.9, 1.04], warden: [0.92, 1.02], glacier: [0.78, 1.14], ironveil: [0.72, 1.2], flynight: [0.66, 1.24]
};
const C = {}; // id -> { c: Cutout, stand, shadow, case }

// ------------------------------------------------------------------ overlays (2D)
const ovA = document.createElement('canvas'); ovA.width = W; ovA.height = H; const gA = ovA.getContext('2d');
const ovB = document.createElement('canvas'); ovB.width = W; ovB.height = H; const gB = ovB.getContext('2d');
const texA = new THREE.CanvasTexture(ovA); texA.premultiplyAlpha = true; texA.minFilter = THREE.LinearFilter; texA.generateMipmaps = false;
const texB = new THREE.CanvasTexture(ovB); texB.premultiplyAlpha = true; texB.minFilter = THREE.LinearFilter; texB.generateMipmaps = false;
const S = H / 1080; // design units are 1080p

// ------------------------------------------------------------------ post
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.5, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, tOv: { value: texA }, tAdd: { value: texB }, uRes: { value: new THREE.Vector2(W, H) }, uTime: { value: 0 },
    uFlash: { value: 0 }, uBurn: { value: 0 }, uBurnDir: { value: new THREE.Vector2(1, 0.25) }, uLetter: { value: 1 }, uFade: { value: 0 }, uWhite: { value: 0 },
    uCA: { value: 0.002 }, uVig: { value: 0.5 }, uGrain: { value: 0.028 }, uZoom: { value: 1 }, uSat: { value: 1 }, uExpo: { value: 1 }, uFrame: { value: 0 },
    uFlick: { value: 1 }, uWarm: { value: 1 }, uContrast: { value: 1.04 }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, tOv, tAdd; uniform vec2 uRes, uBurnDir; uniform float uTime, uFlash, uBurn, uLetter, uFade, uWhite, uCA, uVig, uGrain, uZoom, uSat, uExpo, uFrame, uFlick, uWarm, uContrast;
varying vec2 vUv;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  float ar = uRes.x / uRes.y;
  float fr = floor(uTime * 24.0);
  vec2 uv = (vUv - 0.5) / uZoom + 0.5;
  uv += vec2(h21(vec2(fr, 1.0)) - 0.5, h21(vec2(fr, 2.0)) - 0.5) * vec2(0.0016, 0.0026) * uFlash;
  vec2 dc = uv - 0.5;
  float ca = uCA * (1.0 + uFlash * 1.5) * (0.4 + dot(dc, dc) * 3.0);
  vec3 col = vec3(texture2D(tDiffuse, uv + dc * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dc * ca).b);
  if (uFlash > 0.001) {
    vec2 px = 1.7 / uRes;
    vec3 bl = (texture2D(tDiffuse, uv + px).rgb + texture2D(tDiffuse, uv - px).rgb + texture2D(tDiffuse, uv + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, uv + vec2(-px.x, px.y)).rgb) * 0.25;
    col = mix(col, bl, 0.55 * uFlash);
  }
  col *= uExpo;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += vec3(-0.005, 0.02, 0.03) * (1.0 - smoothstep(0.0, 0.45, l)) * (1.0 - uFlash);
  col += vec3(0.035, 0.012, -0.02) * smoothstep(0.55, 1.0, l) * uWarm * (1.0 - uFlash);
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uContrast + 0.5;
  if (uFlash > 0.001) {
    float lf = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 sep = vec3(lf * 1.08 + 0.035, lf * 0.94 + 0.02, lf * 0.72 + 0.005);
    sep = (sep - 0.5) * 1.1 + 0.5;
    sep *= 1.0 + (h21(vec2(fr, 7.0)) - 0.5) * 0.1 * uFlick;
    float sx = h21(vec2(fr, 11.0)), sx2 = h21(vec2(fr, 13.0));
    sep += smoothstep(0.0014, 0.0, abs(uv.x - sx)) * step(0.55, h21(vec2(fr, 12.0))) * 0.22;
    sep += smoothstep(0.0008, 0.0, abs(uv.x - sx2)) * step(0.7, h21(vec2(fr, 14.0))) * 0.16;
    sep -= smoothstep(0.93, 0.985, vn(uv * vec2(ar, 1.0) * 85.0 + fr * 13.17)) * 0.3;
    vec2 q = (vUv - 0.5) * vec2(ar, 1.0);
    float hw = mix(ar * 0.5, 0.5 * 4.0 / 3.0 * 0.94, uFrame), hh = mix(0.5, 0.47, uFrame);
    vec2 dd = abs(q) - vec2(hw, hh) + 0.035; float box = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.035;
    float mask = 1.0 - smoothstep(-0.003, 0.003, box);
    float v = 1.0 - smoothstep(0.45, 1.05, length(q / vec2(hw, hh)) * 0.75);
    sep *= mix(1.0, v, 0.75);
    sep = sep * mask + (1.0 - mask) * vec3(0.012, 0.01, 0.008);
    col = mix(col, sep, uFlash);
  }
  vec4 o = texture2D(tOv, vUv); col = col * (1.0 - o.a) + o.rgb;
  col += texture2D(tAdd, vUv).rgb;
  vec2 vq = vUv - 0.5; col *= mix(1.0, smoothstep(0.9, 0.22, length(vq * vec2(1.0, 0.82))), uVig);
  float gr = h21(vUv * uRes + fract(uTime * 7.13) * vec2(91.7, 37.3)) - 0.5;
  col += gr * (uGrain + uFlash * 0.05) * (0.45 + 0.55 * (1.0 - l));
  if (uBurn > 0.001) {
    float n = fbm(vUv * vec2(ar, 1.0) * 2.2 + vec2(uTime * 0.7, -uTime * 0.45));
    float side = dot(vUv - 0.5, normalize(uBurnDir)) + 0.5;
    float b = smoothstep(1.15 - uBurn * 1.7, 1.15 - uBurn * 1.7 + 0.45, side + n * 0.55);
    vec3 bc = mix(vec3(1.0, 0.32, 0.06), vec3(1.0, 0.93, 0.78), smoothstep(0.35, 1.0, b));
    col += bc * b * 1.5;
    col = mix(col, vec3(1.0, 0.95, 0.86), smoothstep(0.82, 1.0, uBurn) * 0.92);
  }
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

// ------------------------------------------------------------------ assets
const P = {}; // panels
let seqImg = null, seqIdx = -1;
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function boot() {
  await Promise.all(['300', '400', '500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Lexend`)));
  await document.fonts.load('500 30px Inter');
  const loader = new THREE.TextureLoader();
  await Promise.all(SKINS.map(async (s) => {
    const tex = await loadCutout(A(s.cut), loader);
    const c = new Cutout(s, tex, { rimAmt: 0.75, bustFade: s.bust ? 0.16 : 0 });
    c.attachFx(scene);
    scene.add(c.root);
    const [hgt, base] = FS[s.id];
    const stand = makeStand(s.accent, base > 0.2 ? base : 0); scene.add(stand);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.renderOrder = 2; scene.add(sh);
    const cs = makeCase(); scene.add(cs);
    C[s.id] = { c, stand, sh, cs, hgt, base };
  }));
  const tx = {};
  const names = ['grid', 'grid_search', 'grid_filter', 'profile', 'profile_progress', 'checkout', 'trending', 'phone0', 'phone1', 'phone2', 'phone3', 'phone4', 'phone5'];
  await Promise.all(names.map(async (n) => { tx[n] = await loadTex(`assets/${n}.png`); }));
  P.browser = makeBrowser(3.2);
  P.search = makePanel(tx.grid_search, 3.4);
  P.filter = makePanel(tx.grid_filter, 3.4, [0, 1205 / 1983]);
  P.grid = makePanel(tx.grid, 3.6, [0, 0.52]);
  P.profile = makePanel(tx.profile, 3.4);
  P.progress = makePanel(tx.profile_progress, 3.4);
  P.checkout = makePanel(tx.checkout, 3.4);
  P.trending = makePanel(tx.trending, 3.4);
  P.phones = [0, 1, 2, 3, 4, 5].map((i) => makePhone(tx['phone' + i]));
  // cutout stand-in for the pop out of the grid card
  renderer.compile(scene, camera);
}

// ------------------------------------------------------------------ per frame helpers
let post;
const bubbles = []; // { ch, text, t0, t1 }
function resetAll() {
  for (const id in C) {
    const o = C[id];
    o.c.root.visible = false; o.stand.visible = false; o.sh.visible = false; o.cs.visible = false;
    o.c.actions.length = 0; o.c._fired.clear(); o.c.setLook(0, 0);
    o.c.projectile.visible = false; o.c.handSlipper.visible = false; o.c.stars.visible = false;
    const u = o.c.u; u.uTint.value.setRGB(1, 1, 1); u.uSil.value = 0; u.uRim.value = 0.75; u.uSheen.value = 0; u.uFade.value = 1; u.uFlash.value = 0;
    u.uBustFade.value = o.c.skin.bust ? 0.16 : 0; o.stand.userData.ringM.emissiveIntensity = 2.2;
    o.c.root.rotation.set(0, 0, 0); o.c.mesh.renderOrder = 2;
  }
  Object.values(P).flat().forEach((g) => { g.visible = false; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); });
  coin.visible = false;
  shaft.visible = false; pool.visible = false; dust.visible = false; bokeh.visible = false;
  sweep.intensity = 0;
  hemi.intensity = 0.6; key.intensity = 2.2; rimA.intensity = 2.5; rimB.intensity = 1.4;
  scene.environmentIntensity = 0.35;
  skyU.uAmt.value = 1;
  scene.fog.density = 0.03;
  mirror.visible = true; floor.visible = true; floorMat.opacity = 0.8;
  glassMat.uniforms.uI.value = 1;
  bubbles.length = 0;
  post = { flash: 0, burn: 0, burnDir: [1, 0.25], letter: 1, fade: 0, white: 0, ca: 0.002, vig: 0.5, grain: 0.028, zoom: 1, sat: 1, expo: 1, frame: 0, flick: 1, warm: 1, contrast: 1.04, bloom: 0.55, bloomR: 0.5, bloomT: 0.82, exposure: 1 };
  ov.length = 0;
}
// put a skin on stage: x, z on the floor, facing yaw
function show(id, x, z, yaw = 0, opts = {}) {
  const o = C[id], c = o.c;
  const hgt = o.hgt * (opts.scale || 1), base = opts.base ?? o.base;
  c.root.visible = true;
  c.root.position.set(x, base, z);
  c.root.scale.setScalar(hgt);
  c.root.rotation.y = yaw;
  if (opts.stand !== false) { o.stand.visible = true; o.stand.position.set(x, 0, z); o.stand.rotation.y = yaw; }
  if (!c.skin.bust && opts.shadow !== false) { o.sh.visible = true; o.sh.position.set(x, base + 0.004, z); o.sh.scale.set(c.aspect * hgt * 0.9, 0.5, 1); o.sh.rotation.z = -yaw; }
  if (opts.case) { o.cs.visible = true; o.cs.position.set(x, 0, z); o.cs.rotation.y = yaw; }
  return c;
}
// turn the picture towards the camera (amount 0..1) so it never reads as flat
function face(c, amt = 1) {
  const p = c.root.getWorldPosition(new THREE.Vector3());
  const want = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
  let d = want - c.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  c.setLook(clamp(d * amt, -1.2, 1.2), 0);
}
function cam(pos, tgt, fov = 35, roll = 0, shake = 0, t = 0, seed = 1) {
  const s = shake;
  camera.position.set(pos.x + fbm(t * 0.7, seed) * 0.03 * s, pos.y + fbm(t * 0.8, seed + 3) * 0.022 * s, pos.z + fbm(t * 0.5, seed + 7) * 0.02 * s);
  camera.fov = fov; camera.updateProjectionMatrix();
  camera.lookAt(tgt.x + fbm(t * 0.9, seed + 11) * 0.025 * s, tgt.y + fbm(t * 0.85, seed + 13) * 0.02 * s, tgt.z);
  camera.rotateZ(roll + fbm(t * 0.6, seed + 17) * 0.004 * s);
  camera.updateMatrixWorld();
}
function proj(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, z: p.z }; }
function shaftAt(x, z, i) { shaft.visible = i > 0.001; shaft.position.set(x, 7, z); shaft.material.uniforms.uI.value = i; pool.visible = i > 0.001; pool.position.set(x, 0.004, z); pool.material.opacity = i * 0.7; dust.material.uniforms.uAxis.value.set(x, 0, z); }
function evalChars(ct) { for (const s of SKINS) if (C[s.id].c.root.visible) C[s.id].c.evaluate(ct); }
function sayOn(c, act, from, to, text) { bubbles.push({ c, text, t0: from, t1: to }); }

// ------------------------------------------------------------------ overlay drawing
const ov = []; // queued draw calls: fn(gA, gB)
function txt(g, s, x, y, { size = 40, weight = 500, color = '#fff', align = 'center', track = 0, alpha = 1, font = 'Lexend', base = 'alphabetic', shadow = 0, shadowColor = 'rgba(0,0,0,0.6)' } = {}) {
  g.save(); g.globalAlpha = alpha; g.font = `${weight} ${size * S}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.letterSpacing = `${track * size * S}px`;
  if (shadow) { g.shadowColor = shadowColor; g.shadowBlur = shadow * S; }
  // canvas letterSpacing also pads the end: nudge centred text back
  const dx = align === 'center' ? (track * size * S) / 2 : 0;
  g.fillText(s, x + dx, y); g.restore();
}
function kicker(t, t0, t1, num, word) {
  const a = env(t, t0, t0 + 0.25, t1 - 0.22, t1); if (a <= 0) return;
  const slide = (1 - eout((t - t0) / 0.4)) * 30 * S;
  ov.push((g) => {
    const x = 150 * S - slide, y = H * 0.775;
    g.save(); g.globalAlpha = a;
    g.fillStyle = '#45d6d9'; g.fillRect(x, y - 40 * S, 46 * S * eout((t - t0) / 0.5), 2 * S);
    txt(g, num, x + 58 * S, y - 33 * S, { size: 18, weight: 500, color: '#7ff0ef', align: 'left', track: 0.3 });
    txt(g, word, x, y + 24 * S, { size: 54, weight: 600, align: 'left', track: 0.08, shadow: 24 });
    g.restore();
  });
}
function centerLine(t, t0, t1, s, y = 0.79, size = 34) {
  const a = env(t, t0, t0 + 0.2, t1 - 0.18, t1); if (a <= 0) return;
  const tr = lerp(0.62, 0.45, eout((t - t0) / (t1 - t0)));
  ov.push((g) => txt(g, s, W / 2, H * y, { size, weight: 300, track: tr, alpha: a * 0.92, shadow: 20 }));
}
function bubbleDraw(t) {
  for (const b of bubbles) {
    const a = env(t, b.t0, b.t0 + 0.12, b.t1 - 0.15, b.t1); if (a <= 0 || !b.c.root.visible) continue;
    const p = proj(b.c.headWorld(new THREE.Vector3(), 0.12));
    if (p.z > 1) continue;
    const pop = 0.6 + 0.4 * eout((t - b.t0) / 0.18) + Math.sin(clamp((t - b.t0) / 0.3) * Math.PI) * 0.08;
    ov.push((g) => {
      g.font = `500 ${30 * S}px Lexend`; const w = g.measureText(b.text).width + 44 * S, h = 60 * S;
      const top = H * 0.128 + 18 * S, bot = H * 0.872 - 18 * S;
      const bx = clamp(p.x + 40 * S, w / 2 + 30 * S, W - w / 2 - 30 * S), by = clamp(p.y - 30 * S, top + h, bot);
      g.save(); g.globalAlpha = a; g.translate(bx, by); g.scale(pop, pop);
      g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 24 * S; g.shadowOffsetY = 8 * S;
      g.fillStyle = '#f4fbfb'; g.beginPath(); g.roundRect(-w / 2, -h, w, h, 22 * S); g.fill();
      g.beginPath(); g.moveTo(-w / 2 + 24 * S, -2 * S); g.lineTo(-w / 2 + 6 * S, 18 * S); g.lineTo(-w / 2 + 50 * S, -2 * S); g.fill();
      g.shadowColor = 'transparent'; g.fillStyle = '#0f2427'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.text, 0, -h / 2 + 1 * S);
      g.restore();
    });
  }
}
function flare(x, y, s, a, col = [140, 245, 240]) {
  if (a <= 0.002) return;
  ov.push((g, gb) => {
    gb.save(); gb.globalCompositeOperation = 'lighter';
    const len = 900 * S * s;
    const lg = gb.createLinearGradient(x - len, 0, x + len, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${0.55 * a})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = lg; gb.fillRect(x - len, y - 2.2 * S, len * 2, 4.4 * S);
    gb.fillRect(x - len * 0.5, y - 6 * S, len, 12 * S * 0.4);
    const rg = gb.createRadialGradient(x, y, 0, x, y, 120 * S * s);
    rg.addColorStop(0, `rgba(255,255,255,${0.75 * a})`); rg.addColorStop(0.25, `rgba(${col[0]},${col[1]},${col[2]},${0.3 * a})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = rg; gb.fillRect(x - 130 * S * s, y - 130 * S * s, 260 * S * s, 260 * S * s);
    gb.restore();
  });
}

// ------------------------------------------------------------------ the arc of skins
const ORDER = ['carbon', 'warden', 'ridge', 'void', 'kitwire', 'gilded', 'drifter', 'azure', 'courier', 'glacier', 'wraith', 'ironveil', 'flynight'];
function arcPos(i, R = 7, step = 0.15) { const a = (i - 6) * step; return { x: Math.sin(a) * R, z: R - Math.cos(a) * R, yaw: -a }; }

// ------------------------------------------------------------------ shots
// each: [start, end, fn(t, lt, dur)]
const shots = [];
const shot = (t0, t1, fn) => shots.push({ t0, t1, fn });

// A1: darkness, a light flickers on over a silhouette
shot(0, 3.6, (t, lt) => {
  const on = t < 0.55 ? 0 : t < 0.62 ? 1 : t < 0.72 ? 0.15 : t < 0.78 ? 0.9 : t < 0.86 ? 0.25 : 1;
  const ramp = on * (0.5 + 0.5 * rise(t, 0.9, 2.6));
  const c = show('drifter', 0, 0, 0.18);
  c.u.uSil.value = 0.92 - 0.25 * rise(t, 1.5, 3.6); c.u.uRim.value = 1.6 * ramp; c.u.uTint.value.setScalar(0.25 + 0.4 * ramp);
  shaftAt(0, 0.1, ramp); dust.visible = true; dust.material.uniforms.uI.value = 0.6 + 0.6 * ramp;
  hemi.intensity = 0.05; key.intensity = 0; rimA.intensity = 4 * ramp; rimB.intensity = 2 * ramp;
  C.drifter.stand.userData.ringM.emissiveIntensity = 2.2 * ramp;
  skyU.uAmt.value = 0.35 * ramp; scene.environmentIntensity = 0.1;
  cam(lerpV(V(1.1, 0.95, 5.6), V(0.55, 1.2, 3.9), eio(lt / 3.6)), lerpV(V(0, 1.15, 0), V(0, 1.32, 0), eio(lt / 3.6)), 30, 0.01, 0.4, t, 2);
  evalChars(t);
  const top = proj(V(0, 3.6, 0.1)); if (top.y > 0) flare(top.x, Math.max(top.y, H * 0.14), 0.9, ramp * 0.6);
  post.fade = 1 - rise(t, 0.5, 1.4) * 0.999;
  post.bloom = 0.7;
});
// A2: closer, the light rises, goggles glow
shot(3.6, 7.0, (t, lt) => {
  const c = show('drifter', 0, 0, 0.18);
  const k = rise(t, 3.6, 6.2);
  c.u.uSil.value = 0.55 - 0.45 * k; c.u.uRim.value = 1.4; c.u.uTint.value.setScalar(0.55 + 0.4 * k);
  shaftAt(0, 0.1, 1); dust.visible = true;
  hemi.intensity = 0.15 + 0.35 * k; key.intensity = 0.4 + 1.2 * k; rimA.intensity = 4; rimB.intensity = 2;
  skyU.uAmt.value = 0.5;
  const a = lerp(0.55, -0.15, eio(lt / 3.4)), r = lerp(1.55, 1.25, eio(lt / 3.4));
  cam(V(Math.sin(a) * r, lerp(1.62, 1.72, lt / 3.4), Math.cos(a) * r), V(0, 1.7, 0), 28, 0, 0.5, t, 3);
  face(c, 0.7);
  evalChars(t);
  post.bloom = 0.85; post.bloomT = 0.75;
  post.burn = rise(t, 6.25, 6.98);
});
// B1-B3: the memory (sepia, 4:3, projector)
function memoryLook() {
  post.flash = 1; post.frame = 1; post.letter = 0;
  bokeh.visible = true; bokeh.material.uniforms.uI.value = 1;
  hemi.intensity = 0.9; key.intensity = 2.4; rimA.intensity = 1.6; rimB.intensity = 1;
  skyU.uAmt.value = 1.2; post.bloom = 0.8; post.bloomT = 0.7; post.grain = 0.03;
}
shot(7.0, 11.0, (t, lt) => {
  memoryLook();
  const c = show('flynight', 0, 0, 0);
  c.play('hello', 7.25); c.play('wave', 9.75);
  cam(lerpV(V(0.25, 1.5, 2.2), V(0.08, 1.52, 1.75), eio(lt / 4)), V(0, 1.5, 0), 34, 0, 1.4, t, 4);
  face(c, 0.8);
  evalChars(t);
  post.burn = 1 - rise(t, 7.0, 7.55);
});
shot(11.0, 14.5, (t, lt) => {
  memoryLook();
  const ct = 11 + (t - 11) * 0.38;
  const c = show('carbon', 0, 0, 0);
  c.play('hello', 11.05);
  const a = lerp(-0.5, 0.25, eio(lt / 3.5));
  cam(V(Math.sin(a) * 2.2, lerp(0.55, 0.8, lt / 3.5), Math.cos(a) * 2.2), V(0, 1.45, 0), 32, -0.02, 1, t, 5);
  face(c, 0.8);
  evalChars(ct);
});
shot(14.5, 19.5, (t, lt) => {
  memoryLook();
  bokeh.material.uniforms.uI.value = 0.5;
  hemi.intensity = 0.5; key.intensity = 1.4; rimA.intensity = 2.6;
  const c = show('void', 0, 0, 0);
  c.u.uTint.value.setScalar(0.95);
  cam(lerpV(V(0, 1.55, 3.2), V(0, 1.68, 1.15), eio(lt / 4.2)), lerpV(V(0, 1.45, 0), V(0, 1.68, 0), eio(lt / 4.2)), lerp(32, 26, lt / 4.2), 0, 0.8, t, 6);
  evalChars(t);
  post.flick = 1 + 3 * rise(t, 17.4, 18.4);
  post.burn = rise(t, 18.15, 18.95); post.burnDir = [-1, -0.3];
  post.fade = t > 19.12 ? 1 : 0;
});
// C1: the logo
shot(19.5, 22.05, (t, lt) => {
  coin.visible = true;
  const k = expo(lt / 1.7);
  coin.position.set(0, 1.4 + Math.sin(lt * 1.3) * 0.02, 0);
  coin.rotation.set(0.04, -12 * (1 - k) + Math.sin(lt * 0.8) * 0.06, 0);
  coin.scale.setScalar(0.33 * (0.85 + 0.15 * k));
  sweep.position.set(lerp(-2.4, 2.4, rise(lt, 0.05, 1.6)), 1.8, 1.6); sweep.intensity = 6 * env(lt, 0, 0.2, 1.5, 2.2);
  hemi.intensity = 0.3; key.intensity = 1.2; rimA.intensity = 3; scene.environmentIntensity = 0.6;
  cam(lerpV(V(0, 1.34, 3.6), V(0, 1.36, 3.15), eio(lt / 2.55)), V(0, 1.3, 0), 30, 0, 0.15, t, 7);
  const c0 = proj(V(0, 1.4, 0));
  flare(c0.x + lerp(-260, 260, rise(lt, 0.1, 1.5)) * S, c0.y - 120 * S, 1.1, env(lt, 0.15, 0.5, 1.2, 1.7) * 0.8);
  const ta = env(t, 20.55, 20.85, 21.75, 22.05);
  if (ta > 0) {
    const tr = lerp(0.62, 0.34, eout((t - 20.55) / 1.4));
    ov.push((g, gb) => {
      txt(g, 'SKINS LIST', W / 2, H * 0.775, { size: 72, weight: 600, track: tr, alpha: ta, shadow: 40, shadowColor: 'rgba(69,214,217,0.55)' });
      g.save(); g.globalAlpha = ta * 0.8; g.fillStyle = '#45d6d9'; const lw = 180 * S * eout((t - 20.6) / 0.8); g.fillRect(W / 2 - lw / 2, H * 0.775 + 28 * S, lw, 2 * S); g.restore();
    });
  }
  post.bloom = 0.5; post.bloomT = 0.9;
});
// C2: every character (three faces)
const faceShot = (t0, t1, id, from, to, seed) => shot(t0, t1, (t, lt) => {
  const c = show(id, 0, 0, 0);
  const hy = C[id].base + C[id].hgt * byId[id].hy, hx = (byId[id].hx - 0.5) * c.aspect * C[id].hgt;
  const k = eout(lt / (t1 - t0));
  cam(V(hx + lerp(from[0], to[0], k), hy + lerp(from[1], to[1], k), lerp(from[2], to[2], k)), V(hx, hy - 0.04, 0), 30, lerp(0.03, -0.01, k), 0.4, t, seed);
  evalChars(t);
  centerLine(t, 22.08, 23.42, 'EVERY CHARACTER');
  post.bloom = 0.7;
});
faceShot(22.05, 22.51, 'kitwire', [0.35, 0.02, 1.25], [0.22, 0.0, 1.08], 8);
faceShot(22.51, 22.96, 'ironveil', [-0.3, 0.0, 1.1], [-0.18, 0.02, 0.95], 9);
faceShot(22.96, 23.42, 'glacier', [0.05, 0.05, 1.15], [0.16, 0.0, 0.98], 10);
// C3: every outfit
shot(23.42, 24.13, (t, lt) => {
  const c = show('gilded', 0, 0, 0);
  const k = eio(lt / 0.71);
  cam(V(0.55, lerp(0.55, 1.45, k), 1.55), V(0, lerp(0.75, 1.5, k), 0), 32, 0.02, 0.3, t, 11);
  face(c, 0.6); evalChars(t);
  centerLine(t, 23.45, 24.85, 'EVERY OUTFIT');
  post.bloom = 0.65;
});
shot(24.13, 24.85, (t, lt) => {
  const c = show('wraith', 0, 0, 0);
  const k = eio(lt / 0.72);
  cam(V(lerp(-0.75, -0.25, k), 1.4, 1.3), V(lerp(-0.2, 0.05, k), 1.38, 0), 32, -0.02, 0.3, t, 12);
  face(c, 0.6); evalChars(t);
  centerLine(t, 23.45, 24.85, 'EVERY OUTFIT');
});
// C4: all in one glass case
shot(24.85, 27.0, (t, lt) => {
  ORDER.forEach((id, i) => { const p = arcPos(i); const c = show(id, p.x, p.z, p.yaw, { case: true }); c.u.uSheen.value = 0.25; c.u.uSheenPos.value = lerp(-0.6, 2.2, ((lt * 0.6 + i * 0.07) % 1.4) / 1.4); });
  const k = eio(lt / 2.15);
  cam(lerpV(V(0, 0.55, 4.0), V(0, 3.3, 11.8), k), lerpV(V(0, 1.45, 0.5), V(0, 1.15, 2.0), k), lerp(36, 40, k), 0, 0.2, t, 13);
  scene.fog.density = 0.022; skyU.uAmt.value = 1.3;
  shaftAt(0, 0, 0.6); dust.visible = true; dust.material.uniforms.uI.value = 0.5;
  evalChars(t);
  post.bloom = 0.7;
});
// D1: step closer, they move
shot(27.0, 31.6, (t, lt) => {
  const c = show('drifter', 0, 0, 0.1);
  c.play('wave', 30.3);
  shaftAt(0, 0.1, 0.8); dust.visible = true;
  const k = eio(lt / 4.6);
  const a = lerp(-0.55, 0.12, k), r = lerp(4.8, 3.05, eio(clamp(lt / 3.0)));
  cam(V(Math.sin(a) * r, lerp(1.3, 1.62, k), Math.cos(a) * r), V(0, lerp(1.2, 1.55, k), 0), 32, 0, 0.35, t, 14);
  face(c, 0.75); evalChars(t);
  sayOn(c, null, 30.4, 31.6, 'Hey there!');
});
shot(31.6, 33.0, (t, lt) => {
  const c = show('azure', 0, 0, 0);
  c.play('dance', 31.0);
  cam(V(lerp(1.6, 0.7, eio(lt / 1.4)), 0.95, 3.7), V(0, 1.42, 0), 30, -0.04, 0.4, t, 15);
  face(c, 0.8); evalChars(t);
  sayOn(c, null, 31.7, 33.0, '♪ ♫ ♪');
  skyU.uAmt.value = 1.4;
});
shot(33.0, 34.4, (t, lt) => {
  const c = show('ridge', 0, 0, 0);
  c.play('salute', 32.95);
  cam(lerpV(V(0, 1.75, 2.6), V(0, 1.78, 2.0), eio(lt / 1.4)), V(0, 1.68, 0), 30, 0, 0.4, t, 16);
  evalChars(t);
  sayOn(c, null, 33.15, 34.4, 'Reporting in!');
});
shot(34.4, 36.0, (t, lt) => {
  const c = show('courier', 0, 0, 0);
  c.play('spin', 34.5);
  const a = lerp(0.5, -0.35, eio(lt / 1.6)) - rise(lt, 1.3, 1.6) * 0.6;
  cam(V(Math.sin(a) * 2.9, 1.62, Math.cos(a) * 2.9), V(0, 1.55, 0), 31, lerp(0.05, -0.06, lt / 1.6), 0.4, t, 17);
  evalChars(t);
  post.white = 0.35 * rise(t, 35.85, 36.0);
});
// E1a: the live site in a browser
shot(36.0, 38.35, (t, lt) => {
  const b = P.browser; b.visible = true; b.position.set(0, 1.6, 0); b.rotation.y = -0.08;
  const sTime = 0.25 + lt, idx = clamp(Math.floor(sTime * 20), 0, 163);
  if (idx !== seqIdx) { seqIdx = idx; b.userData.screenT.image = seqImg; b.userData.screenT.needsUpdate = true; }
  const k = eio(lt / 2.35);
  cam(lerpV(V(2.5, 2.25, 4.8), V(0.45, 1.72, 3.35), k), lerpV(V(0, 1.55, 0), V(0.1, 1.62, 0), k), 35, 0.01, 0.25, t, 18);
  hemi.intensity = 0.4; skyU.uAmt.value = 1.1;
  post.white = 0.35 * (1 - rise(t, 36.0, 36.25));
  kicker(t, 36.55, 38.35, '01', 'BROWSE');
  post.bloom = 0.45; post.bloomT = 0.88;
});
// E1b: search, then filter
shot(38.35, 39.75, (t, lt) => {
  const a = P.search, f = P.filter;
  a.visible = f.visible = true; a.position.set(0, 1.6, 0); f.position.set(0, 1.6, 0.003);
  const x = rise(t, 39.0, 39.14);
  f.userData.face.material.opacity = x; f.children[0].visible = false;
  a.userData.face.material.opacity = 1 - x * 0.999;
  const k = eio(lt / 1.4);
  cam(V(lerp(-1.0, 0.25, k), 1.95, 2.25), V(lerp(-0.7, 0.35, k), 1.85, 0), 34, 0, 0.2, t, 19);
  kicker(t, 38.4, 39.05, '02', 'SEARCH');
  kicker(t, 39.08, 39.75, '03', 'FILTER');
  post.bloom = 0.4; post.bloomT = 0.9;
});
// E1c: a skin steps out of its card
shot(39.75, 42.6, (t, lt) => {
  const g = P.grid; g.visible = true; g.position.set(0, 1.6, 0);
  const cardX = (0.378 - 0.5) * 3.6, cardY = 1.6 + (0.5 - 0.219 / 0.52) * g.userData.h;
  const k = eio(rise(t, 40.0, 41.1));
  const c = show('kitwire', 0, 0, 0, { stand: false, shadow: false });
  c.mesh.renderOrder = 5;
  const h0 = 0.55, h1 = 1.0;
  c.root.scale.setScalar(lerp(h0, h1, k));
  c.root.position.set(lerp(cardX, cardX + 0.25, k), lerp(cardY - 0.32, 1.12, k), lerp(0.02, 1.1, k));
  c.u.uBustFade.value = 0.2;
  c.u.uSheen.value = 0.6 * env(t, 40.0, 40.4, 40.9, 41.4); c.u.uSheenPos.value = lerp(-0.5, 2, rise(t, 40.0, 41.2));
  c.play('hello', 41.15);
  const kc = eio(lt / 2.85);
  cam(lerpV(V(-0.2, 1.75, 2.9), V(0.35, 1.45, 2.55), kc), lerpV(V(-0.3, 1.65, 0), V(-0.05, 1.5, 0.9), kc), 34, 0, 0.25, t, 20);
  evalChars(t);
  sayOn(c, null, 41.35, 42.6, 'Hello, human.');
  kicker(t, 39.85, 42.6, '04', 'UP CLOSE');
  post.bloom = 0.6; post.bloomT = 0.82;
  const p = proj(V(cardX, cardY, 0.05)); flare(p.x, p.y, 0.8, env(t, 40.0, 40.2, 40.5, 40.9) * 0.9);
});
// E2a: six phones in an arc
shot(42.6, 44.25, (t, lt) => {
  P.phones.forEach((ph, i) => { const a = (i - 2.5) * 0.36; ph.visible = true; ph.position.set(Math.sin(a) * 3.4, 1.45 + (i % 2) * 0.06, 3.4 - Math.cos(a) * 3.4); ph.rotation.y = -a; });
  const k = eio(lt / 1.65);
  cam(V(lerp(-1.2, 0.9, k), 1.6, lerp(2.55, 2.35, k)), V(lerp(-1.0, 1.1, k), 1.45, 0.3), 36, 0, 0.2, t, 21);
  kicker(t, 42.95, 44.25, '05', 'TRENDING');
  post.bloom = 0.45; post.bloomT = 0.9;
});
// E2b: the next drop
shot(44.25, 47.6, (t, lt) => {
  const c = show('glacier', 0, 0, 0);
  c.u.uSil.value = 1 - 0.25 * rise(t, 46.8, 47.6); c.u.uRim.value = 2.2;
  hemi.intensity = 0.05; key.intensity = 0; rimA.intensity = 5; rimB.intensity = 3; scene.environmentIntensity = 0.1;
  shaftAt(0, -0.2, 0.7); dust.visible = true;
  cam(lerpV(V(0.2, 1.3, 3.6), V(0.0, 1.5, 2.75), eio(lt / 3.35)), V(0, 1.42, 0), 32, 0, 0.3, t, 22);
  evalChars(t);
  const a = env(t, 44.45, 44.75, 47.3, 47.6);
  if (a > 0) {
    const left = Math.max(0, 10 * 86400 + 6 * 3600 + 41 * 60 + 9 - (t - 44.25));
    const d = Math.floor(left / 86400), hh = Math.floor((left % 86400) / 3600), mm = Math.floor((left % 3600) / 60), ss = Math.floor(left % 60);
    const pad = (n) => String(n).padStart(2, '0');
    ov.push((g) => {
      const x = W * 0.66, y = H * 0.42;
      txt(g, 'NEXT DROP', x, y - 70 * S, { size: 20, weight: 500, color: '#7ff0ef', align: 'left', track: 0.4, alpha: a });
      txt(g, 'Glacier Fang', x, y, { size: 58, weight: 600, align: 'left', alpha: a, shadow: 30 });
      [[d, 'DAYS'], [pad(hh), 'HOURS'], [pad(mm), 'MIN'], [pad(ss), 'SEC']].forEach(([v, l], i) => {
        const bx = x + i * 118 * S, by = y + 40 * S;
        g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(28,36,39,0.78)'; g.strokeStyle = 'rgba(127,240,239,0.18)'; g.lineWidth = 1.5 * S;
        g.beginPath(); g.roundRect(bx, by, 104 * S, 104 * S, 20 * S); g.fill(); g.stroke(); g.restore();
        txt(g, String(v), bx + 52 * S, by + 60 * S, { size: 42, weight: 600, alpha: a });
        txt(g, l, bx + 52 * S, by + 88 * S, { size: 13, weight: 500, color: '#8fa3a6', track: 0.25, alpha: a });
      });
    });
  }
});
// E3a/b: profile, progress
shot(47.6, 49.15, (t, lt) => {
  const p = P.profile; p.visible = true; p.position.set(0, 1.6, 0); p.rotation.y = 0.12;
  const k = eio(lt / 1.55);
  cam(V(lerp(-1.6, -0.9, k), 1.8, 1.7), V(lerp(-1.3, -0.75, k), 1.72, 0), 34, 0.01, 0.2, t, 23);
  kicker(t, 47.95, 49.15, '06', 'PROFILE');
  post.bloom = 0.4; post.bloomT = 0.9;
});
shot(49.15, 50.5, (t, lt) => {
  const p = P.progress; p.visible = true; p.position.set(0, 1.6, 0); p.rotation.y = -0.1;
  const k = eio(lt / 1.35);
  cam(V(lerp(0.0, 0.7, k), 1.78, lerp(2.85, 2.55, k)), V(lerp(0.3, 0.65, k), 1.68, 0), 34, -0.01, 0.2, t, 24);
  kicker(t, 49.2, 50.5, '07', 'PROGRESS');
  post.bloom = 0.4; post.bloomT = 0.9;
});
// E3c: one tap checkout
shot(50.5, 55.0, (t, lt) => {
  const p = P.checkout; p.visible = true; p.position.set(0, 1.6, 0); p.rotation.y = -0.06;
  const bx = (0.76 - 0.5) * 3.4, by = 1.6 + (0.5 - 0.807) * p.userData.h;
  const k1 = eio(rise(t, 50.5, 52.2)), k2 = eio(rise(t, 52.7, 55.0));
  const pos = lerpV(lerpV(V(-0.4, 1.9, 3.2), V(bx - 0.3, by + 0.2, 1.85), k1), V(0.2, 1.7, 3.0), k2);
  const tgt = lerpV(lerpV(V(0, 1.6, 0), V(bx - 0.15, by + 0.1, 0), k1), V(0.15, 1.6, 0), k2);
  cam(pos, tgt, 34, 0, 0.2, t, 25);
  kicker(t, 50.6, 52.6, '08', 'ONE TAP');
  const bp = proj(V(bx, by, 0));
  const tap = t - 52.3;
  if (tap > -0.25 && tap < 0.9) {
    ov.push((g, gb) => {
      g.save();
      if (tap < 0) { g.globalAlpha = 1 + tap / 0.25; g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(bp.x, bp.y, (26 + tap * 30) * S, 0, TAU); g.fill(); }
      else {
        const r = (30 + eout(tap / 0.6) * 160) * S; g.globalAlpha = (1 - clamp(tap / 0.6)) * 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 4 * S; g.beginPath(); g.arc(bp.x, bp.y, r, 0, TAU); g.stroke();
        gb.save(); gb.globalCompositeOperation = 'lighter'; const rg = gb.createRadialGradient(bp.x, bp.y, 0, bp.x, bp.y, 340 * S);
        rg.addColorStop(0, `rgba(120,255,250,${0.5 * (1 - clamp(tap / 0.5))})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); gb.fillStyle = rg; gb.fillRect(bp.x - 340 * S, bp.y - 340 * S, 680 * S, 680 * S); gb.restore();
      }
      g.restore();
    });
  }
  // confirmation card + confetti
  const ca = env(t, 52.45, 52.7, 54.6, 55.0);
  if (ca > 0) {
    const pop = 0.85 + 0.15 * eout((t - 52.45) / 0.3);
    ov.push((g) => {
      g.save(); g.globalAlpha = ca; g.translate(W / 2, H * 0.5); g.scale(pop, pop);
      g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 50 * S; g.fillStyle = 'rgba(24,31,34,0.92)'; g.strokeStyle = 'rgba(127,240,239,0.3)'; g.lineWidth = 2 * S;
      g.beginPath(); g.roundRect(-300 * S, -110 * S, 600 * S, 220 * S, 34 * S); g.fill(); g.shadowColor = 'transparent'; g.stroke();
      g.fillStyle = '#45d6d9'; g.beginPath(); g.arc(-190 * S, 0, 52 * S, 0, TAU); g.fill();
      const ck = clamp((t - 52.55) / 0.35);
      g.strokeStyle = '#05282b'; g.lineWidth = 9 * S; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-214 * S, 2 * S); if (ck > 0) g.lineTo(lerp(-214, -196, Math.min(1, ck * 2)) * S, lerp(2, 20, Math.min(1, ck * 2)) * S); if (ck > 0.5) g.lineTo(lerp(-196, -162, (ck - 0.5) * 2) * S, lerp(20, -18, (ck - 0.5) * 2) * S); g.stroke();
      g.restore();
      txt(g, 'Purchase complete', W / 2 - 110 * S * pop, H * 0.5 - 6 * S, { size: 38, weight: 600, align: 'left', alpha: ca });
      txt(g, '2 skins added to your locker', W / 2 - 110 * S * pop, H * 0.5 + 40 * S, { size: 22, weight: 400, color: '#9fb2b5', align: 'left', alpha: ca });
      const ct = t - 52.4;
      if (ct > 0) {
        const cols = ['#45d6d9', '#7ff0ef', '#ffd27a', '#ff6f61', '#eef4f4'];
        for (let i = 0; i < 150; i++) {
          const ang = hash(i * 3.3) * TAU, v = (380 + hash(i * 5.1) * 900) * S;
          const x = bp.x + Math.cos(ang) * v * ct * 0.9, y = bp.y + (Math.sin(ang) * v - 650 * S) * ct + 900 * S * ct * ct;
          const life = 1 - clamp(ct / 2.4);
          g.save(); g.globalAlpha = life; g.translate(x, y); g.rotate(ct * (hash(i) * 10 - 5)); g.fillStyle = cols[i % 5];
          g.fillRect(-5 * S, -8 * S, 10 * S, 16 * S * Math.abs(Math.cos(ct * 6 + i))); g.restore();
        }
      }
    });
  }
  post.bloom = 0.45; post.bloomT = 0.9;
});
// F: attitude. Gilded Hand throws a slipper at Volt Drifter
function comedyTime(t) {
  if (t < 59.1) return t;
  if (t < 61.43) return 59.1 + (t - 59.1) * 0.3;
  if (t < 61.486) return 59.8 + (t - 61.43);
  if (t < 61.82) return 59.856;
  return 59.856 + (t - 61.82);
}
function comedyStage(t) {
  const d = show('drifter', -0.85, 0, 0.32), g = show('gilded', 0.85, 0, -0.32);
  d.play('wave', 55.1);
  g.play('slipper', 57.95, { target: d });
  g.play('dance', 61.62);
  shaftAt(0, 0, 0.5); dust.visible = true; dust.material.uniforms.uI.value = 0.5;
  return { d, g };
}
shot(55.0, 57.9, (t, lt) => {
  const { d, g } = comedyStage(t);
  cam(lerpV(V(0, 1.25, 4.9), V(0, 1.3, 4.2), eio(lt / 2.9)), V(0, 1.12, 0), 32, 0, 0.3, t, 26);
  // the gold one turns to look at his neighbour
  g.setLook(-0.45 * eio(rise(t, 56.5, 57.0)), 0);
  evalChars(t);
  sayOn(d, null, 55.25, 56.5, 'Hey there!');
});
shot(57.9, 59.1, (t, lt) => {
  const { g } = comedyStage(t);
  cam(lerpV(V(1.8, 1.4, 2.6), V(1.55, 1.46, 2.3), eio(lt / 1.2)), V(0.75, 1.47, 0), 32, 0.02, 0.35, t, 27);
  evalChars(t);
  sayOn(g, null, 58.85, 59.1, 'Heads up!');
});
shot(59.1, 61.486, (t, lt) => {
  const { d, g } = comedyStage(t);
  const ct = comedyTime(t);
  evalChars(ct);
  const pr = g.projectile.visible ? g.projectile.position.clone() : g._hand(-1, 0.34, new THREE.Vector3());
  const k = eio(lt / 2.38);
  const tgt = pr.clone().lerp(d.headWorld(new THREE.Vector3()), 0.25 * k);
  cam(pr.clone().add(V(0.25 - 0.1 * k, 0.12, 1.0 + 0.2 * k)), tgt, 32, -0.02 + 0.03 * k, 0.15, t, 28);
  post.ca = 0.004; post.vig = 0.65; post.bloomT = 0.95; post.bloom = 0.4;
  sayOn(g, null, 59.1, 59.6, 'Heads up!');
});
shot(61.486, 63.5, (t, lt) => {
  const { d } = comedyStage(t);
  const ct = comedyTime(t);
  const shake = t > 61.82 ? Math.exp(-(t - 61.82) * 4) : 0;
  evalChars(59.856); // frame on where the head is at the moment of impact
  const head = d.headWorld(new THREE.Vector3()); head.z = 0.05;
  cam(V(head.x + 0.42 + Math.sin(t * 60) * 0.02 * shake, head.y + Math.cos(t * 53) * 0.015 * shake, 1.65), head.clone().add(V(0.24, -0.04, 0)), 30, Math.sin(t * 40) * 0.02 * shake, 0.2, t, 29);
  evalChars(ct);
  const fz = env(t, 61.486, 61.5, 61.8, 61.84);
  post.sat = 1 - 0.85 * fz; post.zoom = 1 + 0.06 * fz + 0.02 * shake; post.white = 0.5 * (1 - rise(t, 61.486, 61.6));
  const ba = env(t, 61.5, 61.56, 63.0, 63.4);
  if (ba > 0) {
    const p = proj(d.headWorld(new THREE.Vector3(), 0.2));
    const pop = 0.5 + 0.5 * eout((t - 61.5) / 0.16) + Math.sin(clamp((t - 61.5) / 0.35) * Math.PI) * 0.15;
    ov.push((g) => {
      g.save(); g.globalAlpha = ba; g.translate(clamp(p.x + 260 * S, 200 * S, W - 200 * S), clamp(p.y + 20 * S, H * 0.128 + 90 * S, H * 0.872 - 90 * S)); g.rotate(-0.12); g.scale(pop, pop);
      g.font = `700 ${120 * S}px Lexend`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = 22 * S; g.strokeStyle = '#ffffff'; g.strokeText('BONK!', 0, 0);
      g.fillStyle = '#ff6f61'; g.fillText('BONK!', 0, 0); g.restore();
    });
  }
  sayOn(d, null, 62.1, 63.4, 'Ow!');
});
shot(63.5, 66.0, (t, lt) => {
  const { d, g } = comedyStage(t);
  cam(lerpV(V(0.1, 1.2, 4.4), V(0.25, 1.28, 3.9), eio(lt / 2.5)), V(0, 1.08, 0), 32, 0, 0.3, t, 30);
  evalChars(comedyTime(t));
  sayOn(g, null, 63.6, 65.9, '♪ ♫ ♪');
});
// G1: everyone, crane up
shot(66.0, 72.3, (t, lt) => {
  ORDER.forEach((id, i) => {
    const p = arcPos(i); const c = show(id, p.x, p.z, p.yaw);
    const ord = Math.abs(i - 6);
    c.play(['wave', 'hello', 'dance'][i % 3], 67.4 + ord * 0.14);
    c.u.uSheen.value = 0.2; c.u.uSheenPos.value = lerp(-0.6, 2.2, rise(t, 69.5 + ord * 0.08, 71.0 + ord * 0.08));
  });
  const k = eio(lt / 6.3);
  cam(lerpV(V(0, 0.5, 3.9), V(0, 3.1, 11.6), k), lerpV(V(0, 1.6, 0.4), V(0, 1.2, 2.0), k), lerp(38, 40, k), 0, 0.25, t, 31);
  shaftAt(0, 0, 0.9); dust.visible = true;
  scene.fog.density = 0.022; skyU.uAmt.value = 1.4;
  rimA.intensity = 2.5 + Math.sin(t * 1.3) * 0.8; rimB.intensity = 1.4 + Math.cos(t * 1.1) * 0.6;
  evalChars(t);
  post.bloom = 0.7;
});
// G2: find the one that feels like you
shot(72.3, 76.42, (t, lt) => {
  ORDER.forEach((id, i) => { if (id === 'drifter') return; const p = arcPos(i); const c = show(id, p.x, p.z, p.yaw); c.u.uTint.value.setScalar(0.75); });
  const c = show('drifter', 0, 1.3, 0);
  c.play('hello', 74.95);
  sayOn(c, null, 75.1, 76.42, byId.drifter.line);
  shaftAt(0, 1.3, 1); dust.visible = true;
  const k = eio(lt / 4.12);
  cam(lerpV(V(0, 1.0, 7.8), V(0.05, 1.78, 4.6), k), lerpV(V(0, 1.3, 0), V(0, 1.6, 1.3), k), lerp(34, 31, k), 0, 0.25, t, 32);
  face(c, 0.6);
  scene.fog.density = 0.025;
  evalChars(t);
  post.bloom = 0.75;
});
// G3: end card
shot(76.42, 82.0, (t, lt) => {
  coin.visible = true;
  coin.position.set(0, 1.72, 0);
  const k = expo(lt / 1.2);
  coin.rotation.set(0.03, -8 * (1 - k) + Math.sin(lt * 0.7) * 0.12, 0);
  coin.scale.setScalar(0.42 * (0.8 + 0.2 * k));
  sweep.position.set(lerp(-2, 2, rise(lt, 1.6, 3.2)), 2.1, 1.4); sweep.intensity = 5 * env(lt, 1.5, 1.9, 2.9, 3.4);
  hemi.intensity = 0.3; key.intensity = 1.2; rimA.intensity = 3; scene.environmentIntensity = 0.6;
  floorMat.opacity = 0.86;
  cam(lerpV(V(0, 1.5, 4.9), V(0, 1.5, 4.6), eio(lt / 5.5)), V(0, 1.38, 0), 30, 0, 0.1, t, 33);
  const a1 = rise(t, 76.85, 77.3), a2 = rise(t, 77.25, 77.7), a3 = rise(t, 77.65, 78.1);
  const y1 = H * 0.635;
  ov.push((g, gb) => {
    txt(g, 'Skins List', W / 2, y1 + (1 - eout(a1)) * 24 * S, { size: 104, weight: 700, alpha: a1, shadow: 40, shadowColor: 'rgba(69,214,217,0.45)' });
    txt(g, 'All Characters & Outfits!', W / 2, y1 + 62 * S + (1 - eout(a2)) * 18 * S, { size: 36, weight: 400, color: '#cfe0e2', alpha: a2 });
    g.save(); g.globalAlpha = a3; const pw = 250 * S, ph = 62 * S, px = W / 2 - pw / 2, py = y1 + 104 * S;
    g.strokeStyle = '#45d6d9'; g.lineWidth = 2.5 * S; g.shadowColor = 'rgba(69,214,217,0.6)'; g.shadowBlur = 24 * S; g.beginPath(); g.roundRect(px, py, pw, ph, ph / 2); g.stroke(); g.restore();
    txt(g, 'START NOW', W / 2, y1 + 104 * S + 41 * S, { size: 22, weight: 600, color: '#7ff0ef', track: 0.12, alpha: a3 });
    // shimmer across the title
    const sh = rise(t, 78.4, 79.4);
    if (sh > 0 && sh < 1) {
      gb.save(); gb.globalCompositeOperation = 'lighter'; const sx = lerp(W * 0.3, W * 0.7, sh);
      const lg = gb.createLinearGradient(sx - 120 * S, 0, sx + 120 * S, 0); lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, 'rgba(160,255,250,0.35)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      gb.fillStyle = lg; gb.fillRect(sx - 120 * S, y1 - 100 * S, 240 * S, 120 * S); gb.restore();
    }
  });
  const c0 = proj(V(0, 1.72, 0));
  flare(c0.x, c0.y, 1.2, env(lt, 0.0, 0.08, 0.3, 1.0));
  post.white = 0.45 * (1 - rise(t, 76.42, 76.9));
  post.fade = rise(t, 80.5, 81.75);
  post.bloom = 0.5; post.bloomT = 0.9;
});

function shotAt(t) { for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].t0) return shots[i]; return shots[0]; }

// ------------------------------------------------------------------ render
async function renderAt(t) {
  resetAll();
  const sh = shotAt(t);
  if (sh.t0 === 36.0) {
    const idx = clamp(Math.floor((0.25 + (t - 36.0)) * 20), 0, 163);
    if (idx !== seqIdx || !seqImg) { seqImg = await loadImg(`assets/seq/hero_${String(idx).padStart(3, '0')}.jpg`); seqIdx = -1; }
  }
  sh.fn(t, t - sh.t0, sh.t1 - sh.t0);
  bubbleDraw(t);
  dust.material.uniforms.uT.value = t; bokeh.material.uniforms.uT.value = t; shaft.material.uniforms.uT.value = t;
  // overlays
  gA.clearRect(0, 0, W, H); gB.clearRect(0, 0, W, H);
  for (const f of ov) f(gA, gB);
  texA.needsUpdate = true; texB.needsUpdate = true;
  // post uniforms
  FU.uTime.value = t; FU.uFlash.value = post.flash; FU.uBurn.value = post.burn; FU.uBurnDir.value.set(post.burnDir[0], post.burnDir[1]);
  FU.uLetter.value = post.letter * (t < 19.5 ? 1 : 1 + 0.25 * (1 - eout((t - 19.5) / 0.22)));
  FU.uFade.value = post.fade; FU.uWhite.value = post.white; FU.uCA.value = post.ca; FU.uVig.value = post.vig; FU.uGrain.value = post.grain;
  FU.uZoom.value = post.zoom; FU.uSat.value = post.sat; FU.uExpo.value = post.expo; FU.uFrame.value = post.frame; FU.uFlick.value = post.flick;
  FU.uWarm.value = post.warm; FU.uContrast.value = post.contrast;
  bloom.strength = post.bloom; bloom.radius = post.bloomR; bloom.threshold = post.bloomT;
  renderer.toneMappingExposure = post.exposure;
  composer.render();
  return true;
}

window.FILM = { DUR, W, H, shots: shots.map((s) => [s.t0, s.t1]) };
window.ready = boot().then(() => { window.renderAt = renderAt; return true; });
