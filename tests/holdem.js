// 홀덤 엔진 검사: node tests/holdem.js
globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
require('../js/games/holdem-engine.js'); require('../js/games/holdem-preflop.js'); require('../js/games/holdem-params.js'); require('../js/games/holdem-ai.js');
const H = window.CL.holdemEngine;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('실패:', m); } };
const P = s => s.split(' ').map(x => { const r = { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || +x[0]; return r * 4 + 'sdhc'.indexOf(x[1]); });
const ev = s => H.evaluate(P(s));
// 족보 판정
const cases = [
  ['As Ks Qs Js Ts 2d 3c', '로열 플러시'], ['9s 8s 7s 6s 5s Ad Ac', '스트레이트 플러시'], ['As 2s 3s 4s 5s Kd Kc', '스트레이트 플러시'],
  ['Ad Ac Ah As Kd 2c 3c', '포카드'], ['Kd Kc Kh 2s 2d 9c 8c', '풀하우스'], ['Kd Kc Kh 2s 2d 2c 8c', '풀하우스'],
  ['2h 9h Jh Qh 4h Ac Ad', '플러시'], ['Ad 2c 3h 4s 5d Kc Kd', '스트레이트'], ['Td Jc Qh Ks Ad 2c 2d', '스트레이트'],
  ['7d 7c 7h As Kd 2c 3d', '트리플'], ['7d 7c 9h 9s Kd 2c 3d', '투페어'], ['7d 7c 9h Ts Kd 2c 3d', '원페어'], ['7d 4c 9h Ts Kd 2c 3d', '하이카드'],
];
cases.forEach(([h, n]) => ok(H.handName(ev(h)) === n, `${h} → ${H.handName(ev(h))} (기대 ${n})`));
ok(ev('As Ks Qd Jc 9h 2c 3d') > ev('Ad Kc Qh Js 8d 2h 3c'), '하이카드 킥커');
ok(ev('As Ad Kd Qc 9h 2c 3d') > ev('Ah Ac Kc Js 9d 2h 3c'), '원페어 킥커');
ok(ev('5s 5d 4d 4c Ah 2c 3d') === ev('5h 5c 4h 4s Ad 2h 3c'), '같은 투페어 무승부');
ok(ev('Ad 2c 3h 4s 5d Kc Kd') < ev('2d 3c 4h 5s 6d Kc Qd'), '휠 < 6하이 스트레이트');
ok(ev('Kd Kc Kh 2s 2d 9c 9h') > ev('Kd Kc Kh 2s 2d 8c 8h'), '풀하우스 페어 비교');
ok(ev('9d 9c 9h 9s 2d Ac 3h') > ev('9d 9c 9h 9s Kd 2c 3h'), '포카드 킥커');
// 무작위 7장 → 전수 5장 조합 최고값과 비교
function best5(cs) { let b = -1; for (let a = 0; a < 7; a++) for (let c = a + 1; c < 7; c++) { const f = cs.filter((_, i) => i !== a && i !== c); b = Math.max(b, H.evaluate(f)); } return b; }
for (let k = 0; k < 3000; k++) { const d = H.fullDeck().sort(() => Math.random() - .5).slice(0, 7); if (H.evaluate(d) !== best5(d)) { ok(false, '7장 판정이 5장 조합 최고와 다름 ' + d); break; } }
// 승률
const e1 = H.equity(P('As Ad'), [], [1], 4000); ok(e1 > 0.82 && e1 < 0.88, 'AA vs 아무패 ≈85% → ' + e1.toFixed(3));
const e2 = H.equity(P('7s 2d'), [], [1], 4000); ok(e2 > 0.31 && e2 < 0.38, '72o ≈35% → ' + e2.toFixed(3));
ok(H.pct(P('As Ad')) < 0.01 && H.pct(P('7s 2d')) > 0.9, '프리플랍 순위');
// 판 진행: 칩 보존, 사이드팟
function playRandom(n) {
  const seats = Array.from({ length: n }, () => ({ chips: 200 + Math.floor(Math.random() * 3000) }));
  const before = seats.reduce((s, x) => s + x.chips, 0);
  const st = H.newHand(seats, Math.floor(Math.random() * n), 10, 20);
  let g = 0;
  while (!st.done && g++ < 500) {
    const i = st.toAct, L = H.legal(st, i), r = Math.random();
    const a = r < 0.15 ? { type: 'fold' } : r < 0.6 ? { type: L.check ? 'check' : 'call' } : L.canRaise ? { type: 'raise', to: L.minTo + Math.floor(Math.random() * (L.maxTo - L.minTo + 1)) } : { type: 'call' };
    H.act(st, i, a);
  }
  ok(st.done, '판이 끝나지 않음');
  const after = st.P.reduce((s, p) => s + p.chips, 0);
  ok(after === before, `칩 합이 바뀜 ${before}→${after}`);
  ok(st.P.every(p => p.chips >= 0), '음수 칩');
  ok(!st.result.fold ? st.board.length === 5 : true, '쇼다운인데 보드가 5장이 아님');
}
for (let k = 0; k < 4000; k++) playRandom(2 + (k % 5));
// 사이드팟 구체 예: A 100 올인, B 300, C 300 / A 최고패
(function () {
  const st = H.newHand([{ chips: 100 }, { chips: 300 }, { chips: 300 }], 0, 10, 20);
  st.P[0].hole = P('As Ad'); st.P[1].hole = P('Ks Kd'); st.P[2].hole = P('2s 7d');
  const fixed = P('As Ad Ks Kd 2s 7d 3h 8c 9d Jh 4c');
  const rest = st.deck.filter(c => !fixed.includes(c));
  const [b1, b2, b3] = rest.splice(0, 3);
  st.deck = rest.concat([P('4c')[0], b1, P('Jh')[0], b2, P('9d')[0], P('8c')[0], P('3h')[0], b3]);
  // 버튼 0 → SB 1, BB 2, 0이 먼저
  H.act(st, 0, { type: 'raise', to: 100 }); H.act(st, 1, { type: 'raise', to: 300 }); H.act(st, 2, { type: 'call' });
  ok(st.done, '사이드팟 판 종료');
  ok(st.P[0].chips === 300 && st.P[1].chips === 400 && st.P[2].chips === 0, `사이드팟 분배 ${st.P.map(p => p.chips)}`);
})();
// 헤즈업: 버튼이 SB, 프리플랍 먼저 행동
(function () { const st = H.newHand([{ chips: 500 }, { chips: 500 }], 1, 10, 20); ok(st.sbI === 1 && st.toAct === 1, '헤즈업 블라인드 순서'); H.act(st, 1, { type: 'call' }); ok(st.toAct === 0 && st.street === 0, 'BB 옵션'); H.act(st, 0, { type: 'check' }); ok(st.street === 1 && st.toAct === 0, '플랍은 BB 먼저'); })();
// AI끼리 대전: 등급별 실력
function match(tA, tB, hands) {
  // 같은 카드로 자리를 바꿔 두 번씩 친다(운 줄이기). 판마다 칩 100bb로 시작.
  const U = window.CL.util, orig = U.rand; const pers = { aggr: .5, bluff: .4 };
  let netA = 0, decisions = 0; const t0 = Date.now();
  for (let h = 0; h < hands; h++) {
    const seed = 1000 + h;
    for (const flip of [0, 1]) {
      let s = seed; U.rand = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
      const tiers = Array.from({ length: 6 }, (_, i) => ((i + flip) % 2 ? tB : tA));
      const st = H.newHand(Array.from({ length: 6 }, () => ({ chips: 2000 })), h % 6, 10, 20);
      U.rand = orig;
      let g = 0;
      while (!st.done && g++ < 300) { const i = st.toAct; H.act(st, i, H.decide(st, i, { tier: tiers[i], pers })); decisions++; }
      st.P.forEach((p, i) => { if (tiers[i] === tA) netA += p.chips - 2000; });
    }
  }
  return { bb100: netA / 20 / (hands * 2) * 100 / 3, ms: (Date.now() - t0) / decisions };
}
const pairs = (process.argv[3] ? JSON.parse(process.argv[3]) : [[1, 0], [2, 1], [3, 2], [3, 1]]);
pairs.forEach(([a, b]) => { const r = match(a, b, +process.argv[2] || 600); console.log(`등급 ${a} vs ${b}: 자리당 ${r.bb100 >= 0 ? '+' : ''}${r.bb100.toFixed(1)}bb/100판  (결정당 ${r.ms.toFixed(2)}ms)`); });
console.log(fail ? `실패 ${fail}개` : '모든 검사 통과');
