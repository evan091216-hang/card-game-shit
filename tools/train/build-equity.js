// 프리플랍 169×169 승률표 만들기: node tools/train/build-equity.js [표본수=20000]
// 결과: js/games/holdem-preflop.js (약 20KB). 카드 규칙이 바뀌지 않는 한 다시 만들 필요 없다.
'use strict';
const fs = require('fs'), path = require('path');
const { load } = require('./sim.js');
const { AI } = load();
const N = +process.argv[2] || 20000;
let s = 12345; const rnd = n => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return Math.floor((s >>> 0) / 4294967296 * n); };
const byCls = Array.from({ length: 169 }, () => []);
for (let k = 0; k < 1326; k++) byCls[AI.CCLS[k]].push([AI.CA[k], AI.CB[k]]);
const out = [];
const deck = []; for (let c = 8; c < 60; c++) deck.push(c);
const used = new Uint8Array(64), bd = new Int32Array(5);
for (let i = 0; i < 169; i++) for (let j = i; j < 169; j++) {
  if (i === j) { out.push(128); continue; }
  let w = 0, n = 0;
  while (n < N) {
    const a = byCls[i][rnd(byCls[i].length)], b = byCls[j][rnd(byCls[j].length)];
    if (a[0] === b[0] || a[0] === b[1] || a[1] === b[0] || a[1] === b[1]) continue;
    used[a[0]] = used[a[1]] = used[b[0]] = used[b[1]] = 1;
    let k = 0; while (k < 5) { const c = 8 + rnd(52); if (!used[c]) { used[c] = 1; bd[k++] = c; } }
    AI.setBoard(bd, 5);
    const x = AI.ev2(a[0], a[1]), y = AI.ev2(b[0], b[1]);
    w += x > y ? 1 : x === y ? 0.5 : 0; n++;
    used[a[0]] = used[a[1]] = used[b[0]] = used[b[1]] = 0; for (k = 0; k < 5; k++) used[bd[k]] = 0;
  }
  out.push(Math.max(1, Math.min(255, Math.round(w / n * 256))));
}
fs.writeFileSync(path.join(__dirname, '../../js/games/holdem-preflop.js'),
  `// 프리플랍 169×169 승률표(자동 생성: tools/train/build-equity.js, 표본 ${N}). 위쪽 삼각형, 값/256\nwindow.CL.holdemPreEq = '${Buffer.from(out).toString('base64')}';\n`);
console.log('저장', out.length);
