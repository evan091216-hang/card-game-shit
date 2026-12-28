// 대회 엔진 검사: node tests/tourney.js [대회 수]
// 칩 보존, 상금 합계 = 풀, 테이블 합치기(6인 이하·인원 차 1 이하), 대회 길이 분포, 이어 하기(저장→복원) 같은 결과
globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
require('../js/games/holdem-engine.js'); require('../js/games/holdem-preflop.js'); require('../js/games/holdem-params.js'); require('../js/games/holdem-ai.js'); require('../js/tour-data.js'); require('../js/tourney-engine.js');
const CL = window.CL, D = CL.tourData, E = CL.tourneyEngine, H = CL.holdemEngine;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('실패:', m); } };
const seeded = s => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const N = +process.argv[2] || 40;

// 상금표: 합계 = 풀, 1등 비율, 내림차순
for (const n of [6, 12, 18, 24, 36, 48, 60, 72, 96, 120]) {
  const pool = n * 5300, p = D.payouts(n, pool);
  ok(p.reduce((a, b) => a + b, 0) === pool, `상금 합계 ${n}명`);
  ok(p.every((v, i) => i === 0 || v <= p[i - 1]), `상금 내림차순 ${n}명`);
  if (n >= 60) ok(p[0] / pool >= 0.24 && p[0] / pool <= 0.31, `1등 비율 ${n}명 ${(p[0] / pool).toFixed(3)}`);
  ok(p.length === D.paidCount(n), '입상 인원');
}

// 시즌 달력: 2026-12-21(월) = 4분기(10/5 시작) 12주차, 2027-01-01 = 아직 4분기 13주차, 2027-01-04 = 새 시즌 1주차
{
  const kst = (y, m, d, h) => Date.UTC(y, m - 1, d, (h || 12) - 9);
  let s = D.seasonOf(kst(2026, 12, 21)); ok(s.id === '2026Q4' && s.week === 12 && s.dow === 0, '시즌 계산 12/21 ' + JSON.stringify(s));
  s = D.seasonOf(kst(2027, 1, 1)); ok(s.id === '2026Q4' && s.week === 13, '시즌 계산 1/1 ' + s.id + ' ' + s.week);
  s = D.seasonOf(kst(2027, 1, 4, 1)); ok(s.id === '2027Q1' && s.week === 1, '시즌 계산 1/4 ' + s.id + ' ' + s.week);
  const st = D.STOPS.find(x => x.id === 'wpt_champ'); ok(D.stopState(st, D.seasonOf(kst(2026, 12, 21)), kst(2026, 12, 21)) === 'live', 'WPT 챔피언십 진행 중');
  const tj = D.STOPS.find(x => x.id === 'tri_jeju'); const s4 = D.seasonOf(kst(2026, 10, 26)); ok(s4.week === 4 && D.stopState(tj, s4, kst(2026, 10, 26)) === 'soon', 'Triton은 금요일부터');
  ok(D.stopState(tj, s4, kst(2026, 10, 30)) === 'live', 'Triton 금요일 열림');
}

// 앤티: 칩 보존(엔진)
for (let k = 0; k < 2000; k++) {
  const n = 2 + (k % 5);
  const seats = Array.from({ length: n }, () => ({ chips: 50 + Math.floor(Math.random() * 3000) }));
  const before = seats.reduce((s, x) => s + x.chips, 0);
  const st = H.newHand(seats, k % n, 50, 100, 100);
  let g = 0;
  while (!st.done && g++ < 500) { const i = st.toAct, L = H.legal(st, i), r = Math.random(); H.act(st, i, r < 0.2 ? { type: 'fold' } : r < 0.7 ? { type: L.check ? 'check' : 'call' } : L.canRaise ? { type: 'raise', to: L.maxTo } : { type: 'call' }); }
  ok(st.done && st.P.reduce((s, p) => s + p.chips, 0) === before, `앤티 칩 보존 ${before}`);
  if (fail > 3) break;
}
// 런아웃 승률: AA vs KK 프리플랍 ≈ 82%, 합 = 1
{
  const P = s => s.split(' ').map(x => { const r = { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || +x[0]; return r * 4 + 'sdhc'.indexOf(x[1]); });
  const e = H.runoutEquity([P('As Ad'), P('Ks Kd')], [], 3000);
  ok(e[0] > 0.78 && e[0] < 0.86 && Math.abs(e[0] + e[1] - 1) < 1e-9, 'AA vs KK ' + e[0].toFixed(3));
  const f = H.runoutEquity([P('As Ad'), null, P('Ks Kd')], P('2c 7h 9d 3s'), 0);
  ok(Math.abs(f[2] - 2 / 44) < 1e-9 && f[1] === 0, '턴 런아웃 전수 ' + f[2]);
}
// 대회 판단: 10BB 이하 올인/폴드만
{
  let bad = 0;
  for (let k = 0; k < 400; k++) {
    const st = H.newHand([{ chips: 800 }, { chips: 900 }, { chips: 5000 }, { chips: 4000 }], k % 4, 50, 100, 100);
    const i = st.toAct, p = st.P[i];
    if ((p.chips + p.bet) / 100 > 10) continue;
    const a = H.decideTourney(st, i, { tier: 2, pers: { aggr: .5, bluff: .3 }, tourney: { bubble: 0, stackRank: .5 } });
    const L = H.legal(st, i);
    if (!(a.type === 'fold' || a.type === 'check' || (a.type === 'raise' && a.to === L.maxTo) || a.type === 'call')) bad++;
  }
  ok(bad === 0, '10BB 이하 올인/폴드 ' + bad);
}

// 대회 전체: 빠른 계산으로 끝까지
const roster = CL.roster.map(c => ({ id: c.id, tier: c.tier, pers: c.pers }));
const lens = { daily: [], normal: [], main: [] };
const evIds = ['ept_daily', 'wsop_daily', 'ept_deep', 'wsop_mystery', 'wpt_main', 'ept_main', 'wsop_main', 'wpt_champ', 'tri_main', 'ept_sat'];
for (let k = 0; k < N; k++) {
  const ev = D.EV[evIds[k % evIds.length]];
  const rng = seeded(777 + k);
  const n = ev.field[0] + Math.floor(rng() * (ev.field[1] - ev.field[0] + 1));
  const f = E.pickField(ev, roster, () => 10000 + (k * 37 % 50) * 10000, n - 1, rng);
  const fmt = ev.id === 'wsop_daily' ? D.ROTATE.wsop_daily[k % 7] : null;
  const T = E.create({ evId: ev.id, field: f.ids, human: true, tierOf: id => CL.byId(id).tier, rng, format: fmt });
  const total = T.entries * ev.stack;
  ok(E.totalChips(T) === total, '시작 칩');
  ok(T.tables.every(t => t.seats.length <= 6), '시작 자리 6인 이하');
  let steps = 0, ftAt = 0, reent = 0;
  while (!T.done && steps < 3000) {
    // 사람 자리도 빠른 계산(사람이 친 것처럼)으로 대신하고, 가끔 재참가
    const r = E.step(T, rng, null);
    steps++;
    r.elims.forEach(e => { if (e.id !== 0 && E.canReenter(T, e.id) && rng() < 0.35) { E.reenter(T, e.id, rng); reent++; } });
    const tot = E.totalChips(T);
    if (tot !== T.entries * ev.stack) { ok(false, `칩 보존 ${ev.id} ${tot} vs ${T.entries * ev.stack} @${steps}`); break; }
    if (!Object.values(T.players).every(p => Number.isInteger(p.chips))) { ok(false, `칩이 정수가 아님 ${ev.id} @${steps}`); break; }
    if (!T.done) {
      const sz = T.tables.map(t => t.seats.length);
      ok(Math.max(...sz) <= 6 && Math.max(...sz) - Math.min(...sz) <= 1, `테이블 균형 ${sz}`);
      ok(T.tables.length === Math.ceil(E.aliveCount(T) / 6), `테이블 수 ${T.tables.length} / ${E.aliveCount(T)}명`);
      if (!ftAt && E.aliveCount(T) <= 6) ftAt = steps;
    }
    if (fail > 10) break;
  }
  ok(T.done, `대회가 끝나지 않음 ${ev.id}`);
  const ps = Object.values(T.players);
  const places = ps.map(p => p.place).sort((a, b) => a - b);
  ok(places.every((v, i) => v === i + 1), `순위가 1..n이 아님 ${ev.id}`);
  const prizeSum = ps.reduce((s, p) => s + p.prize, 0);
  ok(prizeSum === T.pool, `상금 합계 ≠ 풀 ${ev.id} ${prizeSum} vs ${T.pool}`);
  if (T.bountyOn || T.mysteryOn) { const b = ps.reduce((s, p) => s + p.bountyWon + p.mystery + p.bounty, 0); ok(b === T.bountyPool, `현상금 합계 ${ev.id} ${b} vs ${T.bountyPool}`); }
  if (T.sat) ok(ps.filter(p => p.ticket).length === T.tickets, '위성 참가권 수');
  lens[ev.kind].push({ steps, ft: ftAt, n: T.entries });
  if (fail > 10) break;
}
// 이어 하기: 중간에 JSON으로 저장했다가 복원해 같은 난수로 계속하면 같은 결과
{
  const ev = D.EV.ept_main, rng1 = seeded(4242);
  const f = E.pickField(ev, roster, () => 50000, 59, rng1);
  const T = E.create({ evId: ev.id, field: f.ids, human: true, tierOf: id => CL.byId(id).tier, rng: rng1 });
  for (let i = 0; i < 40; i++) E.step(T, rng1, null);
  const saved = JSON.stringify(T);
  const T2 = JSON.parse(saved);
  const a = seeded(99), b = seeded(99);
  E.runToEnd(T, a); E.runToEnd(T2, b);
  ok(JSON.stringify(T) === JSON.stringify(T2), '이어 하기 복원 후 결과가 다름');
}
// 길이: 사람 테이블 판 수(=대회 시계). 한 판 평균 15초(폴드 뒤 빠르게 포함)로 환산
const SEC = 15;
for (const [k, arr] of Object.entries(lens)) {
  if (!arr.length) continue;
  const st = arr.map(x => x.steps).sort((a, b) => a - b), q = p => st[Math.min(st.length - 1, Math.floor(p * st.length))];
  const ft = arr.map(x => x.ft).sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  console.log(`${k}: 판 수 중앙 ${q(0.5)} (10% ${q(0.1)} ~ 90% ${q(0.9)}) → 약 ${Math.round(q(0.5) * SEC / 60)}분, 파이널 테이블까지 ${ft}판, 인원 ${Math.min(...arr.map(x => x.n))}~${Math.max(...arr.map(x => x.n))}`);
}
console.log(fail ? `실패 ${fail}개` : '모든 검사 통과');
process.exit(fail ? 1 : 0);
