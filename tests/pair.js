globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
window.CL.games = {}; require('../js/games/onecard.js');
const E = window.CL.onecardEngine;
const [a, b, N, n] = process.argv.slice(2).map(Number);
const deckFor = n => n <= 2 ? 1 : n <= 4 ? 2 : 3;
let wa = 0;
for (let k = 0; k < N; k++) {
  const tiers = Array(n).fill(b); const seat = k % n; tiers[seat] = a;
  const g = E.newGame(n, true, { decks: deckFor(n) }); let guard = 0;
  while (g.finished < 0 && guard++ < 4000) { const i = g.turn; const mv = E.aiMove(g, i, { tier: tiers[i], pers: { aggr: .5, bluff: .4, talk: .5 }, readNext: () => 0 }); if (mv.type === 'draw') E.drawFor(g, i); else E.play(g, i, mv.card, mv.suit); }
  if (g.finished === seat) wa++;
}
console.log(`${n}인: 등급${a} 한 명 vs 등급${b}: 등급${a} 승률 ${(wa / N * 100).toFixed(1)}% (기준 ${(100 / n).toFixed(1)}%)`);
