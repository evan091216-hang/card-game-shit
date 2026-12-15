globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
window.CL.games = {}; require('../js/games/onecard.js');
const E = window.CL.onecardEngine;
const deckFor = n => n <= 2 ? 1 : n <= 4 ? 2 : 3;
function play(n, tiers) {
  const g = E.newGame(n, true, { decks: deckFor(n) }); let guard = 0;
  while (g.finished < 0 && guard++ < 4000) {
    const i = g.turn;
    const mv = E.aiMove(g, i, { tier: tiers[i], pers: { aggr: .5, bluff: .4, talk: .5 }, readNext: () => 0 });
    if (mv.type === 'draw') E.drawFor(g, i); else E.play(g, i, mv.card, mv.suit);
  }
  return g.finished;
}
const N = +process.argv[2] || 600;
for (const [a, b] of [[0, 1], [1, 2], [2, 3], [0, 3]]) {
  let wa = 0;
  for (let k = 0; k < N; k++) { const tiers = k % 2 ? [b, a] : [a, b]; if (tiers[play(2, tiers)] === a) wa++; }
  console.log(`2인 ${a} 대 ${b}: ${a}쪽 승률 ${(wa / N * 100).toFixed(1)}%`);
}
for (const x of [0, 1, 2, 3]) {
  let w = 0;
  for (let k = 0; k < N; k++) { const tiers = [1, 1, 1, 1]; const seat = k % 4; tiers[seat] = x; if (play(4, tiers) === seat) w++; }
  console.log(`4인(나머지 Amateur) 등급${x} 승률 ${(w / N * 100).toFixed(1)}%`);
}
