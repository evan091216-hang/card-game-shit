// 실사 캐릭터 (Blender + MPFB로 만든 GLB: 스킨 메시 + game_engine 뼈대 + ARKit 표정 모프 29개)
// 기존 절차 캐릭터(Character)와 같은 겉모습(API)을 가진다: root, head, arms[].wr, fan, setFan, play, setBase,
// worldHand, worldHead, update(dt, now, p), lookAt, talkUntil, shake, seed, actor.
// 그래서 무대 코드는 어떤 캐릭터인지 몰라도 된다. 파일을 못 받으면 절차 캐릭터가 그대로 남는다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
const _q1 = new Q(), _q2 = new Q(), _q3 = new Q(), _v = new V3(), _v2 = new V3();

// ---------- 모션 2 (2단계): 부드러운 노이즈 + 이징 + 스프링. 사인 반복과 선형 보간을 쓰지 않는다 ----------
// ?motion=all(기본) | one(상대 1명만, 비교용) | off(예전 모션)
export const MOTION = (() => { try { return new URLSearchParams(location.search).get('motion') || 'all'; } catch (e) { return 'all'; } })();
// 무대가 매 프레임 채워 주는 공용 위치: 플레이어(카메라)·테이블 가운데
export const shared = { player: new V3(0, 1.1, 2.2), center: new V3(0, 0.78, 0) };
const h1 = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// 값 노이즈(-1..1): 정수 격자 사이를 smoothstep으로 잇는다
function vnoise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (h1(i) * (1 - u) + h1(i + 1) * u) * 2 - 1; }
const fbm = x => vnoise(x) * 0.65 + vnoise(x * 2.13 + 17.3) * 0.35;
const rr = (a, b) => a + Math.random() * (b - a);
const easeOut = x => 1 - (1 - x) * (1 - x), easeIn = x => x * x;
const smooth = x => x * x * (3 - 2 * x);
// 덜 감쇠된 스프링(겹침·살짝 넘침): 반환은 새 [값, 속도]를 st에 쓴다
function spring(st, key, target, w, z, dt) {
  const v = st[key + 'v'] || 0, x = st[key] || 0;
  const nv = v + (w * w * (target - x) - 2 * z * w * v) * dt;
  st[key + 'v'] = nv; st[key] = x + nv * dt;
  return st[key];
}
// 작은 연립방정식(가우스 소거)
function solveN(A, b) {
  const n = b.length; A = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c] || 1e-9;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / d; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((r, i) => r[n] / (r[i] || 1e-9));
}
// 동작 클립: p = 자세 이름 또는 관절 값, add = 기준 자세에 더하는 값, d = 길이(ms), sp = 스프링 빠르기, ik = 손을 목표에 닿게(r|l|both), up = 목표 위 높이
// 스프링이 살짝 넘치므로 본 동작 끝의 '넘침'은 따로 키를 두지 않아도 생긴다
const CLIPS = {
  draw: { keys: [
    { add: { lean: -0.03, rsx: 0.15, re: -0.3 }, d: 90, sp: 14 },                       // 예비: 살짝 몸을 뒤로, 손을 당긴다
    { p: 'draw', ik: 'r', up: 0.02, d: 230, sp: 13 },                                   // 덱으로 손을 뻗는다
    { p: { rsx: -0.7, rsz: 0.0, re: -1.7, rw: 0.3 }, d: 170, sp: 11 },                  // 부채 쪽으로 가져온다
  ] },
  discard: { keys: [
    { add: { lean: -0.02, rsx: 0.25, re: -0.55, rw: 0.45 }, d: 90, sp: 16 },            // 예비: 손목을 젖힌다
    { p: 'reach', ik: 'r', up: 0.05, d: 210, sp: 15 },                                  // 던지듯 뻗는다
    { add: { rw: -0.35 }, p: 'reach', d: 90, sp: 18 },                                  // 손목 털기(팔로스루)
  ], settle: 8 },
  meld: { keys: [
    { add: { rsx: 0.15, re: -0.35 }, d: 80, sp: 14 },
    { p: 'reach', ik: 'r', up: 0.03, d: 260, sp: 11 },                                  // 내려놓기: 조금 느리게
    { p: 'reach', ik: 'r', up: 0.015, d: 140, sp: 14 },                                 // 눌러 놓는 접촉
  ], settle: 7 },
  push: { keys: [
    { add: { lean: -0.04, lsx: 0.2, le: -0.4, rsx: 0.2, re: -0.4 }, d: 110, sp: 14 },   // 예비: 두 손을 몸 쪽으로
    { p: 'push', ik: 'both', up: 0.03, d: 320, sp: 9 },                                 // 테이블 위로 쓸 듯이 민다
    { p: 'push', ik: 'both', up: 0.025, d: 90, sp: 12 },
  ], settle: 6 },
  check: { keys: [
    { p: 'reach', ik: 'r', up: 0.07, d: 150, sp: 14 },                                  // 손을 테이블 위로
    { p: 'reach', ik: 'r', up: 0.005, d: 80, sp: 30 },                                  // 톡
    { p: 'reach', ik: 'r', up: 0.05, d: 100, sp: 24 },
    { p: 'reach', ik: 'r', up: 0.005, d: 80, sp: 30 },                                  // 톡
    { p: 'reach', ik: 'r', up: 0.06, d: 90, sp: 18 },
  ], settle: 8 },
  fold: { keys: [
    { add: { hp: 0.12, lsx: 0.1 }, d: 130, sp: 10 },                                    // 패를 한 번 본다
    { p: { lean: 0.25, lsx: -1.2, lsz: -0.05, le: -0.5, lw: -0.3 }, ik: 'l', up: 0.06, d: 230, sp: 14 }, // 던진다
    { p: { lean: 0.02, hp: 0.15, hr: 0.06 }, d: 700, sp: 5 },                           // 등을 기대며 체념
  ], settle: 6 },
  slam: { keys: [
    { p: 'slamUp', add: { lean: -0.04 }, d: 420, sp: 10 },                              // 크게 들어 올린다(예비)
    { p: 'slamDown', ik: 'both', up: 0.01, d: 200, sp: 34 },                            // 내리친다
    { p: 'slamDown', ik: 'both', up: 0.012, d: 200, sp: 20 },                         // 손바닥을 붙인 채 버틴다
    { p: 'slump', d: 1100, sp: 5 },
  ], settle: 5 },
  cheer: { react: true, keys: [
    { p: { lean: 0.2, hp: 0.12, lsx: -0.6, le: -1.9, rsx: -0.6, re: -1.9 }, d: 170, sp: 14 }, // 웅크렸다가
    { p: 'cheerUp', d: 560, sp: 11 },                                                    // 번쩍
    { p: { lean: 0.05, hp: -0.05, lsx: -2.0, lsz: 0.3, le: -1.2, rsx: -1.5, rsz: 0.1, re: -2.0 }, d: 200, sp: 16 }, // 한 번 당겨 내리고
    { p: 'cheerUp', d: 260, sp: 14 },
    { p: 'fist', d: 500, sp: 8 },
  ], settle: 6 },
  think: { react: true, keys: [
    { add: { hr: 0.05, hp: -0.06 }, d: 160, sp: 8 },
    { p: 'think', d: 1400, sp: 6 },
  ], settle: 5 },
  slump: { react: true, keys: [{ add: { lean: -0.05, hp: -0.08 }, d: 200, sp: 8 }, { p: 'slump', d: 2000, sp: 4 }], settle: 4 },
  confident: { react: true, keys: [{ add: { lean: 0.04 }, d: 150, sp: 9 }, { p: 'confident', d: 2100, sp: 6 }], settle: 5 },
  fist: { react: true, keys: [{ add: { rsx: 0.2, re: -0.3 }, d: 110, sp: 14 }, { p: 'fist', d: 600, sp: 12 }], settle: 7 },
  nodDown: { react: true, keys: [{ add: { hp: -0.05 }, d: 90, sp: 12 }, { p: 'nodDown', d: 380, sp: 10 }], settle: 8 },
  // 딜러: 손목을 젖혔다가 튕기듯 돌린다
  deal: { keys: [
    { p: { lean: 0.08, rsx: -0.9, rsz: 0.2, re: -1.25, rw: 0.45 }, d: 80, sp: 18 },
    { p: 'deal', add: { rw: -0.35 }, d: 150, sp: 20 },
    { p: 'deal', d: 80, sp: 14 },
  ], settle: 9 },
  peek: { keys: [{ add: { hp: 0.06 }, d: 100, sp: 10 }, { p: 'peek', d: 400, sp: 8 }], settle: 8 },
};

// 표정 부위별 시차: 눈썹 → 눈 → 입 (초)
const FACE_KEYS = ['bLi', 'bLo', 'bRi', 'bRo', 'vein', 'open', 'low', 'mw', 'curve', 'cL', 'cR', 'mOpen', 'round', 'wobble', 'sweat', 'tear'];
const DELAY = { open: 0.12, low: 0.12, mw: 0.26, curve: 0.26, cL: 0.26, cR: 0.26, mOpen: 0.24, round: 0.24, wobble: 0.2 };

// ---------- 모델 고르기: 성별·인종(+나이 느낌)으로 8명 중 하나, 머리색·옷 색은 캐릭터마다 물들인다 ----------
const MODELS = {
  남성: { 백인: ['m_vincent', 'm_arthur', 'm_daniel'], 황인: ['m_kenji', 'm_jun', 'm_hiro'], 흑인: ['m_marcus', 'm_kwame'] },
  여성: { 백인: ['f_elena', 'f_grace', 'f_sofia', 'f_claire'], 황인: ['f_mina', 'f_yuna'], 흑인: ['f_amara', 'f_zola'] },
};
// 한 테이블에서 같은 얼굴이 두 번 나오지 않게: 캐릭터마다 정한 모델을 기억하고, 같은 무리에서 안 쓴 얼굴부터 준다
const assigned = new Map();
const keyOf = ch => (ch.uid || '') + '|' + (ch.id || 0) + '|' + (ch.name || '');
// 내 얼굴은 늘 같은 모델(로비 사진과 테이블이 같은 사람)이 되도록 먼저 자리를 잡아 둔다
export function baseModel(ch) { const g = MODELS[ch.gender] || MODELS.남성, list = g[ch.race] || g.백인; return list[(ch.id || 0) % list.length]; }
export function resetModels(me) { assigned.clear(); if (me) assigned.set(keyOf(me), baseModel(me)); }
export function modelFor(ch) {
  const k = keyOf(ch);
  if (assigned.has(k)) return assigned.get(k);
  const g = MODELS[ch.gender] || MODELS.남성, list = g[ch.race] || g.백인;
  const used = new Set(assigned.values()), start = (ch.id || 0) % list.length;
  let pick = list[start];
  for (let i = 0; i < list.length; i++) { const m = list[(start + i) % list.length]; if (!used.has(m)) { pick = m; break; } }
  assigned.set(k, pick);
  return pick;
}
// 정장 색: 차콜·네이비·블랙·버건디·포레스트·브라운·크림 (라운지 팔레트에 맞춘 차분한 색)
const SUIT = ['#33363d', '#232c45', '#1b1b1f', '#4d1a22', '#1f3a2b', '#3f3127', '#b9b0a0', '#2c2c34'];
// 그림의 평균 밝기(선형 근사). 한 번 재고 저장한다.
const avgCache = new WeakMap();
function texAvg(tex) {
  if (!tex || !tex.image) return 0.5;
  if (avgCache.has(tex)) return avgCache.get(tex);
  let v = 0.5;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d'); g.drawImage(tex.image, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += Math.pow((d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) / 255, 2.2); n++; }
    if (n) v = Math.max(0.05, sum / n);
  } catch (e) { /* 그림을 못 읽으면 중간값 */ }
  avgCache.set(tex, v); return v;
}
// 2D 머리색을 실제 사람 머리색으로: 파랑 → 짙은 애쉬, 빨강 → 적갈색(오번), 노랑 → 금발
const HAIR_TINT = { 검정: '#3a3330', 파랑: '#6b6e78', 노랑: '#e8cf9c', 빨강: '#b07258' };

// ---------- 불러오기 (한 모델은 한 번만 받고, 자리마다 뼈대째 복제) ----------
const cache = new Map(), scenes = new Map();
let base = 'assets/chars/';
export function setBase(url) { base = url; }
export function load(name) {
  if (!cache.has(name)) {
    cache.set(name, new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(base + name + '.glb').then(g => { prepare(g.scene); scenes.set(name, g.scene); return g.scene; }));
  }
  return cache.get(name);
}
export function ready(name) { return scenes.get(name) || null; }
// 쉬는 동안 아직 안 받은 모델을 하나씩 미리 받는다(데이터 절약 모드면 안 함). 받은 파일은 브라우저 캐시에도 남는다
export function prefetchAll() {
  const c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  const names = [...new Set(Object.values(MODELS).flatMap(g => Object.values(g).flat()))];
  const next = () => {
    const n = names.find(x => !cache.has(x)); if (!n) return;
    const go = () => load(n).then(() => setTimeout(next, 300), () => setTimeout(next, 300));
    (window.requestIdleCallback || (f => setTimeout(f, 200)))(go, { timeout: 2000 });
  };
  setTimeout(next, 1500);
}
// 모공 결: 작은 높이 잡음을 노멀로 바꿔 몸 UV 위에 촘촘히 반복한다 (한 번 만들어 모두 공유)
let poreT = null;
function poreTex() {
  if (poreT) return poreT;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), h = new Float32Array(N * N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N * N; i++) h[i] = rnd();
  // 두 번 흐리게 해서 모공 크기의 덩어리로
  for (let pass = 0; pass < 2; pass++) { const t = h.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += t[((y + dy + N) % N) * N + (x + dx + N) % N]; h[y * N + x] = a / 9; } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    const nx = -dx * 6, ny = -dy * 6, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  poreT = new THREE.CanvasTexture(c); poreT.wrapS = poreT.wrapT = THREE.RepeatWrapping; poreT.repeat.set(36, 36);
  return poreT;
}
function prepare(scene) {
  scene.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material, n = (m.name || '').toLowerCase();
    // Blender 내보내기는 모든 재질을 반투명으로 낸다: 몸·옷·이는 불투명, 머리카락·눈썹·속눈썹만 알파 컷
    const cut = /eyebrow|eyelash|hair|short|long|bob|braid|ponytail|afro/.test(n);
    const hair = cut && !/eyebrow|eyelash/.test(n);
    m.transparent = false; m.depthWrite = true; m.alphaTest = cut ? 0.35 : 0; m.side = cut ? THREE.DoubleSide : THREE.FrontSide;
    // 머리카락·눈썹 가장자리가 계단처럼 잘려 보이지 않게: 불투명 몸 뒤에 반투명으로 섞어 그린다
    if (cut) { m.transparent = true; m.alphaTest = hair ? 0.1 : 0.04; m.depthWrite = hair; o.renderOrder = hair ? 2 : 3; }
    m.roughness = /body/.test(n) ? 0.62 : (cut ? 0.55 : 0.8); m.metalness = 0;
    // 피부: 흰색 그대로면 조명 아래 하얗게 뜬다. 살짝 눌러서 혈색을 남긴다
    if (/body/.test(n)) {
      // 피부: 매끈한 플라스틱처럼 보이지 않게 — 잔 모공 결(타일 노멀)과 붉은 기 도는 산란 느낌(sheen)을 더한다
      const pm = new THREE.MeshPhysicalMaterial({ name: m.name, map: m.map, color: '#d9c8bc', roughness: 0.58, metalness: 0,
        sheen: 0.22, sheenColor: new THREE.Color('#e8a492'), sheenRoughness: 0.55, normalMap: poreTex(), normalScale: new THREE.Vector2(0.22, 0.22) });
      o.material = pm; m.dispose();
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      return;
    }
    if (/low-poly|eye$/.test(n)) { m.color.set('#e6e0da'); m.roughness = 0.25; }
    o.castShadow = !cut; o.receiveShadow = true; o.frustumCulled = false;
  });
}

// 이름 → 뼈 찾기
function bones(root) { const b = {}; root.traverse(o => { if (o.isBone) b[o.name] = o; }); return b; }

// 관절 하나: 쉬는 자세(rest) 기준으로, '부모의 쉬는 자세 좌표계'에서 캐릭터 축(X·Y·Z) 회전을 건다.
// local = (P⁻¹ · R · P) · rest   (P: 부모의 캐릭터 공간 회전, 쉬는 자세)
class Joint {
  constructor(bone, charInv) {
    this.b = bone; this.rest = bone.quaternion.clone();
    bone.parent.updateWorldMatrix(true, false);
    this.P = new Q(); bone.parent.getWorldQuaternion(this.P); this.P.premultiply(charInv);
    this.Pi = this.P.clone().invert();
  }
  // R: 캐릭터 공간 회전
  set(R) { this.b.quaternion.copy(this.Pi).multiply(R).multiply(this.P).multiply(this.rest); }
}

// ---------- 표정: 2D 표정 수치 → ARKit 모프 세기 ----------
const MORPHS = ['browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight', 'jawOpen', 'mouthFrownLeft', 'mouthFrownRight',
  'mouthLeft', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight', 'mouthRollLower', 'mouthShrugUpper', 'mouthSmileLeft', 'mouthSmileRight',
  'mouthStretchLeft', 'mouthStretchRight', 'noseSneerLeft', 'noseSneerRight'];
const MI = Object.fromEntries(MORPHS.map((n, i) => [n, i]));
const W = new Float32Array(MORPHS.length);
// 2D 얼굴은 '보는 사람 기준' 왼쪽(L)이다. 실사 모델의 Left는 '그 사람의' 왼쪽 → 서로 바꿔 넣는다
function faceWeights(p, talk) {
  W.fill(0);
  const pos = v => Math.max(0, v), s = (k, v) => { W[MI[k]] = clamp(v, 0, 1); };
  const inner = -(p.bLi + p.bRi) / 2;                                   // +: 안쪽 올림
  s('browInnerUp', inner / 8);
  s('browDownRight', pos(p.bLi * 0.7 + p.bLo * 0.3) / 6); s('browDownLeft', pos(p.bRi * 0.7 + p.bRo * 0.3) / 6);
  s('browOuterUpRight', -p.bLo / 8); s('browOuterUpLeft', -p.bRo / 8);
  const open = clamp(p.open, 0, 1.4);
  // 실사 눈꺼풀은 2D보다 훨씬 많이 덮여 보인다: 반쯤 감기는 구간은 약하게, 깜빡임(0)은 완전히
  const shut = Math.pow(clamp(1 - open, 0, 1), 1.7);
  s('eyeBlinkLeft', shut); s('eyeBlinkRight', shut);
  s('eyeWideLeft', (open - 1) / 0.3); s('eyeWideRight', (open - 1) / 0.3);
  const smileR = p.curve * 0.13 - p.cL * 0.16, smileL = p.curve * 0.13 - p.cR * 0.16;
  s('mouthSmileRight', smileR); s('mouthSmileLeft', smileL);
  s('mouthFrownRight', -smileR * 1.1); s('mouthFrownLeft', -smileL * 1.1);
  s('eyeSquintLeft', p.low * 0.45 + pos(smileL) * 0.25); s('eyeSquintRight', p.low * 0.45 + pos(smileR) * 0.25);
  s('cheekSquintLeft', pos(smileL) * 0.6); s('cheekSquintRight', pos(smileR) * 0.6);
  s('jawOpen', (clamp(p.mOpen, 0, 11) + talk) / 11 * 0.55);
  s('mouthPucker', p.round * 0.8);
  const wide = (p.mw - 11) / 6;
  s('mouthStretchLeft', wide * 0.5); s('mouthStretchRight', wide * 0.5);
  s('mouthPressLeft', -wide * 0.7); s('mouthPressRight', -wide * 0.7);
  s('mouthShrugUpper', pos(-smileL - smileR) * 0.3);
  // 기본 얼굴은 입술이 살짝 벌어져 멍해 보인다: 말하지 않고 입을 벌리지 않을 때는 입술을 가볍게 다문다
  if (!talk && (p.mOpen || 0) < 1) { const c = 0.22 * (1 - (p.mOpen || 0)); W[MI.mouthPressLeft] = Math.max(W[MI.mouthPressLeft], c); W[MI.mouthPressRight] = Math.max(W[MI.mouthPressRight], c); W[MI.mouthRollLower] = Math.max(W[MI.mouthRollLower], c * 0.6); }
  s('noseSneerLeft', p.vein * 0.45 + pos(p.bRi) / 20); s('noseSneerRight', p.vein * 0.45 + pos(p.bLi) / 20);
  if (p.wobble) { const w = Math.sin(performance.now() * 0.05) * 0.15 * p.wobble; s('mouthLeft', w); s('mouthRight', -w); }
  return W;
}

// ---------- 캐릭터 ----------
export class RealCharacter {
  // src: load()로 받은 장면, ch: 캐릭터 정보, opts: {standing}, K: 무대에서 빌려 온 것(makeChair, POSES, JOINTS, fanGeo, backMat, sphereLo)
  constructor(src, ch, opts, K) {
    opts = opts || {}; this.ch = ch; this.opts = opts; this.K = K; this.real = true;
    const rnd = k => { let x = Math.sin(((ch.id || 7) * 13.7 + k) * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    this.seed = rnd(1) * 100;
    const root = this.root = new THREE.Group();
    if (!opts.standing) root.add(K.makeChair());
    const model = this.model = SkeletonUtils.clone(src);
    root.add(model);
    // 재질은 자리마다 따로(머리·옷 색을 물들이므로)
    this.meshes = [];
    model.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      // 눈: MakeHuman 갈색 눈 그림은 붉은기가 강해 조명 아래 빨갛게 빛난다. 채도를 덜어 자연스러운 색으로
      if (/low-poly/.test(o.material.name.toLowerCase())) {
        // 눈알 돌리기: 뼈·eyeLook 모프가 없어서, 눈알 메시를 좌우 눈 중심을 축으로 꼭짓점 셰이더에서 돌린다(스키닝 전, 바인드 공간)
        const pos = o.geometry.attributes.position, mn = [[9, 9, 9], [9, 9, 9]], mx = [[-9, -9, -9], [-9, -9, -9]];
        for (let i = 0; i < pos.count; i++) {
          const sd = pos.getX(i) > 0 ? 0 : 1;
          for (let a = 0; a < 3; a++) { const v = pos.getComponent(i, a); mn[sd][a] = Math.min(mn[sd][a], v); mx[sd][a] = Math.max(mx[sd][a], v); }
        }
        const piv = sd => { const r = (mx[sd][0] - mn[sd][0]) / 2; return new V3((mn[sd][0] + mx[sd][0]) / 2, (mn[sd][1] + mx[sd][1]) / 2, mx[sd][2] - r); };
        const eyeU = this.eyeU = { value: new THREE.Vector2(0, 0) }, pL = { value: piv(0) }, pR = { value: piv(1) };
        const rot = v => `{ float cy = cos(uEye.x), sy = sin(uEye.x), cp = cos(uEye.y), sp = sin(uEye.y);
          vec3 d = ${v}; d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp); d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy); ${v} = d; }`;
        o.material.onBeforeCompile = sh => {
          sh.uniforms.uEye = eyeU; sh.uniforms.uEyeL = pL; sh.uniforms.uEyeR = pR;
          sh.vertexShader = 'uniform vec2 uEye; uniform vec3 uEyeL; uniform vec3 uEyeR;\n' + sh.vertexShader
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + rot('objectNormal'))
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 pv0 = position.x > 0.0 ? uEyeL : uEyeR; transformed -= pv0; }\n' + rot('transformed') + '\n{ vec3 pv1 = position.x > 0.0 ? uEyeL : uEyeR; transformed += pv1; }');
          sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
            '#include <map_fragment>\n  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.5);');
        };
      }
      const n = o.material.name.toLowerCase();
      if (/hair|short|long|bob|braid|ponytail|afro/.test(n) && !/eyebrow|eyelash/.test(n)) {
        if (ch.hair === '대머리' && ch.gender !== '여성') o.visible = false; // 실사 여성 민머리는 어색해서 머리는 남긴다
        else if (ch.hair === '대머리') { /* 머리 그대로 */ } else if (HAIR_TINT[ch.hair]) o.material.color.set(HAIR_TINT[ch.hair]);
        else if (texAvg(o.material.map) > 0.3) o.material.color.set('#6a4a36'); // 물들이기용 흰 머리 그림은 기본 갈색으로
      }
      if (/suit|casual|elegant|work|sport/.test(n)) {
        // Blender의 색 섞기 노드는 glTF로 안 넘어온다: 여기서 라운지 팔레트 색을 입힌다.
        // 그림 평균 밝기로 나눠서, 밝은 줄무늬 정장이든 어두운 정장이든 같은 색감이 나오게 한다.
        const want = new THREE.Color(SUIT[Math.floor(rnd(5) * SUIT.length)]);
        const avg = texAvg(o.material.map);
        o.material.color.setRGB(Math.min(1.6, want.r / avg), Math.min(1.6, want.g / avg), Math.min(1.6, want.b / avg));
        o.material.roughness = 0.72; o.material.sheen = 0;
        // 여성 정장 그림은 붉은 세로줄 블라우스라 잠옷처럼 보인다: 색을 빼고 명암 대비를 30%로 줄여 단색 원단처럼
        if (/female_elegant/.test(n)) {
          const A = avg.toFixed(4);
          o.material.roughness = 0.5;
          o.material.onBeforeCompile = sh => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
              #ifdef USE_MAP
                vec4 sdc = texture2D( map, vMapUv );
                float lum = dot( sdc.rgb, vec3( 0.3, 0.59, 0.11 ) );
                sdc.rgb = vec3( mix( ${A}, lum, 0.3 ) );
                diffuseColor *= sdc;
              #endif`);
          };
          o.material.customProgramCacheKey = () => 'fsuit' + A;
        }
      }
      if (/shoes/.test(n)) o.material.color.set('#3a3430');
      o.layers.enable(2);
      if (o.morphTargetDictionary) {
        const map = MORPHS.map(k => o.morphTargetDictionary[k] ?? -1);
        if (map.some(i => i >= 0)) this.meshes.push({ o, map });
      }
    });
    const B = this.B = bones(model);
    // 손가락: 쉬는 자세는 쫙 편 손이라 어색하다. 마디마다 안쪽(X축)으로 살짝 굽힌다 (카드 든 왼손은 더 많이)
    for (const sd of ['l', 'r']) {
      const k = sd === 'l' ? 1.5 : 1;
      for (const f of ['index', 'middle', 'ring', 'pinky']) {
        const extra = f === 'pinky' ? 0.15 : f === 'ring' ? 0.08 : 0;
        [0.28, 0.42, 0.3].forEach((a, i) => { const b = B[f + '_0' + (i + 1) + '_' + sd]; if (b) b.quaternion.multiply(_q1.setFromAxisAngle(AX, (a + extra) * k)); });
      }
      const t2 = B['thumb_02_' + sd], t3 = B['thumb_03_' + sd];
      if (t2) t2.quaternion.multiply(_q1.setFromAxisAngle(AX, 0.2 * k));
      if (t3) t3.quaternion.multiply(_q1.setFromAxisAngle(AX, 0.25 * k));
    }
    model.updateWorldMatrix(true, true);
    const inv = new Q(); model.getWorldQuaternion(inv); inv.invert();
    this.j = {};
    for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r',
      'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'])
      if (B[n]) this.j[n] = new Joint(B[n], inv);
    // 팔을 몸 옆으로 내린 상태를 '0'으로 삼는다: 쉬는 자세(A/T 포즈)의 위팔 방향을 아래(-Y)로 돌리는 회전
    this.armDown = [];
    for (const side of ['l', 'r']) {
      const up = B['upperarm_' + side], lo = B['lowerarm_' + side];
      const a = up.getWorldPosition(new V3()), b = lo.getWorldPosition(new V3());
      model.worldToLocal(a); model.worldToLocal(b);
      const dir = b.sub(a).normalize();
      this.armDown.push(new Q().setFromUnitVectors(dir, new V3(0, -1, 0)));
    }
    // 키·엉덩이 높이 (앉을 때 의자 높이에 맞춘다)
    const hip = B.pelvis.getWorldPosition(new V3()); model.worldToLocal(hip);
    const headP = B.head.getWorldPosition(new V3()); model.worldToLocal(headP);
    this.hipY = hip.y; this.headY = headP.y;
    this.sitY = 0.47; this.sitZ = -0.06;

    // 무대가 쓰는 손잡이: 머리 방향(앞 = +Z), 손목, 카드 부채
    this.head = new THREE.Object3D(); B.head.add(this.head);
    this.head.position.set(0, 0.09, 0); // 눈높이 근처 (뼈 좌표계 기준, 아래에서 맞춘다)
    this.arms = ['l', 'r'].map((s, i) => {
      const wr = new THREE.Object3D(); B['hand_' + s].add(wr); wr.position.set(0, 0.06, 0);
      return { wr, sx: i ? 1 : -1 };
    });
    this.fan = new THREE.Mesh(K.fanGeo(7), K.backMat()); this.fan.castShadow = true;
    this.arms[0].wr.add(this.fan); this.fan.scale.setScalar(1);
    this.setFan(0);
    // 땀·눈물 (읽을 수 있는 신호라 실사에서도 남긴다)
    const dropM = new THREE.MeshStandardMaterial({ color: '#d8f0ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
    this.sweat = new THREE.Mesh(K.sphereLo, dropM); this.sweat.scale.set(0.006, 0.01, 0.006); this.sweat.visible = false;
    this.tear = new THREE.Mesh(K.sphereLo, dropM); this.tear.scale.set(0.004, 0.007, 0.004); this.tear.visible = false;
    root.add(this.sweat, this.tear);
    this.J = {}; this.T = {};
    for (const k of K.JOINTS) { this.J[k] = K.POSES.idle[k] || 0; this.T[k] = this.J[k]; }
    this.action = null; this.base = 'idle'; this.lookAt = new V3(0, 0.9, 0);
    this.talkUntil = 0; this.shake = 0; this.lookYaw = 0; this.lookPitch = 0;
    // 모션 2 상태: 사람마다 다른 숨 주기·좌우 비대칭·버릇
    this.m2 = MOTION === 'all';
    this.V = {};
    this.m = {
      breathP: 3.4 + rnd(11) * 1.4, ph: rnd(12) * 6.28, br: 0.5,
      asymL: 0.88 + rnd(13) * 0.24, asymR: 0.88 + rnd(14) * 0.24, smirk: (rnd(15) - 0.5) * 0.5,
      mode: 'focus', until: 0, lastFocus: new V3(9, 9, 9), gy: 0, gp: 0, msY: 0, msP: 0, msT: 0, ey: 0, ep: 0, blinkAt: 0,
      nextBlink: performance.now() + rr(800, 3000), bT0: -1e9, dbl: false,
      hab: { lean: 0, twist: 0, tilt: 0, rise: 0 }, habT: performance.now() + rr(6000, 15000), seatT: 0,
      moodLean: 0, moodChin: 0, swT: 0, swS: -1e9, shT0: -1e9, shPrev: 0, hist: [], q: {}, gazeAway: new V3(),
    };
    this.pose(0);
    this.alignHandles();
  }
  // 머리 손잡이를 캐릭터 정면(+Z)과 같은 방향으로 맞춘다(관찰 창 카메라가 얼굴 앞에 서도록)
  alignHandles() {
    this.root.updateWorldMatrix(true, true);
    const qh = new Q(); this.B.head.getWorldQuaternion(qh);
    const qr = new Q(); this.root.getWorldQuaternion(qr);
    this.head.quaternion.copy(qh.invert().multiply(qr));
    for (const a of this.arms) {
      const qw = new Q(); a.wr.parent.getWorldQuaternion(qw);
      a.wr.quaternion.copy(qw.invert().multiply(qr));
    }
    // 부채: 손바닥 앞, 위로 살짝 세움
    this.fan.position.set(0.0, 0.0, 0.02); this.fan.rotation.set(-0.5, 0, 0);
  }
  setFan(n) { this.fanCount = n; const k = Math.min(7, n); this.fan.visible = k > 0; if (k > 0) this.fan.geometry = this.K.fanGeo(k); }
  play(seq, then) { this.action = { seq, i: 0, t0: performance.now(), then: then || null }; this.applyPose(seq[0][0]); }
  applyPose(name) {
    if (typeof name === 'object') { for (const k of this.K.JOINTS) this.T[k] = name[k] || 0; this.speed = name.speed || 9; return; }
    const P = this.K.POSES, p = Object.assign({}, P.idle, P[this.base] || {}, P[name] || {});
    if (this.restO && name === this.base) this.restPose(p);
    for (const k of this.K.JOINTS) this.T[k] = p[k] || 0;
    this.speed = (P[name] && P[name].speed) || 9;
  }
  setBase(name) { this.base = name; if (!this.action) this.applyPose(name); }
  // 쉬는 자세에서 두 손을 정한 곳(몸 기준)에 얹는다: 딜러가 손을 허공에 들고 있지 않게
  restHands(o) { this.restO = o; if (!this.action) this.applyPose(this.base); }
  restPose(p) {
    const o = this.restO; this.root.updateWorldMatrix(true, true);
    const tr = this.root.localToWorld(new V3().fromArray(o.r)), tl = this.root.localToWorld(new V3().fromArray(o.l));
    p.lt = p.rt = o.tw || 0;
    this.solveArm(p, 1, tr, 0, true); this.solveArm(p, 0, tl, 0, true);
    return p;
  }
  // ---- 동작 클립(2단계 C): 예비 동작 → 본 동작 → 넘침·안착. 손이 닿는 곳은 IK로 맞춘다 ----
  // o: { target: V3(월드), target2: V3(두 손일 때 왼손), then }
  clip(name, o) {
    const C = CLIPS[name]; if (!C || !this.m2) return false;
    o = o || {};
    const P = this.K.POSES, JN = this.K.JOINTS, ch = this.ch || {};
    const base = Object.assign({}, P.idle, P[this.base] || {}); if (this.restO) this.restPose(base);
    const pers = ch.pers || { aggr: 0.5 };
    const slow = /졸린|느긋한|신중한/.test(ch.trait || ''), fast = /날쌘|대담한|까칠한/.test(ch.trait || '');
    const amp = 0.85 + (pers.aggr ?? 0.5) * 0.35;                      // 공격적일수록 동작이 크다
    const tempo = slow ? 0.85 : fast ? 1.15 : 1;                       // 성격에 따른 빠르기
    const seq = [];
    // 반응형 동작(환호·한숨 등)만 반응 시간을 둔다. 카드·칩 동작은 카드가 바로 날아가므로 지연 없음
    if (C.react) seq.push([Object.assign({}, this.T, { speed: 6 }), slow ? rr(180, 320) : fast ? rr(0, 60) : rr(60, 160)]);
    for (const k of C.keys) {
      const src = Object.assign({}, base, typeof k.p === 'string' ? P[k.p] : (k.p || {}));
      const pose = {};
      for (const j of JN) { const b = base[j] || 0, v = (src[j] ?? b) + ((k.add && k.add[j]) || 0); pose[j] = b + (v - b) * (k.ik ? 1 : amp); }
      pose.speed = (k.sp || 9) * tempo;
      if (k.ik && o.target) {
        const tg = _v2.copy(k.ik === 'l' && o.target2 ? o.target2 : o.target); if (k.up) tg.y += k.up;
        if (k.ik === 'both') { this.solveArm(pose, 1, o.target, k.up || 0); this.solveArm(pose, 0, o.target2 || o.target, k.up || 0, true); }
        else this.solveArm(pose, k.ik === 'l' ? 0 : 1, tg, 0);
      }
      seq.push([pose, Math.round(k.d / tempo)]);
    }
    seq.push([Object.assign({}, base, { speed: (C.settle || 8) * tempo }), 60]);
    this.play(seq, o.then);
    return true;
  }
  // 팔 IK: 자세 pose에서 손(손목 앞)이 target(월드)에 닿도록 어깨 들기·벌리기·팔꿈치(+몸 숙이기)를 감쇠 최소제곱으로 푼다.
  // 실제 뼈로 손 위치를 재므로 모델마다 팔 길이가 달라도 맞는다. 동작 시작 때 한 번만 푼다
  solveArm(pose, side, target, up, keepLean) {
    const L = side === 0, keys = [L ? 'lsx' : 'rsx', L ? 'lsz' : 'rsz', L ? 'le' : 're'].concat(keepLean ? [] : ['lean']);
    const lo = [-2.9, -0.7, -2.6, 0], hi = [0.4, 0.9, 0, 0.55], reg = [0.002, 0.004, 0.002, 0.05];
    const saveJ = Object.assign({}, this.J), now = performance.now(), wr = this.arms[side].wr;
    const tgt = new V3().copy(target); tgt.y += up || 0;
    // 팔이 닿지 않는 곳(가운데 더미 등)은 어깨→목표 방향으로 팔 길이의 90%까지만: 안 그러면 팔을 엉뚱하게 치켜든다
    const sd = L ? 'l' : 'r', B = this.B;
    if (!this.armLen) this.armLen = [0, 1].map(i => { const s2 = i ? 'r' : 'l', a = B['upperarm_' + s2].getWorldPosition(new V3()), b = B['lowerarm_' + s2].getWorldPosition(new V3()), c = B['hand_' + s2].getWorldPosition(new V3()); return a.distanceTo(b) + b.distanceTo(c) + 0.06; });
    const sh = B['upperarm_' + sd].getWorldPosition(new V3()), dv = tgt.clone().sub(sh), R = this.armLen[side] * (keepLean ? 0.9 : 1.05);
    if (dv.length() > R) tgt.copy(sh).addScaledVector(dv, R / dv.length());
    const x = keys.map(k => pose[k] || 0), x0 = x.slice();
    const hand = xs => { for (const k of this.K.JOINTS) this.J[k] = pose[k] || 0; keys.forEach((k, i) => { this.J[k] = xs[i]; }); this.pose(now); wr.updateWorldMatrix(true, false); return wr.getWorldPosition(new V3()); };
    for (let it = 0; it < 6; it++) {
      const h0 = hand(x), r = tgt.clone().sub(h0);
      if (r.length() < 0.008) break;
      const Jc = keys.map((_, i) => { const xp = x.slice(); xp[i] += 0.03; return hand(xp).sub(h0).divideScalar(0.03); });
      const n = keys.length, A = [], b = [];
      for (let i = 0; i < n; i++) { A.push([]); for (let k = 0; k < n; k++) A[i].push(Jc[i].dot(Jc[k]) + (i === k ? reg[i] + 0.01 : 0)); b.push(Jc[i].dot(r) - reg[i] * (x[i] - x0[i])); }
      const d = solveN(A, b);
      for (let i = 0; i < n; i++) x[i] = clamp(x[i] + clamp(d[i], -0.6, 0.6), lo[i], hi[i]);
    }
    keys.forEach((k, i) => { pose[k] = x[i]; });
    Object.assign(this.J, saveJ); this.pose(now);
  }
  worldHand(right, out) { return this.arms[right ? 1 : 0].wr.getWorldPosition(out); }
  worldHead(out) { return this.head.getWorldPosition(out); }

  // 관절 목표(J)를 뼈 회전으로
  pose(now) {
    const J = this.J, j = this.j, t = now / 1000, s = this.seed;
    const R = (axis, a) => _q1.setFromAxisAngle(axis, a);
    const st = !!this.opts.standing;
    // 앉기: 엉덩이를 의자 높이로, 허벅지는 앞으로, 종아리는 아래로
    this.model.position.set(0, st ? J.rise : this.sitY - this.hipY + J.rise, st ? 0 : this.sitZ);
    if (!st) {
      for (const sd of ['l', 'r']) {
        const sx = sd === 'l' ? 1 : -1;
        j['thigh_' + sd].set(_q2.setFromAxisAngle(AX, -1.5).multiply(_q3.setFromAxisAngle(AY, sx * 0.12)));
        j['calf_' + sd].set(R(AX, 1.45));
        if (j['foot_' + sd]) j['foot_' + sd].set(R(AX, 0.05));
      }
    }
    let br, lean, hp, hy, hr;
    if (this.m2) {
      // 노이즈로 흔들리고, 숨은 들숨이 빠르고 날숨이 느리다. 버릇(hab)·기분(moodLean)은 스프링 값
      const m = this.m, hb = m.hab;
      br = m.br;
      lean = J.lean + fbm(t * 0.13 + s) * 0.014 - br * 0.008 + hb.lean + m.moodLean;
      const talking = this.talkUntil > now;
      const nod = talking ? fbm(t * 2.6 + s * 3) * 0.028 : 0;
      const swal = now - m.swS < 480 ? Math.sin(Math.PI * (now - m.swS) / 480) * 0.03 : 0;
      hp = this.lookPitch * 0.7 + J.hp + fbm(t * 0.31 + s * 2) * 0.016 + nod + swal - m.moodChin - lean * 0.6;
      hy = this.lookYaw * 0.75 + J.hy + fbm(t * 0.23 + s + 40) * 0.022;
      hr = J.hr + fbm(t * 0.19 + s + 5) * 0.018 + hb.tilt;
      // 탁 치기: 3Hz로 줄어드는 한 번의 출렁임(예전 13Hz 떨림 대신)
      const tau = (now - m.shT0) / 1000;
      if (tau < 1.4) { const e = Math.exp(-tau * 3.6); hr += Math.sin(tau * 6.28 * 3) * 0.05 * e; hp += Math.sin(tau * 6.28 * 2.2 + 1) * 0.025 * e; }
      this.model.position.y += br * 0.0025 + hb.rise;
      this._hyAct = hy + (J.twist + hb.twist); this._hpAct = hp + lean;
    } else {
      br = Math.sin(t * 1.6 + s) * 0.5 + 0.5;
      lean = J.lean + Math.sin(t * 0.5 + s) * 0.01 + br * 0.006;
    }
    const twist = J.twist + (this.m2 ? this.m.hab.twist : 0);
    j.spine_01.set(_q2.setFromAxisAngle(AX, lean * 0.45).multiply(_q3.setFromAxisAngle(AY, twist * 0.5)));
    j.spine_02.set(_q2.setFromAxisAngle(AX, lean * 0.35).multiply(_q3.setFromAxisAngle(AY, twist * 0.3)));
    j.spine_03.set(_q2.setFromAxisAngle(AX, lean * 0.2).multiply(_q3.setFromAxisAngle(AY, twist * 0.2)));
    // 머리: 바라보기 + 자세 + 숨쉬기 흔들림 (목 40%, 머리 60%)
    if (!this.m2) {
      const nod = this.talkUntil > now ? Math.sin(t * 9) * 0.03 : 0;
      hp = this.lookPitch * 0.7 + J.hp + Math.sin(t * 0.7 + s * 2) * 0.02 + nod - lean * 0.6;
      hy = this.lookYaw * 0.75 + J.hy + Math.sin(t * 0.43 + s) * 0.03;
      hr = J.hr + Math.sin(t * 0.37 + s) * 0.015;
      if (this.shake > 0) hr += Math.sin(now * 0.08) * 0.05 * this.shake;
    }
    const HQ = k => _q2.setFromAxisAngle(AY, hy * k).multiply(_q3.setFromAxisAngle(AX, hp * k)).multiply(_q1.setFromAxisAngle(AZ, hr * k));
    j.neck_01.set(HQ(0.4).clone()); j.head.set(HQ(0.6).clone());
    // 팔: '아래로 내린 팔'에서 앞으로 들기(sx)·옆으로 벌리기(sz)·팔꿈치(e)·손목(w)
    for (let i = 0; i < 2; i++) {
      const L = i === 0, sd = L ? 'l' : 'r', sgn = L ? 1 : -1;
      const sx = L ? J.lsx : J.rsx, sz = L ? J.lsz : J.rsz, w = L ? J.lw : J.rw;
      // 자세표는 절차 캐릭터(짧은 팔) 기준이라 실사 팔에는 팔꿈치가 너무 접힌다: 0.78배로 펴서 손이 테이블 위에 오게 한다
      const e = (L ? J.le : J.re) * 0.78;
      const down = this.armDown[i];
      // 위팔: 아래로 → 옆으로(sz) → 앞으로(sx)
      const up = new Q().setFromAxisAngle(AX, sx).multiply(_q2.setFromAxisAngle(AZ, sgn * (sz + 0.08))).multiply(down);
      j['upperarm_' + sd].set(up);
      // 팔꿈치·손목은 '내린 팔' 좌표계의 X축 경첩: down⁻¹ · R · down
      const dinv = down.clone().invert();
      const tw = (L ? J.lt : J.rt) || 0;
      j['lowerarm_' + sd].set(dinv.clone().multiply(_q2.setFromAxisAngle(AX, e)).multiply(_q3.setFromAxisAngle(AY, sgn * tw)).multiply(down));
      j['hand_' + sd].set(dinv.multiply(_q2.setFromAxisAngle(AX, w)).multiply(down));
    }
  }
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
    if (this.m2) { this.update2(dt, now, p, sp); return; }
    for (const k of this.K.JOINTS) this.J[k] = damp(this.J[k], this.T[k], sp, dt);
    // 바라볼 곳 → 머리 방향 (몸 기준)
    _v.copy(this.lookAt); this.root.worldToLocal(_v); _v.y -= this.sitY + (this.headY - this.hipY);
    const yawT = clamp(Math.atan2(_v.x, _v.z), -0.9, 0.9), pitchT = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.5, 0.6);
    this.lookYaw = damp(this.lookYaw, yawT, 4, dt); this.lookPitch = damp(this.lookPitch, pitchT, 4, dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);
    this.pose(now);
    if (p) this.face(p, now);
  }
  // ---- 모션 2 ----
  update2(dt, now, p, sp) {
    const m = this.m, t = now / 1000, mood = this.actor && this.actor.moodKey;
    // 관절: 덜 감쇠된 스프링(ζ≈0.72) → 움직임 끝에 살짝 넘쳤다 돌아온다. 큰 dt는 쪼갠다
    const w = sp * 0.85, n = dt > 0.025 ? 2 : 1, h = dt / n;
    for (let i = 0; i < n; i++) for (const k of this.K.JOINTS) {
      const v = (this.V[k] || 0) + (w * w * (this.T[k] - this.J[k]) - 2 * 0.72 * w * (this.V[k] || 0)) * h;
      this.V[k] = v; this.J[k] += v * h;
    }
    // 숨: 주기는 사람마다, 긴장하면 빨라지고 슬프면 느려진다. 노이즈로 주기도 조금씩 흔들린다
    const per = m.breathP * (mood === 'nervous' ? 0.68 : mood === 'excited' ? 0.8 : mood === 'sad' ? 1.18 : 1) * (1 + fbm(t * 0.07 + this.seed) * 0.12);
    m.ph += dt * 6.2832 / per;
    const ph = m.ph + 0.35 * Math.sin(m.ph);            // 들숨 빠르게, 날숨 느리게
    m.br = 0.5 - 0.5 * Math.cos(ph);
    // 기분에 따른 몸짓: 신나면 앞으로, 자신 있으면 턱을 든다
    spring(m, 'moodLean', mood === 'excited' ? 0.07 : mood === 'confident' ? -0.02 : 0, 3.2, 0.8, dt);
    spring(m, 'moodChin', mood === 'confident' ? 0.04 : mood === 'sad' ? -0.03 : 0, 3, 0.8, dt);
    // 버릇: 가끔 자세 고쳐 앉기·고개 기울이기
    if (now > m.habT) {
      m.habT = now + rr(9000, 26000);
      m.habGoal = { lean: rr(-0.035, 0.035), twist: rr(-0.06, 0.06), tilt: rr(-0.05, 0.05) };
      if (Math.random() < 0.3 && !this.opts.standing) m.seatT = now;
    }
    const g = m.habGoal || m.hab;
    for (const k of ['lean', 'twist', 'tilt']) spring(m.hab, k, g[k], 2.4, 0.65, dt);
    spring(m.hab, 'rise', now - m.seatT < 320 ? 0.014 : 0, 9, 0.55, dt);
    // 긴장: 몇 초마다 침 삼키기
    if (mood === 'nervous' && now > m.swT) { m.swS = now; m.swT = now + rr(3500, 8000); }
    // 탁 치기 감지
    if (this.shake > m.shPrev + 0.4) m.shT0 = now;
    m.shPrev = this.shake;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);
    this.gaze2(dt, now, mood);
    this.pose(now);
    // 눈알: (보려는 방향) − (머리가 실제로 향한 방향). 사카드는 빠르게, 머리는 천천히 → 눈이 먼저 가고 머리가 따라온다
    const ey = clamp(m.gy + this.J.hy - this._hyAct, -0.42, 0.42), ep = clamp(m.gp + this.J.hp - this._hpAct, -0.22, 0.3);
    m.ey = damp(m.ey, ey, 32, dt); m.ep = damp(m.ep, ep, 32, dt);
    if (this.eyeU) this.eyeU.value.set(m.ey, m.ep);
    if (p) this.face(p, now);
  }
  gaze2(dt, now, mood) {
    const m = this.m;
    // 무대가 바라볼 곳을 바꾸면(차례·말하는 사람) 바로 그쪽을 본다
    if (m.lastFocus.distanceToSquared(this.lookAt) > 0.0025) { m.lastFocus.copy(this.lookAt); m.mode = 'focus'; m.until = now + rr(1200, 3000); }
    if (now > m.until) {
      const nerv = mood === 'nervous' || mood === 'sad', conf = mood === 'confident';
      const W = { focus: nerv ? 0.3 : conf ? 0.4 : 0.5, cards: this.fanCount > 0 ? (nerv ? 0.25 : 0.15) : 0, center: 0.15, player: this.m.noPlayer ? 0 : nerv ? 0.05 : conf ? 0.35 : 0.15, away: nerv ? 0.3 : 0.05 };
      let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0);
      for (const k in W) { r -= W[k]; if (r <= 0) { m.mode = k; break; } }
      if (m.mode === 'away') m.gazeAway.set(rr(-1.2, 1.2), rr(0.55, 0.8), rr(-0.4, 0.6)).applyMatrix4(this.root.matrixWorld);
      m.until = now + (nerv ? rr(400, 1500) : rr(900, 3600));
    }
    const tgt = m.mode === 'cards' && this.fanCount > 0 ? this.worldHand(false, _v) : m.mode === 'center' ? _v.copy(shared.center)
      : m.mode === 'player' ? _v.copy(shared.player) : m.mode === 'away' ? _v.copy(m.gazeAway) : _v.copy(this.lookAt);
    this.root.worldToLocal(tgt); tgt.y -= this.sitY + (this.headY - this.hipY);
    let gy = clamp(Math.atan2(tgt.x, tgt.z), -0.9, 0.9), gp = clamp(-Math.atan2(tgt.y, Math.hypot(tgt.x, tgt.z)), -0.5, 0.6);
    // 큰 시선 이동에는 깜빡임이 자주 따라온다
    if (Math.abs(gy - (m.gyB || 0)) > 0.3 && Math.random() < 0.45) m.blinkAt = now;
    m.gyB = gy;
    // 머리는 미세 떨림 없이 천천히
    this.lookYaw = damp(this.lookYaw, gy, 2.6, dt); this.lookPitch = damp(this.lookPitch, gp, 2.6, dt);
    // 미세 사카드: 0.25~0.8초마다 아주 작은 점프
    if (now > m.msT) { m.msY = rr(-0.014, 0.014); m.msP = rr(-0.009, 0.009); m.msT = now + rr(250, 800); }
    m.gy = gy + m.msY; m.gp = gp + m.msP;
  }
  // 표정 수치를 부위별 시차·비대칭·깜빡임과 섞는다(규칙이 정한 표정 값 자체는 그대로)
  face2(p, now) {
    const m = this.m, H = m.hist, mood = this.actor && this.actor.moodKey;
    const snap = H.length > 40 ? H.shift() : {};
    for (const k of FACE_KEYS) snap[k] = p[k] || 0;
    snap.t = now; H.push(snap);
    const q = m.q;
    for (const k of FACE_KEYS) {
      const d = (DELAY[k] || 0) * 1000;
      let s = H[H.length - 1];
      if (d) for (let i = H.length - 1; i >= 0; i--) { s = H[i]; if (now - H[i].t >= d) break; }
      q[k] = s[k];
    }
    q.bLi *= m.asymL; q.bLo *= m.asymL; q.bRi *= m.asymR; q.bRo *= m.asymR;
    q.cL += m.smirk; q.cR -= m.smirk;
    // 깜빡임: 2~6초 무작위(긴장하면 잦게), 빨리 감고 천천히 뜬다, 가끔 두 번
    if (now > m.nextBlink || (m.blinkAt && now - m.bT0 > 600)) {
      m.bT0 = now; m.dbl = Math.random() < 0.15; m.blinkAt = 0;
      m.nextBlink = now + (mood === 'nervous' ? rr(900, 2600) : rr(2000, 6000));
    }
    const bk = x => x < 0 ? 0 : x < 70 ? easeIn(x / 70) : x < 95 ? 1 : x < 240 ? 1 - easeOut((x - 95) / 145) : 0;
    const bt = now - m.bT0, k = Math.max(bk(bt), m.dbl ? bk(bt - 260) : 0);
    q.open = q.open * (1 - k) * (1 - Math.max(0, m.ep) * 0.35);   // 아래를 보면 눈꺼풀도 내려온다
    // 침 삼키기: 입술을 다문다
    const sw = now - m.swS < 480 ? Math.sin(Math.PI * (now - m.swS) / 480) : 0;
    if (sw) { q.mw -= 2.5 * sw; q.mOpen = Math.min(q.mOpen, 0); }
    // 말하기: 음절 같은 노이즈 턱 움직임, 시작·끝은 부드럽게
    let talk = 0;
    if (this.talkUntil > now) {
      const env = smooth(clamp((this.talkUntil - now) / 160, 0, 1));
      talk = Math.max(0, vnoise(now * 0.0068 + this.seed) * 1.2 + 0.3) * 4.2 * env;
    }
    return { q, talk };
  }
  face(p, now) {
    if (this.m2) {
      const src = (this.actor && this.actor._pRaw) || p;
      const { q, talk } = this.face2(src, now);
      const w = faceWeights(q, talk);
      for (const { o, map } of this.meshes) { const inf = o.morphTargetInfluences; for (let i = 0; i < map.length; i++) if (map[i] >= 0) inf[map[i]] = w[i]; }
      this.drops(p, now);
      return;
    }
    let talk = 0;
    if (this.talkUntil > now) talk = Math.max(0, Math.sin(now * 0.028) * Math.sin(now * 0.011 + 1)) * 4.5;
    const w = faceWeights(p, talk);
    for (const { o, map } of this.meshes) {
      const inf = o.morphTargetInfluences;
      for (let i = 0; i < map.length; i++) if (map[i] >= 0) inf[map[i]] = w[i];
    }
    this.drops(p, now);
  }
  // 땀(이마 옆)·눈물(눈 아래)
  drops(p, now) {
    this.sweat.visible = p.sweat > 0.3; this.tear.visible = p.tear > 0.3;
    if (this.sweat.visible || this.tear.visible) {
      this.root.updateWorldMatrix(true, true);
      if (this.sweat.visible) { _v2.set(0.065, 0.05 - ((now / 1500) % 1) * 0.05, 0.06); this.head.localToWorld(_v2); this.root.worldToLocal(_v2); this.sweat.position.copy(_v2); }
      if (this.tear.visible) { _v2.set(-0.032, -0.012 - ((now / 1800) % 1) * 0.04, 0.085); this.head.localToWorld(_v2); this.root.worldToLocal(_v2); this.tear.position.copy(_v2); }
    }
  }
  idleFace(t) {
    if (!this._idle) this._idle = Object.assign({}, window.CardLoungeFaces.EXPRESSIONS.poker.p);
    const p = this._idle;
    if (!this._blink || t > this._blink) { this._blinkT0 = t; this._blink = t + 2000 + Math.random() * 4000; }
    const bt = (t - (this._blinkT0 || 0)) / 150;
    p.open = bt >= 0 && bt <= 1 ? Math.abs(1 - 2 * bt) : 1;
    if (this.m2) {
      // 깜빡임은 face2가 한다. 미소는 켜졌다 꺼지지 않고 노이즈로 천천히 오르내린다
      p.open = 1;
      const sm = smooth(clamp(fbm(t * 0.00011 + this.seed) * 1.6 - 0.1, 0, 1));
      p.curve = sm * 2; p.cL = -sm * 2; p.cR = -sm * 2;
      return p;
    }
    const sm = Math.sin(t * 0.0004 + this.seed) > 0.7 ? 1 : 0;
    p.curve = sm * 2; p.cL = -sm * 2; p.cR = -sm * 2;
    return p;
  }
}
