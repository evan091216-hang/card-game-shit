globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; }, setItem() { } };
require('../js/faces.js'); require('../js/core.js'); require('../js/cards.js');
window.CL.games = {}; require('../js/games/onecard.js');
const E = window.CL.onecardEngine;
for (const n of [2,4,5]) for (const tier of [2,3]) {
  let tot=0, cnt=0, mx=0;
  for (let k=0;k<6;k++){ const g=E.newGame(n,true,{decks:n<=2?1:n<=4?2:3}); let guard=0;
    while(g.finished<0&&guard++<300){ const i=g.turn; const t0=performance.now();
      const mv=E.aiMove(g,i,{tier,pers:{aggr:.5,bluff:.4,talk:.5},readNext:()=>0}); const dt=performance.now()-t0; tot+=dt; cnt++; mx=Math.max(mx,dt);
      if(mv.type==='draw') E.drawFor(g,i); else E.play(g,i,mv.card,mv.suit);} }
  console.log(`n=${n} tier=${tier}: 평균 ${ (tot/cnt).toFixed(1)}ms, 최대 ${mx.toFixed(0)}ms`);
}
