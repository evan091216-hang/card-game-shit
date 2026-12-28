// 대전 일꾼: 후보 여러 개를 '같은 카드, 같은 상대'로 평가한다
'use strict';
const { parentPort } = require('worker_threads');
const S = require('./sim.js'), E = S.load(); S.hook();
const { H } = E;
const cache = new Map();
const P = (id, p) => { if (!cache.has(id)) { if (cache.size > 200) cache.clear(); cache.set(id, p); } return cache.get(id); };

// 독립 칩 모델(ICM): 칩 → 상금 기대값
function icm(ch, pay) {
  const n = ch.length, out = new Array(n).fill(0);
  const rec = (left, tot, pr, k) => { if (k >= pay.length || !left.length || pr < 1e-7) return; for (const i of left) { if (ch[i] <= 0) continue; const q = pr * ch[i] / tot; out[i] += q * pay[k]; rec(left.filter(j => j !== i), tot - ch[i], q, k + 1); } };
  rec(ch.map((_, i) => i).filter(i => ch[i] > 0), ch.reduce((a, b) => a + b, 0), 1, 0);
  return out;
}
// 한 묶음: sc = {n, bbs, ante, hands, bubble, opps:[who...]}, 후보마다 bb/100
function block(cands, sc, seed) {
  const { n } = sc, bb = 20;
  return cands.map(c => {
    const me = { k: 'new', tier: 3, params: c }; let net = 0, cnt = 0;
    for (const flip of [0, 1]) {
      const mine = Array.from({ length: n }, (_, i) => (i + flip) % 2 === 0), who = mine.map((x, i) => (x ? me : sc.opps[i]));
      const models = new Map(who.map((_, i) => [i, H.newModel()]));
      for (let h = 0; h < sc.hands; h++) {
        let chips = Array(n).fill(sc.bbs * bb), T = null, before = null, pay = null;
        const sd = S.mix(seed, h, 7);
        if (sc.bbs <= 12 || sc.mixed) { // 대회: 스택이 제각각
          S.seed(S.mix(sd, 5, 5)); chips = chips.map(x => Math.max(bb * 2, Math.round(x * (0.4 + 1.3 * S.R()) / 10) * 10));
          const mx = Math.max(...chips); T = { bubble: sc.bubble || 0, rank: chips.map(x => (x === mx ? 1 : chips.filter(y => y <= x).length / n * 0.7)) };
          if (sc.bubble && n > 2) { pay = [[], [], [], [65, 35], [50, 30, 20], [42, 27, 18, 13], [38, 25, 17, 12, 8]][n]; before = icm(chips, pay); }
        }
        const r = S.playHand(E, { who, chips, button: (h + (seed >>> 3)) % n, bb, ante: sc.ante ? bb : 0, seed: sd, models, T, real: !!pay });
        if (pay) { const after = icm(chips.map((x, i) => x + r[i]), pay), tot = chips.reduce((a, b) => a + b, 0); for (let i = 0; i < n; i++) if (mine[i]) { net += (after[i] - before[i]) / 100 * tot / bb; cnt++; } }
        else for (let i = 0; i < n; i++) if (mine[i]) { net += r[i] / bb; cnt++; }
      }
    }
    return net / cnt * 100;
  });
}
parentPort.on('message', m => {
  const cands = m.cands.map(c => P(c.id, c.p));
  const res = m.blocks.map(b => { b.sc.opps.forEach(o => { if (o && o.pid != null) o.params = P(o.pid, m.pool[o.pid]); }); return block(cands, b.sc, b.seed); });
  parentPort.postMessage({ job: m.job, res });
});
