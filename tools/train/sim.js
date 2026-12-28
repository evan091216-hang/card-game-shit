// 화면 없이 도는 홀덤 대전기(학습·평가 공용)
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '../..');
let loaded = null;
function load() {
  if (loaded) return loaded;
  globalThis.window = globalThis;
  if (!globalThis.localStorage || !globalThis.localStorage.getItem) globalThis.localStorage = { getItem() { return null; }, setItem() { } };
  const q = f => require(path.join(ROOT, f));
  q('js/faces.js'); q('js/core.js'); q('js/cards.js');
  require('./baseline/holdem-engine.js');
  const OLD = window.CL.holdemEngine; // 학습 전 기준 버전(고치지 않는다)
  q('js/games/holdem-engine.js');
  try { q('js/games/holdem-preflop.js'); } catch (e) { /* build-equity 전 */ }
  q('js/games/holdem-params.js'); q('js/games/holdem-ai.js');
  return (loaded = { CL: window.CL, H: window.CL.holdemEngine, AI: window.CL.holdemAI, OLD });
}

// 빠른 씨앗 난수(mulberry32)
let S = 1;
const R = () => { S = (S + 0x6D2B79F5) | 0; let t = Math.imul(S ^ (S >>> 15), 1 | S); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = (a, b, c) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b + 77) | 0, 0xC2B2AE35) ^ Math.imul((c + 991) | 0, 0x27D4EB2F); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); return (h ^ (h >>> 13)) | 0; };
const seed = s => { S = s | 0; };
function hook() { Math.random = R; load().CL.util.rand = R; }

// ---------- 단순 상대(편향 학습용) ----------
const raiseF = (H, st, i, f) => { const L = H.legal(st, i); return { type: 'raise', to: Math.max(L.minTo, Math.min(L.maxTo, Math.round(st.cur + (L.pot + L.toCall) * f))) }; };
const BOTS = {
  // 콜만 많이 하는 사람
  station(H, st, i) {
    const L = H.legal(st, i), p = st.P[i], h = st.street ? 0 : H.pct(p.hole), r = R();
    if (st.street === 0) { if (h < 0.05 && L.canRaise && st.preRaises < 2) return raiseF(H, st, i, 0.8); return L.check ? { type: 'check' } : h < (L.toCall > p.chips * 0.3 ? 0.18 : 0.65) ? { type: 'call' } : { type: 'fold' }; }
    const s = H.strength(st, i, 50);
    if (L.check) return s > 0.82 && L.canRaise && r < 0.6 ? raiseF(H, st, i, 0.5) : { type: 'check' };
    return s > 0.42 + 0.2 * Math.min(1, L.toCall / L.pot) || (st.street < 3 && H.drawOuts(p.hole, st.board) >= 4) ? { type: 'call' } : { type: 'fold' };
  },
  // 마구 치는 사람
  maniac(H, st, i) {
    const L = H.legal(st, i), p = st.P[i], r = R(), s = st.street ? H.strength(st, i, 50) : 1 - H.pct(p.hole);
    if (L.canRaise && st.hist.filter(h => h.i === i && h.s === st.street && h.t === 'raise').length < 2 && r < (s > 0.6 ? 0.65 : 0.38)) return raiseF(H, st, i, 0.5 + 0.7 * R());
    if (L.check) return { type: 'check' };
    return s > 0.35 + 0.35 * L.toCall / L.pot ? { type: 'call' } : { type: 'fold' };
  },
  // 아주 좋은 패만 치는 사람
  nit(H, st, i) {
    const L = H.legal(st, i), p = st.P[i];
    if (st.street === 0) { const h = H.pct(p.hole); if (h < 0.035 && L.canRaise && st.preRaises < 3) return raiseF(H, st, i, 0.9); if (h < 0.11 && st.preRaises === 0 && L.canRaise) return raiseF(H, st, i, 0.8); return L.check ? { type: 'check' } : h < 0.08 && L.toCall < p.chips * 0.2 ? { type: 'call' } : { type: 'fold' }; }
    const s = H.strength(st, i, 60);
    if (L.check) return s > 0.8 && L.canRaise ? raiseF(H, st, i, 0.6) : { type: 'check' };
    return s > 0.93 && L.canRaise ? raiseF(H, st, i, 0.8) : s > 0.75 ? { type: 'call' } : { type: 'fold' };
  },
};

// ---------- 한 판 ----------
// who[i]: {k:'new', params|tier, style, pers, tiltOn} | {k:'old', tier, pers} | {k:'bot', name}
const PERS = { aggr: 0.5, bluff: 0.4 };
function act1(E, st, i, w, models, tilt, T) {
  const { H, OLD } = E;
  if (w.k === 'bot') return BOTS[w.name](H, st, i);
  const ctx = { tier: w.tier, pers: w.pers || PERS, style: w.style, params: w.params, models, tilt: tilt || 0 };
  if (T) { ctx.tourney = { bubble: T.bubble, stackRank: T.rank[i] }; return (w.k === 'old' ? OLD : H).decideTourney(st, i, ctx); }
  return (w.k === 'old' ? OLD : H).decide(st, i, ctx);
}
// o: {who, chips[], button, bb, ante, seed, models, stats(선택), T(대회), tilt[], onAct}
// 돌려주는 값: 자리마다 칩 변화. 올인 뒤 운은 남은 카드 평균으로 바꿔 분산을 줄인다(기댓값은 같다)
function playHand(E, o) {
  const { H, AI } = E;
  seed(o.seed);
  const st = H.newHand(o.chips.map(c => ({ chips: c })), o.button, o.bb / 2, o.bb, o.ante || 0);
  if (o.models) st.P.forEach((p, i) => { if (!p.out) o.models.get(i).hands++; });
  let g = 0, bl = 0;
  while (!st.done && g++ < 400) {
    const i = st.toAct; bl = st.board.length;
    seed(mix(o.seed, i, st.hist.filter(h => h.i === i).length + st.street * 16)); // 같은 상황이면 같은 우연(비교 분산 줄이기)
    const a = act1(E, st, i, o.who[i], o.models, o.tilt && o.tilt[i], o.T);
    if (o.onAct) o.onAct(st, i, a);
    if (o.models) H.observe(st, o.models, i, a);
    H.act(st, i, a);
  }
  if (!st.done) throw new Error('판이 끝나지 않음');
  if (o.onDone) o.onDone(st);
  const net = st.P.map(p => p.chips - p.start);
  if (!o.real && !st.result.fold && bl < 5) return allinEV(AI, st, bl, o.seed);
  return net;
}
const bd = new Int32Array(5);
function allinEV(AI, st, bl, sd) {
  seed(mix(sd, 99, 1));
  const P = st.P, live = P.map((p, i) => i).filter(i => !P[i].folded && !P[i].out), n = P.length, out = new Float64Array(n);
  const lv = [...new Set(P.map(p => p.total).filter(v => v > 0))].sort((a, b) => a - b), pots = []; let prev = 0;
  for (const L of lv) { let amt = 0; P.forEach(p => { amt += Math.max(0, Math.min(p.total, L) - prev); }); const el = live.filter(i => P[i].total >= L); prev = L; if (el.length) pots.push({ amt, el }); else pots[pots.length - 1].amt += amt; }
  if (st.dead) pots[0].amt += st.dead;
  const used = new Uint8Array(64); live.forEach(i => P[i].hole.forEach(c => { used[c] = 1; })); for (let k = 0; k < bl; k++) { used[bd[k] = st.board[k]] = 1; }
  const v = new Int32Array(n);
  const score = w => { AI.setBoard(bd, 5); for (const i of live) v[i] = AI.ev2(P[i].hole[0], P[i].hole[1]); for (const p of pots) { let b = -1, c = 0; for (const i of p.el) if (v[i] > b) { b = v[i]; c = 1; } else if (v[i] === b) c++; for (const i of p.el) if (v[i] === b) out[i] += w * p.amt / c; } };
  if (bl === 4) { let m = 0; for (let c = 8; c < 60; c++) if (!used[c]) m++; for (let c = 8; c < 60; c++) if (!used[c]) { bd[4] = c; score(1 / m); } }
  else { const N = 160; for (let t = 0; t < N; t++) { for (let k = bl; k < 5; k++) { let c; do { c = 8 + ((R() * 52) | 0); } while (used[c]); used[c] = 1; bd[k] = c; } score(1 / N); for (let k = bl; k < 5; k++) used[bd[k]] = 0; } }
  return P.map((p, i) => out[i] - (p.start - (p.chips - (st.result.won[i] || 0))));
}

// ---------- 통계 ----------
const newStat = () => ({ h: 0, vpip: 0, pfr: 0, tb: 0, tbo: 0, bet: 0, call: 0, flop: 0, sd: 0, wsd: 0, fb: 0, ff: 0 });
function tracker(H, statOf) {
  let f = [];
  return {
    begin() { f = []; },
    onAct(st, i, a) {
      const s = statOf(i); if (!s) return; const x = f[i] = f[i] || {}, faced = st.cur > st.P[i].bet, call = a.type === 'call' && faced;
      if (st.street === 0) { if ((call || a.type === 'raise') && !x.v) { x.v = 1; s.vpip++; } if (a.type === 'raise' && !x.r) { x.r = 1; s.pfr++; } if (st.preRaises === 1 && !x.t && !x.r0) { x.t = 1; s.tbo++; if (a.type === 'raise') s.tb++; } if (a.type === 'raise') x.r0 = 1; }
      else { if (a.type === 'raise') s.bet++; else if (call) s.call++; if (faced) { s.fb++; if (a.type === 'fold') s.ff++; } }
    },
    onDone(st) { st.P.forEach((p, i) => { const s = statOf(i); if (!s || p.out) return; s.h++; const fl = st.board.length >= 3 && !st.hist.some(h => h.i === i && h.s === 0 && h.t === 'fold'); if (fl) { s.flop++; if (!st.result.fold && !p.folded) { s.sd++; if (st.result.won[i]) s.wsd++; } } }); },
  };
}
const fmtStat = s => { const p = (a, b) => (b ? (a / b * 100).toFixed(1) : '-'); return { VPIP: p(s.vpip, s.h), PFR: p(s.pfr, s.h), '3벳': p(s.tb, s.tbo), AF: s.call ? (s.bet / s.call).toFixed(2) : '-', '벳에 폴드': p(s.ff, s.fb), WTSD: p(s.sd, s.flop), 'W$SD': p(s.wsd, s.sd) }; };

// ---------- 같은 카드로 자리를 바꿔 겨루기 ----------
// a, b: who. n인, 스택 bbs. 한 묶음(session)은 같은 상대와 이어지는 HANDS판(습관 기억이 쌓인다)
// 두 번(자리 바꿈) 치고, a가 자리당 번 bb/판을 돌려준다
function duel(E, a, b, o) {
  const { H } = E, n = o.n, bb = 20, chips = Array(n).fill(o.bbs * bb); let net = 0, cnt = 0;
  for (const flip of [0, 1]) {
    // 홀짝으로 나눠 앉는다(인원이 홀수면 a가 한 명 많거나 적고, 자리를 바꾸면 반대가 된다)
    const isA = Array.from({ length: n }, (_, i) => (i + flip) % 2 === 0), who = isA.map(x => (x ? a : b)), models = new Map(who.map((_, i) => [i, H.newModel()]));
    const tr = o.stats ? tracker(H, i => (isA[i] ? o.stats[0] : o.stats[1])) : null;
    for (let h = 0; h < o.hands; h++) {
      if (tr) tr.begin();
      const r = playHand(E, { who, chips, button: (h + (o.seed >>> 3)) % n, bb, ante: o.ante ? bb : 0, seed: mix(o.seed, h, 7), models, real: o.real, onAct: tr && tr.onAct, onDone: tr && tr.onDone });
      for (let i = 0; i < n; i++) if (isA[i]) { net += r[i] / bb; cnt++; }
    }
  }
  return net / cnt; // bb/판(자리당)
}
module.exports = { load, hook, seed, mix, R, playHand, duel, newStat, fmtStat, tracker, BOTS, ROOT };
