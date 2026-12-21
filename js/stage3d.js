// 3D 무대 (Three.js, WebGL2): 카지노 라운지, 게임 테이블, 절차적으로 만든 캐릭터와 표정·동작, 카드·칩 연출.
// 외부 모델·텍스처 없이 모두 코드로 만든다. 게임 규칙과는 CL.stage 훅으로만 연결된다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as Real from './realchar.js';

const CL = window.CL;
const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
function hash(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
// 값 노이즈(-1..1): 격자 사이를 smoothstep으로 잇는다
function vnoise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i) * (1 - u) + hash(i + 1) * u) * 2 - 1; }

// ---------- 재사용 임시 객체 (매 프레임 새로 만들지 않는다) ----------
const _v = new V3(), _v2 = new V3(), _v3 = new V3(), _v4 = new V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();

// ================= 렌더러 =================
let renderer, scene, camera, composer, bloom, pmrem;
let quality = 'high';
const perf = { frames: [], gpu: [], gpuSupported: false, tq: null, pending: [] };

function canWebGL2() {
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch (e) { return false; }
}

// ================= 절차적 텍스처 =================
function canvasTex(w, h, draw, opts) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = (opts && opts.linear) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (opts && opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  return t;
}
function noise(g, w, h, n, alpha, light) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = (light ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (Math.random() * alpha) + ')';
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
// 테이블 펠트: 방 등급마다 색이 다르다 (Beginner 초록, Amateur 청록, Pro 버건디, Master 검정+금)
let FELT = ['#0b3a29', '#0b3440', '#4a1220', '#121215'];
let FELT_LINE = 'rgba(212,175,55,0.32)';
const feltCache = {};
function feltTex(tier, half) {
  const key = tier + (half ? 'h' : '');
  if (feltCache[key]) return feltCache[key];
  return (feltCache[key] = canvasTex(1024, 1024, (g, w, h) => {
    const base = FELT[tier];
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    noise(g, w, h, 20000, 0.06, false); noise(g, w, h, 12000, 0.03, true);
    const rg = g.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.5);
    rg.addColorStop(0, 'rgba(255,255,255,0.10)'); rg.addColorStop(0.7, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    const gold = tier === 3 ? 'rgba(222,186,92,0.7)' : FELT_LINE;
    g.strokeStyle = gold; g.lineWidth = 3;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.43, 0, TAU); g.stroke();
    g.lineWidth = 1.2; g.beginPath(); g.arc(w / 2, h / 2, w * 0.415, 0, TAU); g.stroke();
    // 가운데: 아주 옅은 문장(실제 고급 테이블처럼 은은하게)
    g.save(); g.translate(w / 2, h / 2); g.strokeStyle = tier === 3 ? 'rgba(222,186,92,0.28)' : 'rgba(212,175,55,0.10)'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, w * 0.075, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, w * 0.065, 0, TAU); g.stroke();
    g.fillStyle = g.strokeStyle; suitPath(g, 'S', 0, 0, w * 0.0016);
    g.restore();
  }));
}
// 높이 그림 → 법선 맵 (펠트 섬유, 가죽 주름 같은 미세한 요철)
function normalTex(size, drawHeight, strength, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size); drawHeight(g, size);
  const src = g.getImageData(0, 0, size, size), d = src.data, out = g.createImageData(size, size), o = out.data;
  const H = (x, y) => d[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  return t;
}
let _feltN, _leatherN;
function feltNormal() {
  return _feltN || (_feltN = normalTex(256, (g, n) => {
    for (let i = 0; i < 9000; i++) { const x = Math.random() * n, y = Math.random() * n, a = Math.random() * TAU, l = 2 + Math.random() * 4; g.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${0.25 + Math.random() * 0.3})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  }, 2.2, 10));
}
function leatherNormal() {
  return _leatherN || (_leatherN = normalTex(256, (g, n) => {
    for (let i = 0; i < 1400; i++) { const x = Math.random() * n, y = Math.random() * n, r = 2 + Math.random() * 5; const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,0.4)'; for (let i = 0; i < 260; i++) { const x = Math.random() * n, y = Math.random() * n; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 18); g.stroke(); }
  }, 3.5, 6));
}
let _carpet, _wood, _bokehSprite, _chipTex, _leather;
function carpetTex() {
  return _carpet || (_carpet = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2a0c12'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 6000, 0.25, false);
    g.strokeStyle = 'rgba(190,140,60,0.35)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.stroke();
    g.fillStyle = 'rgba(190,140,60,0.4)'; g.beginPath(); g.arc(w / 2, h / 2, 6, 0, TAU); g.fill();
    [[0, 0], [w, 0], [0, h], [w, h]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); });
  }, { repeat: [24, 24] }));
}
function woodTex() {
  return _wood || (_wood = canvasTex(512, 256, (g, w, h) => {
    const lg = g.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, '#1b0f0a'); lg.addColorStop(0.5, '#2b1810'); lg.addColorStop(1, '#1b0f0a');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) { g.strokeStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.2})`; g.lineWidth = 1; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.7, x + 3, h); g.stroke(); }
    g.fillStyle = 'rgba(205,165,80,0.55)'; g.fillRect(0, 0, 6, h); g.fillRect(w / 2 - 3, 0, 6, h);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h * 0.62, w, 4);
  }, { repeat: [14, 1] }));
}
function leatherTex() {
  return _leather || (_leather = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, 0.3, false); noise(g, w, h, 1500, 0.2, true);
  }, { repeat: [6, 1], linear: true }));
}
function bokehSprite() {
  return _bokehSprite || (_bokehSprite = canvasTex(64, 64, (g, w, h) => {
    const rg = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.55, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  }));
}
// ---------- 카지노 클레이 칩 ----------
// 무늬(map)와 '칩 색이 들어갈 자리'(mask)를 따로 그린다. 셰이더에서 mask=1인 곳만 칩마다 다른 색을 곱하므로
// 흰 모서리 인서트·크림색 가운데 인레이·금박 테두리는 어느 칩이든 그대로 남는다(실제 칩과 같은 구조).
const CHIP_INSERTS = 6, CHIP_A0 = TAU / 12;
function chipCapCanvas(mask) {
  return canvasTex(512, 512, (g, w) => {
    const c = w / 2, R = w / 2;
    const at = (th, k) => [c + Math.cos(th) * R * k, c - Math.sin(th) * R * k]; // 원기둥 뚜껑 UV와 같은 방향
    g.fillStyle = mask ? '#000' : '#f4f1ea'; g.fillRect(0, 0, w, w);
    g.fillStyle = mask ? '#fff' : '#e9e5dc'; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
    if (!mask) { noise(g, w, w, 9000, 0.07, false); noise(g, w, w, 5000, 0.06, true); }
    // 모서리 인서트(흰 사각형 6개)
    g.fillStyle = mask ? '#000' : '#fbfaf6';
    for (let k = 0; k < CHIP_INSERTS; k++) {
      const th = CHIP_A0 + k * TAU / CHIP_INSERTS;
      g.save(); const [x, y] = at(th, 0.86); g.translate(x, y); g.rotate(-th);
      g.beginPath(); g.roundRect(-R * 0.14, -R * 0.11, R * 0.28, R * 0.22, 4); g.fill(); g.restore();
    }
    // 안쪽 점선 고리
    g.strokeStyle = mask ? '#000' : 'rgba(255,255,255,0.92)'; g.lineWidth = R * 0.028; g.setLineDash([R * 0.07, R * 0.05]);
    g.beginPath(); g.arc(c, c, R * 0.66, 0, TAU); g.stroke(); g.setLineDash([]);
    // 가운데 인레이(크림색 종이 + 금박 테두리 + 무늬)
    g.fillStyle = mask ? '#000' : '#efe6d2'; g.beginPath(); g.arc(c, c, R * 0.52, 0, TAU); g.fill();
    if (!mask) {
      const lg = g.createRadialGradient(c - R * 0.15, c - R * 0.2, R * 0.05, c, c, R * 0.52);
      lg.addColorStop(0, 'rgba(255,255,255,0.35)'); lg.addColorStop(1, 'rgba(120,96,60,0.18)');
      g.fillStyle = lg; g.fill();
      g.strokeStyle = '#b8913f'; g.lineWidth = R * 0.03; g.beginPath(); g.arc(c, c, R * 0.5, 0, TAU); g.stroke();
      g.lineWidth = R * 0.01; g.beginPath(); g.arc(c, c, R * 0.44, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(120,92,40,0.55)';
      for (let k = 0; k < 24; k++) { const th = k * TAU / 24; const [x, y] = at(th, 0.47); g.beginPath(); g.arc(x, y, R * 0.008, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(90,64,28,0.75)'; suitPath(g, 'S', c, c, R * 0.012);
    }
    // 가장자리 살짝 어둡게(모서리 마모)
    if (!mask) { const eg = g.createRadialGradient(c, c, R * 0.9, c, c, R); eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = eg; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill(); }
  }, { linear: mask });
}
function chipSideCanvas(mask) {
  return canvasTex(512, 32, (g, w, h) => {
    g.fillStyle = mask ? '#fff' : '#e9e5dc'; g.fillRect(0, 0, w, h);
    if (!mask) noise(g, w, h, 1500, 0.08, false);
    g.fillStyle = mask ? '#000' : '#fbfaf6';
    for (let k = 0; k < CHIP_INSERTS; k++) {
      // 원기둥 옆면 u = θ/2π, 뚜껑 UV도 같은 θ를 쓴다 → 같은 각도에 그리면 인서트가 옆면까지 이어진다
      const u = (CHIP_A0 + k * TAU / CHIP_INSERTS) / TAU;
      g.fillRect(u * w - w * 0.022, 0, w * 0.044, h);
    }
    if (!mask) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); }
  }, { linear: mask });
}
function chipMaterial(map, maskTex) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.chipMask = { value: maskTex };
    sh.fragmentShader = 'uniform sampler2D chipMask;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <map_fragment>', `#include <map_fragment>
      #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
        float chipK = texture2D( chipMask, vMapUv ).r;
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vColor, chipK );
      #endif`);
  };
  m.customProgramCacheKey = () => 'chip';
  return m;
}
function chipMaterials() {
  if (_chipTex) return _chipTex;
  const cap = chipMaterial(chipCapCanvas(false), chipCapCanvas(true));
  const side = chipMaterial(chipSideCanvas(false), chipSideCanvas(true));
  return (_chipTex = [side, cap, cap]);
}

// ---------- 카드 그림(아틀라스): 52장 + 뒷면 ----------
// 실제 카지노 카드처럼: 크림색 종이 결, 세리프 숫자, 표준 핍 배치, 그림 카드는 장식 테두리(인물 그림 없음),
// 뒷면은 흰 테두리 + 짙은 초록 격자 + 금선.
const CW = 192, CH = 270;
let atlasTex = null;
const suitPath = (g, s, x, y, k) => CL.cards.suitPath(g, s, x, y, k);
const cardFace = (g, r, s) => CL.cards.paintFace(g, r, s);
const cardBack = g => CL.cards.paintBack(g);
function cardAtlas() {
  if (atlasTex) return atlasTex;
  const suits = ['S', 'D', 'H', 'C'];
  atlasTex = canvasTex(CW * 14, CH * 4, (g) => {
    for (let si = 0; si < 4; si++) for (let r = 0; r <= 13; r++) {
      g.save(); g.translate(r * CW, si * CH);
      g.beginPath(); g.roundRect(3, 3, CW - 6, CH - 6, 14);
      if (r === 0) cardBack(g); else cardFace(g, r, suits[si]);
      g.restore();
    }
  });
  atlasTex.anisotropy = 8;
  return atlasTex;
}
// ================= 재질 =================
const matCache = new Map();
function mat(color, o) {
  o = o || {};
  const key = color + JSON.stringify(o);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.7, metalness: 0 }, o));
    matCache.set(key, m);
  }
  return m;
}
const GOLD = () => mat('#caa052', { metalness: 1, roughness: 0.28 });
const DARKMETAL = () => mat('#1c1c20', { metalness: 0.8, roughness: 0.35 });

// ================= 공용 지오메트리 =================
const G = {};
function geo() {
  G.sphere = new THREE.SphereGeometry(1, 24, 16);
  G.sphereLo = new THREE.SphereGeometry(1, 12, 8);
  G.eye = new THREE.SphereGeometry(0.021, 20, 14);
  G.lidUp = new THREE.SphereGeometry(0.0228, 20, 8, 0, TAU, 0, Math.PI / 2);
  G.lidLo = new THREE.SphereGeometry(0.0226, 20, 8, 0, TAU, Math.PI / 2, Math.PI / 2);
  G.iris = new THREE.CircleGeometry(0.0115, 20);
  G.pupil = new THREE.CircleGeometry(0.0052, 16);
  G.glint = new THREE.CircleGeometry(0.0028, 8);
  G.brow = new THREE.CapsuleGeometry(0.0042, 0.03, 3, 6); G.brow.rotateZ(Math.PI / 2);
  G.limbU = new THREE.CapsuleGeometry(0.047, 0.2, 4, 10); G.limbU.translate(0, -0.1, 0);
  G.limbL = new THREE.CapsuleGeometry(0.041, 0.19, 4, 10); G.limbL.translate(0, -0.095, 0);
  G.hand = new THREE.SphereGeometry(1, 14, 10);
  G.thigh = new THREE.CapsuleGeometry(0.068, 0.34, 4, 10); G.thigh.rotateX(Math.PI / 2); G.thigh.translate(0, 0, 0.17);
  G.shin = new THREE.CapsuleGeometry(0.055, 0.36, 4, 10); G.shin.translate(0, -0.18, 0);
  G.shoe = new THREE.BoxGeometry(0.1, 0.07, 0.24); G.shoe.translate(0, -0.03, 0.05);
  G.neck = new THREE.CylinderGeometry(0.046, 0.052, 0.12, 14);
  G.card = new THREE.PlaneGeometry(0.08, 0.112);
  G.lashM = new THREE.TorusGeometry(0.0226, 0.0011, 4, 18, Math.PI); G.lashM.rotateX(Math.PI / 2);
  G.lashF = new THREE.TorusGeometry(0.0226, 0.0019, 4, 18, Math.PI); G.lashF.rotateX(Math.PI / 2);
  G.blush = new THREE.CircleGeometry(0.018, 16);
  G.spike = new THREE.ConeGeometry(0.022, 0.07, 6);
  G.curl = new THREE.SphereGeometry(0.028, 10, 8);
  G.hairBack = new THREE.CapsuleGeometry(0.11, 0.2, 6, 16);
  G.hairSide = new THREE.CapsuleGeometry(0.03, 0.16, 4, 8);
  G.wave = new THREE.TorusGeometry(0.03, 0.018, 6, 12);
  G.tail = new THREE.CapsuleGeometry(0.035, 0.18, 4, 10);
  G.tie = new THREE.TorusGeometry(0.03, 0.008, 6, 12);
  G.hood = new THREE.TorusGeometry(0.085, 0.035, 8, 16);
  G.disc = new THREE.CircleGeometry(0.045, 20);
  G.tri = new THREE.CircleGeometry(0.06, 3);
  G.ring = new THREE.TorusGeometry(0.028, 0.003, 6, 24);
  G.ringSq = new THREE.TorusGeometry(0.03, 0.0032, 4, 4);
  G.lens = new THREE.CircleGeometry(0.028, 20);
  G.lensSq = new THREE.CircleGeometry(0.03, 4);
  // 손에 든 카드 부채: k장짜리 지오메트리를 미리 만들어 둔다
  G.fanBy = [];
  for (let n = 1; n <= 7; n++) {
    const parts = [];
    for (let k = 0; k < n; k++) { const g = G.card.clone(); const off = k - (n - 1) / 2; _m.compose(_v.set(off * 0.012, 0.035, -0.002 * k), _q.setFromAxisAngle(_v2.set(0, 0, 1), -off * 0.12), new V3(0.8, 0.8, 0.8)); g.applyMatrix4(_m); parts.push(g); }
    G.fanBy[n] = mergeGeometries(parts);
  }
  G.fan = G.fanBy[7];
  G.chip = new THREE.CylinderGeometry(0.0195, 0.0195, 0.0066, 40);
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 16);
  // 몸통: 회전체(허리→가슴→어깨→목) 를 앞뒤로 눌러 납작하게
  const prof = [[0.0, 0], [0.15, 0.0], [0.165, 0.12], [0.185, 0.26], [0.19, 0.36], [0.16, 0.43], [0.09, 0.47], [0.05, 0.48], [0.0, 0.48]].map(([r, y]) => new THREE.Vector2(r, y));
  G.torso = new THREE.LatheGeometry(prof, 28); G.torso.scale(1.18, 1, 0.68);
  G.torsoF = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p.x * (p.y > 0.2 && p.y < 0.32 ? 1.04 : 0.93), p.y)), 28); G.torsoF.scale(1.08, 1, 0.66);
  // 머리: 얼굴형 3 × 성별 2
  G.heads = {};
  for (const face of [0, 1, 2]) for (const fem of [0, 1]) {
    const g = new THREE.SphereGeometry(0.125, 40, 30);
    const p = g.attributes.position;
    const jaw = [0.74, 0.9, 0.97][face] - fem * 0.06, chinFlat = face === 2 ? 0.9 : 1;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ny = y / 0.125;
      if (ny < 0) {
        const t = Math.pow(-ny, 1.4);
        x *= lerp(1, jaw, t); z *= lerp(1, 0.94, t);
        if (ny < -0.8) y = Math.max(y, -0.125 * chinFlat);
        y *= 1.12;
      } else { y *= 1.02; }
      // 얼굴 앞쪽을 약간 납작하게, 뒤통수는 둥글게
      if (z > 0) z *= 0.93; else z *= 1.03;
      x *= [0.92, 1, 0.98][face] * (fem ? 0.95 : 1);
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    G.heads[face + '' + fem] = g;
  }
}
// 얼굴 표면 위의 z (입·볼 장식을 붙일 때)
function faceZ(x, y) { const r = 0.125; const d = r * r - x * x / (0.92 * 0.92) - y * y; return d > 0 ? Math.sqrt(d) * 0.93 : 0.05; }

// ================= 캐릭터 =================
const IRIS = ['#5b3a24', '#3d2a1c', '#2f5d8a', '#3f6b4a', '#6a5a3a', '#222'];
const HAIR_HEX = { '검정': '#1d1b22', '파랑': '#2c55c0', '노랑': '#e0b53e', '빨강': '#b8322b', '대머리': null };

// 2D 표정 수치를 3D로 옮길 때 쓰는 크기(조금 과장해서 멀리서도 읽힌다)
const BROW_K = 0.0016, MOUTH_K = 0.0021;

// 여러 조각을 한 지오메트리로 합쳐 그리기 호출을 줄인다
const _e = new THREE.Euler();
class Batch {
  constructor() { this.list = []; }
  add(geo, x, y, z, sx, sy, sz, rx, ry, rz) {
    const g = geo.clone();
    const u = sx == null ? 1 : sx;
    _m.compose(_v.set(x || 0, y || 0, z || 0), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0)), _v2.set(u, sy == null ? u : sy, sz == null ? u : sz));
    g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    this.list.push(g);
    return this;
  }
  mesh(m, shadow) {
    if (!this.list.length) return null;
    const me = new THREE.Mesh(mergeGeometries(this.list), m);
    if (shadow) me.castShadow = true;
    this.list.forEach(g => g.dispose()); this.list = [];
    return me;
  }
}
class Batches {
  constructor() { this.map = new Map(); }
  of(m) { if (!this.map.has(m)) this.map.set(m, new Batch()); return this.map.get(m); }
  addTo(parent, shadowMat) { this.map.forEach((b, m) => { const me = b.mesh(m, shadowMat === true || shadowMat === m); if (me) parent.add(me); }); }
}

class Character {
  constructor(ch, opts) {
    opts = opts || {};
    this.ch = ch; this.opts = opts;
    const female = ch.gender === '여성';
    const skinM = mat(ch.skin || '#e8c29a', { roughness: 0.58 });
    const hairHex = HAIR_HEX[ch.hair] || '#1d1b22';
    const hairM = mat(hairHex, { roughness: 0.42, metalness: 0.05 });
    const o = ch.outfit || { type: 0, c1: '#2b3a67', c2: '#d4af37' };
    const leather = o.type === 7;
    const clothM = outfitMat(o);
    const accentM = mat(o.c2, { roughness: 0.6 });
    const rnd = k => hash((ch.id || 999) * 13.7 + k);
    this.seed = rnd(1) * 100;
    const hgt = this.height = female ? 0.96 : 1.0 + rnd(2) * 0.05;

    const root = this.root = new THREE.Group();
    if (!opts.standing) root.add(makeChair());
    const hips = this.hips = new THREE.Group(); hips.position.y = opts.standing ? 0.95 : 0.56; root.add(hips);
    // 다리(합침)
    const legM = mat(leather ? '#1a1a1f' : (o.type === 2 || o.type === 9 || o.type === 5 ? '#2b3240' : '#22242a'), { roughness: 0.8 });
    const shoeM = mat('#121214', { roughness: 0.35 });
    const HB = new Batches();
    for (const sx of [-1, 1]) {
      if (opts.standing) {
        HB.of(legM).add(G.thigh, sx * 0.09, 0, 0, 1, 1, 1, Math.PI / 2).add(G.shin, sx * 0.09, -0.36, 0);
        HB.of(shoeM).add(G.shoe, sx * 0.09, -0.86, 0.02);
      } else {
        HB.of(legM).add(G.thigh, sx * 0.09, 0, 0).add(G.shin, sx * 0.09, 0, 0.36);
        HB.of(shoeM).add(G.shoe, sx * 0.09, -0.5, 0.4);
      }
    }
    HB.addTo(hips, false);
    // 몸통 + 옷 장식 + 목 (재질별로 합침)
    const torso = this.torso = new THREE.Group(); hips.add(torso);
    const tw = (female ? 0.92 : 1.0) * (0.96 + rnd(3) * 0.1);
    const TB = new Batches();
    TB.of(clothM).add(female ? G.torsoF : G.torso, 0, 0, 0, tw, hgt, 1);
    addOutfitDetails(TB, o, accentM, skinM, female, tw, hgt);
    TB.of(o.type === 3 ? clothM : skinM).add(G.neck, 0, 0.5 * hgt, 0);
    TB.addTo(torso, clothM);
    torso.children.forEach(m => m.layers.enable(2));
    // 머리
    const head = this.head = new THREE.Group(); head.position.y = 0.56 * hgt + 0.1; torso.add(head);
    const HD = new Batches();
    HD.of(skinM).add(G.heads[(ch.face || 0) + '' + (female ? 1 : 0)], 0, 0, 0);
    for (const sx of [-1, 1]) HD.of(skinM).add(G.sphereLo, sx * 0.115, -0.005, -0.005, 0.013, 0.028, 0.02);
    HD.of(skinM).add(G.sphereLo, 0, -0.018, 0.114, 0.017, 0.022, 0.02);
    addHair(HD, head, ch, hairM, female);
    if (ch.facialHair === 'mustache') HD.of(hairM).add(G.sphereLo, 0, -0.044, 0.118, 0.034, 0.008, 0.012);
    if (ch.earring) for (const sx of [-1, 1]) HD.of(GOLD()).add(G.sphereLo, sx * 0.117, -0.035, 0, 0.0065);
    if (ch.glasses && ch.glasses !== '미착용') addGlasses(HD, ch, 0.043 + ((ch.eyeGap || 20) - 20) * 0.0012);
    HD.addTo(head, skinM);
    if (ch.facialHair === 'stubble') { const s = new THREE.Mesh(G.heads[(ch.face || 0) + '0'], mat('#000', { transparent: true, opacity: 0.16, depthWrite: false })); s.scale.setScalar(1.006); s.position.z = 0.001; s.renderOrder = 2; head.add(s); clipLower(s); }
    if (ch.visor) { const v = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 8, -1.1, 2.2, 1.25, 0.25), mat('#1b5e3d', { roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })); v.position.set(0, 0.02, 0); head.add(v); }
    // 눈·눈꺼풀·눈썹: 양쪽을 한 번에 그리는 InstancedMesh(2개)
    const browM = mat(ch.hair === '노랑' ? '#a8832a' : (ch.hair === '대머리' ? '#3a2a20' : hairHex), { roughness: 0.6 });
    const im = (geo, m) => { const x = new THREE.InstancedMesh(geo, m, 2); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); head.add(x); return x; };
    this.eg = 0.043 + ((ch.eyeGap || 20) - 20) * 0.0012;
    this.fem = female;
    // 눈알(흰자·홍채·동공·반짝임)과 윗눈꺼풀(속눈썹)을 꼭짓점 색으로 한 메시에 담는다
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
    const lidM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
    this.E = { w: im(eyeGeo(IRIS[Math.floor(rnd(4) * (ch.race === '백인' ? 6 : 2))]), vc), u: im(lidGeo(ch.skin || '#e8c29a', female), lidM), l: im(lidLoGeo(ch.skin || '#e8c29a'), lidM), b: im(G.brow, browM) };
    this.eyeKey = '';
    this.setEyes(0, 0, 1, -0.95, 1.0, [0, 0, 0, 0]);
    for (const k in this.E) { this.E[k].computeBoundingSphere(); this.E[k].boundingSphere.radius += 0.03; }
    // 입
    this.mouth = new Mouth(ch);
    head.add(this.mouth.group);
    // 볼 홍조(합침), 땀, 눈물
    const blushM = new THREE.MeshBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0, depthWrite: false });
    const bb = new Batch();
    for (const sx of [-1, 1]) bb.add(G.blush, sx * 0.066, -0.028, faceZ(0.066, -0.028) + 0.003, 1, 1, 1, 0, sx * 0.55, 0);
    this.blushMesh = bb.mesh(blushM); head.add(this.blushMesh); this.blushM = blushM; this.blushMesh.visible = false;
    const dropM = mat('#bfe6ff', { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
    this.sweat = new THREE.Mesh(G.sphereLo, dropM); this.sweat.scale.set(0.008, 0.013, 0.008); this.sweat.position.set(0.1, 0.05, 0.06); this.sweat.visible = false; head.add(this.sweat);
    this.tear = new THREE.Mesh(G.sphereLo, dropM); this.tear.scale.set(0.006, 0.009, 0.006); this.tear.position.set(this.eg, -0.012, 0.112); this.tear.visible = false; head.add(this.tear);

    // 팔: 어깨 → 위팔 → 팔꿈치 → 아래팔 → 손목 → 손(엄지 합침)
    this.arms = [];
    const sleeveM = o.type === 8 ? mat(o.c2 === '#1e1e1e' ? '#f2f2f2' : '#eceae4', { roughness: 0.75 }) : clothM;
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.19 * tw, 0.39 * hgt, 0); torso.add(sh);
      const up = new THREE.Mesh(G.limbU, sleeveM); up.castShadow = true; sh.add(up);
      const el = new THREE.Group(); el.position.y = -0.235; sh.add(el);
      const lo = new THREE.Mesh(G.limbL, sleeveM); lo.castShadow = true; el.add(lo);
      const wr = new THREE.Group(); wr.position.y = -0.215; el.add(wr);
      const hb = new Batch().add(G.hand, 0, -0.035, 0, 0.036, 0.05, 0.024).add(G.hand, -sx * 0.028, -0.025, 0.012, 0.011, 0.026, 0.012, 0, 0, sx * 0.6);
      wr.add(hb.mesh(skinM, true));
      this.arms.push({ sh, el, wr, sx });
    }
    // 왼손에 든 카드(뒷면) 부채: 7장을 한 지오메트리로, 보이는 장수는 drawRange로
    this.fan = new THREE.Mesh(G.fan, backMat()); this.fan.castShadow = true;
    this.fan.position.set(0, -0.06, 0.03); this.fan.rotation.set(-0.3, 0, 0);
    this.arms[0].wr.add(this.fan);
    this.setFan(0);

    // 관찰 창 카메라는 층 2만 본다: 머리와 몸통
    head.traverse(m => m.layers.enable(2));
    this.J = {}; this.T = {};
    for (const k of JOINTS) { this.J[k] = POSES.idle[k] || 0; this.T[k] = this.J[k]; }
    this.action = null; this.base = 'idle'; this.lookAt = new V3(0, 0.9, 0);
    this.talkUntil = 0; this.shake = 0;
  }
  setFan(n) { this.fanCount = n; const k = Math.min(7, n); this.fan.visible = k > 0; if (k > 0) this.fan.geometry = G.fanBy[k]; }
  // 눈 두 개의 행렬을 한꺼번에 고친다(값이 바뀔 때만)
  setEyes(gx, gy, pupil, upA, loA, brow) {
    const key = [gx, gy, pupil, upA, loA].concat(brow).map(v => v.toFixed(3)).join();
    if (key === this.eyeKey) return;
    this.eyeKey = key;
    const E = this.E, eg = this.eg;
    for (let k = 0; k < 2; k++) {
      const sx = k ? 1 : -1;
      _v3.set(sx * eg, 0.01, 0.094);
      _q.setFromEuler(_e.set(gy, gx, 0)); _m.compose(_v3, _q, _v2.setScalar(1)); E.w.setMatrixAt(k, _m);
      _q.setFromEuler(_e.set(upA, 0, 0)); _m.compose(_v3, _q, _v2.setScalar(1)); E.u.setMatrixAt(k, _m);
      _q.setFromEuler(_e.set(loA, 0, 0)); _m.compose(_v3, _q, _v2.setScalar(1)); E.l.setMatrixAt(k, _m);
      const by = brow[k * 2], bz = brow[k * 2 + 1];
      _q.setFromEuler(_e.set(0, 0, bz)); _m.compose(_v.set(sx * (eg + 0.002), by, 0.112), _q, _v2.set(1, this.fem ? 0.8 : 1, 1)); E.b.setMatrixAt(k, _m);
    }
    for (const n in E) E[n].instanceMatrix.needsUpdate = true;
  }
  play(seq, then) {
    this.action = { seq, i: 0, t0: performance.now(), then: then || null };
    this.applyPose(seq[0][0]);
  }
  applyPose(name) {
    const p = Object.assign({}, POSES.idle, POSES[this.base] || {}, POSES[name] || {});
    for (const k of JOINTS) this.T[k] = p[k] || 0;
    this.speed = (POSES[name] && POSES[name].speed) || 9;
  }
  setBase(name) { this.base = name; if (!this.action) this.applyPose(name); }
  worldHand(right, out) { return this.arms[right ? 1 : 0].wr.getWorldPosition(out); }
  worldHead(out) { return this.head.getWorldPosition(out); }

  update(dt, now, p) {
    if (this.action) {
      const a = this.action, step = a.seq[a.i];
      if (now - a.t0 > step[1]) {
        a.i++; a.t0 = now;
        if (a.i >= a.seq.length) { this.action = null; this.applyPose(this.base); if (a.then) a.then(); }
        else this.applyPose(a.seq[a.i][0]);
      }
    }
    const sp = this.speed || 9;
    for (const k of JOINTS) this.J[k] = damp(this.J[k], this.T[k], sp, dt);
    const J = this.J, s = this.seed, t = now / 1000;
    const br = Math.sin(t * 1.6 + s) * 0.5 + 0.5;
    this.torso.scale.set(1, 1 + br * 0.008, 1 + br * 0.012);
    this.torso.rotation.set(J.lean + Math.sin(t * 0.5 + s) * 0.01, J.twist, 0);
    this.hips.position.y = (this.opts.standing ? 0.95 : 0.56) + J.rise;
    _v.copy(this.lookAt); this.torso.worldToLocal(_v); _v.sub(this.head.position);
    const yawT = clamp(Math.atan2(_v.x, _v.z), -0.9, 0.9), pitchT = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.5, 0.6);
    this.lookYaw = damp(this.lookYaw || 0, yawT, 4, dt); this.lookPitch = damp(this.lookPitch || 0, pitchT, 4, dt);
    const nod = this.talkUntil > now ? Math.sin(t * 9) * 0.03 : 0;
    this.head.rotation.set(this.lookPitch * 0.7 + J.hp + Math.sin(t * 0.7 + s * 2) * 0.02 + nod, this.lookYaw * 0.75 + J.hy + Math.sin(t * 0.43 + s) * 0.03, J.hr + Math.sin(t * 0.37 + s) * 0.015, 'YXZ');
    for (const a of this.arms) {
      const L = a.sx < 0;
      a.sh.rotation.set(L ? J.lsx : J.rsx, 0, (L ? -J.lsz : J.rsz), 'XYZ');
      a.el.rotation.set(L ? J.le : J.re, 0, 0);
      a.wr.rotation.set(L ? J.lw : J.rw, 0, 0);
    }
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 3); this.head.rotation.z += Math.sin(now * 0.08) * 0.05 * this.shake; }
    if (p) this.face(p, now);
  }

  // 2D 표정 수치 → 3D 얼굴
  face(p, now) {
    const br = [];
    for (const sx of [-1, 1]) {
      const inner = sx < 0 ? p.bLi : p.bRi, outer = sx < 0 ? p.bLo : p.bRo;
      br.push(0.052 - (inner + outer) * 0.5 * BROW_K, sx * (inner - outer) * 0.045);
    }
    const open = clamp(p.open, 0, 1.4), low = clamp(p.low, 0, 1);
    const upA = lerp(0.32, -0.95, Math.min(open, 1)) - Math.max(0, open - 1) * 0.9;
    const loA = lerp(1.05, 0.42, low);
    this.setEyes(clamp(p.gx, -6, 6) * 0.075, clamp(p.gy, -6, 6) * 0.07, clamp(p.pupil, 0.5, 1.4), upA, loA, br);
    let talk = 0;
    if (this.talkUntil > now) talk = Math.max(0, Math.sin(now * 0.028) * Math.sin(now * 0.011 + 1)) * 4.5;
    this.mouth.set(p, talk);
    this.blushM.opacity = clamp(p.blush, 0, 1) * 0.45; this.blushMesh.visible = this.blushM.opacity > 0.01;
    this.sweat.visible = p.sweat > 0.3;
    if (this.sweat.visible) this.sweat.position.y = 0.06 - ((now / 1500) % 1) * 0.05;
    this.tear.visible = p.tear > 0.3;
    if (this.tear.visible) this.tear.position.y = -0.012 - ((now / 1800) % 1) * 0.04;
  }
}

const JOINTS = ['lean', 'twist', 'rise', 'hy', 'hp', 'hr', 'lsx', 'lsz', 'le', 'lw', 'rsx', 'rsz', 're', 'rw', 'lt', 'rt']; // lt·rt: 아래팔 비틀기(손바닥 방향, 실사만)
// 포즈: 관절 목표 각도(라디안). sx: 앞으로 들기(-), sz: 옆으로 벌리기(+), e: 팔꿈치 굽힘(-)
const POSES = {
  idle: { lean: 0.12, lsx: -0.55, lsz: 0.12, le: -1.35, lw: -0.2, rsx: -0.45, rsz: 0.18, re: -1.05, rw: 0.1 },
  standing: { lean: 0.02, lsx: -0.25, lsz: 0.1, le: -0.9, rsx: -0.25, rsz: 0.1, re: -0.9 },
  look: { lean: 0.2, hp: 0.25, lsx: -0.8, le: -1.6, lw: -0.5 },
  think: { lean: 0.08, hr: 0.12, hp: 0.05, rsx: -0.9, rsz: 0.05, re: -2.45, rw: 0.5, speed: 6 },
  reach: { lean: 0.32, rsx: -1.3, rsz: 0.05, re: -0.25, rw: 0.15, speed: 11 },
  draw: { lean: 0.3, rsx: -1.25, rsz: -0.05, re: -0.35, speed: 11 },
  push: { lean: 0.35, lsx: -1.2, lsz: -0.1, le: -0.35, rsx: -1.2, rsz: -0.1, re: -0.35, speed: 8 },
  cheerUp: { lean: -0.12, hp: -0.25, lsx: -2.8, lsz: 0.45, le: -0.35, rsx: -2.8, rsz: 0.45, re: -0.35, speed: 10 },
  fist: { lean: 0.02, hp: -0.05, rsx: -1.4, rsz: 0.1, re: -1.9, rw: 0.3, speed: 12 },
  slamUp: { lean: -0.05, hp: -0.1, lsx: -2.4, lsz: 0.2, le: -1.0, rsx: -2.4, rsz: 0.2, re: -1.0, speed: 12 },
  slamDown: { lean: 0.45, hp: 0.35, lsx: -1.05, lsz: 0.05, le: -0.45, rsx: -1.05, rsz: 0.05, re: -0.45, speed: 30 },
  slump: { lean: 0.38, hp: 0.4, hr: 0.1, rsx: -1.55, rsz: -0.1, re: -2.5, rw: 0.4, speed: 5 },
  confident: { lean: -0.08, hp: -0.06, lsx: -0.75, lsz: -0.55, le: -1.9, rsx: -0.75, rsz: -0.55, re: -1.9, speed: 6 },
  nervous: { lean: 0.22, hp: 0.12, lsx: -0.7, le: -1.6, rsx: -0.7, rsz: -0.2, re: -1.7, speed: 6 },
  nodDown: { hp: 0.3, speed: 10 },
  // 딜러
  deal: { lean: 0.15, rsx: -1.3, rsz: 0.25, re: -0.3, speed: 12 },
  peek: { lean: 0.25, hp: 0.5, rsx: -1.0, re: -0.9, lsx: -1.0, le: -0.9, speed: 8 },
};

// 입: 윗입술 선과 아랫입술 선 사이를 채운다. 꼭짓점 배열을 재사용한다(입술 위·아래는 한 메시)
class Mouth {
  constructor(ch) {
    this.N = 12;
    const lip = new THREE.Color(ch.skin || '#e8c29a').lerp(new THREE.Color('#a8424a'), ch.gender === '여성' ? 0.55 : 0.28);
    const N = this.N, strips = 4; // 0: 입 안, 1: 이, 2: 윗입술, 3: 아랫입술
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * strips * 3), 3));
    const col = new Float32Array(N * 2 * strips * 3), cs = [new THREE.Color('#3a0f14'), new THREE.Color('#f2efe6'), lip, lip];
    const idx = [];
    for (let st = 0; st < strips; st++) {
      for (let i = 0; i < N * 2; i++) { const c = cs[st]; col.set([c.r, c.g, c.b], (st * N * 2 + i) * 3); }
      for (let i = 0; i < N - 1; i++) { const a = st * N * 2 + i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
    this.mesh.frustumCulled = false;
    this.group = this.mesh;
    this.last = '';
  }
  set(p, talk) {
    const mw = clamp(p.mw * (1 - clamp(p.round, 0, 1) * 0.45), 5, 18), curve = clamp(p.curve, -4, 7);
    const cL = clamp(p.cL, -7, 7), cR = clamp(p.cR, -7, 7), op = clamp(p.mOpen + talk, 0, 11), wob = p.wobble ? Math.sin(performance.now() * 0.05) * 0.3 * p.wobble : 0;
    const key = [mw, curve, cL, cR, op, wob].map(v => v.toFixed(2)).join();
    if (key === this.last) return;
    this.last = key;
    const N = this.N, w = mw * MOUTH_K * 0.95, cy = -0.062, P = this.mesh.geometry.attributes.position;
    const S = (st, i, x, y, z) => P.setXYZ(st * N * 2 + i, x, y, z);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), x = (u - 0.5) * w * 2;
      const e = 1 - Math.pow(2 * u - 1, 2);
      const corner = lerp(-cL, -cR, u) * MOUTH_K * 0.7 * (1 - e);
      const yU = cy + corner - curve * MOUTH_K * 0.55 * e + wob * 0.001 * e;
      const gap = op * MOUTH_K * 0.85 * Math.pow(e, 0.6) * (p.round > 0.5 ? 1.15 : 1);
      const yL = yU - gap;
      const zU = faceZ(x, yU) + 0.0015, zL = faceZ(x, yL) + 0.0015;
      S(0, i * 2, x, yU, zU - 0.0006); S(0, i * 2 + 1, x, yL, zL - 0.0006);
      const th = Math.min(gap, 0.006 * e);
      S(1, i * 2, x * 0.86, yU, zU - 0.0003); S(1, i * 2 + 1, x * 0.86, yU - th, faceZ(x, yU - th) + 0.0012);
      const tu = 0.0032 * (0.4 + e), tl = 0.0045 * (0.4 + e);
      S(2, i * 2, x, yU + tu, faceZ(x, yU + tu) + 0.0022); S(2, i * 2 + 1, x, yU, zU + 0.0006);
      S(3, i * 2, x, yL, zL + 0.0006); S(3, i * 2 + 1, x, yL - tl, faceZ(x, yL - tl) + 0.0024);
    }
    P.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
}

// 눈알 지오메트리: 흰자 + 홍채 + 동공 + 반짝임을 꼭짓점 색으로
const eyeCache = {};
function colored(geo, hex) { const g = geo.clone(); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function tr(g, z, x, y) { g.translate(x || 0, y || 0, z); return g; }
function eyeGeo(iris) {
  return eyeCache[iris] || (eyeCache[iris] = mergeGeometries([colored(G.eye, '#f6f3ee'), tr(colored(G.iris, iris), 0.0203), tr(colored(G.pupil, '#070708'), 0.0207), tr(colored(G.glint, '#ffffff'), 0.0211, 0.004, 0.0045)].map(g => { g.deleteAttribute('uv'); return g; })));
}
function lidGeo(skin, fem) {
  const k = skin + fem;
  return eyeCache['u' + k] || (eyeCache['u' + k] = mergeGeometries([colored(G.lidUp, skin), colored(fem ? G.lashF : G.lashM, '#141214')].map(g => { g.deleteAttribute('uv'); return g; })));
}
function lidLoGeo(skin) { return eyeCache['l' + skin] || (eyeCache['l' + skin] = (() => { const g = colored(G.lidLo, skin); g.deleteAttribute('uv'); return g; })()); }

function clipLower(mesh) {
  // 수염 자국은 얼굴 아래쪽만 보이게: 위쪽 정점을 머리 안으로 밀어 넣는다
  const g = mesh.geometry.clone(); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (y > -0.045 || z < 0.02) p.setXYZ(i, p.getX(i) * 0.9, y * 0.9, z * 0.9); }
  mesh.geometry = g;
}

const outfitCache = {};
function outfitMat(o) {
  const key = o.type + o.c1 + o.c2;
  if (outfitCache[key]) return outfitCache[key];
  let map = null;
  if (o.type === 9) map = canvasTex(64, 64, (g) => { g.fillStyle = o.c1; g.fillRect(0, 0, 64, 64); g.fillStyle = o.c2; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 6); }, { repeat: [1, 4] });
  if (o.type === 10) map = canvasTex(64, 64, (g) => { g.fillStyle = o.c1; g.fillRect(0, 0, 64, 64); g.fillStyle = o.c2; g.globalAlpha = 0.5; for (let k = 0; k < 64; k += 16) { g.fillRect(k, 0, 5, 64); g.fillRect(0, k, 64, 5); } }, { repeat: [3, 3] });
  const m = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : o.c1, map, roughness: o.type === 7 ? 0.38 : (o.type === 0 || o.type === 1 ? 0.62 : 0.85), metalness: o.type === 7 ? 0.15 : 0 });
  if (o.type === 7) m.color.set('#1c1b20');
  return (outfitCache[key] = m);
}
function addOutfitDetails(TB, o, accentM, skinM, female, tw, hgt) {
  const add = (geo, m, x, y, z, sx, sy, sz, rx, ry, rz) => TB.of(m).add(geo, x, y * hgt, z, sx, sy, sz, rx, ry, rz);
  const white = mat('#f1efe8', { roughness: 0.7 });
  const fz = 0.133;
  if (o.type === 0 || o.type === 1 || o.type === 8) {
    add(G.box, o.type === 8 ? mat(o.c2, { roughness: 0.7 }) : white, 0, 0.4, fz - 0.012, 0.075, 0.12, 0.01);
    if (o.type === 0) add(G.box, accentM, 0, 0.33, fz - 0.003, 0.028, 0.2, 0.012, 0.05, 0, 0);
    if (o.type === 1) { add(G.sphereLo, accentM, -0.017, 0.445, fz - 0.002, 0.02, 0.012, 0.01); add(G.sphereLo, accentM, 0.017, 0.445, fz - 0.002, 0.02, 0.012, 0.01); }
    if (o.type !== 8) for (const sx of [-1, 1]) add(G.box, mat(new THREE.Color(o.c1).multiplyScalar(0.7).getStyle(), { roughness: 0.5 }), sx * 0.05, 0.37, fz - 0.006, 0.03, 0.17, 0.008, 0, 0, sx * 0.35);
  } else if (o.type === 2) {
    add(G.hood, outfitMat(o), 0, 0.47, -0.04, 1.2, 1, 1, Math.PI / 2.3, 0, 0);
    for (const sx of [-1, 1]) add(G.cyl, white, sx * 0.03, 0.38, fz - 0.005, 0.004, 0.1, 0.004);
  } else if (o.type === 3) {
    add(G.cyl, outfitMat(o), 0, 0.5, 0, 0.058, 0.09, 0.058);
  } else if (o.type === 4 || o.type === 10 || o.type === 11) {
    for (const sx of [-1, 1]) add(G.box, o.type === 10 ? white : mat(o.c1, { roughness: 0.8 }), sx * 0.03, 0.465, fz - 0.035, 0.05, 0.025, 0.04, 0.2, 0, sx * -0.5);
    if (o.type === 11) for (const sx of [-1, 1]) add(G.box, accentM, sx * 0.07, 0.25, fz, 0.022, 0.42, 0.01);
  } else if (o.type === 5) {
    add(G.disc, accentM, 0, 0.27, fz + 0.002, 1, 1, 1);
  } else if (o.type === 6) {
    add(G.tri, skinM, 0, 0.435, fz - 0.016, 1, 1.4, 1, 0, 0, Math.PI);
  } else if (o.type === 7) {
    add(G.box, accentM, 0, 0.3, fz - 0.01, 0.07, 0.3, 0.01);
    for (const sx of [-1, 1]) add(G.box, mat('#2a2930', { roughness: 0.3, metalness: 0.2 }), sx * 0.06, 0.4, fz - 0.002, 0.035, 0.14, 0.01, 0, 0, sx * 0.4);
  }
}
const capCache = {};
function capGeo(phi) { return capCache[phi] || (capCache[phi] = new THREE.SphereGeometry(0.133, 32, 16, 0, TAU, 0, phi)); }
function addHair(HD, head, ch, hairM, female) {
  if (ch.hair === '대머리' || ch.style < 0) return;
  const st = ch.style, B = HD.of(hairM);
  const cap = (phi, sy, sz, y, z, rx) => B.add(capGeo(phi), 0, y, z, 1.02, sy, sz, rx == null ? -0.35 : rx);
  if (!female) {
    if (st === 0) cap(1.45, 1.0, 1.04, 0.01, -0.012);
    else if (st === 1) { cap(1.45, 1.02, 1.05, 0.012, -0.012); B.add(G.sphereLo, 0.04, 0.105, 0.075, 0.06, 0.022, 0.04, 0, 0, 0.3); }
    else if (st === 2) {
      cap(1.35, 1.0, 1.04, 0.01, -0.01);
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * TAU, r = 0.07 + (k % 2) * 0.03;
        const x = Math.cos(a) * r, y = 0.13 - (k % 2) * 0.02, z = Math.sin(a) * r * 0.9 - 0.01;
        B.add(G.spike, x, y, z, 1, 1, 1, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      }
    } else if (st === 3) {
      for (let i = 0; i < 38; i++) {
        const u = hash(i * 3.1 + (ch.id || 1)), v = hash(i * 7.7 + 2); const th = u * TAU, ph = 0.15 + v * 1.25;
        let x = Math.sin(ph) * Math.cos(th) * 0.128, y = Math.cos(ph) * 0.13 + 0.01, z = Math.sin(ph) * Math.sin(th) * 0.13 - 0.015;
        if (z > 0.06 && y < 0.07) y = 0.07 + v * 0.03;
        B.add(G.curl, x, y, z);
      }
    } else cap(1.4, 1.05, 1.12, 0.015, -0.025, -0.5);
  } else {
    if (st === 0 || st === 4) {
      cap(1.55, 1.03, 1.06, 0.008, -0.014);
      if (st === 4) { B.add(G.hairBack, 0, -0.11, -0.06, 1.25, 1.05, 0.55); for (const sx of [-1, 1]) B.add(G.wave, sx * 0.11, -0.13, -0.01, 1, 1, 1, 0, Math.PI / 2, 0); }
      else B.add(G.hairBack, 0, -0.11, -0.06, 1.1, 1, 0.45);
      for (const sx of [-1, 1]) B.add(G.hairSide, sx * 0.118, -0.07, 0);
    } else if (st === 1) cap(1.95, 1.0, 1.06, 0.004, -0.012, -0.05);
    else if (st === 2) {
      cap(1.5, 1.02, 1.05, 0.01, -0.012);
      B.add(G.tail, 0, -0.01, -0.16, 1, 1, 1, 0.5);
      HD.of(mat('#c9a23c', { metalness: 0.6, roughness: 0.3 })).add(G.tie, 0, 0.07, -0.135, 1, 1, 1, 1.0);
    } else if (st === 3) { cap(1.5, 1.02, 1.05, 0.01, -0.012); B.add(G.sphere, 0, 0.15, -0.06, 0.055); }
  }
}
function addGlasses(HD, ch, eg) {
  const sun = ch.glasses === '선글라스';
  const fm = mat(ch.frame || '#222', { roughness: 0.3, metalness: 0.5 });
  const square = ch.glasses === '네모난 안경';
  const lensM = sun ? mat('#0c0d10', { roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.9 }) : mat('#cfe6ff', { roughness: 0.05, transparent: true, opacity: 0.12, depthWrite: false });
  const F = HD.of(fm), L = HD.of(lensM);
  for (const sx of [-1, 1]) {
    if (square) { F.add(G.ringSq, sx * eg, 0.008, 0.128, 1.1, 0.85, 1, 0, 0, Math.PI / 4); L.add(G.lensSq, sx * eg, 0.008, 0.127, 1.1, 0.85, 1, 0, 0, Math.PI / 4); }
    else { F.add(G.ring, sx * eg, 0.008, 0.128); L.add(G.lens, sx * eg, 0.008, 0.127); }
    F.add(G.box, sx * 0.116, 0.012, 0.065, 0.003, 0.004, 0.13);
  }
  F.add(G.box, 0, 0.014, 0.13, eg * 2 - 0.056, 0.004, 0.004);
}

let _chairGeo = null;
function makeChair() {
  if (!_chairGeo) {
    const seat = new THREE.BoxGeometry(0.5, 0.1, 0.48); seat.translate(0, 0.47, -0.02);
    const back = new THREE.CapsuleGeometry(0.24, 0.32, 6, 16); back.scale(1, 1, 0.28); back.translate(0, 0.9, -0.27);
    const legs = [];
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.17], [0.2, 0.17]]) { const l = new THREE.CylinderGeometry(0.018, 0.014, 0.42, 8); l.translate(x, 0.21, z); legs.push(l); }
    const trim = new THREE.TorusGeometry(0.235, 0.012, 6, 24); trim.scale(1, 1.55, 1); trim.translate(0, 0.9, -0.24);
    _chairGeo = { lea: mergeGeometries([seat, back]), metal: mergeGeometries(legs.concat([trim])) };
  }
  const g = new THREE.Group();
  const a = new THREE.Mesh(_chairGeo.lea, mat('#3a1a1c', { roughness: 0.45, map: leatherTex(), color: '#4a1d22' })); a.receiveShadow = true;
  const b = new THREE.Mesh(_chairGeo.metal, GOLD());
  g.add(a, b);
  return g;
}
let _backMat = null;
function backMat() {
  if (_backMat) return _backMat;
  const t = cardAtlas().clone(); t.repeat.set(1 / 14, 1 / 4); t.offset.set(0, 3 / 4); t.needsUpdate = true;
  return (_backMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, alphaTest: 0.5, side: THREE.DoubleSide }));
}

// ================= 방(라운지) =================
const world = { tables: [], lamps: [], slots: null, bokeh: null };
function buildRoom() {
  world.group = new THREE.Group(); scene.add(world.group);
  scene.background = new THREE.Color('#07060a');
  scene.fog = new THREE.FogExp2('#07060a', 0.055);
  // 바닥
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 48), new THREE.MeshStandardMaterial({ map: carpetTex(), roughness: 1, color: '#ffffff' }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; world.group.add(floor);
  // 벽: 나무 판넬 + 금색 띠
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 5.5, 48, 1, true), new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.6, side: THREE.BackSide, color: '#9a8a80' }));
  wall.position.y = 2.75; world.group.add(wall);
  const ceil = new THREE.Mesh(new THREE.CircleGeometry(11, 32), mat('#0b0a0e', { roughness: 1 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 5.4; world.group.add(ceil);
  // 벽등(빛나는 판): 하나의 InstancedMesh
  const sconce = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.25, 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8a').multiplyScalar(3.2) }), 16);
  for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; _v.set(Math.cos(a) * 10.9, 2.4, Math.sin(a) * 10.9); _m.lookAt(_v, new V3(0, 2.4, 0), new V3(0, 1, 0)); _m.setPosition(_v); sconce.setMatrixAt(k, _m); }
  world.group.add(sconce);
  // 슬롯머신 줄(배경): 몸통과 화면 각각 InstancedMesh
  const nS = 14;
  const slotBody = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1.6, 0.6), mat('#1a1418', { roughness: 0.4, metalness: 0.5 }), nS);
  const slotScr = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.45), new THREE.MeshBasicMaterial({ color: '#ffffff' }), nS);
  const slotTop = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.12, 0.62), new THREE.MeshBasicMaterial({ color: '#ffffff' }), nS);
  for (let k = 0; k < nS; k++) {
    const a = Math.PI * 0.62 + (k / (nS - 1)) * Math.PI * 0.76 + (k >= nS / 2 ? Math.PI * 0.0 : 0);
    const ang = k < nS / 2 ? Math.PI * 0.75 + k * 0.12 : Math.PI * 0.25 - (k - nS / 2) * 0.12 - Math.PI * 0.0;
    const x = Math.cos(ang) * 9.6, z = Math.sin(ang) * 9.6 * -1;
    _v.set(x, 0.8, z); _m.lookAt(_v, new V3(0, 0.8, 0), new V3(0, 1, 0)); _m.setPosition(_v);
    slotBody.setMatrixAt(k, _m);
    _v2.set(0, 0.35, -0.305).applyMatrix4(_m.clone().setPosition(0, 0, 0)); const m2 = _m.clone(); m2.setPosition(_v.x + _v2.x, 0.8 + 0.35, _v.z + _v2.z);
    // 화면은 몸통 앞쪽(방 가운데 쪽)
    const dir = new V3(-x, 0, -z).normalize();
    const m3 = new THREE.Matrix4().lookAt(new V3(0, 0, 0), dir.clone().multiplyScalar(-1), new V3(0, 1, 0)); m3.setPosition(x + dir.x * 0.31, 1.15, z + dir.z * 0.31);
    slotScr.setMatrixAt(k, m3);
    const m4 = _m.clone(); m4.setPosition(x, 1.66, z); slotTop.setMatrixAt(k, m4);
    slotScr.setColorAt(k, _c.setHSL(0.08 + hash(k) * 0.9, 0.7, 0.5).multiplyScalar(1.6));
    slotTop.setColorAt(k, _c.setHSL(0.1 + hash(k + 9) * 0.1, 0.9, 0.55).multiplyScalar(2.4));
  }
  world.group.add(slotBody, slotScr, slotTop);
  world.slots = slotScr;
  // 바 카운터와 술병 선반
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 1.1, 0.7), new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.4, color: '#c8b0a0' }));
  bar.position.set(0, 0.55, -9.2); world.group.add(bar);
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.06, 0.8), GOLD()); barTop.position.set(0, 1.12, -9.2); world.group.add(barTop);
  const nb = 36, bottles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.05, 0.32, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1, metalness: 0.2, emissive: '#000000' }), nb);
  for (let k = 0; k < nb; k++) { const row = Math.floor(k / 12); _m.makeTranslation(-2.2 + (k % 12) * 0.4, 1.7 + row * 0.55, -10.4); bottles.setMatrixAt(k, _m); bottles.setColorAt(k, _c.setHSL(hash(k * 3) * 0.15 + (k % 3 ? 0.02 : 0.3), 0.7, 0.35)); }
  world.group.add(bottles);
  const shelfGlow = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9f45').multiplyScalar(0.5) }));
  shelfGlow.position.set(0, 2.2, -10.55); world.group.add(shelfGlow);
  // 다른 테이블들(분위기)
  // 장식 테이블 4개(의자·전등 포함)는 재질별로 한 메시로 합친다
  const decor = new THREE.Group();
  for (const [x, z, tier] of [[-3.7, -3.2, 1], [3.7, -3.2, 2], [-4.0, 3.0, 3], [4.0, 3.0, 0]]) {
    const t = makeTable('round', tier); t.position.set(x, 0, z); decor.add(t);
    const l = makeLamp(false); l.position.set(x, 0, z); decor.add(l);
    for (let k = 0; k < 4; k++) { const c = makeChair(); const a = k / 4 * TAU + 0.4; c.position.set(x + Math.sin(a) * 1.25, 0, z + Math.cos(a) * 1.25); c.rotation.y = a + Math.PI; decor.add(c); }
  }
  world.group.add(mergeByMaterial(decor));
  // 떠다니는 빛망울(보케)
  const nB = 70, pos = new Float32Array(nB * 3), col = new Float32Array(nB * 3);
  for (let k = 0; k < nB; k++) {
    const a = hash(k) * TAU, r = 5 + hash(k + 50) * 5;
    pos.set([Math.cos(a) * r, 0.6 + hash(k + 99) * 3.5, Math.sin(a) * r], k * 3);
    _c.setHSL(0.07 + hash(k + 7) * 0.08, 0.8, 0.6); col.set([_c.r, _c.g, _c.b], k * 3);
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  world.bokeh = new THREE.Points(bg, new THREE.PointsMaterial({ size: 0.35, map: bokehSprite(), vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  world.group.add(world.bokeh);
}

// 정지한 물체 묶음을 재질별로 합친다(그리기 호출 줄이기)
function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const by = new Map();
  group.traverse(m => {
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(g);
  });
  const out = new THREE.Group();
  by.forEach((list, m) => { const me = new THREE.Mesh(mergeGeometries(list), m); me.receiveShadow = true; out.add(me); });
  return out;
}
function makeTable(shape, tier) {
  const g = new THREE.Group();
  const R = 0.95, H = 0.76;
  const half = shape === 'half';
  // 펠트: 벨벳처럼 가장자리에서 은은하게 빛나는 sheen + 섬유 법선
  const feltM = new THREE.MeshPhysicalMaterial({ map: feltTex(tier), roughness: 0.95, color: '#ffffff', sheen: 1, sheenRoughness: 0.7, sheenColor: new THREE.Color('#1c3327'), normalMap: feltNormal(), normalScale: new THREE.Vector2(0.35, 0.35) });
  const felt = new THREE.Mesh(half ? new THREE.CylinderGeometry(R * 1.15, R * 1.15, 0.04, 64, 1, false, -Math.PI / 2, Math.PI) : new THREE.CylinderGeometry(R, R, 0.04, 64), feltM);
  felt.position.y = H; felt.receiveShadow = true; g.add(felt);
  g.userData.felt = feltM;
  // 테마용: 레일 안쪽 LED 띠(라스베이거스 테마에서만 보임)
  const led = new THREE.Mesh(new THREE.TorusGeometry((half ? R * 1.15 : R) - 0.03, 0.0045, 6, 96, half ? Math.PI : TAU), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
  led.rotation.x = Math.PI / 2; led.position.y = H + 0.021; led.visible = false; g.add(led); g.userData.led = led;
  // 가죽 레일: 짙은 마호가니 가죽, 잔주름 법선 + 얇은 코팅 광
  const railM = new THREE.MeshPhysicalMaterial({ color: '#2a140e', roughness: 0.5, normalMap: leatherNormal(), normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 0.35, clearcoatRoughness: 0.45 });
  const rail = new THREE.Mesh(new THREE.TorusGeometry(half ? R * 1.15 : R, 0.07, 14, 72, half ? Math.PI : TAU), railM);
  rail.rotation.x = Math.PI / 2; rail.position.y = H + 0.03; rail.castShadow = true; rail.receiveShadow = true; g.add(rail);
  g.userData.rail = railM;
  const trim = new THREE.Mesh(new THREE.TorusGeometry((half ? R * 1.15 : R) - 0.075, 0.008, 6, 72, half ? Math.PI : TAU), GOLD());
  trim.rotation.x = Math.PI / 2; trim.position.y = H + 0.025; g.add(trim);
  if (half) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(R * 2.3 + 0.14, 0.09, 0.1), railM); edge.position.set(0, H + 0.01, 0); g.add(edge);
    // 딜러 쪽 캐비닛: 테이블 아래가 비어 보이지 않게 막는다
    const cab = new THREE.Mesh(new THREE.BoxGeometry(R * 2.3, H - 0.04, 0.36), new THREE.MeshStandardMaterial({ map: woodTex(), color: '#5a4038', roughness: 0.5 }));
    cab.position.set(0, (H - 0.04) / 2, 0.12); cab.receiveShadow = true; g.add(cab);
  }
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.4, H - 0.02, 24), DARKMETAL()); ped.position.y = (H - 0.02) / 2; g.add(ped);
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(half ? R * 1.15 : R, (half ? R * 1.15 : R) - 0.05, 0.1, 64, 1, true, half ? -Math.PI / 2 : 0, half ? Math.PI : TAU), new THREE.MeshPhysicalMaterial({ map: woodTex(), roughness: 0.4, color: '#b49a88', clearcoat: 0.8, clearcoatRoughness: 0.18, side: THREE.DoubleSide }));
  apron.position.y = H - 0.05; g.add(apron); g.userData.apron = apron.material;
  return g;
}
// ---------- 대회용 스타디움 테이블: 긴 사각형 양쪽에 반원(실제 대회 테이블 약 2.7×1.3m 비율) ----------
// 긴 축 = X, 딜러는 -Z 긴 변 가운데(내 자리 맞은편), 나는 +Z 가운데
const STAD = { L: 2.4, W: 1.2, H: 0.76 };
// 둘레 위의 점: s = 0..1(+Z 가운데에서 시작해 시계 반대), inset만큼 안쪽, out만큼 바깥
class StadiumCurve extends THREE.Curve {
  constructor(L, W, y, off) { super(); this.L = L; this.W = W; this.y = y; this.off = off || 0; }
  getPoint(s, out = new V3()) {
    const r = this.W / 2 + this.off, hx = this.L / 2 - this.W / 2;
    const P = 4 * hx + TAU * r;
    let d = ((s % 1) + 1) % 1 * P;
    // 앞 긴 변 가운데(+Z)에서 +X 쪽으로
    if (d < hx) return out.set(d, this.y, r);
    d -= hx;
    if (d < Math.PI * r) { const a = Math.PI / 2 - d / r; return out.set(hx + Math.cos(a) * r, this.y, Math.sin(a) * r); }
    d -= Math.PI * r;
    if (d < 2 * hx) return out.set(hx - d, this.y, -r);
    d -= 2 * hx;
    if (d < Math.PI * r) { const a = -Math.PI / 2 - d / r; return out.set(-hx + Math.cos(a) * r, this.y, Math.sin(a) * r); }
    d -= Math.PI * r;
    return out.set(-hx + d, this.y, r);
  }
}
function stadiumShape(L, W, inset) {
  const r = W / 2 - inset, hx = L / 2 - W / 2, s = new THREE.Shape();
  s.moveTo(-hx, -r); s.lineTo(hx, -r); s.absarc(hx, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-hx, r); s.absarc(-hx, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}
// 펠트 그림: 등급 색 + 결 + 베팅 선 + 투어 엠블럼 자리(희미하게)
const stadFeltCache = {};
function stadiumFeltTex(tier, tour) {
  const key = tier + '|' + (tour ? tour.id : '');
  if (stadFeltCache[key]) return stadFeltCache[key];
  return (stadFeltCache[key] = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = tour && tour.felt ? tour.felt : FELT[tier]; g.fillRect(0, 0, w, h);
    noise(g, w, h, 16000, 0.06, false); noise(g, w, h, 9000, 0.03, true);
    // 가장자리가 조금 어둡게(조명 웅덩이)
    const vg = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.55); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
    // 베팅 선(스타디움 모양)
    g.strokeStyle = tour ? tour.line || FELT_LINE : FELT_LINE; g.lineWidth = 5;
    const r = h * 0.36, hx = w / 2 - h / 2;
    g.beginPath(); g.moveTo(w / 2 - hx, h / 2 - r); g.lineTo(w / 2 + hx, h / 2 - r); g.arc(w / 2 + hx, h / 2, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(w / 2 - hx, h / 2 + r); g.arc(w / 2 - hx, h / 2, r, Math.PI / 2, Math.PI * 1.5); g.stroke();
    // 엠블럼(그림이 오면 바꿔 끼운다): 투어 이름을 은은하게
    if (tour) {
      g.save(); g.globalAlpha = 0.16; g.fillStyle = tour.color || '#d4af37';
      g.font = `700 ${h * 0.13}px "Cormorant Garamond", "Playfair Display", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(tour.short, w / 2, h * 0.62); g.lineWidth = 3; g.strokeStyle = tour.color || '#d4af37';
      g.beginPath(); g.arc(w / 2, h * 0.62, h * 0.12, 0, TAU); g.globalAlpha = 0.1; g.stroke(); g.restore();
    }
  }));
}
function makeStadium(tier) {
  const g = new THREE.Group();
  const { L, W, H } = STAD;
  const feltM = new THREE.MeshPhysicalMaterial({ map: stadiumFeltTex(tier, null), roughness: 0.95, sheen: 1, sheenRoughness: 0.7, sheenColor: new THREE.Color('#1c3327'), normalMap: feltNormal(), normalScale: new THREE.Vector2(0.35, 0.35) });
  const fg = new THREE.ShapeGeometry(stadiumShape(L, W, 0.13), 24);
  // UV: 펠트 그림(2:1)을 긴 축에 맞춘다
  { const p = fg.attributes.position, uv = fg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + L / 2) / L, (p.getY(i) + W / 2) / W); }
  fg.rotateX(-Math.PI / 2);
  const felt = new THREE.Mesh(fg, feltM); felt.position.y = H + 0.02; felt.receiveShadow = true; g.add(felt);
  g.userData.felt = feltM;
  // 나무 띠(레일 안쪽)
  const woodS = stadiumShape(L, W, 0.075); woodS.holes.push(stadiumShape(L, W, 0.13));
  const wg = new THREE.ShapeGeometry(woodS, 24); wg.rotateX(-Math.PI / 2);
  const woodM = new THREE.MeshPhysicalMaterial({ map: woodTex(), roughness: 0.35, color: '#c9a58a', clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const wood = new THREE.Mesh(wg, woodM); wood.position.y = H + 0.024; wood.receiveShadow = true; g.add(wood);
  g.userData.apron = woodM;
  // 가죽 레일
  const railM = new THREE.MeshPhysicalMaterial({ color: '#2a140e', roughness: 0.5, normalMap: leatherNormal(), normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 0.35, clearcoatRoughness: 0.45 });
  const rail = new THREE.Mesh(new THREE.TubeGeometry(new StadiumCurve(L, W, H + 0.035, -0.035), 160, 0.062, 12, true), railM);
  rail.castShadow = true; rail.receiveShadow = true; g.add(rail); g.userData.rail = railM;
  const trim = new THREE.Mesh(new THREE.TubeGeometry(new StadiumCurve(L, W, H + 0.028, -0.072), 160, 0.006, 5, true), GOLD()); g.add(trim);
  const led = new THREE.Mesh(new THREE.TubeGeometry(new StadiumCurve(L, W, H + 0.03, -0.0), 160, 0.004, 5, true), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
  led.position.y = -0.06; led.visible = false; g.add(led); g.userData.led = led;
  // 옆면(앞치마)
  const ap = new THREE.Mesh(new THREE.TubeGeometry(new StadiumCurve(L, W, H - 0.04, -0.045), 160, 0.05, 6, true), new THREE.MeshStandardMaterial({ color: '#141012', roughness: 0.6 }));
  ap.scale.y = 1; g.add(ap);
  const base = new THREE.Mesh(new THREE.ExtrudeGeometry(stadiumShape(L, W, 0.1), { depth: 0.06, bevelEnabled: false, curveSegments: 16 }), new THREE.MeshStandardMaterial({ color: '#141012', roughness: 0.6 }));
  base.rotation.x = -Math.PI / 2; base.position.y = H - 0.06; g.add(base);
  for (const sx of [-1, 1]) {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, H - 0.08, 20), DARKMETAL()); ped.position.set(sx * (L / 2 - W / 2) * 0.7, (H - 0.08) / 2, 0); g.add(ped);
  }
  // 딜러 앞: 칩 트레이와 카드 슈
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.13), new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.4, metalness: 0.4 }));
  tray.position.set(0, H + 0.035, -W / 2 + 0.2); g.add(tray);
  const tc = ['#f2efe8', '#a3161c', '#1d6b3c', '#1b1a1c', '#5b2a7e', '#d9b23a'];
  const trayChips = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.019, 0.019, 0.16, 16), new THREE.MeshStandardMaterial({ roughness: 0.5 }), tc.length);
  tc.forEach((c, k) => { _m.makeRotationZ(Math.PI / 2).setPosition(-0.17 + k * 0.068, H + 0.06, -W / 2 + 0.2); trayChips.setMatrixAt(k, _m); trayChips.setColorAt(k, _c.set(c)); });
  g.add(trayChips);
  const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.2), new THREE.MeshPhysicalMaterial({ color: '#1a1a1e', roughness: 0.2, clearcoat: 1 }));
  shoe.position.set(0.42, H + 0.07, -W / 2 + 0.22); shoe.rotation.x = -0.2; shoe.castShadow = true; g.add(shoe);
  // 딜러 버튼(판마다 자리를 옮긴다)
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 24), [new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.4 }), new THREE.MeshStandardMaterial({ map: buttonTex(), roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: '#f4f1ea' })]);
  btn.position.set(0, H + 0.03, 0.3); btn.castShadow = true; g.add(btn); g.userData.button = btn;
  return g;
}
function buttonTex() { return canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1a1c'; g.font = '800 64px Montserrat, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('D', w / 2, h / 2 + 4); }); }
// 스타디움 자리: 둘레를 따라. 0번(나)은 +Z 가운데, 딜러는 -Z 가운데. count = 상대 수
const STAD_FR = { 1: [0.5], 2: [0.34, 0.66], 3: [0.25, 0.4, 0.75], 4: [0.17, 0.36, 0.64, 0.83], 5: [0.15, 0.29, 0.415, 0.67, 0.84] };
function stadiumSeats(count) {
  const cv = new StadiumCurve(STAD.L, STAD.W, 0, 0.42);
  return (STAD_FR[count] || []).map(f => { const p = cv.getPoint(f); return { x: p.x, z: p.z, ang: Math.atan2(p.x, -p.z) }; });
}

function makeLamp(main) {
  const g = new THREE.Group();
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.5, 0.26, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#0f1d16', roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
  shade.position.y = 2.45; g.add(shade);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.012, 6, 40), GOLD()); rim.rotation.x = Math.PI / 2; rim.position.y = 2.32; g.add(rim);
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd7a0').multiplyScalar(main ? 1.6 : 2.2) }));
  bulb.rotation.x = Math.PI / 2; bulb.position.y = 2.36; g.add(bulb);
  const cord = new THREE.Mesh(G.cyl, DARKMETAL()); cord.scale.set(0.008, 3, 0.008); cord.position.y = 4.0; g.add(cord);
  return g;
}

// ================= 대회 환경: 대회장 홀·파이널 무대 (Blender에서 조명을 구운 GLB) =================
// 구운 재질(baked_*)은 조명 없이 그림 그대로(MeshBasicMaterial), 배너(banner)는 투어 색 그림, 스크린(screen)은 순위표 캔버스.
// GLB를 못 받으면 코드로 만든 가벼운 홀로 대신한다. 대회 모드에 들어갈 때만 받는다(첫 로딩에 영향 없음).
const ENV = { cache: {}, cur: null, group: null, screenTex: null, bannerTex: null, people: null, spots: null };
const ENV_FILES = { hall: 'assets/env/tourney_hall.glb', final: 'assets/env/final_stage.glb' };
function bannerCanvas(tour) {
  return canvasTex(256, 768, (g, w, h) => {
    const c1 = tour ? tour.bg : '#101014', c2 = tour ? tour.color : '#d4af37';
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c1); gr.addColorStop(1, '#050507'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = c2; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
    g.globalAlpha = 0.18; for (let y = 60; y < h; y += 46) { g.beginPath(); g.moveTo(14, y); g.lineTo(w / 2, y + 26); g.lineTo(w - 14, y); g.strokeStyle = c2; g.lineWidth = 2; g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = c2; g.textAlign = 'center'; g.font = '700 64px "Cormorant Garamond","Playfair Display",serif';
    g.save(); g.translate(w / 2, h * 0.5); g.rotate(-Math.PI / 2); g.fillText(tour ? tour.short : 'CARD LOUNGE', 0, 20); g.restore();
  });
}
function screenCanvas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 576;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 순위 스크린에 글을 그린다: rows = [[이름, 칩]], title
function drawScreen(title, rows, tour) {
  if (!ENV.screenTex) return;
  const c = ENV.screenTex.image, g = c.getContext('2d'), w = c.width, h = c.height;
  g.fillStyle = '#05060a'; g.fillRect(0, 0, w, h);
  const col = tour ? tour.color : '#d4af37';
  g.fillStyle = col; g.fillRect(0, 0, w, 70);
  g.fillStyle = '#050507'; g.font = '800 40px Montserrat, sans-serif'; g.textBaseline = 'middle'; g.fillText(title || 'CHIP COUNTS', 28, 37);
  g.font = '700 34px Montserrat, "Pretendard Variable", sans-serif';
  (rows || []).slice(0, 9).forEach((r, i) => {
    const y = 110 + i * 52;
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.08)'; g.fillRect(16, y - 24, w - 32, 48);
    g.fillStyle = r[2] ? col : '#e9e6df'; g.fillText(`${i + 1}. ${r[0]}`, 32, y);
    g.textAlign = 'right'; g.fillText(r[1], w - 32, y); g.textAlign = 'left';
  });
  ENV.screenTex.needsUpdate = true;
}
function prepEnv(root, tour) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material, name = (m && m.name) || '';
    // glTF UV는 위아래가 캔버스 텍스처(flipY)와 반대라 뒤집어 준다
    if (/banner|screen/.test(name) && o.geometry.attributes.uv && !o.userData.uvFlip) { const uv = o.geometry.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k)); uv.needsUpdate = true; o.userData.uvFlip = 1; }
    if (/^baked/.test(name)) { o.material = new THREE.MeshBasicMaterial({ map: m.map, fog: true }); if (m.map) m.map.colorSpace = THREE.SRGBColorSpace; }
    else if (/banner/.test(name)) { o.material = new THREE.MeshBasicMaterial({ map: ENV.bannerTex, fog: true, side: THREE.DoubleSide }); }
    else if (/screen/.test(name)) { o.material = new THREE.MeshBasicMaterial({ map: ENV.screenTex, toneMapped: false }); }
    else if (/beam/.test(name)) { o.material = new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); }
    o.castShadow = false; o.receiveShadow = false;
    if (/people/.test(o.name)) ENV.people = o;
  });
}
// 코드로 만든 대체 홀: 테이블 몇 개와 어두운 바닥, 천장 조명 웅덩이
function fallbackEnv(kind) {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: kind === 'final' ? '#050507' : '#0b0c16', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const deco = new THREE.Group();
  const spots = kind === 'final' ? [] : [[-4, 0], [4, 0], [-8, 0], [8, 0], [-4, -4.4], [0, -4.4], [4, -4.4], [-8, -4.4], [8, -4.4], [0, -8.8], [-4, -8.8], [4, -8.8]];
  spots.forEach(([x, z]) => { const t = makeStadium(1); t.position.set(x, 0, z); deco.add(t); });
  if (spots.length) g.add(mergeByMaterial(deco));
  const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(1.8, 32), new THREE.MeshBasicMaterial({ color: '#2a2418', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), Math.max(1, spots.length));
  spots.forEach(([x, z], k) => { _m.makeRotationX(-Math.PI / 2).setPosition(x, 0.01, z); pool.setMatrixAt(k, _m); });
  pool.count = spots.length; g.add(pool);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 4.7), new THREE.MeshBasicMaterial({ map: ENV.screenTex, toneMapped: false }));
  scr.position.set(0, 4.5, kind === 'final' ? -7 : -15.8); g.add(scr);
  return g;
}
function loadEnv(kind) {
  if (ENV.cache[kind]) return ENV.cache[kind];
  return (ENV.cache[kind] = new GLTFLoader().loadAsync(ENV_FILES[kind]).then(gl => gl.scene, e => { console.warn('대회 환경 GLB 없음, 코드 홀로 대신:', kind, e && e.message); return null; }));
}
// kind: 'hall' | 'final' | null(라운지로)
async function showEnv(kind, tour) {
  if (!ENV.screenTex) ENV.screenTex = screenCanvas();
  if (kind && tour) { if (ENV.bannerTex) ENV.bannerTex.dispose(); ENV.bannerTex = bannerCanvas(tour); }
  if (!kind) {
    if (ENV.group) { scene.remove(ENV.group); ENV.group = null; }
    ENV.cur = null; ST.env = null; world.group.visible = true; T.lamp.visible = true;
    if (scene.fog && ST.fog0) scene.fog.density = ST.fog0;
    return;
  }
  if (ENV.cur === kind && ENV.group) { prepEnv(ENV.group, tour); return; }
  ENV.cur = kind; ST.env = kind;
  const root = await loadEnv(kind);
  if (ENV.cur !== kind) return;
  if (ENV.group) scene.remove(ENV.group);
  ENV.people = null;
  ENV.group = root ? root.clone(true) : fallbackEnv(kind);
  prepEnv(ENV.group, tour);
  scene.add(ENV.group);
  world.group.visible = false; T.lamp.visible = kind !== 'final';
  if (scene.fog) { ST.fog0 = ST.fog0 || scene.fog.density; scene.fog.density = kind === 'final' ? 0.05 : 0.028; }
  renderer.shadowMap.needsUpdate = true;
}

// ================= 메인 테이블, 조명 =================
const T = {};
function buildMain() {
  T.group = new THREE.Group(); scene.add(T.group);
  T.round = makeTable('round', 0); T.half = makeTable('half', 0); T.half.visible = false;
  T.stadium = makeStadium(0); T.stadium.visible = false;
  T.group.add(T.round, T.half, T.stadium);
  T.lamp = makeLamp(true); scene.add(T.lamp);
  // 조명: 반구광(아주 약하게) + 테이블 위 스포트(그림자) + 뒤쪽 테두리광 + 앞쪽 보조광
  T.hemi = new THREE.HemisphereLight('#ffe7c4', '#1a0b10', 0.35); scene.add(T.hemi);
  const key = T.key = new THREE.SpotLight('#ffd9a8', 38, 9, 0.62, 0.55, 1.6);
  key.position.set(-0.6, 3.6, 0.9); key.target.position.set(0, 0.7, -0.2);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.camera.near = 1; key.shadow.camera.far = 7;
  scene.add(key, key.target);
  const rim = T.rim = new THREE.DirectionalLight('#ffb070', 1.6); rim.position.set(0.5, 2.2, -3.5); scene.add(rim);
  const fill = T.fill = new THREE.DirectionalLight('#9fb6ff', 0.35); fill.position.set(2.5, 1.6, 2.5); scene.add(fill);
  // 내 자리 얼굴을 비추는 약한 전구(테이블 위 촛불 같은 느낌)
  const me = new THREE.PointLight('#ffc98a', 1.3, 2.4, 2); me.position.set(0, 1.25, 0.75); scene.add(me);
  // 관찰 창(층 2)에서도 같은 조명을 쓴다
  scene.traverse(o => { if (o.isLight) o.layers.enable(2); });
  // 관찰 창(얼굴 클로즈업)에서만 켜지는 얼굴 조명 (layer 2 전용)
  T.pipKey = new THREE.DirectionalLight('#ffe2c4', 0.6); T.pipFill = new THREE.DirectionalLight('#c8d6ff', 0.2);
  for (const L of [T.pipKey, T.pipFill]) { L.layers.set(2); scene.add(L, L.target); }
  // 카드 더미
  T.deck = new THREE.Group();
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.112), [mat('#eee8da'), mat('#eee8da'), backMat(), mat('#eee8da'), mat('#eee8da'), mat('#eee8da')]);
  deckBox.castShadow = true; T.deck.add(deckBox); T.deck.position.set(-0.28, 0.795, -0.05); T.deck.rotation.y = 0.25;
  T.group.add(T.deck);
  // 칩: 하나의 InstancedMesh(최대 260개)
  T.chips = new THREE.InstancedMesh(G.chip, chipMaterials(), 260); T.chips.castShadow = true; T.chips.count = 0;
  T.chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  T.group.add(T.chips);
  T.chipList = [];
  // 날아다니는 카드 풀
  T.cards = [];
  for (let k = 0; k < 40; k++) {
    const g = new THREE.Group();
    const fm = new THREE.MeshStandardMaterial({ map: cardAtlas().clone(), roughness: 0.42, alphaTest: 0.5 });
    fm.map.repeat.set(1 / 14, 1 / 4); fm.map.needsUpdate = true;
    const front = new THREE.Mesh(G.card, fm); front.rotation.x = -Math.PI / 2;
    const back = new THREE.Mesh(G.card, backMat()); back.rotation.x = Math.PI / 2; back.position.y = -0.0006;
    front.castShadow = true; g.add(front, back); g.visible = false;
    g.userData = { fm, busy: false };
    T.group.add(g); T.cards.push(g);
  }
}
function setCardFace(obj, c) {
  const si = ['S', 'D', 'H', 'C'].indexOf(c.s), r = c.r;
  obj.userData.fm.map.offset.set(r / 14, (3 - Math.max(0, si)) / 4);
}
function takeCard() {
  let c = T.cards.find(x => !x.userData.busy && !x.visible) || T.cards.find(x => !x.userData.busy && x.userData.layer === 'pile') || T.cards[0];
  c.userData.busy = true; c.visible = true; c.userData.layer = null;
  return c;
}

// ================= 상태 =================
const ST = {
  mode: 'none', chars: new Map(), labels: new Map(), me: null, mine: null, focus: null, dealer: null,
  camPos: new V3(0, 2.6, 6.5), camTgt: new V3(0, 0.9, 0), camVel: new V3(), camTgtVel: new V3(), camFx: null, camPosT: new V3(0, 2.6, 6.5), camTgtT: new V3(0, 0.9, 0),
  tweens: [], shakeT: 0, lobbyNPC: [], pile: [], tableCards: [], game: null, seats: [], turnUid: 0, fovT: 50,
};
function now() { return performance.now(); }

// 좌석 배치: 내 자리는 카메라(테이블 앞쪽), 상대는 맞은편 호 위
function seatLayout(count) {
  const spread = [0, 0, 26, 42, 54, 60][count] * Math.PI / 180;
  const out = [];
  for (let k = 0; k < count; k++) {
    const phi = count === 1 ? 0 : -spread + (2 * spread) * k / (count - 1);
    const r = 1.32;
    out.push({ x: Math.sin(phi) * r, z: -Math.cos(phi) * r, ang: phi });
  }
  return out;
}

// 실사 캐릭터: 파일이 이미 있으면 바로 실사로, 없으면 절차 캐릭터를 먼저 세우고 다 받으면 바꿔 끼운다.
// ?proc 로 열면 절차 캐릭터만 쓴다(비교·저사양용). 파일을 못 받으면 조용히 절차 캐릭터로 남는다.
const REAL_ON = !/[?&]proc\b/.test(location.search) && location.protocol !== 'file:';
const REAL_K = { makeChair: () => makeChair(), get POSES() { return POSES; }, get JOINTS() { return JOINTS; }, fanGeo: n => G.fanBy[n], backMat: () => backMat(), get sphereLo() { return G.sphereLo; } };
const realFail = new Set();
function makeChar(actorOrChar, opts) {
  const ch = actorOrChar.char || actorOrChar;
  let c = null;
  if (REAL_ON) {
    const name = Real.modelFor(ch), src = Real.ready(name);
    if (src) c = new Real.RealCharacter(src, ch, opts, REAL_K);
    else if (!realFail.has(name)) Real.load(name).then(upgradeChars, e => { realFail.add(name); showWaiting(name); console.warn('실사 캐릭터를 못 불러와 기본 캐릭터로 둡니다:', name, e && e.message); });
  }
  if (!c) {
    c = new Character(ch, opts);
    // 실사 모델을 받는 중이면 예전(절차)캐릭터를 보이지 않게 두었다가, 다 받으면 실사로 바로 바꾼다
    if (REAL_ON && !realFail.has(Real.modelFor(ch))) { c.waitReal = Real.modelFor(ch); c.root.children.forEach(x => { x.visible = false; }); }
  }
  c.actor = actorOrChar.char ? actorOrChar : null;
  return c;
}
// 실사 모델을 끝내 못 받으면 숨겨 둔 절차 캐릭터를 보인다
function showWaiting(name) {
  const all = [...ST.chars.values(), ST.dealer, ST.mine, ...ST.lobbyNPC];
  all.forEach(c => { if (c && c.waitReal === name) { c.waitReal = null; c.root.children.forEach(x => { x.visible = true; }); } });
  renderer.shadowMap.needsUpdate = true;
}
// 받아 둔 모델이 생기면, 아직 절차 캐릭터인 자리를 실사로 바꾼다(위치·바라보기·부채·자세 유지)
function upgradeChars() {
  const swap = c => {
    if (!c || c.real) return c;
    const src = Real.ready(Real.modelFor(c.ch)); if (!src) return c;
    const n = new Real.RealCharacter(src, c.ch, c.opts, REAL_K);
    n.actor = c.actor; n.seat = c.seat; if (c.m2) n.m2 = true;
    n.root.position.copy(c.root.position); n.root.rotation.copy(c.root.rotation); n.root.visible = c.root.visible;
    n.lookAt.copy(c.lookAt); n.setFan(c.fanCount || 0); n.setBase(c.base);
    if (c.restO && n.restHands) n.restHands(c.restO);
    const parent = c.root.parent; if (parent) { parent.remove(c.root); parent.add(n.root); }
    n.alignHandles();
    return n;
  };
  ST.chars.forEach((c, k) => ST.chars.set(k, swap(c)));
  if (ST.dealer) ST.dealer = swap(ST.dealer);
  if (ST.mine) { const m = swap(ST.mine); if (m.m) m.m.noPlayer = true; if (m !== ST.mine) { m.root.traverse(x => { const two = x.layers.isEnabled(2); x.layers.set(1); if (two) x.layers.enable(2); }); ST.mine = m; } }
  ST.lobbyNPC = ST.lobbyNPC.map(swap);
  renderer.shadowMap.needsUpdate = true;
}
// 딜러가 쉴 때 두 손을 테이블 가장자리 위에 얹는다(몸 기준 좌표: 오른손, 왼손, 손바닥 아래로 비틀기)
const DEALER_REST = { r: [-0.17, 0.8, 0.3], l: [0.17, 0.8, 0.3], tw: -0.9 };
// 카메라 연출: push = 보는 곳 쪽으로 다가가는 비율, look = 시선을 끌어당길 곳(월드), w = 스프링 빠르기
function camFx(kind, ms, o) {
  if (ST.mode !== 'game' || motionLow()) return;
  const cur = ST.camFx;
  // 쇼다운·올인 연출 중에는 '내 차례' 같은 약한 연출이 덮어쓰지 않는다
  const rank = { myturn: 1, win: 2, showdown: 3, allin: 3, enter: 4 };
  if (cur && now() < cur.until && rank[cur.kind] > rank[kind]) return;
  ST.camFx = Object.assign({ kind, until: now() + ms * speedK(), push: 0, w: 2.4 }, o);
}
// 동작 클립: 실사·모션 2 캐릭터는 클립(예비 동작·IK 접촉)으로, 아니면 예전 자세 순서로
function act(c, name, seq, o) { if (!c) return; if (c.clip && c.clip(name, o)) return; c.play(seq); }
// 캐릭터 앞 테이블 위 두 손 자리(몸 기준 좌우 dx, 높이 y, 앞 z) → 월드. one이면 오른손 하나만
function handPts(c, dx, y, z, one) {
  const r = c.root.localToWorld(new V3(-Math.abs(dx) || 0, y, z));
  if (one) { const t = c.root.localToWorld(new V3(dx, y, z)); return { target: t }; }
  return { target: r, target2: c.root.localToWorld(new V3(Math.abs(dx), y, z)) };
}
function placeChar(c, x, z) {
  c.root.position.set(x, 0, z);
  c.root.rotation.y = Math.atan2(-x, -z);
  c.lookAt.set(0, 0.85, 0);
}
function clearChars() {
  ST.chars.forEach(c => disposeChar(c));
  ST.chars.clear();
  if (ST.mine) { disposeChar(ST.mine); ST.mine = null; }
  if (ST.dealer) { disposeChar(ST.dealer); ST.dealer = null; }
  Real.resetModels(CL.playerChar && CL.state && CL.state.player ? CL.playerChar() : null);
}
function disposeChar(c) { if (c.root.parent) c.root.parent.remove(c.root); }

// ================= 카메라 =================
function fitGameCamera() {
  const W = window.innerWidth, H = window.innerHeight, aspect = W / H;
  const portrait = aspect < 0.9;
  camera.fov = portrait ? 58 : 44;
  // 3D가 보이는 영역의 가운데(위쪽)로 시점을 옮긴다
  const stageFrac = ST.stageFrac || 0.5;
  // 가로 화면(노트북): 오른쪽 패널을 뺀 왼쪽 영역 가운데로 테이블을 옮긴다
  const sa = rectOf(document.querySelector('.stage-area'));
  const side = sa && sa.right < W - 200 ? W - sa.right : 0;
  ST.sideFrac = side / W;
  camera.setViewOffset(W, H, side / 2, side ? 0 : H * (0.5 - stageFrac * 0.5) * (portrait ? 1 : 0.6), W, H);
  camera.aspect = aspect; camera.updateProjectionMatrix();
  // 모든 상대 머리가 들어올 때까지 뒤로 물러난다
  const heads = [];
  ST.chars.forEach(c => heads.push(new V3(c.root.position.x, 1.2, c.root.position.z)));
  if (ST.dealer) heads.push(new V3(ST.dealer.root.position.x, 1.55, ST.dealer.root.position.z));
  if (ST.game === 'blackjack') { ST.camPosT.set(0, 2.05, 2.75); ST.camTgtT.set(0, 1.12, -0.35); return; }
  // 관찰 창(오른쪽 위)과 겹치지 않게: 관찰 창 아래쪽에 있는 머리만 창 아래로, 나머지는 윗줄(메뉴) 아래로
  const fr = rectOf(document.querySelector('.focus')), tb = rectOf(document.querySelector('.tbar'));
  const yTop = Math.min(0.92, 1 - 2 * ((tb ? tb.bottom : 44) + 6) / H);
  const yFocus = fr ? 1 - 2 * (fr.bottom + 14) / H : yTop;
  const fx0 = fr ? 2 * (fr.left - 16) / W - 1 : 9;
  const xR = 0.93 - 2 * ST.sideFrac;
  const tgt = new V3(0, 0.98, -0.55);
  const camY = d => 1.22 + d * 0.24;
  let best = 4.5;
  for (let d = 1.5; d <= 4.6; d += 0.05) {
    camera.position.set(0, camY(d), d); camera.lookAt(tgt); camera.updateMatrixWorld();
    let ok = true;
    for (const h of heads) {
      for (const dx of [-0.24, 0.24]) {
        _v.set(h.x + dx * Math.cos(Math.atan2(h.x, -h.z)), h.y + 0.1, h.z); _v.project(camera);
        if (_v.x < -0.93 || _v.x > xR || _v.y > (_v.x > fx0 ? yFocus : yTop)) { ok = false; break; }
      }
      if (!ok) break;
    }
    if (ok) { best = d; break; }
  }
  ST.camPosT.set(0, camY(best), best); ST.camTgtT.copy(tgt);
}
function lobbyCamera(t) {
  const a = t * 0.00005 + 0.6;
  ST.camPosT.set(Math.sin(a) * 7.0, 2.2 + Math.sin(t * 0.0002) * 0.2, Math.cos(a) * 7.0);
  ST.camTgtT.set(0, 0.95, 0);
}

// ================= 애니메이션 =================
function tween(dur, fn, done) { ST.tweens.push({ t0: now(), dur, fn, done }); }
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);

// 카드가 a에서 b로 포물선을 그리며 날아간다 (뒤집기 포함)
function flyCard(from, to, card, o) {
  o = o || {};
  const m = takeCard();
  if (card && card.s && card.s !== 'J') setCardFace(m, card);
  const faceUp = !!(card && card.s && card.s !== 'J') && o.faceUp !== false;
  const p0 = from.clone(), p1 = to.clone();
  T.group.worldToLocal(p0); T.group.worldToLocal(p1);
  const yaw0 = o.yaw0 || 0, yaw1 = o.yaw != null ? o.yaw : (Math.random() - 0.5) * 0.6;
  const flip0 = o.flipFrom != null ? o.flipFrom : (faceUp ? Math.PI : Math.PI), flip1 = faceUp ? 0 : Math.PI;
  const dur = (o.dur || 430) * speedK();
  const arc = o.arc != null ? o.arc : 0.18;
  // 3단계: 손에서 살짝 들렸다가(예비) 날아가고, 공중에서 미세하게 흔들리며, 테이블에 놓일 때는 닿은 뒤 조금 미끄러지고 한 번 톡 튄다
  // 수평 진행은 처음부터 끝까지 한 곡선(멈칫 없음), 높이만 TL에 닿는다 → 닿은 뒤 남은 거리만큼 미끄러진다
  const land = !!o.keep, TL = land ? 0.8 : 1;
  const yawOver = (Math.random() - 0.5) * 0.16, wob = Math.random() * 100, tiltK = 0.08 + Math.random() * 0.06;
  ST._fly = m;
  return new Promise(res => {
    tween(dur, t => {
      m.position.lerpVectors(p0, p1, 1 - Math.pow(1 - t, land ? 2.6 : 2.2));
      if (t < TL) { const u = t / TL; m.position.y += Math.sin(Math.PI * Math.pow(u, 0.85)) * arc + (u < 0.12 ? Math.sin(Math.PI * u / 0.12) * 0.012 : 0); }
      else { const u = (t - TL) / (1 - TL); m.position.y += u < 0.5 ? Math.sin(Math.PI * u / 0.5) * 0.0035 : 0; }
      // 방향: 살짝 지나쳤다 돌아온다. 뒤집기는 닿기 전에 끝난다
      const ty = Math.min(1, t / 0.9), back = 1 + 2.2 * Math.pow(ty - 1, 3) + 1.2 * Math.pow(ty - 1, 2);
      const air = t < TL ? Math.sin(Math.PI * t / TL) : 0;
      m.rotation.set(air * tiltK * Math.sin(wob + t * 9), lerp(yaw0, yaw1, back) + yawOver * Math.sin(Math.PI * ty) + (o.spin ? air * 0.6 : 0),
        lerp(flip0, flip1, ease(Math.min(1, t / (TL * 0.95)))) + air * 0.05 * Math.sin(wob * 1.7 + t * 7));
      m.scale.setScalar(lerp(o.s0 || 0.8, o.s1 || (o.keep ? 1.15 : 1), easeOut(Math.min(1, t / TL))));
    }, () => {
      m.userData.busy = false;
      if (o.keep) { m.userData.layer = o.keep; if (o.keep === 'pile') { ST.pile.push(m); if (ST.pile.length > 9) { const old = ST.pile.shift(); old.visible = false; old.userData.layer = null; } } else ST.tableCards.push(m); }
      else m.visible = false;
      res(m);
    });
  });
}
const speedK = () => Math.min(1.3, Math.max(0.5, (CL.state && CL.state.settings && CL.state.settings.speed) || 1));
function pilePos(out) { const k = ST.pile.length; return out.set((hash(k * 3.3) - 0.5) * 0.05, 0.783 + k * 0.0012, (hash(k * 7.1) - 0.5) * 0.05 - 0.02); }
function deckWorld(out) { return T.deck.getWorldPosition(out).add(_v3.set(0, 0.02, 0)); }
function meWorld(out) { return out.set(0, 0.95, 1.0); }
function charOf(a) { if (!a) return null; if (ST.me && a.uid === ST.me.uid) return null; return ST.chars.get(a.uid) || (ST.dealer && ST.dealer.actor && ST.dealer.actor.uid === a.uid ? ST.dealer : null); }

// 칩: 색은 액수 단위별
// 실제 카지노 관례에 가까운 색: 흰 1 · 빨강 5 · 초록 25 · 검정 100 · 보라 500 · 노랑 1000 · 주황 5000 (색은 칩 몸통에만 곱해진다)
const CHIP_COL = [['#f2efe8', 1], ['#a3161c', 5], ['#1d6b3c', 25], ['#1b1a1c', 100], ['#5b2a7e', 500], ['#d9b23a', 1000], ['#d2662a', 5000]];
function chipStack(amount, max) {
  const out = [];
  let left = amount;
  for (let i = CHIP_COL.length - 1; i >= 0 && out.length < (max || 14); i--) { const [col, v] = CHIP_COL[i]; while (left >= v && out.length < (max || 14)) { out.push(col); left -= v; } }
  if (!out.length) out.push(CHIP_COL[1][0]);
  return out;
}
function addChip(col, pos) {
  if (T.chipList.length >= 250) return null;
  const ch = { col, pos: pos.clone(), rot: Math.random() * TAU, idx: T.chipList.length };
  T.chipList.push(ch);
  return ch;
}
function syncChips() {
  T.chips.count = T.chipList.length;
  T.chipList.forEach((c, k) => { _q.setFromAxisAngle(_v.set(0, 1, 0), c.rot); if (c.tilt) _q.premultiply(_q2.setFromAxisAngle(_v.set(Math.cos(c.tiltA), 0, Math.sin(c.tiltA)), c.tilt)); _m.compose(c.pos, _q, _v2.set(1, 1, 1)); T.chips.setMatrixAt(k, _m); T.chips.setColorAt(k, _c.set(c.col)); });
  T.chips.instanceMatrix.needsUpdate = true; if (T.chips.instanceColor) T.chips.instanceColor.needsUpdate = true;
}
// 칩이 떨어진 뒤: 한 번 톡 튀고 기우뚱했다가 눕는다
function settleChip(ch, p) {
  const y0 = p.y, dirA = Math.random() * TAU;
  ch.tiltA = dirA;
  tween(220, t => { ch.pos.y = y0 + Math.sin(Math.PI * Math.min(1, t * 1.6)) * 0.004 * (t < 0.62 ? 1 : 0); ch.tilt = Math.sin(t * Math.PI * 2.5) * 0.18 * (1 - t); T.chipsDirty = true; }, () => { ch.tilt = 0; ch.pos.y = y0; T.chipsDirty = true; });
}
function clearChips() { T.chipList.length = 0; syncChips(); }
function potPos(k, out) { const ring = Math.floor(k / 12), a = (k % 12) / 12 * TAU + ring; return out.set(0.12 + Math.cos(a) * 0.05 * (ring % 3), 0.783 + 0.0068 * (k % 12), 0.08 + Math.sin(a) * 0.05 * (ring % 3)); }

// ================= 화면 레이아웃 =================
let stageArea = null;
function layoutFrac() {
  const el = document.querySelector('.stage-area');
  if (!el) return 0.5;
  const r = el.getBoundingClientRect();
  return clamp((r.bottom) / window.innerHeight, 0.3, 0.8);
}

// 라벨(DOM)을 머리 위치에 붙인다
function updateLabels() {
  const W = window.innerWidth, H = window.innerHeight;
  const L = [];
  ST.labels.forEach((el, uid) => {
    const c = ST.chars.get(uid) || (ST.dealer && ST.dealer.actor && ST.dealer.actor.uid === uid ? ST.dealer : null);
    if (!c || !el.isConnected) return;
    c.worldHead(_v); _v.y -= c.opts.standing ? (c.real ? 0.58 : 0.5) : (c.real ? 0.47 : 0.36); _v.project(camera); // 실사는 얼굴이 커서 이름표를 가슴 아래로
    L.push({ el, x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, w: el.offsetWidth || 70, h: el.offsetHeight || 40 });
  });
  // 겹치지 않게: 옆으로 서로 밀어내고(몇 번), 그래도 겹치면 하나 걸러 아래로 엇갈리게
  L.sort((a, b) => a.x - b.x);
  for (let it = 0; it < 4; it++) for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], need = (a.w + b.w) / 2 + 4 - (b.x - a.x);
    if (need > 0 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) { const m = Math.min(need, (a.w + b.w) * 0.2) / 2; a.x -= m; b.x += m; }
  }
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i];
    if ((a.w + b.w) / 2 + 2 > b.x - a.x && Math.abs(a.y - b.y) < (a.h + b.h) / 2) b.y = a.y + a.h * 0.62;
  }
  for (const o of L) o.el.style.transform = `translate(${Math.round(o.x)}px, ${Math.round(o.y)}px) translate(-50%, 0)`;
}

// ================= 픽처인픽처(관찰 창, 내 얼굴) =================
const pipCam = new THREE.PerspectiveCamera(24, 1, 0.05, 3);
function rectOf(el) {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > window.innerHeight) return null;
  return r;
}
function renderPip(c, el, mirror) {
  const r = rectOf(el); if (!r || !c) return;
  const H = window.innerHeight;
  c.worldHead(_v);
  // 얼굴 정면 쪽 방향
  c.head.getWorldDirection(_v2);
  if (c.real) {
    // 실사: 고개를 숙여도 얼굴 정면에서 찍는다(정수리만 보이지 않게). 숙임은 일부만 따라가고 위아래로 제한
    const fy = mirror ? THREE.MathUtils.clamp(_v2.y, -0.7, 0.1) : THREE.MathUtils.clamp(_v2.y, -0.45, 0.1) * 0.8; // 내 얼굴: 패를 내려다봐도 눈이 보이게 숙인 만큼 아래에서 _v2.y = 0; _v2.normalize().multiplyScalar(Math.sqrt(1 - fy * fy)); _v2.y = fy;
    _v.y -= 0.025; // 눈과 입 사이를 가운데로
    pipCam.position.copy(_v).addScaledVector(_v2, 0.7).add(_v3.set(0, 0.015, 0));
    pipCam.lookAt(_v);
    // 얼굴 전용 조명: 카메라 옆 위에서 부드러운 주광, 반대쪽에서 약한 보조광 (관찰 창에서만 켜진다)
    _v3.set(0, 1, 0).cross(_v2).normalize();
    T.pipKey.position.copy(pipCam.position).addScaledVector(_v3, mirror ? -0.35 : 0.35).add(_v4.set(0, 0.3, 0)); T.pipKey.target.position.copy(_v);
    T.pipFill.position.copy(pipCam.position).addScaledVector(_v3, mirror ? 0.4 : -0.4); T.pipFill.target.position.copy(_v);
    T.pipKey.target.updateMatrixWorld(); T.pipFill.target.updateMatrixWorld();
  } else {
    _v2.y = 0; _v2.normalize();
    pipCam.position.copy(_v).addScaledVector(_v2, 0.62).add(_v3.set(0, 0.03, 0));
    pipCam.lookAt(_v.x, _v.y - 0.005, _v.z);
  }
  pipCam.aspect = r.width / r.height; pipCam.fov = c.real ? 24 : 30; pipCam.updateProjectionMatrix();
  pipCam.layers.set(2);
  renderer.setViewport(r.left, H - r.bottom, r.width, r.height);
  renderer.setScissor(r.left, H - r.bottom, r.width, r.height);
  renderer.setScissorTest(true);
  renderer.clear(true, true, false);
  renderer.render(scene, pipCam);
  renderer.setScissorTest(false);
}

// ================= 실사 초상 (로비·랭킹·통계의 2D 얼굴 자리에 쓰는 얼굴 사진) =================
// 실사 모델을 따로 만든 작은 장면에서 한 장 찍어 그림(data URL)으로 저장한다. 한 프레임에 한 장씩.
// 내 얼굴은 모델을 받아서라도 찍고, 다른 사람은 이미 받아 둔 모델일 때만 찍는다(데이터 아끼기).
const PORT = { cache: new Map(), queue: [], queued: new Set(), scene: null, cam: null, W: 192, H: 216, cv: null };
function portSetup() {
  const sc = PORT.scene = new THREE.Scene(); sc.background = new THREE.Color('#15100d');
  sc.add(new THREE.HemisphereLight('#ffe9d2', '#1a0f0c', 0.55));
  const key = new THREE.DirectionalLight('#ffe0c0', 1.5); key.position.set(-0.6, 0.9, 1.2); sc.add(key);
  const rim = new THREE.DirectionalLight('#9fc6c0', 0.9); rim.position.set(0.8, 0.6, -1); sc.add(rim);
  const fill = new THREE.DirectionalLight('#c8d2ff', 0.3); fill.position.set(1, 0.2, 1); sc.add(fill);
  PORT.cam = new THREE.PerspectiveCamera(20, PORT.W / PORT.H, 0.05, 5);
  PORT.cv = document.createElement('canvas'); PORT.cv.width = PORT.W; PORT.cv.height = PORT.H;
}
function portKey(ch, expr) { return (ch.uid || ch.no || '') + '|' + (ch.id || 0) + '|' + (ch.hair || '') + '|' + expr; }
function portrait(ch, expr) {
  if (!REAL_ON || !ch) return null;
  expr = expr || 'poker';
  const key = portKey(ch, expr);
  if (PORT.cache.has(key)) return { key, url: PORT.cache.get(key) };
  const model = Real.baseModel(ch);
  // 다른 사람은 미리 찍어 둔 사진(assets/chars/portraits)을 쓴다: 모델 16개를 받지 않아도 된다
  if (ch.no !== 'ME') return { key, url: 'assets/chars/portraits/' + model + '.jpg' };
  // 내 얼굴은 내 머리색·옷으로 직접 찍는다 (찍는 동안은 미리 찍은 사진)
  if (!PORT.queued.has(key)) { PORT.queued.add(key); PORT.queue.push({ key, ch, expr, model }); }
  return { key, url: null, pre: 'assets/chars/portraits/' + model + '.jpg' };
}
function portraitJob() {
  const job = PORT.queue[0];
  const src = Real.ready(job.model);
  if (!src) {
    if (!job.loading) { job.loading = true; Real.load(job.model).then(() => {}, () => { PORT.queue.shift(); }); }
    PORT.queue.push(PORT.queue.shift()); return; // 받는 동안 다른 일부터
  }
  PORT.queue.shift();
  if (!PORT.scene) portSetup();
  const c = new Real.RealCharacter(src, job.ch, { standing: true }, REAL_K);
  c.setFan(0); c.setBase('standing');
  const F = window.CardLoungeFaces, p = Object.assign({}, (F.EXPRESSIONS[job.expr] || F.EXPRESSIONS.poker).p);
  c.lookAt.set(0, 1.6, 3);
  PORT.scene.add(c.root);
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) c.update(0.05, t0 + i * 50, p);
  c.root.updateMatrixWorld(true);
  c.worldHead(_v); _v.y -= 0.035;
  PORT.cam.position.set(_v.x, _v.y + 0.02, _v.z + 0.95); PORT.cam.lookAt(_v);
  if (job.W && (PORT.cv.width !== job.W)) { PORT.cv.width = job.W; PORT.cv.height = job.H; }
  const PW = PORT.cv.width, PH = PORT.cv.height;
  const dpr = renderer.getPixelRatio(), w = PW / dpr, h = PH / dpr;
  renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h); renderer.setScissorTest(true);
  renderer.render(PORT.scene, PORT.cam);
  renderer.setScissorTest(false);
  const g = PORT.cv.getContext('2d'), cvH = renderer.domElement.height;
  g.drawImage(renderer.domElement, 0, cvH - PH, PW, PH, 0, 0, PW, PH);
  const url = PORT.cv.toDataURL('image/jpeg', 0.86);
  PORT.scene.remove(c.root);
  c.root.traverse(o => { if (o.isMesh && o.material && o.material.dispose && o.material !== c.fan.material) o.material.dispose(); });
  if (job.cb) { job.cb(url); return; }
  PORT.cache.set(job.key, url);
  document.querySelectorAll('[data-pk]').forEach(el => { if (el.dataset.pk === job.key) el.innerHTML = `<img class="pface" src="${url}" alt="">`; });
}

// ================= 매 프레임 =================
let last = 0, running = false, wantPipFocus = null, wantPipMe = null;
function frame(t) {
  requestAnimationFrame(frame);
  if (!running) return;
  const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
  if (last) { perf.frames.push(t - last); if (perf.frames.length > 240) perf.frames.shift(); }
  last = t;
  // 트윈
  for (let i = ST.tweens.length - 1; i >= 0; i--) {
    const w = ST.tweens[i], k = Math.min(1, (t - w.t0) / w.dur);
    w.fn(k);
    if (k >= 1) { ST.tweens.splice(i, 1); if (w.done) w.done(); }
  }
  if (T.chipsDirty) { syncChips(); T.chipsDirty = false; }
  // 카메라
  if (ST.mode === 'lobby') lobbyCamera(t);
  // 3단계 카메라: 임계 감쇠 스프링(출발·도착 모두 부드럽게). 위치는 느리게, 보는 곳은 조금 빠르게.
  // 상황 연출(내 차례·쇼다운·올인·팟 가져가기)은 기본 자리에 더하는 치우침(camFx)으로, 끝나면 스스로 돌아온다
  const fx = ST.camFx, live = fx && t < fx.until;
  const push = live ? fx.push : 0, w = live ? fx.w : 2.4;
  _v.copy(ST.camTgtT).sub(ST.camPosT);
  _v2.copy(ST.camPosT).addScaledVector(_v, push); if (live) _v2.y += fx.dy || 0;
  _v3.copy(ST.camTgtT); if (live && fx.look) _v3.lerp(fx.look, fx.lookK || 0.25);
  const spr = (x, v, T2, ww) => { for (const k of ['x', 'y', 'z']) { v[k] += (ww * ww * (T2[k] - x[k]) - 2 * ww * v[k]) * dt; x[k] += v[k] * dt; } };
  spr(ST.camPos, ST.camVel, _v2, w); spr(ST.camTgt, ST.camTgtVel, _v3, w * 1.3);
  camera.position.copy(ST.camPos);
  // 손에 든 듯한 아주 작은 흔들림(3mm 안팎), 책상 쾅은 줄어드는 노이즈 흔들림
  if (!motionLow()) { camera.position.x += vnoise(t * 0.00031) * 0.003; camera.position.y += vnoise(t * 0.00027 + 50) * 0.002; }
  if (ST.shakeT > 0) { ST.shakeT = Math.max(0, ST.shakeT - dt * 2.2); const k = ST.shakeT * ST.shakeT; camera.position.x += vnoise(t * 0.011) * 0.022 * k; camera.position.y += vnoise(t * 0.013 + 9) * 0.016 * k; }
  camera.lookAt(ST.camTgt);
  // 캐릭터
  const P = CL.Psych;
  Real.shared.player.copy(camera.position);
  const updateC = c => { const p = c.actor && P ? P.frameParams(c.actor, t) : c.idleFace(t); c.update(dt, t, p); };
  ST.chars.forEach(updateC);
  if (ST.dealer) updateC(ST.dealer);
  if (ST.mine) updateC(ST.mine);
  ST.lobbyNPC.forEach(updateC);
  // 배경 반짝임
  if (world.bokeh) world.bokeh.rotation.y = t * 0.00002;
  if (world.slots && ((t / 120) | 0) !== world.slotTick) {
    world.slotTick = (t / 120) | 0;
    const k = (world.slotTick * 7) % world.slots.count;
    world.slots.setColorAt(k, _c.setHSL(hash(world.slotTick) , 0.75, 0.5).multiplyScalar(1.6)); world.slots.instanceColor.needsUpdate = true;
  }
  if (ENV.people && !motionLow()) ENV.people.position.y = Math.sin(t * 0.0011) * 0.004;
  for (const h of stage.hooks) h(dt, t);
  updateLabels();
  // 렌더
  renderer.info.reset();
  // 그림자 지도는 두 프레임에 한 번만 다시 그린다(움직임이 느려 차이가 안 보인다)
  ST.frameNo = (ST.frameNo || 0) + 1;
  renderer.shadowMap.needsUpdate = (ST.frameNo & 1) === 0 || ST.tweens.length > 0;
  if (PORT.queue.length) portraitJob();
  gpuBegin();
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  if (composer && quality !== 'low') composer.render(dt); else renderer.render(scene, camera);
  if (ST.mode === 'game') {
    const fe = document.querySelector('.focus-face'), me = document.querySelector('.me-seat .face');
    if (ST.focus) renderPip(ST.chars.get(ST.focus.uid) || (ST.dealer && ST.dealer.actor === ST.focus ? ST.dealer : null), fe, false);
    if (ST.mine) renderPip(ST.mine, me, true);
  }
  gpuEnd();
  autoQuality(t);
}
Character.prototype.idleFace = function (t) {
  if (!this._idle) this._idle = Object.assign({}, window.CardLoungeFaces.EXPRESSIONS.poker.p);
  const p = this._idle;
  if (!this._blink || t > this._blink) { this._blinkT0 = t; this._blink = t + 2000 + Math.random() * 4000; }
  const bt = (t - (this._blinkT0 || 0)) / 150;
  p.open = bt >= 0 && bt <= 1 ? Math.abs(1 - 2 * bt) : 1;
  const sm = Math.sin(t * 0.0004 + this.seed) > 0.7 ? 1 : 0;
  p.curve = sm * 2; p.cL = -sm * 2; p.cR = -sm * 2;
  return p;
};

// ---------- GPU 시간 (EXT_disjoint_timer_query_webgl2, 없으면 미측정) ----------
let gl2, tqExt;
function gpuInit() {
  gl2 = renderer.getContext();
  tqExt = gl2.getExtension('EXT_disjoint_timer_query_webgl2');
  perf.gpuSupported = !!tqExt;
}
function gpuBegin() {
  if (!tqExt || perf.tq) return;
  perf.tq = gl2.createQuery(); gl2.beginQuery(tqExt.TIME_ELAPSED_EXT, perf.tq);
}
function gpuEnd() {
  if (!tqExt) return;
  if (perf.tq && !perf.tq.ended) { gl2.endQuery(tqExt.TIME_ELAPSED_EXT); perf.pending.push(perf.tq); perf.tq.ended = true; perf.tq = null; }
  while (perf.pending.length) {
    const q = perf.pending[0];
    if (!gl2.getQueryParameter(q, gl2.QUERY_RESULT_AVAILABLE)) break;
    const disjoint = gl2.getParameter(tqExt.GPU_DISJOINT_EXT);
    if (!disjoint) { perf.gpu.push(gl2.getQueryParameter(q, gl2.QUERY_RESULT) / 1e6); if (perf.gpu.length > 240) perf.gpu.shift(); }
    gl2.deleteQuery(q); perf.pending.shift();
  }
}
function stats(arr) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const q = k => s[Math.min(s.length - 1, Math.floor(k * s.length))];
  return { n: s.length, avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
}
// 느리면 자동으로 품질을 낮춘다(블룸 끄기 → 해상도 낮추기)
let qCheckAt = 0;
// 설정 '그래픽 품질': auto(느리면 낮춤) | high | low
const gfxPref = () => { try { return localStorage.getItem('cl.gfx') || 'auto'; } catch (e) { return 'auto'; } };
const motionLow = () => !!(CL.motion && CL.motion.reduced());
function autoQuality(t) {
  if (gfxPref() !== 'auto') return;
  if (!qCheckAt) qCheckAt = t + 4000;
  if (t < qCheckAt || perf.frames.length < 90) return;
  qCheckAt = t + 4000;
  const st = stats(perf.frames.slice(-90));
  if (st.p50 > 26 && quality === 'high') setQuality('medium');
  else if (st.p50 > 26 && quality === 'medium') setQuality('low');
}
function setQuality(q) {
  quality = q;
  const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
  renderer.setPixelRatio(dpr);
  resize();
  T.key.shadow.mapSize.set(q === 'low' ? 512 : 1024, q === 'low' ? 512 : 1024);
  if (T.key.shadow.map) { T.key.shadow.map.dispose(); T.key.shadow.map = null; }
}
function resize() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H); }
  if (bloom) bloom.resolution.set(W / 2, H / 2);
  camera.aspect = W / H;
  if (ST.mode === 'game') { ST.stageFrac = layoutFrac(); fitGameCamera(); }
  else { camera.clearViewOffset(); camera.fov = W / H < 0.9 ? 62 : 45; camera.updateProjectionMatrix(); }
}

// ================= 공개 API (CL.stage) =================
function setFelt(tier, half) {
  ST.tier = tier;
  const tex = feltTex(tier, false);
  T.round.userData.felt.map = tex; T.round.userData.felt.needsUpdate = true;
  T.half.userData.felt.map = tex; T.half.userData.felt.needsUpdate = true;
  T.round.visible = !half; T.half.visible = !!half;
  T.stadium.visible = false;
  if (ST.shape === 'stadium') {
    T.round.visible = T.half.visible = false; T.stadium.visible = true;
    T.stadium.userData.felt.map = stadiumFeltTex(tier, ST.tour); T.stadium.userData.felt.needsUpdate = true;
  }
}
function resetTable() {
  T.cards.forEach(c => { c.visible = false; c.userData.busy = false; c.userData.layer = null; });
  ST.pile.length = 0; ST.tableCards.length = 0; ST.tweens.length = 0;
  clearChips();
}
function spawnLobbyNPCs() {
  ST.lobbyNPC.forEach(disposeChar); ST.lobbyNPC = [];
  const ids = [1, 4, 11, 27].map(i => CL.byId(1 + ((i * 37 + Math.floor(Date.now() / 86400000)) % 120)));
  const seats = seatLayout(3);
  ids.slice(0, 3).forEach((ch, k) => { const c = makeChar(ch); placeChar(c, seats[k].x, seats[k].z); c.setFan(5); scene.add(c.root); ST.lobbyNPC.push(c); });
}

// ================= 테마(js/theme.js) =================
// 펠트·레일·장식 금속·조명·안개·칩 색·카드 뒷면을 테마 값으로 바꾼다(게임 규칙과 무관)
function applyTheme(t) {
  if (!t || !T.round) return;
  FELT = t.felt.slice(); FELT_LINE = t.feltLine;
  for (const k in feltCache) { feltCache[k].dispose(); delete feltCache[k]; }
  for (const tb of [T.round, T.half, T.stadium]) {
    const u = tb.userData;
    u.felt.sheenColor.set(t.sheen);
    u.rail.color.set(t.rail); u.rail.roughness = t.railRough; u.rail.clearcoat = t.railCoat;
    u.apron.color.set(t.apron);
    u.led.visible = !!t.led; if (t.led) u.led.material.color.set(t.led).multiplyScalar(2.2);
  }
  const g = GOLD(); g.color.set(t.metal); g.roughness = t.metalRough;
  T.hemi.color.set(t.hemi[0]); T.hemi.groundColor.set(t.hemi[1]); T.hemi.intensity = t.hemi[2];
  T.key.color.set(t.key[0]); T.key.intensity = t.key[1];
  T.rim.color.set(t.rim[0]); T.rim.intensity = t.rim[1];
  T.fill.color.set(t.fill[0]); T.fill.intensity = t.fill[1];
  if (scene.fog) { scene.fog.color.set(t.fog[0]); scene.fog.density = t.fog[1]; }
  renderer.toneMappingExposure = t.exposure;
  t.chips.forEach((c, i) => { if (CHIP_COL[i]) CHIP_COL[i][0] = c; });
  // 카드 뒷면(아틀라스의 첫 칸 4개)을 다시 그린다
  if (atlasTex) {
    const g2 = atlasTex.image.getContext('2d');
    for (let si = 0; si < 4; si++) { g2.save(); g2.translate(0, si * CH); g2.clearRect(0, 0, CW, CH); g2.beginPath(); g2.roundRect(3, 3, CW - 6, CH - 6, 14); cardBack(g2); g2.restore(); }
    atlasTex.needsUpdate = true;
  }
  // 지금 보이는 펠트도 새 색으로
  for (const k in stadFeltCache) { stadFeltCache[k].dispose(); delete stadFeltCache[k]; }
  setFelt(ST.tier || 0, T.half.visible);
}
const stage = {
  applyTheme,
  active: false, THREE,
  perf() { return { quality, frame: stats(perf.frames), gpu: perf.gpuSupported ? stats(perf.gpu) : '미측정(GPU 타이머 확장 없음)', drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs ? renderer.info.programs.length : null }; },
  setQuality, portrait,
  setGfx(p) { const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 600; setQuality(p === 'auto' ? (mobile ? 'medium' : 'high') : p); },
  // 개발용: 모델 하나의 초상을 큰 크기로 찍는다 (tools에서 사진 파일을 만들 때)
  _portraitOf(model, ch, W, H) { return new Promise(res => { if (!PORT.scene) portSetup(); PORT.queue.push({ key: 'gen|' + model, ch, expr: 'poker', model, cb: res, W, H }); }); },
  // 로비: 라운지를 천천히 돌아보는 카메라, 메인 테이블에는 손님 몇 명
  lobby() {
    ST.mode = 'lobby'; resetTable(); clearChars(); ST.labels.clear(); ST.focus = null;
    ST.shape = null; ST.tour = null; showEnv(null);
    setFelt(0, false); spawnLobbyNPCs();
    camera.clearViewOffset(); resize();
  },
  // 게임 설정: 테이블 가까이 다가가고, 고른 방 등급의 펠트 색으로 바꾼다
  setup(game, tier) {
    if (ST.mode !== 'setup' && ST.mode !== 'lobby') stage.lobby();
    ST.shape = null;
    ST.mode = 'setup';
    setFelt(tier, game === 'blackjack');
    ST.lobbyNPC.forEach(c => { c.root.visible = game !== 'blackjack'; });
    ST.camPosT.set(1.6, 2.0, 2.8); ST.camTgtT.set(0, 0.85, -0.2);
    camera.clearViewOffset(); resize();
  },
  // 게임 테이블: o = {game, tier, opps:[actor], dealer: actor, me: actor, labels: Map(uid→el)}
  table(o) {
    ST.mode = 'game'; resetTable(); clearChars();
    ST.lobbyNPC.forEach(disposeChar); ST.lobbyNPC = [];
    ST.game = o.game; ST.me = o.me || null; ST.labels = o.labels || new Map();
    ST.shape = o.shape === 'stadium' ? 'stadium' : null; ST.tour = o.tour || null;
    if (!ST.shape && ST.env) showEnv(null);
    setFelt(o.tier || 0, o.game === 'blackjack');
    const stad = ST.shape === 'stadium';
    const seats = stad ? stadiumSeats(o.opps.length) : seatLayout(o.opps.length);
    o.opps.forEach((a, k) => { const c = makeChar(a); if (k === 0 && Real.MOTION === 'one') c.m2 = true; placeChar(c, seats[k].x, seats[k].z); c.seat = seats[k]; c.setFan(0); scene.add(c.root); ST.chars.set(a.uid, c); });
    if (o.dealer) {
      const d = makeChar(o.dealer, { standing: true }); placeChar(d, 0, stad ? -(STAD.W / 2 + 0.36) : -0.2); d.setBase('standing'); if (d.restHands) d.restHands(DEALER_REST); d.setFan(0); scene.add(d.root); ST.dealer = d;
    }
    if (o.me) {
      // 내 아바타: 내 자리에 앉되 메인 카메라에는 안 보이는 층(1)에 둔다. 내 얼굴 창에서만 보인다
      const m = makeChar(o.me); if (m.m) m.m.noPlayer = true; placeChar(m, 0, stad ? STAD.W / 2 + 0.42 : 1.45); m.root.traverse(x => { const two = x.layers.isEnabled(2); x.layers.set(1); if (two) x.layers.enable(2); }); scene.add(m.root); ST.mine = m;
      m.lookAt.set(0, 0.85, 0);
    }
    T.deck.visible = o.game !== 'blackjack' && o.game !== 'holdem';
    if (o.game === 'holdem' || o.game === 'blackjack') T.deck.visible = true, T.deck.position.set(o.game === 'blackjack' ? 0.6 : -0.32, 0.795, o.game === 'blackjack' ? 0.15 : -0.25);
    else T.deck.position.set(-0.28, 0.795, -0.05);
    if (stad) T.deck.position.set(0.42, 0.8, -STAD.W / 2 + 0.36);
    if (stad) T.stadium.userData.button.position.set(0, STAD.H + 0.03, 0.3);
    requestAnimationFrame(() => { ST.stageFrac = layoutFrac(); fitGameCamera(); ST.camPos.copy(ST.camPosT).add(_v.set(0, 0.6, 1.2)); });
  },
  _calls() {
    const r = {};
    const cnt = (fn) => { renderer.info.reset(); fn(); return renderer.info.render.calls; };
    r.main = cnt(() => renderer.render(scene, camera));
    renderer.shadowMap.needsUpdate = true;
    r.shadowOnly = 0;
    let casters = 0; scene.traverse(o => { if (o.isMesh && o.castShadow && o.visible) casters++; }); r.casters = casters;
    let meshes = 0; scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.layers.isEnabled(0)) meshes++; }); r.meshes = meshes;
    return r;
  },
  _dbg() {
    const out = { cam: camera.position.toArray().map(v => +v.toFixed(2)), fov: camera.fov, view: camera.view && { y: camera.view.offsetY }, heads: [] };
    ST.chars.forEach(c => { c.worldHead(_v); const w = _v.clone(); _v.project(camera); out.heads.push({ real: !!c.real, w: w.toArray().map(v => +v.toFixed(2)), ndc: [+_v.x.toFixed(2), +_v.y.toFixed(2)] }); });
    return out;
  },
  // 개발용: 상대 캐릭터와 손 자리(동작 클립 확인)
  _char(i) { return i === 'dealer' ? ST.dealer : Array.from(ST.chars.values())[i || 0]; },
  _handPts: (c, dx, y, z, one) => handPts(c, dx, y, z, one),
  // 개발용: 마지막으로 날아간 카드의 궤적을 t=0..1로 뽑는다
  _sampleFly(n) { const w = ST.tweens.find(x => x.fn && ST._fly) && ST.tweens[ST.tweens.length - 1], m = ST._fly, out = []; if (!w) return out;
    for (let i = 0; i <= n; i++) { w.fn(i / n); out.push([m.position.x, m.position.y, m.position.z, m.rotation.x, m.rotation.y, m.rotation.z].map(v => +v.toFixed(4))); } return out; },
  // 개발용: 카메라를 원하는 곳에 둔다(자동 배치는 다음 relayout 때 돌아온다)
  _peek(p, t) { ST.camPosT.fromArray(p); ST.camTgtT.fromArray(t); camera.position.fromArray(p); },
  relayout() { if (ST.mode === 'game') { ST.stageFrac = layoutFrac(); fitGameCamera(); } },
  replace(oldA, newA, el) {
    const c = ST.chars.get(oldA.uid); if (!c) return;
    const seat = c.seat; disposeChar(c); ST.chars.delete(oldA.uid); ST.labels.delete(oldA.uid);
    const n = makeChar(newA); placeChar(n, seat.x, seat.z); n.seat = seat; scene.add(n.root); ST.chars.set(newA.uid, n);
    if (el) ST.labels.set(newA.uid, el);
    n.root.scale.setScalar(0.01); tween(500, k => n.root.scale.setScalar(easeOut(k)));
  },
  focus(a) { ST.focus = a || null; },
  // 화면 좌표(clientX/Y)에 있는 사람의 uid. 머리~가슴 영역을 화면에 투영해 가장 가까운 사람을 고른다
  pick(x, y) {
    const W = window.innerWidth, H = window.innerHeight; let best = 0, bd = 1e9;
    const list = [...ST.chars.entries()].filter(([uid]) => !ST.me || uid !== ST.me.uid);
    if (ST.dealer && ST.dealer.actor) list.push([ST.dealer.actor.uid, ST.dealer]);
    for (const [uid, c] of list) {
      c.worldHead(_v); _v.project(camera); if (_v.z > 1) continue;
      const hx = (_v.x * 0.5 + 0.5) * W, hy = (-_v.y * 0.5 + 0.5) * H;
      c.worldHead(_v); _v.y -= 0.6; _v.project(camera);
      const by = (-_v.y * 0.5 + 0.5) * H, span = Math.max(30, by - hy), half = span * 0.5;
      const dx = Math.abs(x - hx), dy = y < hy - half * 0.5 ? hy - half * 0.5 - y : y > by ? y - by : 0;
      if (dx > half || dy > 0) continue;
      if (dx < bd) { bd = dx; best = uid; }
    }
    return best;
  },
  turn(a) {
    ST.turnUid = a ? a.uid : 0;
    // 내 차례: 살짝 다가가며 내려다본다. 남의 차례가 오면 '내 차례' 연출만 풀린다
    if (a && ST.me && a.uid === ST.me.uid) camFx('myturn', 60000, { push: 0.045, dy: -0.03, w: 1.8 });
    else if (ST.camFx && ST.camFx.kind === 'myturn') ST.camFx = null;
    // 모두가 차례인 사람을 본다(차례인 사람은 테이블을 본다)
    const tc = charOf(a);
    const all = Array.from(ST.chars.values()).concat(ST.dealer ? [ST.dealer] : []);
    all.forEach(c => {
      if (c === tc) c.lookAt.set(0, 0.78, 0);
      else if (tc) tc.worldHead(c.lookAt);
      else if (a && ST.me && a.uid === ST.me.uid) c.lookAt.set(0, 1.1, 2.2);
      else c.lookAt.set(0, 0.8, 0);
    });
  },
  fan(a, n) { const c = charOf(a); if (c) c.setFan(n); },
  // 카드를 나눠 준다
  async deal(actors, k) {
    if (!stage.active || ST.mode !== 'game') return;
    const from = deckWorld(new V3());
    for (let r = 0; r < Math.min(k, 3); r++) {
      for (const a of actors) {
        if (ST.dealer && ST.shape === 'stadium') act(ST.dealer, 'deal', [['deal', 200], ['standing', 60]]);
        const c = charOf(a);
        const to = c ? c.worldHand(false, new V3()) : meWorld(new V3());
        flyCard(from, to, null, { dur: 260, arc: 0.12 });
        if (CL.sound) CL.sound.card();
        await sleep(70);
      }
    }
    actors.forEach(a => stage.fan(a, k));
    await sleep(250);
  },
  draw(a) {
    const c = charOf(a);
    act(c, 'draw', [['draw', 260], ['idle', 120]], { target: deckWorld(new V3()) });
    const to = c ? c.worldHand(false, new V3()) : meWorld(new V3());
    flyCard(deckWorld(new V3()), to, null, { dur: 330, arc: 0.1 });
    if (c) c.setFan(Math.min(7, (c.fanCount || 0) + 1));
  },
  discard(a, card) {
    const c = charOf(a);
    const from = c ? c.worldHand(true, new V3()) : meWorld(new V3());
    if (c) { act(c, 'discard', [['reach', 300], ['idle', 100]], { target: pilePos(new V3()) }); c.setFan(Math.max(0, (c.fanCount || 0) - 1)); }
    return flyCard(from, pilePos(new V3()), card, { keep: 'pile', dur: 420, spin: true });
  },
  meld(a, cards) {
    const c = charOf(a);
    const base = c ? new V3(c.root.position.x * 0.52, 0.782, c.root.position.z * 0.52) : new V3(0, 0.782, 0.55);
    if (c) { act(c, 'meld', [['reach', 320], ['idle', 100]], { target: base }); c.setFan(Math.max(0, (c.fanCount || 0) - cards.length)); }
    const from = c ? c.worldHand(true, new V3()) : meWorld(new V3());
    const own = ST.tableCards.filter(m => m.userData.owner === (a && a.uid)).length;
    cards.forEach((card, k) => {
      const dir = new V3(-base.z, 0, base.x).normalize();
      const to = base.clone().addScaledVector(dir, (own + k - 1) * 0.058).add(_v.set(0, (own + k) * 0.0006, 0));
      setTimeout(() => flyCard(from, to, card, { keep: 'meld', dur: 380, s1: 1.3, yaw: Math.atan2(-base.x, -base.z) + Math.PI }).then(m => { m.userData.owner = a && a.uid; }), k * 90);
    });
  },
  thank(a, card) {
    const c = charOf(a);
    if (c) { c.play([['reach', 260], ['fist', 500], ['idle', 100]]); }
    if (CL.sound && CL.sound.thank) CL.sound.thank();
    // 버린 더미 맨 위 카드를 가져간다
    const top = ST.pile.pop(); if (top) { top.visible = false; top.userData.layer = null; }
    stage.meld(a, [card]);
  },
  // 칩을 민다: to = 'pot' | actor(받는 사람)
  chips(a, amount, to) {
    if (!amount) return;
    const n = Math.min(10, 2 + Math.floor(Math.log10(Math.max(1, amount)) * 2));
    const cols = chipStack(amount, n);
    const c = charOf(a);
    if (to && to !== 'pot') {
      // 팟을 가져간다
      const rc = charOf(to);
      camFx('win', 2200, { push: 0.05, look: rc ? rc.root.position.clone().setY(0.9) : new V3(0, 0.9, 1.0), lookK: 0.22, w: 1.7 });
      const dest = rc ? new V3(rc.root.position.x * 0.62, 0.79, rc.root.position.z * 0.62) : new V3(0, 0.8, 0.75);
      T.group.worldToLocal(dest);
      const moving = T.chipList.slice();
      // 팟을 손으로 쓸어 오듯: 테이블 위를 낮게 미끄러지고, 먼 칩부터 시간차를 두고 출발한다
      moving.forEach((ch, k) => {
        const p0 = ch.pos.clone(), p1 = dest.clone().add(_v.set((hash(k) - 0.5) * 0.08, 0.0068 * (k % 10), (hash(k + 3) - 0.5) * 0.08));
        const far = p0.distanceTo(p1);
        setTimeout(() => tween(560 + far * 300, t => { const e = ease(t); ch.pos.lerpVectors(p0, p1, e); ch.pos.y += Math.sin(Math.PI * t) * (0.02 + 0.012 * (k % 3)); T.chipsDirty = true; }, () => settleChip(ch, p1)), (1 - Math.min(1, far / 1.2)) * 220 + hash(k * 4.4) * 80);
      });
      setTimeout(() => { T.chipList.length = 0; T.chipsDirty = true; }, 1600 * speedK());
      if (rc) act(rc, 'push', [['push', 400], ['idle', 100]], handPts(rc, 0.12, 0.8, 0.55));
      // 대회: 딜러가 팟을 이긴 사람 쪽으로 밀어 준다
      if (ST.dealer && ST.shape === 'stadium') act(ST.dealer, 'push', [['push', 420], ['standing', 100]], handPts(ST.dealer, 0.12, 0.8, 0.5));
      return;
    }
    if (c) act(c, 'push', [['push', 380], ['idle', 120]], handPts(c, 0.1, 0.8, 0.5));
    const src = c ? c.worldHand(true, new V3()) : new V3(0, 0.85, 0.85);
    T.group.worldToLocal(src);
    cols.forEach((col, k) => {
      const ch = addChip(col, src); if (!ch) return;
      const p1 = potPos(T.chipList.length - 1, new V3());
      const p0 = src.clone();
      // 낱개마다 길이·높이·시간차가 조금씩 다르고, 떨어지면 살짝 튀며 기우뚱한다
      const dur = 420 * (0.85 + hash(k * 5.1 + amount) * 0.3), arc = 0.06 + hash(k * 2.7 + amount) * 0.05;
      setTimeout(() => {
        tween(dur, t => { const e = 1 - Math.pow(1 - t, 2.2); ch.pos.lerpVectors(p0, p1, e); ch.pos.y += Math.sin(Math.PI * t) * arc; T.chipsDirty = true; }, () => {
          settleChip(ch, p1);
          if (CL.sound && (k === cols.length - 1 || (k === 0 && cols.length > 3))) CL.sound.chip();
        });
      }, k * 45 + hash(k * 9.3) * 25);
    });
    T.chipsDirty = true;
  },
  clearChips() { clearChips(); },
  pose(a, name) {
    const c = charOf(a); if (!c) return;
    const V = CL.voice;
    if (name === 'cheer') { act(c, 'cheer', [['cheerUp', 900], ['fist', 500]]); if (V) V.react(a, 'laugh'); }
    else if (name === 'slam') stage.slam(a);
    else if (name === 'slump') { act(c, 'slump', [['slump', 2200]]); if (V) V.react(a, 'sigh'); }
    else if (name === 'confident') act(c, 'confident', [['confident', 2200]]);
    else if (name === 'think') act(c, 'think', [['think', 1600]]);
    else if (name === 'peek') act(c, 'peek', [['peek', 700]]);
    else if (name === 'deal') act(c, 'deal', [['deal', 300], ['standing', 100]]);
    else c.play([[name, 800]]);
  },
  // 책상 쾅: 두 팔을 들었다가 내리치면 화면이 흔들리고 칩이 튄다
  slam(a) {
    const c = charOf(a); if (!c) return;
    act(c, 'slam', [['slamUp', 330], ['slamDown', 260], ['slump', 1300]], handPts(c, 0.15, 0.785, 0.42));
    setTimeout(() => {
      ST.shakeT = 1; c.shake = 1;
      if (CL.sound && CL.sound.slam) CL.sound.slam();
      if (CL.sound) CL.sound.vibe(80);
      if (CL.voice) setTimeout(() => CL.voice.react(a, 'gasp'), 120);
      T.chipList.forEach((ch, k) => { const y0 = ch.pos.y; tween(380, t => { ch.pos.y = y0 + Math.sin(Math.PI * t) * 0.03 * (0.5 + hash(k)); T.chipsDirty = true; }); });
      ST.pile.concat(ST.tableCards).forEach((m, k) => { const y0 = m.position.y; tween(300, t => { m.position.y = y0 + Math.sin(Math.PI * t) * 0.02 * hash(k + 1); }); });
    }, 600 * speedK());
  },
  // 공개: 테이블 위 카드(쇼다운 등) - 앞에 펼친다
  reveal(a, cards) {
    const c = charOf(a);
    camFx('showdown', 3200, { push: 0.09, look: new V3(0, 0.78, -0.1), lookK: 0.3, w: 1.6 });
    const base = c ? new V3(c.root.position.x * 0.55, 0.782, c.root.position.z * 0.55) : new V3(0, 0.782, 0.5);
    const from = c ? c.worldHand(false, new V3()) : meWorld(new V3());
    if (c) c.setFan(0);
    cards.forEach((card, k) => {
      const dir = new V3(-base.z, 0, base.x).normalize();
      flyCard(from, base.clone().addScaledVector(dir, (k - (cards.length - 1) / 2) * 0.09), card, { keep: 'meld', dur: 400, yaw: Math.atan2(-base.x, -base.z) + Math.PI });
    });
  },
  // 가운데 공용 카드(홀덤 보드)
  board(cards) {
    const placed = ST.tableCards.filter(m => m.userData.board).length;
    if (ST.dealer && cards.length > placed) act(ST.dealer, 'deal', [['deal', 260], ['standing', 100]]);
    cards.slice(placed).forEach((card, k) => {
      const i = placed + k;
      flyCard(deckWorld(new V3()), new V3((i - 2) * 0.095, 0.782, -0.12), card, { keep: 'meld', dur: 360, yaw: 0 }).then(m => { m.userData.board = true; });
    });
  },
  // 블랙잭: 카드 한 장을 대상 앞에 놓는다 (faceDown 가능)
  bjCard(toDealer, idx, card, faceDown, handIdx) {
    const base = toDealer ? new V3(-0.12 + idx * 0.085, 0.782, 0.2) : new V3(-0.06 + idx * 0.05 + ((handIdx || 0) - 0.5) * 0.3 * (ST.bjHands > 1 ? 1 : 0), 0.782 + idx * 0.0007, 0.62 - idx * 0.025);
    if (toDealer && ST.dealer) act(ST.dealer, 'deal', [['deal', 260], ['standing', 100]]);
    return flyCard(deckWorld(new V3()), base, faceDown ? null : card, { keep: 'meld', dur: 340, yaw: toDealer ? 0 : -0.08 }).then(m => { m.userData.bj = { toDealer, idx, handIdx: handIdx || 0 }; return m; });
  },
  bjFlip(card) {
    camFx('showdown', 2200, { push: 0.05, look: new V3(0, 0.78, 0.2), lookK: 0.25, w: 1.6 });
    const m = ST.tableCards.find(x => x.userData.bj && x.userData.bj.toDealer && x.userData.bj.idx === 1);
    if (!m || !card) return;
    setCardFace(m, card);
    if (CL.sound && CL.sound.flip) CL.sound.flip();
    if (ST.dealer) act(ST.dealer, 'peek', [['peek', 400], ['standing', 100]]);
    const r0 = m.rotation.z;
    tween(380, t => { m.rotation.z = lerp(Math.PI, 0, ease(t)); m.position.y = 0.782 + Math.sin(Math.PI * t) * 0.06; });
  },
  clearTable() { resetTable(); ST.bj = null; },
  fold(a) {
    const c = charOf(a); if (!c) return;
    act(c, 'fold', [['reach', 260], ['slump', 900], ['idle', 100]], handPts(c, 0, 0.8, 0.6));
    if (CL.sound && CL.sound.fold) CL.sound.fold();
    const from = c.worldHand(false, new V3());
    for (let k = 0; k < Math.min(2, c.fanCount || 2); k++) setTimeout(() => flyCard(from, new V3(-0.1 + k * 0.03, 0.782, 0.12), null, { dur: 380, keep: 'pile', faceUp: false }), k * 80);
    c.setFan(0);
  },
  // 블랙잭: 화면 상태와 3D 테이블 카드를 맞춘다(새 카드만 날려 보낸다)
  bj(d, hide, hands) {
    ST.bjHands = hands.length;
    if (!d.length) { if (ST.bj) { resetTable(); ST.bj = null; } return; }
    if (!ST.bj) ST.bj = { d: 0, h: [], hide: true };
    const B = ST.bj;
    for (let i = B.d; i < d.length; i++) stage.bjCard(true, i, d[i], i === 1 && hide);
    B.d = d.length;
    if (B.hide && !hide && d.length >= 2) stage.bjFlip(d[1]);
    B.hide = hide;
    hands.forEach((h, hi) => { for (let i = B.h[hi] || 0; i < h.cards.length; i++) stage.bjCard(false, i, h.cards[i], false, hi); B.h[hi] = h.cards.length; });
  },
  // 심리 엔진 훅: 표정·말·고민에 몸짓이 따라온다
  onMood(a, key, hold) {
    const c = charOf(a); if (!c) return;
    const base = { confident: 'confident', nervous: 'nervous', sad: 'slump', annoyed: 'nervous' }[key];
    c.setBase(base && hold !== 0 ? (key === 'sad' ? 'idle' : base) : (c.opts.standing ? 'standing' : 'idle'));
    if (key === 'excited' && !c.action) act(c, 'fist', [['fist', 700]]);
    if (key === 'sad' && !c.action) act(c, 'slump', [['slump', 1500]]);
    if (key === 'annoyed' && !c.action && Math.random() < 0.5) act(c, 'nodDown', [['nodDown', 400]]);
  },
  onThink(a, on) { const c = charOf(a); if (!c) return; if (on) act(c, 'think', [['think', 1400]]); },
  // 체크: 테이블을 손가락으로 두 번 톡톡
  // 올인: 천천히 그 사람 쪽으로 다가간다(긴장)
  // 대회: 딜러가 버튼을 그 자리 앞으로 옮긴다
  button(a) {
    if (ST.shape !== 'stadium') return;
    const b = T.stadium.userData.button, c = charOf(a);
    const to = c ? new V3(c.root.position.x * 0.6, STAD.H + 0.03, c.root.position.z * 0.6 + (c.root.position.z < 0 ? 0.08 : 0)) : new V3(0.25, STAD.H + 0.03, STAD.W / 2 - 0.2);
    const from = b.position.clone();
    if (ST.dealer) act(ST.dealer, 'push', [['push', 300], ['standing', 100]], { target: from.clone().add(T.group.position) });
    tween(520, k => { b.position.lerpVectors(from, to, ease(k)); b.position.y = STAD.H + 0.03 + Math.sin(Math.PI * k) * 0.02; });
  },
  // 긴장 연출: allin(천천히 다가감) | showdown | bubble(조명 어둡게) | calm(되돌림)
  tension(kind) {
    if (kind === 'allin') camFx('allin', 3200, { push: 0.08, look: new V3(0, 0.8, -0.1), lookK: 0.25, w: 1.0 });
    else if (kind === 'showdown') camFx('showdown', 3600, { push: 0.11, look: new V3(0, 0.78, -0.12), lookK: 0.32, w: 1.2 });
    else if (kind === 'bubble' || kind === 'calm') {
      const k = kind === 'bubble' ? 0.55 : 1, base = ST.lightBase || (ST.lightBase = { hemi: T.hemi.intensity, rim: T.rim.intensity, fill: T.fill.intensity, key: T.key.intensity });
      const from = { hemi: T.hemi.intensity, rim: T.rim.intensity, fill: T.fill.intensity, key: T.key.intensity };
      tween(1200, t => { for (const n of ['hemi', 'rim', 'fill']) T[n].intensity = lerp(from[n], base[n] * k, t); T.key.intensity = lerp(from.key, base.key * (kind === 'bubble' ? 0.85 : 1), t); });
      if (kind === 'calm') ST.lightBase = null;
    }
  },
  allin(a) { const c = charOf(a); camFx('allin', 2600, { push: 0.07, look: c ? c.root.position.clone().setY(1.0) : null, lookK: 0.2, w: 1.1 }); },
  check(a) { const c = charOf(a); if (c) act(c, 'check', [['nodDown', 300]], handPts(c, -0.08, 0.785, 0.45, true)); },
  onSay(a, text) {
    const c = charOf(a) || (ST.mine && ST.me && a.uid === ST.me.uid ? ST.mine : null);
    if (c) c.talkUntil = now() + Math.min(2200, 260 + String(text).length * 110);
  },
  // ---------- 대회 ----------
  env(kind, tour) { return showEnv(kind, tour); },
  envScreen(title, rows, tour) { drawScreen(title, rows, tour); },
  // 장면 진입 연출: 'hall' = 대회장 뒤 높은 곳에서 날아와 내 자리에 앉는다, 'final' = 무대 위에서 내려온다
  enter(kind) {
    if (motionLow()) return;
    if (kind === 'final') { ST.camPos.set(0, 5.5, 7.5); ST.camTgt.set(0, 1.4, -2); }
    else { ST.camPos.set(-3.5, 5.2, 9.5); ST.camTgt.set(0, 1.2, -6); }
    ST.camVel.set(0, 0, 0); ST.camTgtVel.set(0, 0, 0);
    ST.camFx = { kind: 'enter', until: now() + 4800, push: 0, w: 0.95 };
  },
  // 지구본 등 다른 모듈용: 매 프레임 불리는 함수, 내부 객체
  hooks: [],
  _internals() { return { THREE, scene, camera, renderer, ST, world, T, camFx, tween, canvasTex, GOLD, DARKMETAL, motionLow, quality: () => quality }; },
  // 2D로 돌아가기(디버그·오류)
  stop() { running = false; stage.active = false; renderer.domElement.style.display = 'none'; document.body.classList.remove('three'); },
};
const sleep = ms => new Promise(r => setTimeout(r, ms * speedK()));

// ================= 시작 =================
function init() {
  if (!canWebGL2()) throw new Error('이 브라우저나 기기에서 WebGL2를 쓸 수 없어요.');
  renderer = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance', alpha: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 초기화에 실패했어요.');
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 600;
  quality = gfxPref() === 'high' ? 'high' : gfxPref() === 'low' ? 'low' : (mobile ? 'medium' : 'high');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'low' ? 1 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  renderer.autoClear = true; renderer.info.autoReset = false;
  const cv = renderer.domElement; cv.id = 'stage3d'; cv.setAttribute('aria-hidden', 'true');
  document.body.prepend(cv);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 40);
  camera.layers.set(0);
  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  geo();
  buildRoom();
  buildMain();
  // 후처리: 블룸은 아주 밝은 것(전등·슬롯 화면)에만 걸리도록 문턱을 높게
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.5, 0.55, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  gpuInit();
  window.addEventListener('resize', resize);
  resize();
  // 셰이더 미리 컴파일: 대표 캐릭터·카드·칩을 한 번 보이게 하고 compile
  const warm = makeChar(CL.byId(1)); warm.root.children.forEach(x => { x.visible = true; }); placeChar(warm, 0, -1.3); scene.add(warm.root);
  T.cards[0].visible = true; T.chipList.push({ col: '#c0302c', pos: new V3(0, 0.8, 0), rot: 0 }); syncChips();
  renderer.compile(scene, camera);
  composer.render(0.016);
  scene.remove(warm.root); T.cards[0].visible = false; clearChips();
  if (CL.theme) applyTheme(CL.theme.cur);
  if (quality === 'low') setQuality('low'); // 설정에서 낮음을 골랐으면 그림자 해상도도 낮춘다
  stage.active = true;
  if (REAL_ON) Real.prefetchAll();
  running = true;
  document.body.classList.add('three');
  requestAnimationFrame(frame);
}

stage.init = init;
CL.stage = stage;
export default stage;
