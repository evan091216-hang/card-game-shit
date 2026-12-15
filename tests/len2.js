globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
window.CL.games = {}; require('../js/games/onecard.js');
const E = window.CL.onecardEngine;
const [N, n, decks] = process.argv.slice(2).map(Number);
let T=0, ex=0;
for(let k=0;k<N;k++){
  const g=E.newGame(n,true,{decks}); let guard=0;
  while(g.finished<0&&guard++<4000){
    const i=g.turn; const mv=E.aiMove(g,i,{tier:k%4,pers:{aggr:.5,bluff:.4,talk:.5},readNext:()=>0});
    if(mv.type==='draw') E.drawFor(g,i); else E.play(g,i,mv.card,mv.suit);
  }
  T+=g.turns; if(g.exhausted) ex++;
}
console.log(`n=${n} decks=${decks}: 평균턴 ${Math.round(T/N)}, 카드 소진으로 끝난 판 ${Math.round(ex/N*100)}%`);
