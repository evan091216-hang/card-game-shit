// 실사 캐릭터 (Blender + MPFB로 만든 GLB: 스킨 메시 + game_engine 뼈대 + ARKit 표정 모프 29개)
// 기존 절차 캐릭터(Character)와 같은 겉모습(API)을 가진다: root, head, arms[].wr, fan, setFan, play, setBase,
// worldHand, worldHead, update(dt, now, p), lookAt, talkUntil, shake, seed, actor.
// 그래서 무대 코드는 어떤 캐릭터인지 몰라도 된다. 파일을 못 받으면 절차 캐릭터가 그대로 남는다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
const _q1 = new Q(), _q2 = new Q(), _q3 = new Q(), _v = new V3(), _v2 = new V3();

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
    cache.set(name, new GLTFLoader().loadAsync(base + name + '.glb').then(g => { prepare(g.scene); scenes.set(name, g.scene); return g.scene; }));
  }
  return cache.get(name);
}
export function ready(name) { return scenes.get(name) || null; }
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
      if (/low-poly/.test(o.material.name.toLowerCase())) o.material.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\n  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.5);');
      };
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
    const P = this.K.POSES, p = Object.assign({}, P.idle, P[this.base] || {}, P[name] || {});
    for (const k of this.K.JOINTS) this.T[k] = p[k] || 0;
    this.speed = (P[name] && P[name].speed) || 9;
  }
  setBase(name) { this.base = name; if (!this.action) this.applyPose(name); }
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
    const br = Math.sin(t * 1.6 + s) * 0.5 + 0.5;
    const lean = J.lean + Math.sin(t * 0.5 + s) * 0.01 + br * 0.006;
    j.spine_01.set(_q2.setFromAxisAngle(AX, lean * 0.45).multiply(_q3.setFromAxisAngle(AY, J.twist * 0.5)));
    j.spine_02.set(_q2.setFromAxisAngle(AX, lean * 0.35).multiply(_q3.setFromAxisAngle(AY, J.twist * 0.3)));
    j.spine_03.set(_q2.setFromAxisAngle(AX, lean * 0.2).multiply(_q3.setFromAxisAngle(AY, J.twist * 0.2)));
    // 머리: 바라보기 + 자세 + 숨쉬기 흔들림 (목 40%, 머리 60%)
    const nod = this.talkUntil > now ? Math.sin(t * 9) * 0.03 : 0;
    const hp = this.lookPitch * 0.7 + J.hp + Math.sin(t * 0.7 + s * 2) * 0.02 + nod - lean * 0.6;
    const hy = this.lookYaw * 0.75 + J.hy + Math.sin(t * 0.43 + s) * 0.03;
    let hr = J.hr + Math.sin(t * 0.37 + s) * 0.015;
    if (this.shake > 0) hr += Math.sin(now * 0.08) * 0.05 * this.shake;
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
      j['lowerarm_' + sd].set(dinv.clone().multiply(_q2.setFromAxisAngle(AX, e)).multiply(down));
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
    for (const k of this.K.JOINTS) this.J[k] = damp(this.J[k], this.T[k], sp, dt);
    // 바라볼 곳 → 머리 방향 (몸 기준)
    _v.copy(this.lookAt); this.root.worldToLocal(_v); _v.y -= this.sitY + (this.headY - this.hipY);
    const yawT = clamp(Math.atan2(_v.x, _v.z), -0.9, 0.9), pitchT = clamp(-Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.5, 0.6);
    this.lookYaw = damp(this.lookYaw, yawT, 4, dt); this.lookPitch = damp(this.lookPitch, pitchT, 4, dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);
    this.pose(now);
    if (p) this.face(p, now);
  }
  face(p, now) {
    let talk = 0;
    if (this.talkUntil > now) talk = Math.max(0, Math.sin(now * 0.028) * Math.sin(now * 0.011 + 1)) * 4.5;
    const w = faceWeights(p, talk);
    for (const { o, map } of this.meshes) {
      const inf = o.morphTargetInfluences;
      for (let i = 0; i < map.length; i++) if (map[i] >= 0) inf[map[i]] = w[i];
    }
    // 땀(이마 옆)·눈물(눈 아래)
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
    const sm = Math.sin(t * 0.0004 + this.seed) > 0.7 ? 1 : 0;
    p.curve = sm * 2; p.cL = -sm * 2; p.cR = -sm * 2;
    return p;
  }
}
