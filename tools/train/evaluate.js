// 학습에 쓰지 않은 새 카드로 평가: node tools/train/evaluate.js [--hands 100000] [--set main|ladder|stats|short|all] [--state out/state.json] [--salt 7]
// 게임에서와 똑같이 캐릭터 성향·틸트·습관 기억을 켜고, 같은 카드로 자리를 바꿔 두 번씩 친다. 오차는 95% 신뢰구간
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path'), os = require('os');
const S = require('./sim.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const HANDS = 50;

// 한 묶음: a 대 b, 50판 × 자리 바꿈 2번
function session(E, m, sd, stats) {
  const { H, CL } = E, n = m.n || 2 + (sd >>> 4) % 5, bbs = m.bbs || [20, 50, 100][(sd >>> 9) % 3], bb = 20; let net = 0, cnt = 0;
  S.seed(S.mix(sd, 31, 3));
  const tierChars = t => CL.roster.filter(c => c.tier === t), seatChar = Array.from({ length: n }, () => S.R());
  const mk = (x, i) => { if (x.bot) return { k: 'bot', name: x.bot }; const L = tierChars(x.tier), c = L[Math.floor(seatChar[i] * L.length)]; return { k: x.k, tier: x.tier, pers: c.pers, style: x.plain ? null : H.styleOf(c), params: x.params, grit: c.stats.grit }; };
  for (const flip of [0, 1]) {
    const isA = Array.from({ length: n }, (_, i) => (i + flip) % 2 === 0), who = isA.map((x, i) => mk(x ? m.a : m.b, i)), models = new Map(who.map((_, i) => [i, H.newModel()])), tilt = Array(n).fill(0);
    const tr = stats && S.tracker(H, i => stats[isA[i] ? 0 : 1]);
    for (let h = 0; h < HANDS; h++) {
      if (tr) tr.begin();
      const r = S.playHand(E, { who, chips: Array(n).fill(bbs * bb), button: (h + (sd >>> 3)) % n, bb, ante: m.ante ? bb : 0, T: m.T ? { bubble: 0, rank: Array(n).fill(0.5) } : null, seed: S.mix(sd, h, 7), models, tilt, onAct: tr && tr.onAct,
        onDone: st => { if (tr) tr.onDone(st); st.P.forEach((p, i) => { if (who[i].k === 'new') tilt[i] = H.tiltNext(tilt[i], { tier: who[i].tier, grit: who[i].grit, lostBB: (p.start - p.chips) / bb, badBeat: !!st.scores && st.scores[i] >= 0 && H.catOf(st.scores[i]) >= 2 }); }); } });
      for (let i = 0; i < n; i++) if (isA[i]) { net += r[i] / bb; cnt++; }
    }
  }
  return net / cnt * 100;
}

if (!isMainThread) {
  const E = S.load(); S.hook();
  if (workerData.params) E.CL.holdemParams = workerData.params;
  parentPort.on('message', ({ m, from, to, salt, stats }) => { const st = stats ? [S.newStat(), S.newStat()] : null, xs = []; for (let k = from; k < to; k++) xs.push(session(E, m, S.mix(salt, k, 4242), st)); parentPort.postMessage({ xs, st }); });
} else if (require.main === module) (async () => {
  const total = +arg('hands', 100000), salt = 0x5EED0000 + (+arg('salt', 7)), W = +arg('workers', os.cpus().length), set = arg('set', 'all');
  const params = arg('state', null) ? require('./build-params.js').make(JSON.parse(fs.readFileSync(arg('state'))).champ) : null;
  const N = t => ({ k: 'new', tier: t }), O = t => ({ k: 'old', tier: t }), T = ['Beginner', 'Amateur', 'Pro', 'Master'];
  const sets = {
    main: [['새 Master 대 기준 Master (2~6인, 20/50/100BB 섞음)', { a: N(3), b: O(3) }], ['새 Pro 대 기준 Pro (섞음)', { a: N(2), b: O(2) }], ['새 Master 대 기준 Master (6인 100BB)', { a: N(3), b: O(3), n: 6, bbs: 100 }], ['새 Pro 대 기준 Pro (6인 100BB)', { a: N(2), b: O(2), n: 6, bbs: 100 }], ['새 Pro 대 기준 Master (섞음)', { a: N(2), b: O(3) }]],
    ladder: [['새 Master 대 새 Pro', { a: N(3), b: N(2) }], ['새 Pro 대 새 Amateur', { a: N(2), b: N(1) }], ['새 Amateur 대 새 Beginner', { a: N(1), b: N(0) }]],
    low: [['새 Amateur 대 기준 Amateur', { a: N(1), b: O(1) }], ['새 Beginner 대 기준 Beginner', { a: N(0), b: O(0) }], ['기준 Master 대 기준 Pro', { a: O(3), b: O(2) }], ['기준 Pro 대 기준 Amateur', { a: O(2), b: O(1) }], ['기준 Amateur 대 기준 Beginner', { a: O(1), b: O(0) }]],
    bots: ['station', 'maniac', 'nit'].flatMap(b => [[`새 Master 대 ${b}`, { a: N(3), b: { bot: b } }], [`기준 Master 대 ${b}`, { a: O(3), b: { bot: b } }]]),
    short: [['대회 10BB(앤티) 새 Master 대 기준 Master', { a: N(3), b: O(3), bbs: 10, ante: 1, T: 1 }], ['대회 5BB(앤티) 새 Master 대 기준 Master', { a: N(3), b: O(3), bbs: 5, ante: 1, T: 1 }]],
    stats: [0, 1, 2, 3].flatMap(t => [[`기준 ${T[t]}끼리`, { a: O(t), b: O(t), n: 6, bbs: 100, st: 1 }], [`새 ${T[t]}끼리`, { a: N(t), b: N(t), n: 6, bbs: 100, st: 1 }]]),
  };
  const list = set === 'all' ? Object.values(sets).flat() : set.split(',').flatMap(k => sets[k]);
  const ws = Array.from({ length: W }, () => new Worker(__filename, { workerData: { params } }));
  ws.forEach(w => { w.on('error', e => w.fail(e)); w.on('message', r => w.got(r)); });
  const out = [];
  for (const [name, m] of list) {
    const ns = Math.ceil((m.st ? Math.min(total, 20000) : total) / (HANDS * 2)), xs = [], sts = []; let at = 0;
    await Promise.all(ws.map(w => new Promise((ok, no) => {
      const feed = () => { if (at >= ns) return ok(); const from = at; at = Math.min(ns, at + 10); w.postMessage({ m, from, to: at, salt, stats: !!m.st }); };
      w.fail = no; w.got = r => { xs.push(...r.xs); if (r.st) sts.push(...r.st); feed(); }; feed();
    })));
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length, se = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length / (xs.length - 1));
    const row = { name, hands: xs.length * HANDS * 2, bb100: +mean.toFixed(1), ci95: +(1.96 * se).toFixed(1) };
    if (m.st) { const s = S.newStat(); sts.forEach(x => Object.keys(s).forEach(k => { s[k] += x[k]; })); row.stat = S.fmtStat(s); }
    out.push(row);
    console.log(m.st ? `${name}: ${JSON.stringify(row.stat).replace(/"/g, '')}` : `${name}: ${mean >= 0 ? '+' : ''}${row.bb100} ± ${row.ci95} bb/100 (${row.hands.toLocaleString()}판)`);
  }
  if (arg('json', null)) fs.writeFileSync(arg('json'), JSON.stringify(out, null, 1));
  ws.forEach(w => w.terminate());
})();
