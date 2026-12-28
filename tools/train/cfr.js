// 프리플랍 CFR(후회 최소화, 외부 표본 방식) 시험
//  만들기: node tools/train/cfr.js solve --n 2 --bbs 100 --seconds 60   → out/cfr-2-100.json
//  비교  : node tools/train/cfr.js test  --n 2 --bbs 100 --hands 20000  → 학습 챔피언의 프리플랍만 CFR 표로 바꿔 원래 챔피언과 대결
// 플랍 이후는 '실제 보드에서의 승부 × 자리 실현율'로 어림한다. 그래서 더 강할 때만 채택한다
'use strict';
const fs = require('fs'), path = require('path');
const S = require('./sim.js'), E = S.load(), { H, AI } = E; S.hook();
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const n = +arg('n', 2), BBS = +arg('bbs', 100), FILE = path.join(__dirname, 'out', `cfr-${n}-${BBS}.json`);

// 자리: 0=SB(2인이면 버튼) 1=BB 2..=UTG... 마지막=버튼. 행동 순서는 2,3,..,0,1 (2인은 0,1)
const order0 = n === 2 ? 0 : 2 % n;
const postRank = i => (n === 2 ? (i === 0 ? 1 : 0) : i); // 플랍 이후 늦게 행동할수록 큼
function start() { const bet = Array(n).fill(0); bet[0] = 0.5; bet[1] = 1; return { bet, folded: 0, allin: 0, cur: 1, raises: 0, calls: 0, need: (1 << n) - 1, at: order0, h: '' }; }
function acts(s) {
  const i = s.at, a = [], face = s.cur > s.bet[i];
  if (face) a.push('f');
  if (!face || s.raises > 0 || i === 0) if (s.calls < 2 || !face) a.push('c'); // 림프는 SB만, 콜은 두 명까지
  const canR = s.cur < BBS && !(s.allin && s.cur >= BBS);
  if (canR) { const to = sizeTo(s); if (s.raises < 3 && to < BBS * 0.45) a.push('r'); else if (s.raises < 4) a.push('j'); if (BBS <= 25 && !a.includes('j')) a.push('j'); }
  return a;
}
function sizeTo(s) { const ip = postRank(s.at) > 1; return s.raises === 0 ? 2.3 + s.calls + (s.at === 0 && n > 2 ? 0.5 : 0) : s.cur * (s.raises === 1 ? (ip ? 3 : 3.7) : 2.3); }
function step(s, a) {
  const t = { bet: s.bet.slice(), folded: s.folded, allin: s.allin, cur: s.cur, raises: s.raises, calls: s.calls, need: s.need & ~(1 << s.at), at: s.at, h: s.h + a }, i = s.at;
  if (a === 'f') t.folded |= 1 << i;
  else if (a === 'c') { if (s.cur > s.bet[i]) t.calls++; t.bet[i] = s.cur; if (s.cur >= BBS) t.allin |= 1 << i; }
  else { t.cur = t.bet[i] = a === 'j' ? BBS : sizeTo(s); if (a === 'j') t.allin |= 1 << i; t.raises++; t.calls = 0; t.need = ((1 << n) - 1) & ~t.folded & ~t.allin & ~(1 << i); }
  t.need &= ~t.folded; let j = i; for (let k = 0; k < n; k++) { j = (j + 1) % n; if (t.need & (1 << j)) break; } t.at = t.need ? j : -1;
  return t;
}
const live = s => { let c = 0; for (let i = 0; i < n; i++) if (!(s.folded & (1 << i))) c++; return c; };
const nodes = new Map(), holes = Array.from({ length: n }, () => [0, 0]), cls = new Int32Array(n), val = new Int32Array(n), bd = new Int32Array(5);
function deal() { const u = new Set(), dr = () => { let c; do { c = 8 + ((S.R() * 52) | 0); } while (u.has(c)); u.add(c); return c; }; for (let i = 0; i < n; i++) { holes[i][0] = dr(); holes[i][1] = dr(); cls[i] = AI.clsOf(holes[i][0], holes[i][1]); } for (let k = 0; k < 5; k++) bd[k] = dr(); AI.setBoard(bd, 5); for (let i = 0; i < n; i++) val[i] = AI.ev2(holes[i][0], holes[i][1]); }
function payoff(s, me) {
  let pot = 0; for (let i = 0; i < n; i++) pot += s.bet[i];
  if (s.folded & (1 << me)) return -s.bet[me];
  if (live(s) === 1) return pot - s.bet[me];
  let best = -1, c = 0; for (let i = 0; i < n; i++) if (!(s.folded & (1 << i))) { if (val[i] > best) { best = val[i]; c = 1; } else if (val[i] === best) c++; }
  const share = val[me] === best ? 1 / c : 0;
  if (s.cur >= BBS) return pot * share - s.bet[me];
  // 실현율: 자리와 플레이하기 좋은 패에 따라 조금 더/덜 가져간다(남은 사람 평균은 0이 되게)
  let mr = 0, mp = 0, L = 0; for (let i = 0; i < n; i++) if (!(s.folded & (1 << i))) { mr += postRank(i); mp += AI.PLAY[cls[i]]; L++; }
  const deep = Math.min(1, (BBS - s.cur) / 60);
  return pot * (share + (0.06 * Math.sign(postRank(me) - mr / L) + 0.06 * (AI.PLAY[cls[me]] - mp / L)) * deep) - s.bet[me];
}
function walk(s, me) {
  if (s.at < 0 || live(s) === 1) return payoff(s, me);
  const i = s.at, A = acts(s); if (A.length === 1) return walk(step(s, A[0]), me);
  let N = nodes.get(s.h); if (!N) nodes.set(s.h, N = { A, r: new Float32Array(169 * A.length), s: new Float32Array(169 * A.length) });
  const m = A.length, o = cls[i] * m, p = new Array(m); let t = 0; for (let k = 0; k < m; k++) t += p[k] = Math.max(0, N.r[o + k]); for (let k = 0; k < m; k++) p[k] = t > 0 ? p[k] / t : 1 / m;
  if (i !== me) { let r = S.R(), k = 0; while (k < m - 1 && (r -= p[k]) > 0) k++; const w = iter; for (let q = 0; q < m; q++) N.s[o + q] += p[q] * w; return walk(step(s, A[k]), me); }
  const v = A.map(a => walk(step(s, a), me)); let ev = 0; for (let k = 0; k < m; k++) ev += p[k] * v[k];
  for (let k = 0; k < m; k++) N.r[o + k] = Math.max(0, N.r[o + k] + v[k] - ev); // CFR+
  return ev;
}
let iter = 0;
function solve() {
  S.seed(777); const T = Date.now() + 1000 * +arg('seconds', 60), root = start(); let c = 0; AI.RANK;
  while (Date.now() < T) for (let k = 0; k < 500; k++) { deal(); iter = 1 + c / 1e5; for (let me = 0; me < n; me++) walk(root, me); c++; }
  const out = {}; nodes.forEach((N, h) => { const m = N.A.length, st = []; let any = 0; for (let k = 0; k < 169; k++) { let t = 0; for (let q = 0; q < m; q++) t += N.s[k * m + q]; any += t; for (let q = 0; q < m; q++) st.push(t ? Math.round(N.s[k * m + q] / t * 100) : -1); } if (any > 3000) out[h] = [N.A.join(''), st]; });
  fs.writeFileSync(FILE, JSON.stringify(out));
  const w = {}; for (const h of ['', 'f', 'ff', 'fff', 'r', 'fffr']) if (out[h]) { const [A, st] = out[h]; w[h || '첫 행동'] = [...A].map((a, q) => a + Math.round(AI.CNUM.reduce((s, c, k) => s + c * Math.max(0, st[k * A.length + q]), 0) / 1326) + '%').join(' '); }
  console.log(`${n}인 ${BBS}BB: ${c}번 반복, 마디 ${nodes.size}`, JSON.stringify(w));
}
// 실제 판을 CFR 나무의 기록으로 옮겨 표에서 고른다. 없으면 null(원래 판단)
function look(tab, st, i) {
  let h = ''; for (const x of st.hist) h += x.t === 'fold' ? 'f' : x.t === 'raise' ? (x.to >= Math.min(x.stack, BBS * st.bb * 0.6) ? 'j' : 'r') : 'c';
  const N = tab[h]; if (!N) return null; const m = N[0].length, o = AI.clsOf(st.P[i].hole[0], st.P[i].hole[1]) * m; if (N[1][o] < 0) return null;
  let r = S.R() * 100, k = 0; while (k < m - 1 && (r -= N[1][o + k]) > 0) k++;
  const a = N[0][k], L = H.legal(st, i);
  if (a === 'f') return { type: L.check ? 'check' : 'fold' }; if (a === 'c') return { type: L.check ? 'check' : 'call' };
  if (!L.canRaise) return { type: 'call' }; if (a === 'j') return { type: 'raise', to: L.maxTo };
  const c = st.cur / st.bb, ip = i === st.button; const to = st.preRaises === 0 ? 2.3 + st.hist.filter(x => x.t === 'call').length : c * (st.preRaises === 1 ? (ip ? 3 : 3.7) : 2.3);
  return { type: 'raise', to: Math.max(L.minTo, Math.min(L.maxTo, Math.round(to * 2) / 2 * st.bb)) };
}
function test() {
  const tab = JSON.parse(fs.readFileSync(FILE)), champ = JSON.parse(fs.readFileSync(path.join(__dirname, 'out/state.json'))).champ, base = Object.assign({}, require('./defaults.js').BASE, champ);
  const od = H.decide; let hit = 0, all = 0; H.decide = (st, i, ctx) => { if (ctx.style === 'cfr') { ctx.style = null; if (st.street === 0) { all++; const a = look(tab, st, i); if (a) { hit++; return a; } } } return od(st, i, ctx); };
  const A = { k: 'new', tier: 3, params: base, style: 'cfr' }, B = { k: 'new', tier: 3, params: base }, xs = [], opp = arg('opp', 'self') === 'old' ? { k: 'old', tier: 3 } : B;
  for (let k = 0; k < +arg('hands', 20000) / 100; k++) { const sd = S.mix(0xCF4 + (+arg("salt", 0)), k, 9); let v = S.duel(E, A, opp, { n, bbs: BBS, hands: 50, seed: sd }); if (opp !== B) v -= S.duel(E, B, opp, { n, bbs: BBS, hands: 50, seed: sd }); xs.push(v * 100); }
  const m = xs.reduce((a, b) => a + b, 0) / xs.length, se = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length / (xs.length - 1));
  console.log(`${n}인 ${BBS}BB: CFR 프리플랍 ${opp === B ? '대 학습 챔피언' : '(기준 Master 상대 성적 차이)'} ${m >= 0 ? '+' : ''}${m.toFixed(1)} ± ${(1.96 * se).toFixed(1)} bb/100 (표 사용 ${Math.round(hit / all * 100)}%)`);
}
if (process.argv[2] === 'solve') solve(); else test();
