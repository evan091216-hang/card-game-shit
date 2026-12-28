// 홀덤 AI 검사: node tests/holdem-ai.js
// 남의 패 안 보기, 규칙에 맞는 행동, 칩 보존, 등급별 버릇, 틸트, 생각 시간 단서, 속도
'use strict';
const S = require('../tools/train/sim.js'), E = S.load(), { H, AI, CL } = E;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('실패:', m); } };
const orig = Math.random;
S.hook();
const chars = [0, 1, 2, 3].map(t => CL.roster.filter(c => c.tier === t));

// 1) 빠른 족보 비교가 규칙 엔진과 같은 순서
for (const n of [5, 6, 7]) for (let t = 0; t < 8000; t++) {
  const d = H.fullDeck(); for (let k = 0; k < 9; k++) { const j = k + Math.floor(orig() * (52 - k)); [d[k], d[j]] = [d[j], d[k]]; }
  const b = d.slice(0, n - 2); AI.setBoard(b, n - 2);
  if (Math.sign(AI.ev2(d[5], d[6]) - AI.ev2(d[7], d[8])) !== Math.sign(H.evaluate(b.concat(d[5], d[6])) - H.evaluate(b.concat(d[7], d[8])))) { ok(false, '족보 비교 순서 다름'); break; }
}

// 2) 남의 패와 남은 카드를 바꿔치기해도 판단이 똑같다 + 읽으려 하면 바로 들킨다
let checked = 0, illegal = 0, slow = 0, tot = 0, cnt = 0; const times = [];
for (let h = 0; h < 700; h++) {
  const n = 2 + h % 5, bb = 20, tour = h % 3 === 0;
  S.seed(9000 + h);
  const chips = Array.from({ length: n }, () => 40 + Math.floor(S.R() * (tour ? 400 : 4000)));
  const st = H.newHand(chips.map(c => ({ chips: c })), h % n, 10, bb, tour ? bb : 0), sum = chips.reduce((a, b) => a + b, 0), models = new Map(chips.map((_, i) => [i, Object.assign(H.newModel(), { hands: 30, vpip: 9, pfr: 5, fb: 10, ff: 4, pa: 12, pb: 5 })]));
  let g = 0;
  while (!st.done && g++ < 300) {
    const i = st.toAct, tier = (h + i) % 4, c = chars[tier][(h * 7 + i) % chars[tier].length];
    const ctx = () => ({ tier, pers: c.pers, style: H.styleOf(c), models, tilt: 0.2, tourney: tour ? { bubble: 0.5, stackRank: 0.5 } : null });
    const f = tour ? H.decideTourney : H.decide, sd = h * 1000 + g;
    // 남의 패·덱을 만지면 예외가 나는 가짜 상태(같은 공개 정보)
    const guard = () => { const x = Object.assign({}, st, { P: st.P.map((p, j) => { const q = Object.assign({}, p); if (j !== i) Object.defineProperty(q, 'hole', { get() { throw new Error('남의 패를 봄'); } }); return q; }) }); Object.defineProperty(x, 'deck', { get() { throw new Error('남은 카드를 봄'); } }); return x; };
    S.seed(sd); const t0 = performance.now(); const a = f(st, i, ctx()); const dt = performance.now() - t0; tot += dt; cnt++; if (dt > 60) slow++;
    // 새로 만든 상태끼리 비교(임시 기억이 없는 같은 조건)
    let x = {}, y; S.seed(sd); try { x = f(guard(), i, ctx()); } catch (e) { ok(false, e.message); }
    S.seed(sd); y = f(Object.assign({}, st, { P: st.P.map(p => Object.assign({}, p)) }), i, ctx());
    ok(x.type === y.type && x.to === y.to, '남의 패에 따라 판단이 달라짐'); checked++;
    const L = H.legal(st, i);
    if ((a.type === 'check' && !L.check) || (a.type === 'raise' && (!L.canRaise || !(a.to <= L.maxTo) || (a.to < L.minTo && a.to !== L.maxTo))) || (a.type === 'fold' && L.check) || (a.type === 'call' && L.check)) { illegal++; if (illegal < 4) console.log(a, L); }
    if (tour && st.street === 0 && (st.P[i].chips + st.P[i].bet) / bb <= 10 && a.type === 'raise') ok(a.to === L.maxTo, '10BB 이하인데 올인이 아닌 레이즈');
    // 누구나 보는 상황(팟 크기 등)으로 설명되는 만큼은 빼고 남는 단서만 본다: 같은 상황의 보통 시간 중 몇 번째로 긴가
    const ms = H.thinkTime(st, i, a, tier); let ex = 0; for (let k = 0; k < 40; k++) if (H.thinkTime(st, i, { type: a.type, hard: 0.5 }, tier) < ms) ex++;
    times.push({ a, ms, rel: ex, s: H.strength(st, i, 40), street: st.street, tier });
    H.observe(st, models, i, a); H.act(st, i, a);
  }
  ok(st.done && st.P.reduce((s, p) => s + p.chips, 0) === sum, '칩 보존');
}
ok(illegal === 0, '규칙에 어긋난 행동 ' + illegal);
console.log(`남의 패 검사 ${checked}번, 결정당 평균 ${(tot / cnt).toFixed(2)}ms, 60ms 넘은 결정 ${slow}번`);
ok(tot / cnt < 5, '너무 느림');

// 3) 생각 시간만 보고 강한 패/약한 패를 맞힐 수 있는가 (0.5 = 찍기)
function auc(xs) { const a = xs.filter(x => x.s >= 0.65), b = xs.filter(x => x.s < 0.5); if (a.length < 40 || b.length < 40) return null; let w = 0; a.forEach(p => b.forEach(q => { w += p.rel > q.rel ? 1 : p.rel === q.rel ? 0.5 : 0; })); return w / a.length / b.length; }
for (const [nm, f] of [['베팅·레이즈', x => x.a.type === 'raise' && x.street > 0], ['콜', x => x.a.type === 'call' && x.street > 0], ['체크', x => x.a.type === 'check' && x.street > 0]]) {
  const v = auc(times.filter(f)); if (v == null) { console.log(`생각 시간 단서(${nm}): 표본 부족`); continue; }
  console.log(`생각 시간 단서(${nm}): ${v.toFixed(2)} (0.50이면 단서 없음)`); ok(v > 0.42 && v < 0.58, '생각 시간으로 패가 드러남 ' + nm);
}
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const hard = times.filter(x => x.a.type !== 'raise' && x.a.hard > 0.7).map(x => x.ms), easy = times.filter(x => x.a.type !== 'raise' && x.a.hard < 0.2).map(x => x.ms);
console.log(`생각 시간: 어려운 결정 ${Math.round(avg(hard))}ms, 쉬운 결정 ${Math.round(avg(easy))}ms`); ok(avg(hard) > avg(easy) * 1.15, '어려운 결정이 더 길지 않음');

// 4) 틸트: 크게 지면 오르고, 등급이 높을수록 작고, 식는다
const t = [0, 1, 2, 3].map(tier => H.tiltNext(0, { tier, grit: 50, lostBB: 90, badBeat: true }));
ok(t[0] > t[1] && t[1] > t[2] && t[2] > t[3] && t[3] > 0, '틸트 등급 순서 ' + t); ok(H.tiltNext(0, { tier: 0, grit: 50, lostBB: 5 }) === 0, '작게 지면 틸트 없음');
let v = t[0], k = 0; while (v > 0.1 && k < 100) { v = H.tiltNext(v, { tier: 0, lostBB: 0 }); k++; } console.log(`틸트(90BB 패배): ${t.map(x => x.toFixed(2)).join(' / ')}, Beginner는 ${k}판 뒤 진정`); ok(k > 3 && k < 40, '틸트 식는 속도');

// 5) 성향: 느슨한 성격이 팟에 더 자주 들어가고, 공격적인 성격이 더 자주 베팅한다
function run(tier, style, tilt) { const s = S.newStat(), z = S.newStat(), me = { k: 'new', tier, style }, op = { k: 'new', tier }; for (let q = 0; q < 6; q++) { const o = { n: 6, bbs: 100, hands: 40, seed: 500 + q * 11, stats: [s, z] }; S.duel(E, me, op, o); } return { vpip: s.vpip / s.h, bet: s.bet / Math.max(1, s.flop) }; }
const mid = { loose: .5, aggr: .5, bluff: .5, stick: .5 };
for (const tier of [0, 1, 2, 3]) { const a = run(tier, Object.assign({}, mid, { loose: .85 })), b = run(tier, Object.assign({}, mid, { loose: .15 })); ok(a.vpip > b.vpip + 0.01, `느슨한 성격 ${tier}: ${a.vpip.toFixed(2)} vs ${b.vpip.toFixed(2)}`); const c = run(tier, Object.assign({}, mid, { aggr: .9, bluff: .9 })), d = run(tier, Object.assign({}, mid, { aggr: .1, bluff: .1 })); ok(c.bet > d.bet, `공격적 성격 ${tier}: ${c.bet.toFixed(2)} vs ${d.bet.toFixed(2)}`); console.log(`등급 ${tier} 성향: 참가율 느슨 ${(a.vpip * 100).toFixed(0)}% / 빡빡 ${(b.vpip * 100).toFixed(0)}%, 플랍당 베팅 공격 ${c.bet.toFixed(2)} / 소극 ${d.bet.toFixed(2)}`); }
console.log(fail ? `실패 ${fail}개` : '모든 검사 통과');
process.exit(fail ? 1 : 0);
