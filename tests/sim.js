// 규칙 엔진 자동 검증: node tests/sim.js
globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js');
require('../js/core.js');
require('../js/cards.js');
window.CL.games = {};
require('../js/games/slot.js');
require('../js/games/blackjack.js');
require('../js/games/onecard.js');
const CL = window.CL, E = CL.onecardEngine;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('실패:', m); } };

// ---------- 원카드: AI끼리 대전 ----------
function ocGame(n, jokers, tiers) {
  const g = E.newGame(n, jokers, { decks: n <= 2 ? 1 : n <= 4 ? 2 : 3 });
  const total = () => g.deck.length + g.pile.length + g.hands.reduce((s, h) => s + h.length, 0);
  const T0 = total();
  let guard = 0;
  while (g.finished < 0 && guard++ < 5000) {
    const i = g.turn;
    const mv = E.aiMove(g, i, { tier: tiers[i], pers: { aggr: .5, bluff: .4, talk: .5 }, readNext: () => 0 });
    if (mv.type === 'draw') E.drawFor(g, i);
    else {
      const legal = E.legal(g, i).map(c => c.id);
      ok(legal.includes(mv.card.id), '규칙에 맞지 않는 카드를 냄');
      if (g.hands[i].length === 1) ok(!E.SPECIAL(mv.card) && !E.ATTACK(mv.card), '특수·공격 카드로 끝냄');
      E.play(g, i, mv.card, mv.suit);
      if (g.hands[i].length === 1 && Math.random() < 0.2) E.penalty(g, i, 1);
    }
    ok(total() === T0, '카드 수가 바뀜');
    if (fail > 5) break;
  }
  return { winner: g.finished, turns: g.turns, stuck: guard >= 5000 };
}
const wins = [0, 0, 0, 0]; let stuck = 0, turnsSum = 0, games = 0;
for (let k = 0; k < 600; k++) {
  const n = 2 + (k % 4), jokers = k % 2 === 0;
  const tiers = Array.from({ length: n }, (_, i) => i % 2);
  const r = ocGame(n, jokers, tiers);
  if (r.stuck) stuck++; else { wins[tiers[r.winner]]++; turnsSum += r.turns; games++; }
}
console.log('원카드 600판: 멈춘 판', stuck, '평균 턴', Math.round(turnsSum / games));
console.log('등급별 승수(Beginner, Amateur, Pro, Master):', wins.join(' / '));
ok(stuck === 0, '끝나지 않는 판이 있음');

// 공격 규칙 점검
(function () {
  const g = E.newGame(3, true);
  const card = (s, r) => ({ s, r, id: Math.random() });
  g.pile.push(card('H', 2)); g.attack = { count: 2, top: g.pile[g.pile.length - 1] }; g.suit = 'H';
  ok(E.canCounter(g, card('H', 3)), '같은 무늬 3이 2를 막아야 함');
  ok(!E.canCounter(g, card('S', 3)), '다른 무늬 3은 2를 못 막아야 함');
  ok(E.canCounter(g, card('C', 2)), '다른 무늬 2로 받아칠 수 있어야 함');
  ok(E.canCounter(g, card('H', 1)), '같은 무늬 A로 받아칠 수 있어야 함');
  ok(!E.canCounter(g, card('D', 1)), '다른 무늬 A는 2를 못 받아쳐야 함');
  g.attack = { count: 7, top: card('J', 'BW') };
  ok(E.canCounter(g, card('S', 1)), '♠A로 흑백 조커를 받아칠 수 있어야 함');
  ok(!E.canCounter(g, card('H', 1)), '♥A로는 흑백 조커를 못 받아쳐야 함');
  ok(E.canCounter(g, card('J', 'CL')), '컬러 조커로 흑백 조커를 받아칠 수 있어야 함');
  g.attack = { count: 10, top: card('J', 'CL') };
  ok(!E.canCounter(g, card('S', 1)), '컬러 조커는 못 받아쳐야 함');
  // ♠A 역공격 누적
  const g2 = E.newGame(3, true);
  const bw = card('J', 'BW'), sa = card('S', 1);
  g2.hands[0].push(bw); g2.hands[1].push(sa); g2.turn = 0; g2.dir = 1;
  E.play(g2, 0, bw, 'H');
  ok(g2.attack.count === 7, '흑백 조커 7장');
  E.play(g2, 1, sa);
  ok(g2.attack.count === 12, '♠A 역공격 누적 12장');
  ok(g2.turn === 2, '역공격은 다음 사람에게');
  // 3 무마
  const g3 = E.newGame(3, false);
  const two = card('D', 2), three = card('D', 3);
  g3.hands[0].push(two); g3.hands[1].push(three); g3.turn = 0;
  E.play(g3, 0, two); E.play(g3, 1, three);
  ok(g3.attack === null, '3으로 무마하면 공격이 사라져야 함');
})();

// ---------- 블랙잭 정산 ----------
(function () {
  const B = CL.games.blackjack;
  const c = (r) => ({ s: 'S', r });
  const h = (cards, bet, extra) => Object.assign({ cards: cards.map(c), bet }, extra || {});
  ok(B.settle(h([1, 13], 100), [c(10), c(7)]).pay === 250, '블랙잭 3:2');
  ok(B.settle(h([10, 9], 100), [c(10), c(7)]).pay === 200, '일반 승리');
  ok(B.settle(h([10, 7], 100), [c(10), c(7)]).pay === 100, '푸시');
  ok(B.settle(h([10, 5, 9], 100), [c(10), c(6)]).pay === 0, '버스트');
  ok(B.settle(h([10, 6], 100), [c(10), c(6), c(9)]).pay === 200, '딜러 버스트');
  ok(B.settle(h([10, 9], 100), [c(1), c(13)]).pay === 0, '딜러 블랙잭');
  ok(B.settle(h([1, 13], 100, { fromSplit: true }), [c(10), c(10)]).pay === 200, '스플릿 21은 블랙잭이 아님');
  ok(B.settle(h([10, 6], 100, { surrender: true }), [c(10), c(10)]).pay === 50, '서렌더 절반');
  ok(B.handValue([c(1), c(1), c(9)]).total === 21, 'A 두 장 계산');
  ok(B.handValue([c(1), c(6)]).soft === true, '소프트 17');
})();

// ---------- 슬롯 환수율 ----------
(function () {
  const S = CL.games.slot, st = S.STRIP;
  let rtp = 0;
  for (const a of st) for (const b of st) for (const d of st) rtp += S.payout([a, b, d]);
  rtp /= st.length ** 3;
  console.log('슬롯 환수율', (rtp * 100).toFixed(2) + '%');
  ok(Math.abs(rtp - 0.92) < 0.005, '환수율 92%');
})();

// ---------- 오프라인 대전 ----------
(function () {
  CL.load(); CL.state.player = CL.newPlayer('테스트', { race: '황인', glasses: '미착용', gender: '남성', hair: '검정' });
  const before = CL.state.ai.reduce((s, a) => s + a.coins, 0);
  CL.state.lastSeen = Date.now() - 6 * 3600 * 1000;
  const rounds = CL.simOffline();
  const after = CL.state.ai.reduce((s, a) => s + a.coins, 0);
  console.log('오프라인 대전', rounds, '판, AI 코인 합', before, '→', after);
  ok(rounds > 0, '오프라인 대전이 돌아야 함');
  const tierAvg = [0, 1, 2, 3].map(t => { const l = CL.roster.filter(c => c.tier === t); return Math.round(l.reduce((s, c) => s + CL.state.ai[c.id - 1].coins, 0) / l.length); });
  console.log('등급별 평균 코인', tierAvg.join(' / '));
  ok(CL.ranking().length === 121, '랭킹 121명');
  console.log('등급 인원', [0, 1, 2, 3].map(t => CL.roster.filter(c => c.tier === t).length).join('/'));
})();

console.log(fail ? `실패 ${fail}건` : '모든 검사 통과');
process.exit(fail ? 1 : 0);
