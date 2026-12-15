globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
window.CL.games = {}; require('../js/games/onecard.js');
const E = window.CL.onecardEngine;
const [N, n, decks, cap] = process.argv.slice(2).map(Number);
let T=0, maxH=0, stuck=0, over=0;
for(let k=0;k<N;k++){
  const g=E.newGame(n,true,{decks,cap}); let guard=0;
  while(g.finished<0&&guard++<4000){
    const i=g.turn; const mv=E.aiMove(g,i,{tier:k%4,pers:{aggr:.5,bluff:.4,talk:.5},readNext:()=>0});
    if(mv.type==='draw') E.drawFor(g,i); else E.play(g,i,mv.card,mv.suit);
    maxH=Math.max(maxH,...g.hands.map(h=>h.length));
  }
  if(guard>=4000) stuck++; else { T+=g.turns; if (g.turns>400) over++; }
}
console.log(`n=${n} decks=${decks} cap=${cap}: 평균턴 ${Math.round(T/Math.max(1,N-stuck))}, 400턴 넘는 판 ${over}/${N}, 4000턴 못 끝낸 판 ${stuck}, 최대 손패 ${maxH}`);
