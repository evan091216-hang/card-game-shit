// 학습 시작값과 사람 손으로 정한 부분(성향, 틸트, 생각 시간, 등급별 버릇).
// 학습(train.js)은 BASE의 숫자를 고치고, build-params.js가 등급별 덮어쓰기를 얹어 js/games/holdem-params.js를 만든다.
'use strict';
const BASE = {
  // 상대 읽기
  aware: 1, adapt: 0.7, adaptK: 14, noise: 0, samples: 160, tell: 0.1, temp: 0.03, styleK: 0.5,
  // 프리플랍: open = 뒤에 남은 사람 1~5명일 때 여는 범위
  open: [0.55, 0.42, 0.28, 0.2, 0.16], openTo: 2.4, openShort: 0.15, iso: 0.22, isoK: 0.8, limp: [0.12, 0.1, 0], steal: 0.05, passive: 0, trap: 0.08,
  jamBB: 10, jam: [0.12, 1.6, 0.15], callJam: [0.08, 1.4, 0.08], jamBias: 0, bbCheck: 0.35, jamCall: 0, jamBehind: 0.03,
  est: [0.08, 0.035, 0.08, 0.5, 0.03, 0.22, 0.18, 0.09], // 상대 범위 어림: 3벳, 4벳, 림프 하한·상한, 콜 하한·상한·BB 추가, 3벳 콜
  play: 0.05, ip: 0.03, oop: 0.03, bbDef: 0.03, squeezeRisk: 0.015, r3: [0.57, 0.6, 0.62], r3Short: 0.02, cm: [0.12, 0.08, 0.06], sz3: [3, 3.8], sz4: 0.75, bl3: [0.12, 0.05, 0],
  // 플랍 이후 상대 범위 좁히기
  rgB: [0.6, 0.35], rgBl: [0.25, 0.2, 0.15], rgR: [0.3, 0.25], rgDr: 0.6, rgC: [0.8, 0.8], rgSlow: 0.7, rgCk: 0.5,
  // 플랍 이후 기대값
  contB: [0.85, 0.8, 0.72], contR: [0.75, 0.65, 0.55], contF: 0.5, contD: 0.75,
  realIP: [0.95, 0.97, 1], realOOP: [0.82, 0.85, 0.93], realE: 0.2, realB: [0.95, 0.95, 0.97], realBip: 0.02, implied: 0.05,
  biasCall: [-0.02, -0.03, -0.03], biasBet: [0, 0, -0.02], biasRaise: [-0.06, -0.08, -0.08], bluff: -0.05, multi: 0.03, timid: 0, drawLove: 0, station: 0,
  bsz: [0.33, 0.6, 1], rsz: [0.6, 1], jamSPR: 1.4, commit: 0.6,
  // 대회
  icm: 0.35, press: 0.25,
};
// 학습하는 숫자의 범위. 여기 없는 것은 학습하지 않는다
const RANGE = {
  adapt: [0.2, 1.2], adaptK: [6, 40], temp: [0.02, 0.08],
  open: [0.08, 0.95], openTo: [2, 3.5], openShort: [0, 0.6], iso: [0.05, 0.6], isoK: [0.4, 1.2], limp: [0, 0.5], steal: [0, 0.4], trap: [0, 0.4],
  jam: [0, 4], callJam: [0, 4], jamBias: [-1, 1], bbCheck: [0, 1], jamCall: [-0.1, 0.1], jamBehind: [0, 0.15],
  est: [0.005, 0.8], play: [0, 0.2], ip: [-0.03, 0.12], oop: [-0.03, 0.12], bbDef: [-0.05, 0.12], squeezeRisk: [0.008, 0.06], r3: [0.48, 0.75], r3Short: [0, 0.08], cm: [0.03, 0.25], sz3: [2.2, 5], sz4: [0.5, 1.1], bl3: [0, 0.6],
  rgB: [0, 1.2], rgBl: [0.02, 0.8], rgR: [0, 1], rgDr: [0, 1], rgC: [0.1, 1.5], rgSlow: [0.2, 1], rgCk: [0, 0.95],
  contB: [0.2, 1.1], contR: [0.15, 1], contF: [0, 1.5], contD: [0, 1],
  realIP: [0.6, 1.3], realOOP: [0.5, 1.2], realE: [-0.3, 0.8], realB: [0.7, 1.2], realBip: [-0.1, 0.15], implied: [0, 0.2],
  biasCall: [-0.2, 0.15], biasBet: [-0.2, 0.2], biasRaise: [-0.3, 0.15], bluff: [-0.2, 0.15], multi: [0, 0.15],
  bsz: [0.2, 1.8], rsz: [0.35, 1.8], jamSPR: [0.5, 4], commit: [0.35, 0.95], icm: [0, 2], press: [0, 0.8],
};
module.exports = { BASE, RANGE };
