// 자가 대전 학습: node tools/train/train.js --minutes 30 [--workers 2] [--fresh] [--focus cash|short|bubble]
// 끊겨도 out/state.json에서 이어 한다. 한 세대: 후보 생성 → 같은 카드 대전 → 좋은 방향 → 새 카드로 챔피언과 재대결 → 이기면 교체
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { Worker } = require('worker_threads');
const { BASE, RANGE } = require('./defaults.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const OUT = path.join(__dirname, 'out'), FILE = path.join(OUT, arg('state', 'state.json')), LOG = path.join(OUT, 'log.txt');
const WORKERS = +arg('workers', Math.max(1, os.cpus().length)), MIN = +arg('minutes', 30), FOCUS = arg('focus', 'cash');
const clone = x => JSON.parse(JSON.stringify(x));

// 숫자 목록으로 펴기
const SHORT = ['jamBB', 'jam', 'callJam', 'jamBias', 'bbCheck', 'jamCall', 'jamBehind'], BUB = ['icm', 'press'];
const keys = Object.keys(RANGE).filter(k => (FOCUS === 'short' ? SHORT.includes(k) : FOCUS === 'bubble' ? BUB.includes(k) : !BUB.includes(k)));
const leaves = []; keys.forEach(k => { if (Array.isArray(BASE[k])) BASE[k].forEach((v, i) => leaves.push([k, i])); else leaves.push([k, -1]); });
const get = (p, [k, i]) => (i < 0 ? p[k] : p[k][i]);
const put = (p, [k, i], v) => { const [lo, hi] = RANGE[k]; v = +Math.max(lo, Math.min(hi, v)).toFixed(4); if (i < 0) p[k] = v; else p[k][i] = v; };
const scale = leaves.map(l => Math.max(0.02, Math.min(Math.abs(get(BASE, l)) * 0.35, (RANGE[l[0]][1] - RANGE[l[0]][0]) * 0.12)));
const move = (p, z, s) => { const q = clone(p); leaves.forEach((l, d) => put(q, l, get(p, l) + z[d] * scale[d] * s)); return tidy(q); };
// 뒤에 남은 사람이 많을수록 더 좁게 연다(사람다운 자리 감각, 학습 잡음 방지)
function tidy(q) { for (let i = 1; i < q.open.length; i++) q.open[i] = Math.min(q.open[i], +(q.open[i - 1] * 0.92).toFixed(4)); return q; }

let st = !arg('fresh') && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : { gen: 0, champ: clone(BASE), past: [], sigma: 1, seed: 20261228, hist: [] };
st.champ = Object.assign(clone(BASE), st.champ);
if (st.focus !== FOCUS) { st.sigma = 1; st.fail = 0; } // 학습 대상이 바뀌면 폭을 다시 넓힌다
const save = () => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(st)); fs.renameSync(FILE + '.tmp', FILE); };
let rs = (st.seed ^ (st.gen * 7919)) | 0; const R = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

const ws = Array.from({ length: WORKERS }, () => new Worker(path.join(__dirname, 'worker.js')));
ws.forEach(w => { w.on('error', e => w.fail(e)); w.on('message', m => w.got(m)); });
let job = 0, uid = Date.now() % 1e6 * 1000;
// 후보들을 blocks개 묶음으로 평가 → [묶음][후보]
function evaluate(cs, nb) {
  const cands = cs.map(p => ({ id: 'c' + uid++, p })), pool = { champ: st.champ };
  st.past.forEach((p, i) => { pool['past' + i] = p; });
  const tag = 'g' + uid++ + '_', pl = {}; Object.keys(pool).forEach(k => { pl[tag + k] = pool[k]; });
  const blocks = Array.from({ length: nb }, () => {
    const short = FOCUS === 'short' || (FOCUS === 'cash' && R() < 0.12), bub = FOCUS === 'bubble';
    const n = bub ? 4 + Math.floor(R() * 3) : 2 + Math.floor(R() * 5), bbs = short ? [5, 8, 12][Math.floor(R() * 3)] : bub ? [8, 15, 25][Math.floor(R() * 3)] : [20, 50, 100][Math.floor(R() * 3)];
    const opp = () => { const r = R(); if (r < 0.18) return { k: 'new', tier: 3, pid: tag + 'champ' }; if (r < 0.35 && st.past.length) return { k: 'new', tier: 3, pid: tag + 'past' + Math.floor(R() * st.past.length) }; if (r < 0.72) return { k: 'old', tier: [3, 3, 2, 1][Math.floor(R() * 4)], pers: { aggr: 0.3 + 0.5 * R(), bluff: 0.2 + 0.5 * R() } }; return { k: 'bot', name: ['station', 'station', 'station', 'maniac', 'maniac', 'nit', 'nit'][Math.floor(R() * 7)] }; };
    return { seed: Math.floor(R() * 2 ** 31), sc: { n, bbs, ante: short || bub, mixed: bub, bubble: bub ? 0.4 + 0.6 * R() : 0, hands: 20, opps: Array.from({ length: n }, opp) } };
  });
  const parts = []; for (let i = 0; i < nb; i += 4) parts.push(blocks.slice(i, i + 4));
  return new Promise((ok, no) => {
    const out = Array(parts.length); let at = 0, left = parts.length;
    const feed = w => { if (at < parts.length) { const k = at++; w._k = k; w.postMessage({ job: ++job, cands, pool: pl, blocks: parts[k] }); } };
    ws.forEach(w => { w.fail = no; w.got = m => { out[w._k] = m.res; if (!--left) ok(out.flat()); else feed(w); }; feed(w); });
  });
}
const diff = (res, a, b) => { const d = res.map(r => r[a] - r[b]), m = d.reduce((x, y) => x + y, 0) / d.length; return [m, Math.sqrt(d.reduce((x, y) => x + (y - m) ** 2, 0) / d.length / (d.length - 1))]; };

(async () => {
  // 손으로 바꿔 본 값 비교: --try '{"open":[...]}' [--b2 2000]. 그냥 비교만 하고, --adopt면 챔피언으로 저장
  if (arg('try')) {
    const v = Object.assign(clone(st.champ), JSON.parse(arg('try'))), r = await evaluate([st.champ, v], +arg('b2', 2000)), [m, se] = diff(r, 1, 0);
    console.log(`바꾼 값 ${m >= 0 ? '+' : ''}${m.toFixed(1)} ± ${(1.96 * se).toFixed(1)} bb/100 (${arg('try')})`); if (arg('adopt')) { st.champ = v; save(); }
    return ws.forEach(w => w.terminate());
  }
  const t0 = Date.now(), PAIRS = +arg('pairs', 10), B1 = +arg('b1', 200), B2 = +arg('b2', 600);
  let speed = '';
  while (Date.now() - t0 < MIN * 60000) {
    const t1 = Date.now(), zs = []; for (let k = 0; k < PAIRS; k++) { const z = leaves.map(() => (R() < 0.5 ? gauss() : 0)); zs.push(z, z.map(v => -v)); }
    const sig = 0.8 * st.sigma, res = await evaluate(zs.map(z => move(st.champ, z, sig)), B1);
    // 극단값에 덜 흔들리게 묶음마다 잘라 낸 평균
    const sc = zs.map((_, k) => { let s = 0; res.forEach(r => { const m = r.reduce((a, b) => a + b, 0) / r.length; s += Math.max(-1500, Math.min(1500, r[k] - m)); }); return s / res.length; });
    const order = sc.map((v, k) => k).sort((a, b) => sc[b] - sc[a]), u = Array(zs.length); order.forEach((k, r) => { u[k] = Math.max(0, Math.log(zs.length / 2 + 1) - Math.log(r + 1)); });
    const g = leaves.map((_, d) => zs.reduce((s, z, k) => s + (u[k] - 0.0) * z[d], 0)), len = Math.sqrt(g.reduce((s, v) => s + v * v, 0)) || 1, unit = g.map(v => v / len * Math.sqrt(leaves.length / 2));
    const tries = [st.champ, move(st.champ, unit, sig * 0.4), move(st.champ, unit, sig * 0.9), move(st.champ, zs[order[0]], sig)];
    const r2 = await evaluate(tries, B2), ds = [1, 2, 3].map(k => [k, ...diff(r2, k, 0)]).sort((a, b) => b[1] - a[1]), [k, m, se] = ds[0];
    const win = m > 0.7 * se;
    st.gen++;
    if (win) { st.champ = tries[k]; st.fail = 0; st.wins = (st.wins || 0) + 1; if (st.wins % 6 === 0) { st.past.push(clone(st.champ)); if (st.past.length > 8) st.past.splice(4 + Math.floor(R() * 4), 1); } }
    else { st.fail = (st.fail || 0) + 1; if (st.fail % 2 === 0) st.sigma = Math.max(0.12, st.sigma * 0.85); }
    st.hist.push([st.gen, +m.toFixed(1), +se.toFixed(1), win ? k : 0, +st.sigma.toFixed(2)]); st.focus = FOCUS;
    speed = Math.round((zs.length * B1 + 4 * B2) * 40 / (Date.now() - t1) * 1000);
    const line = `세대 ${st.gen} [${FOCUS}] 최고 후보 ${m >= 0 ? '+' : ''}${m.toFixed(1)}±${se.toFixed(1)} bb/100 → ${win ? '교체' : '유지'} (폭 ${st.sigma.toFixed(2)}, ${speed}판/초)`;
    console.log(line); save(); fs.appendFileSync(LOG, line + '\n');
  }
  save(); ws.forEach(w => w.terminate());
})();
