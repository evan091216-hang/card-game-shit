// 심리전 표현 수치 시뮬레이션 (node tests/psych_sim.js)
// 1) 표정 연기 버튼 쿨다운: 연타하면 AI가 읽는 점수가 포화되고(언제나 ±1), 실패 확률이 누적된다.
//    psych.js의 readTells(7초 창, 이모지 세기 0.8, 보는 확률)와 emoji(pShow = 0.3 + 0.7·포커/100)를 그대로 옮겼다.
// 2) AI 베팅 때의 '겉 표정'(연기): 사람이 겉 표정만 보고 강/약을 맞히는 비율이 등급별로 얼마인지.
'use strict';
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- 1) 쿨다운 ----------
function decision(cool, pk, observe, decideSec) {
  // 사람이 결정 시간 동안 같은 연기(자신만만)를 가능한 만큼 누른다
  const pShow = 0.3 + 0.7 * pk / 100, seeP = 0.25 + 0.75 * observe / 100;
  const presses = Math.max(1, Math.floor(decideSec / cool) + 1);
  let failed = false; const evs = [];
  for (let k = 0; k < presses; k++) {
    const t = k * cool;
    if (rnd() < pShow) evs.push({ t, v: 0.8 }); else { failed = true; evs.push({ t, v: -0.95, fail: true }); }
  }
  // AI가 결정 순간(마지막 누름 직후) 7초 창을 읽는다
  const now = (presses - 1) * cool; let s = 0;
  for (const e of evs) { if (now - e.t > 7) continue; if (rnd() > seeP * Math.min(1, 0.8 * 1.3)) continue; s += e.v * (e.fail ? 0.95 : 0.8); }
  return { failed, sat: Math.abs(clamp(s, -1, 1)) >= 0.999, presses };
}
console.log('1) 표정 버튼 쿨다운 (결정 시간 8초, 포커 50, AI 관찰 60, 매번 연타)');
console.log('쿨다운  누름수  실패가 섞일 확률  AI 점수 포화율');
for (const c of [0.3, 1, 2, 3, 4, 5, 6]) {
  let f = 0, sat = 0, pr = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const r = decision(c, 50, 60, 8); f += r.failed; sat += r.sat; pr += r.presses; }
  console.log(`${String(c).padStart(4)}s  ${(pr / N).toFixed(1).padStart(5)}   ${(f / N * 100).toFixed(0).padStart(4)}%            ${(sat / N * 100).toFixed(0).padStart(4)}%`);
}
console.log('한 번만 누를 때 실패 확률(포커 50) = 35%. 연기 표정 유지 시간은 3.2초.\n');

// ---------- 2) AI 겉 표정 ----------
// 레이즈할 때 AI가 고르는 겉 표정. 강한 패: [자신만만, 무표정, 초조], 약한 패(블러프): 같은 순서.
// 낮은 등급일수록 속마음대로(강하면 자신만만, 약하면 초조), 높은 등급일수록 섞는다.
const COVER = {
  strong: [[0.62, 0.23, 0.15], [0.45, 0.35, 0.20], [0.34, 0.36, 0.30], [0.33, 0.34, 0.33]],
  weak: [[0.22, 0.20, 0.58], [0.34, 0.31, 0.35], [0.36, 0.34, 0.30], [0.34, 0.33, 0.33]],
};
console.log('2) AI 레이즈 때 겉 표정만 보고 사람이 강/약을 맞히는 비율 (강:약 = 6:4, 최선 추측)');
for (let t = 0; t < 4; t++) {
  // 최선 규칙: 각 표정마다 사후 확률이 큰 쪽을 고른다
  let acc = 0;
  for (let k = 0; k < 3; k++) acc += Math.max(0.6 * COVER.strong[t][k], 0.4 * COVER.weak[t][k]);
  console.log(`등급 ${t}: ${(acc * 100).toFixed(0)}%  (표정을 무시하고 늘 '강'이라 찍으면 60%)`);
}
console.log('진짜 단서는 여전히 짧은 미세 표정(텔)이다. 겉 표정은 낮은 등급에서만 조금 새는 연기다.');
module.exports = { COVER };
