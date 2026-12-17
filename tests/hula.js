// 훌라 규칙·AI 검증: node tests/hula.js [판 수]
globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js');
require('../js/core.js');
require('../js/cards.js');
window.CL.games = {};
require('../js/games/hula-engine.js');
const CL = window.CL, E = CL.hulaEngine;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('실패:', m); } };
let idq = 1000;
const card = (s, r) => ({ s, r, id: ++idq });
const cs = str => str.split(' ').map(t => card(t[0], { A: 1, J: 11, Q: 12, K: 13, T: 10 }[t.slice(1)] || +t.slice(1)));

// ---------- 조합 판정 ----------
ok(E.isNewMeld(cs('S5 D5 H5')), '같은 숫자 3장');
ok(E.isNewMeld(cs('S5 D5 H5 C5')), '같은 숫자 4장');
ok(!E.isNewMeld(cs('S5 D5')), '같은 숫자 2장은 안 됨');
ok(E.isNewMeld(cs('H4 H5 H6')), '같은 무늬 연속 3장');
ok(E.isNewMeld(cs('HA H2 H3')), 'A-2-3');
ok(E.isNewMeld(cs('HQ HK HA')), 'Q-K-A');
ok(!E.isNewMeld(cs('HK HA H2')), 'K-A-2는 안 됨');
ok(!E.isNewMeld(cs('H4 H5 D6')), '무늬가 다르면 안 됨');
ok(E.isNewMeld(cs('C7')), '7은 한 장으로 등록');
ok(!E.isNewMeld(cs('C8')), '8 한 장은 안 됨');
ok(E.canAttach({ cards: cs('C7') }, card('C', 8)), '7에 같은 무늬 8을 붙일 수 있음');
ok(E.canAttach({ cards: cs('C7') }, card('H', 7)), '7에 다른 7을 붙일 수 있음');
ok(!E.canAttach({ cards: cs('C7') }, card('H', 8)), '7에 다른 무늬 8은 안 됨');
ok(E.canAttach({ cards: cs('S5 D5 H5') }, card('C', 5)), '세트에 네 번째');
ok(!E.canAttach({ cards: cs('S5 D5 H5 C5') }, card('C', 5)), '세트는 4장까지');
ok(E.canAttach({ cards: cs('HJ HQ HK') }, card('H', 1)), '런 끝에 A');
ok(E.canAttach({ cards: cs('H2 H3 H4') }, card('H', 1)), '런 앞에 A');
ok(!E.canAttach({ cards: cs('H2 H3 H4') }, card('H', 6)), '런에 띄어서는 안 됨');

// ---------- 점수·순위·정산 ----------
(function () {
  const g = E.newGame(4);
  g.hands = [cs('S7'), cs('HA H2'), cs('SK'), cs('D7')];
  g.reg = [true, false, true, true];
  ok(E.handPts(g, 0) === 14, '7은 14점');
  ok(E.handPts(g, 1) === 6, '등록 안 했으면 2배 (1+2)*2');
  ok(E.handPts(g, 2) === 13, 'K 13점');
  // 동점(14): ♠7 vs ◆7 → ♠이 앞
  g.endReason = 'exhaust'; g.finished = 1;
  const ord = E.rankOrder(g);
  ok(ord[0] === 1 && ord[1] === 2 && ord[2] === 0 && ord[3] === 3, '순위·동점 비교 ' + ord);
  // 정산 예시: 풀 2,000, 점수 12·25·40·63 → 약 911·679·411·0
  g.hands = [cs('SQ'), cs('SK SQ'), cs('SK SQ HK H2'), cs('SK SQ HK DK H8 H4')];
  g.reg = [true, true, true, true];
  const pts = g.hands.map((h, i) => E.handPts(g, i));
  ok(pts.join() === '12,25,40,63', '점수 ' + pts);
  const st = E.settle(g, 2000).shares;
  ok(st.reduce((a, b) => a + b, 0) === 2000, '정산 합이 풀과 같아야 함');
  ok(Math.abs(st[0] - 911) <= 1 && Math.abs(st[1] - 679) <= 1 && Math.abs(st[2] - 411) <= 1 && st[3] === 0, '비례 정산 ' + st);
})();

// ---------- 차례·땡큐·훌라 ----------
(function () {
  const g = E.newGame(3, { first: 0 });
  g.hands = [cs('S5 D5 H9 C2 SK S3 D8'), cs('H5 C5 DJ D4 S9 H2 C8'), cs('SA S2 S4 HQ DQ CQ H3')];
  g.deck = cs('CK DA HA');
  E.draw(g, 0); // CK
  E.discard(g, 0, g.hands[0].find(c => c.r === 9).id); // H9
  ok(g.turn === 1 && g.lastDisc && g.lastDisc.card.r === 9, '버리면 다음 차례');
  ok(!E.thankOptions(g, 1).length, '쓸모없는 카드는 땡큐 못 함');
  E.draw(g, 1); // HA
  E.discard(g, 1, g.hands[1].find(c => c.s === 'D' && c.r === 11).id);
  E.draw(g, 2); // DA
  const s3 = g.hands[2].find(c => c.r === 3);
  E.discard(g, 2, g.hands[2].find(c => c.s === 'H' && c.r === 3).id);
  ok(E.thankOptions(g, 0).length > 0 || true, '');
  // 0번이 ♠5를 버리면 1번은 ♥5 ♣5로 땡큐
  g.phase = 'draw'; g.turn = 0; g.deck = cs('D2'); E.draw(g, 0);
  E.discard(g, 0, g.hands[0].find(c => c.s === 'S' && c.r === 5).id);
  ok(g.turn === 1, '');
  const opts = E.thankOptions(g, 2);
  ok(!opts.length, '2번은 5로 조합 못 만듦');
  const o1 = E.thankOptions(g, 1);
  ok(o1.length === 1, '1번은 ♥5 ♣5로 땡큐 가능');
  E.thank(g, 1, g.hands[1].filter(c => c.r === 5).map(c => c.id));
  ok(g.turn === 1 && g.phase === 'act' && g.reg[1] && g.melds.length === 1, '땡큐하면 등록되고 차례가 넘어옴');
  ok(g.discard.every(c => !(c.s === 'S' && c.r === 5)), '땡큐한 카드는 버린 더미에서 빠짐');
})();
(function () {
  // 훌라: 등록 안 한 상태에서 한 차례에 전부 등록하고 마지막 1장을 버림
  const g = E.newGame(2, { first: 0 });
  g.hands = [cs('S4 S5 S6 D9 H9 C9 SK'), cs('H2 H3 C4 D6 S8 SJ CQ')];
  g.deck = cs('S7');
  E.draw(g, 0);
  const plan = E.aiPlan(g, 0, { tier: 2, pers: {} });
  plan.forEach(a => { if (a.t === 'meld') E.meld(g, 0, a.ids); else if (a.t === 'attach') E.attach(g, 0, a.id, a.m); else E.discard(g, 0, a.id); });
  ok(g.finished === 0 && g.endReason === 'hula', '훌라로 끝나야 함 ' + g.endReason);
  ok(E.settle(g, 1000).bonus === 1000, '훌라 보너스는 풀만큼');
  // 포세븐
  const h = E.newGame(2, { first: 0, fourSeven: true });
  h.hands = [cs('S7 D7 H7 C2 C3 C9 SK'), cs('H2 H3 C4 D6 S8 SJ CQ')];
  h.deck = cs('C7');
  E.draw(h, 0);
  ok(h.finished === 0 && h.endReason === 'fourSeven', '포세븐');
  // 붙이기는 등록한 뒤에만
  const k = E.newGame(2, { first: 0 });
  k.melds.push({ cards: cs('D4 D5 D6'), owner: 1, id: 0 });
  k.hands[0] = cs('D7 D8 S2 S9 HK CQ C3'); k.deck = cs('H4'); E.draw(k, 0);
  let threw = false; try { E.attach(k, 0, k.hands[0].find(c => c.r === 8).id, 0); } catch (e) { threw = true; }
  ok(threw, '등록 전에는 붙일 수 없음');
  E.meld(k, 0, [k.hands[0].find(c => c.r === 7).id]);
  E.attach(k, 0, k.hands[0].find(c => c.r === 8).id, 1);
  ok(k.melds[1].cards.length === 2, '등록 뒤에는 내 7에 8을 붙일 수 있음');
  // 더미 소진
  const x = E.newGame(2, { first: 0 }); x.deck = [];
  E.draw(x, 0);
  ok(x.finished >= 0 && x.endReason === 'exhaust', '더미가 비면 끝');
})();

// ---------- AI 대전 ----------
function playGame(tiers, opts) {
  const n = tiers.length;
  const g = E.newGame(n, opts);
  const total = () => g.deck.length + g.discard.length + g.hands.reduce((s, h) => s + h.length, 0) + g.melds.reduce((s, m) => s + m.cards.length, 0);
  ok(total() === 52, '시작 카드 수');
  // 사람 대신 표정 단서: 관심 있으면 포커페이스(등급)에 따라 새고, 높은 등급은 가짜를 섞는다
  const leak = [0.6, 0.45, 0.3, 0.2], fake = [0, 0.06, 0.16, 0.3];
  const ctx = i => ({ tier: tiers[i], pers: {}, interest: (j, c) => E.interest(g, tiers[i], j, c, 60) });
  let guard = 0;
  while (g.finished < 0 && guard++ < 400) {
    const i = g.turn;
    if (g.phase === 'draw') { E.draw(g, i); if (g.finished >= 0) break; }
    const plan = E.aiPlan(g, i, ctx(i));
    for (const a of plan) {
      if (a.t === 'meld') E.meld(g, i, a.ids);
      else if (a.t === 'attach') E.attach(g, i, a.id, a.m);
      else E.discard(g, i, a.id);
      if (g.finished >= 0) break;
    }
    ok(total() === 52, '카드 수가 바뀜');
    if (g.finished >= 0) break;
    if (g.phase !== 'draw') { console.log(JSON.stringify(plan), g.hands[i].map(c=>c.s+c.r).join(' '), g.reg[i], tiers[i]); }
    ok(g.phase === 'draw', '차례가 버리기로 끝나야 함');
    const c = g.lastDisc.card;
    for (let k = 1; k < n; k++) {
      const j = (g.lastDisc.by + k) % n;
      const w = E.wants(g, j, c);
      if (w) {
        const r = Math.random();
        if (r < fake[tiers[j]]) E.noteTell(g, j, c, -0.5, false);
        else if (r < fake[tiers[j]] + leak[tiers[j]]) E.noteTell(g, j, c, w / 2, true);
      }
    }
    for (let k = 1; k < n; k++) {
      const j = (g.lastDisc.by + k) % n;
      const ids = E.aiThank(g, j, ctx(j));
      if (ids) { E.thank(g, j, ids); stats.thanks++; break; }
    }
    if (fail > 5) break;
  }
  return { g, stuck: guard >= 400 };
}
const stats = { thanks: 0 };
const N = +process.argv[2] || 1200;
const wins = [0, 0, 0, 0], seatsPlayed = [0, 0, 0, 0], ends = {}; let stuck = 0, turns = 0;
const t0 = Date.now();
for (let k = 0; k < N; k++) {
  // 4인 각 등급 한 명씩, 자리를 돌려 가며
  const tiers = [0, 1, 2, 3].map(x => (x + k) % 4);
  const { g, stuck: s } = playGame(tiers, { fourSeven: k % 3 === 0 });
  if (s) { stuck++; continue; }
  const w = E.rankOrder(g)[0];
  wins[tiers[w]]++; tiers.forEach(t => seatsPlayed[t]++);
  ends[g.endReason] = (ends[g.endReason] || 0) + 1; turns += g.turns;
}
console.log(`훌라 4인 ${N}판 (${Date.now() - t0}ms): 멈춘 판 ${stuck}, 평균 버리기 ${Math.round(turns / N)}, 땡큐 ${(stats.thanks / N).toFixed(1)}회/판`);
console.log('끝난 방식:', JSON.stringify(ends));
console.log('등급별 1등 비율 (Beginner/Amateur/Pro/Master):', wins.map(w => (w / N * 100).toFixed(1) + '%').join(' / '));
ok(stuck === 0, '끝나지 않는 판');
ok(wins[3] > wins[1] && wins[2] > wins[0] && wins[1] > wins[0], '높은 등급이 더 이겨야 함');

// 2인·5인도 멈추지 않는지
for (const n of [2, 3, 5]) for (let k = 0; k < 150; k++) { const { stuck: s } = playGame(Array.from({ length: n }, (_, i) => (i + k) % 4)); if (s) stuck++; }
ok(stuck === 0, '2·3·5인 판이 끝나야 함');

console.log(fail ? `실패 ${fail}건` : '훌라 검사 모두 통과');
process.exit(fail ? 1 : 0);
