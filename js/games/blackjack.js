// 블랙잭: 딜러와 1대1, 딜러 표정(텔), 스플릿·더블·인슈어런스·서렌더, 칩 구매·환전
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, C = CL.cards;

  // ---------- 규칙 엔진 ----------
  const val = c => c.r === 1 ? 11 : Math.min(10, c.r);
  function handValue(cards) {
    let t = 0, aces = 0;
    cards.forEach(c => { t += val(c); if (c.r === 1) aces++; });
    while (t > 21 && aces) { t -= 10; aces--; }
    return { total: t, soft: aces > 0 && t <= 21 };
  }
  const isBJ = h => h.cards.length === 2 && handValue(h.cards).total === 21 && !h.fromSplit;
  const DECKS = [2, 4, 6, 8], PEN = [0.5, 0.65, 0.75, 0.75];

  function makeShoe(tier) { const cards = C.makeDeck(DECKS[tier], false); return { cards, size: cards.length, tier }; }
  function draw(shoe) { return shoe.cards.pop(); }
  const needShuffle = shoe => shoe.cards.length < shoe.size * (1 - PEN[shoe.tier]);

  // 한 손 정산: 받을 금액(원금 포함)을 돌려준다
  function settle(h, dealerCards) {
    const d = handValue(dealerCards), p = handValue(h.cards);
    const dBJ = dealerCards.length === 2 && d.total === 21;
    if (h.surrender) return { pay: h.bet / 2, res: '서렌더' };
    if (p.total > 21) return { pay: 0, res: '버스트' };
    if (isBJ(h) && !dBJ) return { pay: h.bet * 2.5, res: '블랙잭' };
    if (dBJ && !isBJ(h)) return { pay: 0, res: '딜러 블랙잭' };
    if (dBJ && isBJ(h)) return { pay: h.bet, res: '푸시' };
    if (d.total > 21) return { pay: h.bet * 2, res: '딜러 버스트' };
    if (p.total > d.total) return { pay: h.bet * 2, res: '승리' };
    if (p.total < d.total) return { pay: 0, res: '패배' };
    return { pay: h.bet, res: '푸시' };
  }
  function dealerPlay(shoe, cards) {
    while (handValue(cards).total < 17) cards.push(draw(shoe)); // 소프트 17에서도 멈춤
    return cards;
  }

  // ---------- 진행 ----------
  async function start(room) {
    const coins = CL.coins();
    const opts = [10, 20, 50].map(k => Math.min(coins, room.bj[0] * k)).filter((v, i, a) => v >= room.bj[0] && a.indexOf(v) === i);
    if (coins > opts[opts.length - 1]) opts.push(Math.min(coins, room.bj[1] * 4));
    const buy = await CL.ui.modal(`<h2>칩 구매</h2><p>코인으로 칩을 사서 앉아요(1코인 = 1칩). 일어나면 남은 칩은 코인으로 돌아와요.</p><p class="fine">베팅 한도 ${U.fmt(room.bj[0])}~${U.fmt(room.bj[1])}</p>`,
      opts.map((v, i) => ({ label: `${U.fmt(v)}칩`, value: v, primary: i === 0 })).concat([{ label: '취소', value: 0 }]));
    if (!buy) return CL.ui.setup(CL.ui.GAME_LIST.find(g => g.key === 'blackjack'));
    CL.addCoins(-buy);
    let chips = buy, lastBet = room.bj[0], hands = 0, leaving = false, inHand = false;

    const human = CL.makeHumanActor();
    const dStats = { poker: [30, 50, 70, 88][room.tier], observe: 50, judge: 50, grit: 70, stamina: 80 };
    const dealer = CL.Psych.makeActor({ kind: 'dealer', char: CL.dealerChar, nick: '딜러', tier: room.tier, stats: dStats, pers: { aggr: .5, bluff: .6, talk: .7 } });
    CL.Psych.reset(human);
    let liveTrue = 0;
    const T = CL.table.build({ game: 'blackjack',
      title: `블랙잭 · ${room.name}`, room, opps: [], dealer, me: human, help: 'blackjack', trueVal: () => liveTrue,
      onLeave: async () => {
        if (inHand) {
          const ok = await CL.ui.modal('<h2>지금 일어날까요?</h2><p>진행 중인 판에 건 칩은 돌려받지 못해요.</p>', [{ label: '계속하기', value: false, primary: true }, { label: '일어나기', value: true }]);
          if (!ok) return false;
        }
        leaving = true; return finish();
      },
    });
    T.focus(dealer); // 딜러 얼굴을 관찰 창에 크게
    const shoe = makeShoe(room.tier);
    const showMoney = () => T.money(`칩 <b>${U.fmt(chips)}</b>`);
    showMoney();
    CL.Psych.line(dealer, 'dealerGreet', true);

    let finished = false;
    async function finish() {
      if (finished) return true;
      finished = true;
      CL.addCoins(chips);
      const delta = chips - buy;
      CL.saveHumanStamina(human);
      if (hands > 0) {
        await CL.ui.result({ game: 'blackjack', title: delta >= 0 ? '테이블에서 일어났어요' : '테이블에서 일어났어요', won: delta > 0, delta, room,
          rows: [['플레이한 판', `${hands}판`], ['산 칩', U.fmt(buy)], ['돌려받은 칩', U.fmt(chips)]], buttons: [{ label: '로비로', value: 'lobby', primary: true }],
          xpFocus: { observe: 1.4, judge: 1.2, poker: 0.6 } });
      }
      return true;
    }

    const center = T.els.center;
    function render(dCards, hideHole, pHands, active) {
      T.fx.bj(dCards, hideHole, pHands);
      const dv = handValue(hideHole ? [dCards[0]] : dCards);
      center.innerHTML = `<div class="bj-dealer"><div class="cards">${dCards.map((c, i) => i === 1 && hideHole ? C.backSVG() : C.cardSVG(c)).join('')}</div>
        <div class="total">${dCards.length ? (hideHole ? `딜러 ${dv.total}+?` : `딜러 ${dv.total}`) : ''}</div></div>
        <div class="bj-hands">${pHands.map((h, i) => { const v = handValue(h.cards); return `<div class="bj-hand${i === active ? ' active' : ''}${h.done && v.total > 21 ? ' bust' : ''}">
          <div class="cards">${h.cards.map(c => C.cardSVG(c)).join('')}</div>
          <div class="total">${v.total}${v.soft && v.total < 21 ? ' (소프트)' : ''} · 베팅 ${U.fmt(h.bet)}${h.result ? ` · <b>${h.result}</b>` : ''}</div></div>`; }).join('')}</div>`;
    }
    render([], false, [], -1);

    while (!leaving) {
      if (chips < room.bj[0]) {
        const r = await CL.ui.modal('<h2>칩이 부족해요</h2><p>최소 베팅보다 칩이 적어요.</p>', [{ label: '일어나기', value: 'leave', primary: true }].concat(CL.coins() >= room.bj[0] * 10 ? [{ label: `칩 ${U.fmt(room.bj[0] * 10)} 더 사기`, value: 'rebuy' }] : []));
        if (r === 'rebuy') { CL.addCoins(-room.bj[0] * 10); chips += room.bj[0] * 10; showMoney(); continue; }
        await finish(); return CL.ui.lobby();
      }
      if (needShuffle(shoe)) { const s = makeShoe(room.tier); shoe.cards = s.cards; shoe.size = s.size; T.log('카드를 새로 섞었어요.'); await U.sleep(500); }
      // 베팅
      const steps = [1, 2, 5, 10, 25].map(k => room.bj[0] * k).filter(v => v <= Math.min(chips, room.bj[1]));
      const maxBet = Math.min(chips, room.bj[1]);
      if (steps[steps.length - 1] !== maxBet) steps.push(maxBet);
      T.log('베팅할 칩을 고르세요.');
      const choice = await T.ask(steps.map(v => ({ label: U.fmt(v), value: v, primary: v === lastBet })).concat([{ label: '일어나기', value: 'leave', cls: 'ghost' }]));
      if (choice === 'leave') { await finish(); return CL.ui.lobby(); }
      const bet = choice; lastBet = bet; chips -= bet; showMoney(); CL.sound.chip(); inHand = true;
      T.fx.clear(); T.fx.chips(null, bet);
      hands++;
      const progress = Math.min(1, hands / 30);
      CL.Psych.drain(human, 0.6 + 1.5 * bet / Math.max(bet, chips + bet), progress);

      // 딜
      const dCards = [draw(shoe), draw(shoe)];
      const pHands = [{ cards: [draw(shoe), draw(shoe)], bet, done: false }];
      for (let k = 0; k < 4; k++) { CL.sound.card(); await U.sleep(140); }
      render(dCards, true, pHands, 0);
      const pv0 = handValue(pHands[0].cards).total;
      liveTrue = pv0 >= 19 ? 0.8 : pv0 >= 17 ? 0.3 : pv0 >= 12 ? -0.5 : 0.2;
      CL.Psych.feel(human, liveTrue > 0.2 ? 1 : -1, 0.5);

      // 딜러가 뒷면 카드를 확인한다 → 표정에 단서가 스칠 수 있다
      T.log('딜러가 뒷면 카드를 확인해요…');
      CL.Psych.playMicro(dealer, 'glance', 0.5, 420); T.fx.pose(dealer, 'peek');
      await U.sleep(520);
      const dTot = handValue(dCards).total;
      const dVal = dTot >= 17 ? 1 : dTot >= 12 ? -1 : 0;
      if (dVal !== 0) CL.Psych.feel(dealer, dVal, 0.8, { fakeP: [0.05, 0.15, 0.3, 0.45][room.tier], leakMul: [1.7, 1.25, 0.95, 0.75][room.tier] });
      await U.sleep(700);

      // 인슈어런스
      let insurance = 0;
      if (dCards[0].r === 1 && chips >= Math.floor(bet / 2)) {
        const ins = await T.ask([{ label: `인슈어런스 ${U.fmt(Math.floor(bet / 2))}`, value: true }, { label: '안 함', value: false, primary: true }]);
        if (ins) { insurance = Math.floor(bet / 2); chips -= insurance; showMoney(); CL.sound.chip(); }
      }
      const dealerBJ = dTot === 21;
      if (dealerBJ || isBJ(pHands[0])) {
        // 바로 결판
        render(dCards, false, pHands, -1); await U.sleep(500);
        if (insurance && dealerBJ) { chips += insurance * 3; T.log('인슈어런스가 맞았어요.'); }
        const s = settle(pHands[0], dCards); pHands[0].result = s.res; chips += s.pay; showMoney();
        render(dCards, false, pHands, -1);
        if (dealerBJ) { CL.Psych.line(dealer, 'dealerWin', true); CL.Psych.setMood(dealer, 'confident', 1800); }
        else { CL.Psych.say(dealer, '블랙잭입니다. 축하드립니다.'); CL.sound.win(); }
        CL.Psych.feel(human, s.pay > bet ? 1 : -1, 0.9);
        inHand = false;
        await U.sleep(1400);
        continue;
      }

      // 플레이어 차례
      for (let i = 0; i < pHands.length; i++) {
        const h = pHands[i];
        if (h.cards.length === 1) { h.cards.push(draw(shoe)); CL.sound.card(); }
        while (!h.done) {
          render(dCards, true, pHands, i);
          const v = handValue(h.cards);
          if (v.total >= 21) { h.done = true; break; }
          if (h.splitAce) { h.done = true; break; }
          const first = h.cards.length === 2;
          const canDouble = first && chips >= h.bet;
          const canSplit = first && pHands.length < 4 && val(h.cards[0]) === val(h.cards[1]) && chips >= h.bet;
          const canSurr = first && pHands.length === 1;
          T.log(pHands.length > 1 ? `${i + 1}번째 손을 진행해요.` : '어떻게 할까요?');
          const act = await T.ask([
            { label: '히트', value: 'hit', primary: true }, { label: '스탠드', value: 'stand' },
            { label: '더블', value: 'double', disabled: !canDouble }, { label: '스플릿', value: 'split', disabled: !canSplit },
            { label: '서렌더', value: 'surr', disabled: !canSurr, cls: 'ghost' },
          ]);
          if (act === 'hit') {
            h.cards.push(draw(shoe)); CL.sound.card();
            if (handValue(h.cards).total >= 17 && U.rand() < 0.4) CL.Psych.setMood(dealer, 'surprised', 900);
            const nt = handValue(h.cards).total;
            liveTrue = nt > 21 ? -1 : nt >= 19 ? 0.8 : nt >= 17 ? 0.2 : -0.4;
            CL.Psych.drain(human, 0.3, progress);
          } else if (act === 'stand') { h.done = true; }
          else if (act === 'double') { chips -= h.bet; h.bet *= 2; showMoney(); CL.sound.chip(); h.cards.push(draw(shoe)); CL.sound.card(); h.done = true; CL.Psych.drain(human, 0.8, progress); }
          else if (act === 'split') {
            chips -= h.bet; showMoney(); CL.sound.chip();
            const aces = h.cards[0].r === 1;
            const nh = { cards: [h.cards.pop()], bet: h.bet, done: false, fromSplit: true, splitAce: aces };
            h.fromSplit = true; h.splitAce = aces;
            h.cards.push(draw(shoe)); nh.cards.push(draw(shoe));
            pHands.splice(i + 1, 0, nh);
            if (aces) { h.done = true; nh.done = true; }
          } else if (act === 'surr') { h.surrender = true; h.done = true; }
          await U.sleep(120);
        }
      }

      // 딜러 차례
      const live = pHands.some(h => !h.surrender && handValue(h.cards).total <= 21);
      render(dCards, false, pHands, -1); CL.sound.card();
      await U.sleep(600);
      if (live) {
        while (handValue(dCards).total < 17) { dCards.push(draw(shoe)); CL.sound.card(); render(dCards, false, pHands, -1); await U.sleep(550); }
      }
      // 정산
      let back = 0, staked = 0;
      pHands.forEach(h => { const s = settle(h, dCards); h.result = s.res; back += s.pay; staked += h.bet; });
      chips += back; showMoney();
      render(dCards, false, pHands, -1);
      const net = back - staked - insurance;
      const dt = handValue(dCards).total;
      if (dt > 21) CL.Psych.line(dealer, 'dealerBust', true);
      else if (net > 0) CL.Psych.line(dealer, 'dealerLose', true);
      else if (net < 0) { CL.Psych.line(dealer, 'dealerWin', true); if (U.rand() < 0.5) CL.Psych.setMood(dealer, 'confident', 1500); }
      else CL.Psych.line(dealer, 'dealerPush', true);
      if (net > 0) { CL.sound.win(); CL.Psych.setMood(human, 'excited', 1500); T.fx.chips(dealer, net, human); } else if (net < 0) { CL.sound.lose(); T.fx.chips(null, 0, dealer); }
      T.log(net > 0 ? `+${U.fmt(net)}칩` : net < 0 ? `${U.fmt(net)}칩` : '본전이에요.');
      liveTrue = 0; inHand = false;
      await U.sleep(1300);
    }
  }

  CL.games.blackjack = { start, handValue, settle, isBJ, dealerPlay };
})();
