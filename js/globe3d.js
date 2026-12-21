// 글로벌 투어 지구본: 로비 라운지의 황동 받침 위 지구본(3D 무대와 같은 렌더러·장면).
// 낮밤 반반 셰이더(해 드는 쪽은 바다·대륙, 반대쪽은 도시 불빛), 대기 빛 테두리, 도시 표시, 금빛 경로 호,
// 한 손가락 회전(관성)·핀치/휠 확대·탭 선택. 지구 텍스처는 NASA 위성 사진 기반 공개 텍스처(three.js 예제, assets/tour/).
// 3D가 없으면 평면 지도 2D 대체 화면(flat())을 쓴다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CL = window.CL;
const V3 = THREE.Vector3;
const R = 0.42;                       // 지구 반지름(m)
const POS = new V3(0, 1.36, -5.4);    // 로비에서 지구본 중심
const STATE_COL = { soon: '#e2b84a', live: '#ffe9a8', done: '#6e6a63', grand: '#ffd36b' };
let G = null;                         // 만든 것들

function latLon(lat, lon, r) {
  const phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
  return new V3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}

// ---------- 지구 셰이더 ----------
function earthMaterial(day, night, spec) {
  return new THREE.ShaderMaterial({
    uniforms: { day: { value: day }, night: { value: night }, spec: { value: spec }, sunDir: { value: new V3(1, 0.25, 0.35).normalize() }, ready: { value: day ? 1 : 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform sampler2D day; uniform sampler2D night; uniform sampler2D spec; uniform vec3 sunDir; uniform float ready;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float d = dot(normalize(vN), sunDir);
        float k = smoothstep(-0.18, 0.22, d);                       // 해 드는 정도(경계는 부드럽게)
        vec3 dc = ready > 0.5 ? texture2D(day, vUv).rgb : vec3(0.05,0.12,0.25);
        vec3 nc = ready > 0.5 ? texture2D(night, vUv).rgb : vec3(0.0);
        float sp = ready > 0.5 ? texture2D(spec, vUv).r : 0.5;
        dc = pow(dc, vec3(2.2));                                     // sRGB → 선형
        vec3 lit = dc * (0.08 + 1.25 * max(d, 0.0));
        vec3 h = normalize(sunDir + vV);
        lit += vec3(1.0,0.95,0.85) * pow(max(dot(normalize(vN), h), 0.0), 40.0) * sp * 0.45 * k;   // 바다 반짝임
        vec3 lights = pow(nc, vec3(2.0)) * vec3(1.6,1.15,0.65) * 2.2;  // 도시 불빛(따뜻한 색)
        vec3 col = mix(lights + dc * 0.015, lit, k);
        float fr = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 3.0);
        col += vec3(0.35,0.6,1.0) * fr * (0.25 + 0.75 * k) * 0.6;       // 대기 빛 테두리
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
function atmosphere() {
  return new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 48, 32), new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: new V3(1, 0.25, 0.35).normalize() } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition-wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform vec3 sunDir; varying vec3 vN; varying vec3 vV; void main(){ float r = 1.0 - abs(dot(vN, vV)); float a = pow(r, 4.0) * (0.35 + 0.65 * smoothstep(-0.4, 0.5, dot(vN, sunDir))); gl_FragColor = vec4(vec3(0.35,0.62,1.0) * a * 1.4, a); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
  }));
}

// ---------- 황동 받침 ----------
function brass(c, r) { return new THREE.MeshStandardMaterial({ color: c || '#b8873b', metalness: 1, roughness: r == null ? 0.32 : r }); }
function codeStand() {
  const g = new THREE.Group(), b = brass(), dark = brass('#5c4020', 0.45);
  const wood = new THREE.MeshStandardMaterial({ color: '#2a160c', roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.08, 40), wood); base.position.y = 0.04; g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.012, 8, 48), b); ring.rotation.x = Math.PI / 2; ring.position.y = 0.085; g.add(ring);
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.72, 10), dark);
    leg.position.set(Math.cos(a) * 0.17, 0.44, Math.sin(a) * 0.17); leg.rotation.set(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22); g.add(leg);
  }
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.2, 16), b); col.position.y = 0.82; g.add(col);
  // 수평 고리(지평선)와 자오선 반원
  const hor = new THREE.Mesh(new THREE.TorusGeometry(R * 1.12, 0.014, 8, 80), b); hor.rotation.x = Math.PI / 2; hor.position.y = POS.y; g.add(hor);
  const mer = new THREE.Mesh(new THREE.TorusGeometry(R * 1.07, 0.01, 8, 80, Math.PI * 1.2), b); mer.rotation.z = -Math.PI * 0.1; mer.position.y = POS.y; g.add(mer);
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + Math.PI / 4; const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, POS.y - 0.9, 6), b); s.position.set(Math.cos(a) * R * 1.12, (POS.y + 0.9) / 2 - 0.02, Math.sin(a) * R * 1.12); g.add(s); }
  return g;
}

// ---------- 만들기(로비에 한 번) ----------
export function ensure(stage) {
  if (G) return G;
  const I = stage._internals();
  G = { I, stage, root: new THREE.Group(), spin: new THREE.Group(), markers: [], arcs: new THREE.Group(), yaw: 0.6, pitch: 0.25, vy: 0, vp: 0, dist: 3.2, distT: 3.2, yawT: null, pitchT: null, on: false, t0: performance.now(), onPick: null };
  G.root.position.copy(new V3(0, 0, POS.z));
  const stand = codeStand(); G.root.add(stand); G.stand = stand;
  // Blender 황동 받침이 있으면 바꿔 끼운다
  new GLTFLoader().loadAsync('assets/env/brass_globe.glb').then(gl => { G.root.remove(G.stand); G.stand = gl.scene; G.root.add(gl.scene); }, () => {});
  G.spin.position.y = POS.y; G.root.add(G.spin);
  G.mat = earthMaterial(null, null, null);
  G.earth = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), G.mat); G.spin.add(G.earth);
  G.atmo = atmosphere(); G.atmo.position.y = POS.y; G.root.add(G.atmo);
  G.spin.add(G.arcs);
  I.world.group.add(G.root);
  stage.hooks.push(update);
  // 텍스처는 대회 화면에 들어올 때만
  return G;
}
function loadTextures() {
  if (G.texReq) return G.texReq;
  const L = new THREE.TextureLoader();
  const ld = u => new Promise((res, rej) => L.load(u, res, undefined, rej));
  G.texReq = Promise.all([ld('assets/tour/earth_day.jpg'), ld('assets/tour/earth_night.jpg'), ld('assets/tour/earth_spec.jpg')]).then(([d, n, s]) => {
    [d, n, s].forEach(t => { t.anisotropy = 4; });
    G.mat.uniforms.day.value = d; G.mat.uniforms.night.value = n; G.mat.uniforms.spec.value = s; G.mat.uniforms.ready.value = 1;
  }, e => console.warn('지구 텍스처를 못 받았어요', e));
  return G.texReq;
}

// ---------- 도시 표시 ----------
// cities: [{id, lat, lon, state:'soon'|'live'|'done', special:bool, tour}]
export function setCities(cities) {
  G.markers.forEach(m => G.spin.remove(m.obj)); G.markers = [];
  const { THREE: T3 } = G.I;
  cities.forEach(c => {
    const g = new T3.Group();
    const p = latLon(c.lat, c.lon, R * 1.003);
    g.position.copy(p); g.lookAt(p.clone().multiplyScalar(2));
    const col = new T3.Color(c.special && c.state !== 'done' ? STATE_COL.grand : STATE_COL[c.state] || STATE_COL.soon);
    if (c.state === 'live') col.multiplyScalar(2.6);
    const dot = new T3.Mesh(new T3.CircleGeometry(c.state === 'live' ? 0.011 : 0.008, 20), new T3.MeshBasicMaterial({ color: col, toneMapped: c.state !== 'live' }));
    g.add(dot);
    const ring = new T3.Mesh(new T3.RingGeometry(0.013, 0.016, 28), new T3.MeshBasicMaterial({ color: col, transparent: true, opacity: c.state === 'done' ? 0.25 : 0.8, toneMapped: false }));
    g.add(ring);
    const pin = new T3.Mesh(new T3.CylinderGeometry(0.0016, 0.0016, c.special ? 0.06 : 0.035, 6), new T3.MeshBasicMaterial({ color: col }));
    pin.rotation.x = Math.PI / 2; pin.position.z = (c.special ? 0.06 : 0.035) / 2; g.add(pin);
    const hit = new T3.Mesh(new T3.SphereGeometry(0.03, 8, 6), new T3.MeshBasicMaterial({ visible: false })); g.add(hit);
    g.userData = { c, ring, dot };
    G.spin.add(g); G.markers.push({ obj: g, c, hit });
  });
}
// 한 투어의 도시들을 시즌 순서대로 금빛 호로 잇는다
export function setRoute(cities, color) {
  while (G.arcs.children.length) { const a = G.arcs.children.pop(); a.geometry.dispose(); }
  if (!cities || cities.length < 2) return;
  const { THREE: T3 } = G.I;
  if (!G.flowTex) G.flowTex = G.I.canvasTex(256, 8, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,220,140,0.15)'); gr.addColorStop(0.8, 'rgba(255,225,150,0.6)'); gr.addColorStop(0.95, 'rgba(255,250,220,1)'); gr.addColorStop(1, 'rgba(255,220,140,0.15)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, { repeat: [3, 1] });
  for (let i = 0; i < cities.length - 1; i++) {
    const a = latLon(cities[i].lat, cities[i].lon, R), b = latLon(cities[i + 1].lat, cities[i + 1].lon, R);
    if (a.distanceTo(b) < 0.004) continue;
    const mid = a.clone().add(b).multiplyScalar(0.5); const lift = 1 + 0.12 + a.angleTo(b) * 0.18;
    mid.normalize().multiplyScalar(R * lift);
    const curve = new T3.QuadraticBezierCurve3(a, mid, b);
    const m = new T3.MeshBasicMaterial({ map: G.flowTex, color: new T3.Color(color || '#ffd36b').multiplyScalar(1.8), transparent: true, depthWrite: false, blending: T3.AdditiveBlending, toneMapped: false });
    G.arcs.add(new T3.Mesh(new T3.TubeGeometry(curve, 48, 0.0028, 6, false), m));
  }
}
// 지역(위도·경도) 쪽으로 돌리고 다가간다
export function focus(lat, lon, dist) {
  // 지구 로컬에서 그 점이 카메라(+Z 쪽)를 보도록 yaw/pitch를 정한다
  // 회전 뒤 그 점이 +Z(카메라 쪽)로 오려면 yaw = π/2 - θ (θ = 경도+180°). 가까운 쪽으로 돌도록 감는다
  const tgt = Math.PI / 2 - (lon + 180) * Math.PI / 180;
  G.yawT = G.yaw + Math.atan2(Math.sin(tgt - G.yaw), Math.cos(tgt - G.yaw));
  G.pitchT = Math.max(-1.0, Math.min(1.0, lat * Math.PI / 180 * 0.9));
  G.distT = dist || 2.0;
}

// ---------- 켜기/끄기 ----------
// opts: {el(포인터를 받을 요소), panel(오른쪽 패널 폭 px), onPick(city)}
export function enter(opts) {
  ensure(CL.stage);
  loadTextures();
  const { ST, camera } = G.I;
  G.on = true; G.opts = opts || {};
  ST.mode = 'globe';
  // 천천히 다가간다(로비 → 지구본)
  if (!G.I.motionLow()) ST.camFx = { kind: 'enter', until: performance.now() + 2600, push: 0, w: 1.15 };
  bind(G.opts.el);
  G.distT = 2.6;
}
export function leave() {
  if (!G) return;
  G.on = false; unbind();
  const { camera } = G.I; camera.clearViewOffset(); camera.updateProjectionMatrix();
  setRoute(null);
}
export function setPanel(px) { if (G) G.opts.panel = px; }

// ---------- 입력: 한 손가락 회전(관성), 핀치·휠 확대, 탭 선택 ----------
let ptrs = new Map(), downAt = null, lastPinch = 0, bound = null;
function bind(el) {
  unbind(); if (!el) return; bound = el;
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp); el.addEventListener('wheel', onWheel, { passive: false });
}
function unbind() { if (!bound) return; const el = bound; el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp); el.removeEventListener('wheel', onWheel); bound = null; ptrs.clear(); }
function onDown(e) { bound.setPointerCapture && bound.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; G.yawT = G.pitchT = null; if (ptrs.size === 2) lastPinch = pinchD(); }
function pinchD() { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
function onMove(e) {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2) { const d = pinchD(); if (lastPinch) G.distT = clampD(G.distT * lastPinch / d); lastPinch = d; return; }
  const k = 0.0055 * (G.dist / 3);
  G.yaw += dx * k; G.pitch = Math.max(-1.1, Math.min(1.1, G.pitch + dy * k));
  G.vy = dx * k * 60; G.vp = dy * k * 60;
}
function onUp(e) {
  ptrs.delete(e.pointerId);
  if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8 && performance.now() - downAt.t < 450) { G.vy = G.vp = 0; pick(e.clientX, e.clientY); }
  downAt = null; if (ptrs.size < 2) lastPinch = 0;
}
function onWheel(e) { e.preventDefault(); G.distT = clampD(G.distT * (e.deltaY > 0 ? 1.1 : 0.9)); }
const clampD = d => Math.max(1.35, Math.min(3.4, d));
function pick(x, y) {
  const { camera, THREE: T3 } = G.I;
  const ndc = new T3.Vector2(x / window.innerWidth * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  const rc = new T3.Raycaster(); rc.setFromCamera(ndc, camera);
  const earthHit = rc.intersectObject(G.earth)[0];
  let best = null, bd = 1e9;
  for (const m of G.markers) {
    const w = m.obj.getWorldPosition(new V3());
    // 지구 뒤쪽 도시는 고르지 않는다
    if (earthHit && w.distanceTo(camera.position) > earthHit.distance + 0.02) continue;
    const s = w.clone().project(camera);
    const sx = (s.x * 0.5 + 0.5) * window.innerWidth, sy = (-s.y * 0.5 + 0.5) * window.innerHeight;
    const d = Math.hypot(sx - x, sy - y);
    if (d < 34 && d < bd) { bd = d; best = m; }
  }
  if (best && G.opts.onPick) G.opts.onPick(best.c);
}

// ---------- 매 프레임 ----------
function update(dt, t) {
  if (!G) return;
  // 표시 반짝임(진행 중은 빛나고, 특별 도시는 고리가 퍼진다)
  G.markers.forEach((m, i) => {
    const u = m.obj.userData, s = m.c.state;
    if (s === 'live' || m.c.special) { const k = ((t * 0.0008 + i * 0.13) % 1); u.ring.scale.setScalar(1 + k * (m.c.special ? 2.2 : 1.4)); u.ring.material.opacity = (1 - k) * 0.85; }
  });
  if (G.flowTex) G.flowTex.offset.x = -(t * 0.00035) % 1;
  if (!G.on) { G.spin.rotation.y += dt * 0.05; return; }
  const { ST, camera } = G.I;
  // 관성
  if (!ptrs.size) {
    if (G.yawT != null) { G.yaw += (G.yawT - G.yaw) * Math.min(1, dt * 2.4); G.pitch += (G.pitchT - G.pitch) * Math.min(1, dt * 2.4); }
    else { G.yaw += G.vy * dt; G.pitch = Math.max(-1.1, Math.min(1.1, G.pitch + G.vp * dt)); G.vy *= Math.pow(0.05, dt); G.vp *= Math.pow(0.05, dt); if (Math.abs(G.vy) < 0.01 && !G.opts.still) G.yaw += dt * 0.03; }
  }
  G.dist += (G.distT - G.dist) * Math.min(1, dt * 3);
  G.spin.rotation.set(G.pitch, G.yaw, 0, 'XYZ');
  // 카메라: 지구본 앞(방 가운데 쪽)에서 본다. 오른쪽 패널만큼 화면을 밀어 지구본을 왼쪽 영역 가운데에
  const c = new V3(0, POS.y, POS.z);
  ST.camPosT.set(c.x, c.y + 0.08 * G.dist, c.z + G.dist * R * 1.9);
  ST.camTgtT.copy(c);
  const W = window.innerWidth, H = window.innerHeight, side = G.opts.panel || 0;
  camera.fov = W / H < 0.9 ? 60 : 40;
  if (side) camera.setViewOffset(W, H, side / 2, W / H < 0.9 ? H * 0.18 : 0, W, H); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  // 해는 카메라 기준 오른쪽 위 → 화면의 지구가 낮밤 반반
  const sun = new V3(1, 0.35, 0.25).normalize();
  G.mat.uniforms.sunDir.value.copy(sun); G.atmo.material.uniforms.sunDir.value.copy(sun);
}

// ---------- 2D 대체: 평면 지도 위 도시 점 ----------
export function flatHTML(cities) {
  const pt = c => [(c.lon + 180) / 360 * 100, (90 - c.lat) / 180 * 100];
  return `<div class="flatmap"><img src="assets/tour/earth_day.jpg" alt="">${cities.map(c => { const [x, y] = pt(c); return `<button class="fm-dot ${c.state}${c.special ? ' special' : ''}" data-city="${c.id}" style="left:${x}%;top:${y}%" aria-label="${c.name}"></button>`; }).join('')}</div>`;
}
export { latLon };
