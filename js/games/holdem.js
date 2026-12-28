// 텍사스 홀덤 테이블: 노리밋 캐시 게임, 나 + AI 1~5명
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, C = CL.cards, H = CL.holdemEngine, Ps = CL.Psych;
  const STREET = ['프리플랍', '플랍', '턴', '리버'];
  const card = n => H.toCard(n);

  // ---------- 한 테이블 진행기: 캐시 게임과 대회가 같이 쓴다 ----------
  // env: {T, seats:[{actor, chips, human, c}], human, models, blinds()→{sb,bb,ante}, isGone(), onLive(v), hands(), money()(선택),
  //       decide(st,i,ctx)(선택: 대회 판단), quick()(선택: 폴드한 뒤 빠르게), tv(kind, data)(선택: 대회 중계 그래픽), tag(i)(선택: 이름표 덧붙임)}
  function makeRunner(env) {
    const { T, seats, human, models } = env;
    let st = null, R = env.blinds();
    const gone = () => env.isGone();
    const setLive = v => { env.onLive && env.onLive(v); };
    const quick = () => !!(env.quick && env.quick());
    const wait = ms => U.sleep(quick() ? ms * 0.12 : ms);
    // 런아웃 대기는 진행 속도 설정과 상관없이 실제 시간(약 3초, 건너뛰기 없음)
    const realWait = ms => new Promise(r => setTimeout(r, ms));
    const tv = (k, d) => env.tv && env.tv(k, d);
    let equityRows = null; // 런아웃 중 TV 승률 표

    // ---------- 화면 ----------
    function seatInfo(i) {
      const s = seats[i], p = st && st.P[i];
      const chips = p ? p.chips : s.chips;
      const tags = [];
      if (st && i === st.button) tags.push('<span class="hd-btn">D</span>');
      if (p && !p.out && p.bet) tags.push(`<span class="hd-bet">${U.fmt(p.bet)}</span>`);
      if (p && p.last) tags.push(`<b>${p.last}</b>`);
      const extra = env.tag ? env.tag(i) : '';
      return `${tags.join(' ')}${tags.length ? '<br>' : ''}${U.fmt(chips)}${extra}`;
    }
    function eqHTML() {
      if (!equityRows) return '';
      return `<div class="hd-tv" aria-live="polite">${equityRows.map(r => `<div class="tv-row${r.lead ? ' lead' : ''}"><span class="nm">${U.esc(r.nick)}</span>
        <span class="cs">${r.cards.map(c => C.cardSVG(card(c))).join('')}</span><span class="eqbar"><i style="width:${Math.round(r.eq * 100)}%"></i></span><b class="pc">${Math.round(r.eq * 100)}%</b></div>`).join('')}</div>`;
    }
    function render(show, board) {
      seats.forEach((s, i) => { T.setInfo(s.actor, seatInfo(i)); T.setOut(s.actor, st && (st.P[i].folded || st.P[i].out)); });
      T.setTurn(st && !st.done && st.toAct >= 0 ? seats[st.toAct].actor : null);
      const b = board || (st ? st.board : []);
      const slots = [0, 1, 2, 3, 4].map(k => (b[k] != null ? C.cardSVG(card(b[k])) : '<span class="hd-slot"></span>')).join('');
      const pot = st ? H.potSize(st) : 0;
      const streetName = board ? STREET[Math.max(0, b.length - 2)] || '프리플랍' : st ? STREET[st.street] : '';
      T.els.center.innerHTML = `<div class="hd-center"><div class="hd-street">${streetName}</div><div class="hd-board">${slots}</div>
        <div class="hd-pot">팟 <b>${U.fmt(pot)}</b></div>${eqHTML()}${show || ''}</div>`;
      const me = st && st.P[0];
      T.els.hand.innerHTML = me && me.hole.length ? `<div class="hd-hole">${me.hole.map(c => C.cardSVG(card(c), { cls: 'big' })).join('')}
        ${b.length >= 3 && !me.folded ? `<span class="hd-name">${H.handName(H.evaluate(me.hole.concat(b)))}</span>` : ''}</div>` : '';
      if (env.money) env.money();
    }

    // AI가 다른 자리의 표정을 읽는다
    const readers = i => j => { const t = seats[j] && seats[j].actor; return t ? Ps.readTells(seats[i].actor, t).score : 0; };
    function leak(i, s, intensity) {
      const a = seats[i].actor;
      const v = s > 0.68 ? 1 : s < 0.32 ? -1 : 0;
      if (v) Ps.feel(a, v, intensity * (env.pressure ? env.pressure() : 1));
    }
    // 크게 진 AI는 잠시 흔들린다(틸트). 등급이 높을수록 덜 흔들리고 빨리 식는다. 공개된 결과만 쓴다
    function updateTilt() {
      st.P.forEach((p, i) => {
        if (i === 0 || p.out) return;
        const a = seats[i].actor, sc = st.scores ? st.scores[i] : -1;
        a.tilt = H.tiltNext(a.tilt, { tier: a.tier, grit: a.stats && a.stats.grit, lostBB: (p.start - p.chips) / R.bb, badBeat: sc >= 0 && H.catOf(sc) >= 2 });
      });
    }

    // ---------- 올인 런아웃: 손패를 모두 공개하고 플랍 → 턴 → 리버를 3초 간격으로, 단계마다 승률 ----------
    let shown = 0; // 화면에 깔린 보드 장수
    const revealed = new Set();
    async function runout() {
      const live = H.active(st);
      T.log('올인! 모두의 패를 공개해요.');
      T.fx.tension && T.fx.tension('allin');
      live.forEach(i => { if (i > 0) { T.fx.reveal(seats[i].actor, st.P[i].hole.map(card)); revealed.add(i); } });
      CL.sound.card();
      const steps = [3, 4, 5].filter(k => k > shown);
      const showEq = bd => {
        const holes = st.P.map((p, i) => (live.includes(i) ? p.hole : null));
        const eq = H.runoutEquity(holes, bd, 1200);
        const top = Math.max(...live.map(i => eq[i]));
        equityRows = live.map(i => ({ nick: seats[i].actor.nick, cards: st.P[i].hole, eq: eq[i], lead: eq[i] === top && top < 1 }));
        render('', bd);
        tv('equity', { rows: equityRows, board: bd });
      };
      showEq(st.board.slice(0, shown));
      for (const k of steps) {
        await realWait(k === 5 ? 3500 : 3000);
        if (gone()) return;
        const bd = st.board.slice(0, k);
        T.fx.board(bd.map(card));
        for (let c = shown; c < k; c++) { CL.sound.card(); await realWait(140); }
        shown = k;
        T.fx.tension && T.fx.tension(k === 5 ? 'showdown' : 'allin');
        T.log(`${STREET[k - 2]}이 깔렸어요.`);
        showEq(bd);
      }
      await realWait(1400);
      equityRows = null;
    }

    // ---------- 한 판 ----------
    async function playHand(button) {
      R = env.blinds();
      const progress = Math.min(1, (env.hands ? env.hands() : 1) / 40);
      st = H.newHand(seats.map(s => ({ chips: s.chips })), button, R.sb, R.bb, R.ante || 0);
      shown = 0; revealed.clear(); equityRows = null;
      st.P.forEach((p, i) => { if (!p.out) models.get(i).hands++; });
      T.log(`${env.hands ? env.hands() + '번째 판. ' : ''}${seats[st.sbI].actor.nick} 스몰, ${seats[st.bbI].actor.nick} 빅 블라인드${R.ante ? ` (앤티 ${U.fmt(R.ante)})` : ''}.`);
      T.fx.clear();
      T.fx.button && T.fx.button(seats[st.button].actor);
      T.fx.chips(seats[st.sbI].actor, st.P[st.sbI].total); T.fx.chips(seats[st.bbI].actor, st.P[st.bbI].total + (st.dead || 0));
      CL.sound.chip();
      await T.fx.deal(seats.filter((s, i) => !st.P[i].out).map(s => s.actor), 2);
      render();
      // 패를 본 순간: 표정에 단서가 스칠 수 있다
      st.P.forEach((p, i) => { if (!p.out && i > 0) leak(i, 1 - H.pct(p.hole), 0.55); });
      const s0 = 1 - H.pct(st.P[0].hole);
      setLive((s0 - 0.5) * 2); leak(0, s0, 0.5);
      let street = 0;
      while (!st.done) {
        if (gone()) return null;
        const i = st.toAct;
        render();
        let a;
        if (i === 0) a = await humanTurn();
        else {
          const ai = seats[i].actor;
          const ctx = { tier: ai.tier, pers: ai.pers, models, read: readers(i), judge: Ps.eff(ai, 'judge') / 100, style: H.styleOf(ai.char), tilt: ai.tilt || 0 };
          a = env.decide ? env.decide(st, i, ctx) : H.decide(st, i, ctx);
          // 생각 시간: 어려운 상황일수록 길지만, 패의 세기는 드러나지 않게 정한다(H.thinkTime)
          const ms = H.thinkTime(st, i, a, ai.tier);
          if (!quick()) Ps.think(ai, ms > 1100);
          await wait(ms);
          Ps.think(ai, false);
          if (gone()) return null;
        }
        const before = st.P[i].total, wasCur = st.cur;
        H.observe(st, models, i, a);
        H.act(st, i, a);
        const p = st.P[i], put = p.total - before, actor = seats[i].actor;
        T.log(`${actor.nick} ${p.last}${put ? ` ${U.fmt(put)}` : ''}`);
        if (put) { CL.sound.chip(); T.fx.chips(actor, put); }
        if (a.type === 'fold') T.fx.fold(actor);
        if (a.type === 'check' && i > 0) T.fx.check(actor);
        if (put && p.chips === 0) { T.fx.allin(actor); tv('allin', { i, nick: actor.nick }); }
        if (put && p.chips === 0 && i > 0) Ps.setMood(actor, 'confident', 1800);
        if (i > 0) {
          if (a.type === 'raise' && st.cur > wasCur) {
            if (put > H.potSize(st) * 0.45 && U.rand() < 0.5) Ps.line(actor, 'bluff');
            const sNow = H.strength(st, i, 60);
            if (p.chips > 0) Ps.cover(actor, sNow >= 0.5); // 겉 표정 연기(보이기만, AI 읽기와 무관)
            leak(i, sNow, 0.65);
            if (st.P[0] && !st.P[0].folded && U.rand() < 0.12) Ps.line(actor, 'tease');
          }
          Ps.drain(actor, 0.25, progress);
        } else Ps.drain(human, a.type === 'raise' ? 0.6 : 0.3, progress);
        if (!st.done && st.street !== street) {
          street = st.street;
          T.fx.board(st.board.map(card)); shown = st.board.length;
          for (let k = 0; k < (street === 1 ? 3 : 1); k++) { CL.sound.card(); await wait(150); }
          render();
          T.log(`${STREET[street]}이 깔렸어요.`);
          st.P.forEach((q, k) => { if (k > 0 && !q.folded && !q.out) leak(k, H.strength(st, k, 60), 0.5); });
          if (!st.P[0].folded) { const s = H.strength(st, 0, 80); setLive((s - 0.5) * 2); leak(0, s, 0.45); }
          await wait(350);
        }
        await wait(120);
      }
      // 더 베팅할 사람이 없어 보드가 한꺼번에 깔린 경우(올인): 천천히 긴장감 있게
      if (!st.result.fold && shown < 5) await runout();
      if (gone()) return null;
      await showdown();
      updateTilt();
      seats.forEach((s, i) => { s.chips = st.P[i].chips; });
      return st;
    }

    function humanTurn() {
      const L = H.legal(st, 0), pot = L.pot;
      T.log(L.check ? '체크하거나 베팅할 수 있어요.' : `${U.fmt(L.toCall)}을 콜해야 해요.`);
      const btns = [{ label: '폴드', value: { type: 'fold' }, cls: 'ghost' },
        L.check ? { label: '체크', value: { type: 'check' }, primary: true } : { label: `콜 ${U.fmt(L.toCall)}${L.toCall >= st.P[0].chips ? ' (올인)' : ''}`, value: { type: 'call' }, primary: true }];
      if (L.canRaise) {
        const word = st.cur === 0 ? '벳' : '레이즈';
        // 금액은 직접 적는다(최소 레이즈 ~ 올인). 처음 값은 팟의 절반쯤
        if (L.minTo < L.maxTo) {
          const half = st.cur + Math.round((pot + L.toCall) * 0.5 / R.sb) * R.sb;
          btns.push({ amount: { min: L.minTo, max: L.maxTo, step: R.sb, word, value: Math.min(L.maxTo, Math.max(L.minTo, half)) }, value: { type: 'raise' } });
        }
        btns.push({ label: `올인 ${U.fmt(L.maxTo)}`, value: { type: 'raise', to: L.maxTo }, cls: 'danger' });
      }
      return T.ask(btns);
    }

    async function showdown() {
      render();
      const res = st.result, won = res.won;
      let show = '';
      if (res.fold) {
        const w = +Object.keys(won)[0];
        T.log(`${seats[w].actor.nick}이(가) ${U.fmt(won[w])}을 가져가요.`);
      } else {
        // 마지막에 베팅한 사람부터 공개, 진 사람은 패를 버릴 수 있다
        const live = H.active(st);
        const first = live.includes(st.lastAggr) ? st.lastAggr : live[0];
        const order = live.slice(live.indexOf(first)).concat(live.slice(0, live.indexOf(first)));
        let bestSoFar = -1;
        const rows = [];
        for (const i of order) {
          const sc = st.scores[i], winner = won[i] > 0;
          let reveal = winner || sc >= bestSoFar || st.P.filter(p => p.allin).length > 0;
          if (!reveal && i > 0) reveal = U.rand() < 0.35;
          if (!reveal && i === 0) reveal = await T.ask([{ label: '패 보여 주기', value: true }, { label: '버리기', value: false, primary: true }]);
          if (gone()) return 0;
          bestSoFar = Math.max(bestSoFar, sc);
          if (st.board.length) T.fx.board(st.board.map(card));
          if (reveal && i > 0 && !revealed.has(i)) T.fx.reveal(seats[i].actor, st.P[i].hole.map(card));
          if (reveal && i === 0) Ps.learn(human);
          rows.push(`<div class="hd-row${winner ? ' win' : ''}"><span class="nm">${U.esc(seats[i].actor.nick)}</span>
            <span class="cs">${reveal ? st.P[i].hole.map(c => C.cardSVG(card(c))).join('') : C.backSVG() + C.backSVG()}</span>
            <span class="hn">${reveal ? H.handName(sc) : '버림'}${winner ? ` <b>+${U.fmt(won[i])}</b>` : ''}</span></div>`);
          render(`<div class="hd-show">${rows.join('')}</div>`);
          CL.sound.card(); await wait(450);
        }
        show = `<div class="hd-show">${rows.join('')}</div>`;
        const ws = Object.keys(won).map(Number);
        T.log(ws.map(w => `${seats[w].actor.nick} +${U.fmt(won[w])}`).join(', ') + (res.pots.length > 1 ? ` (팟 ${res.pots.length}개)` : ''));
      }
      seats.forEach((s, i) => { s.chips = st.P[i].chips; });
      render(show);
      // 반응
      const bigPot = H.potSize(st) > R.bb * 30;
      { const ws = Object.keys(won).map(Number); if (ws.length) T.fx.chips(null, 0, seats[ws[0]].actor); }
      st.P.forEach((p, i) => { if (i > 0 && !won[i] && !p.out && p.total > Math.max(R.bb * 25, (p.chips + p.total) * 0.45)) T.fx.pose(seats[i].actor, 'slam'); });
      Object.keys(won).forEach(w => { if (+w > 0 && bigPot) T.fx.pose(seats[+w].actor, 'cheer'); });
      Object.keys(won).forEach(w => { w = +w; const a = seats[w].actor; Ps.setMood(a, bigPot ? 'excited' : 'confident', 1600); if (w > 0) Ps.line(a, 'win'); });
      st.P.forEach((p, i) => { if (!won[i] && !p.out && p.total > R.bb * 10) { Ps.setMood(seats[i].actor, U.rand() < 0.5 ? 'annoyed' : 'sad', 1500); if (i > 0 && U.rand() < 0.4) Ps.line(seats[i].actor, 'lose'); } });
      const myNet = (won[0] || 0) - st.P[0].total;
      if (won[0]) CL.sound.win(); else if (st.P[0].total > R.bb * 4) CL.sound.lose();
      setLive(0);
      return myNet;
    }

    return { playHand, render, get st() { return st; } };
  }

  // 사람의 습관(공개된 행동 횟수)은 판이 바뀌어도 이어서 기억한다. Pro·Master만 이 기록에 맞춰 대응한다
  function humanHabit() {
    const p = CL.state && CL.state.player;
    if (!p) return H.newModel();
    p.holdemHabit = H.fade(Object.assign(H.newModel(), p.holdemHabit), 150);
    return p.holdemHabit;
  }

  async function start(room, opts) {
    const R = room.holdem, n = Math.max(2, Math.min(6, (opts && opts.players) || 6));
    const coins = CL.coins();
    if (coins < R.min) return CL.ui.toast(`코인이 부족해요 (${U.fmt(R.min)} 필요)`);
    const opts2 = [R.min, R.bb * 50, R.max].filter((v, i, a) => v <= coins && a.indexOf(v) === i);
    if (coins < R.max && coins > opts2[opts2.length - 1]) opts2.push(coins);
    const buy = await CL.ui.modal(`<h2>칩 구매</h2><p>블라인드 ${U.fmt(R.sb)}/${U.fmt(R.bb)}. 코인으로 칩을 사서 앉아요(1코인 = 1칩). 일어나면 남은 칩은 코인으로 돌아와요.</p><p class="fine">바이인 ${U.fmt(R.min)}~${U.fmt(R.max)}</p>`,
      opts2.map(v => ({ label: `${U.fmt(v)}칩`, value: v, primary: v === R.bb * 50 || (opts2.length === 1) })).concat([{ label: '취소', value: 0 }]));
    if (!buy) return CL.ui.setup(CL.ui.GAME_LIST.find(g => g.key === 'holdem'));
    CL.addCoins(-buy); CL.save();
    let bought = buy;

    // 자리: 0번이 나, 나머지 AI (시계 방향)
    const human = CL.makeHumanActor();
    Ps.reset(human);
    const seats = [{ actor: human, chips: buy, human: true }];
    const aiBuy = c => {
      CL.aiRelief(c.id);
      const have = CL.state.ai[c.id - 1].coins;
      const amt = Math.max(R.min, Math.min(R.max, Math.round(have * 0.4 / R.bb) * R.bb));
      CL.aiCoins(c.id, -Math.min(have, amt));
      return amt;
    };
    CL.pickOpponents(room, n - 1).forEach(c => seats.push({ actor: CL.makeAIActor(c), chips: aiBuy(c), c }));
    const opps = seats.slice(1).map(s => s.actor);
    const models = new Map(seats.map((s, i) => [i, i === 0 ? humanHabit() : H.newModel()]));

    let liveTrue = 0, gone = false, R2 = null, hands = 0, button = U.randInt(0, n - 1);
    const T = CL.table.build({ game: 'holdem',
      title: `텍사스 홀덤 · ${room.name} · ${U.fmt(R.sb)}/${U.fmt(R.bb)}`, room, opps, me: human, help: 'holdem', trueVal: () => liveTrue,
      onLeave: async () => {
        const st = R2 && R2.st;
        if (st && !st.done && !st.P[0].folded && !st.P[0].out) {
          const ok = await CL.ui.modal('<h2>지금 일어날까요?</h2><p>이번 판에 건 칩은 돌려받지 못해요.</p>', [{ label: '계속하기', value: false, primary: true }, { label: '일어나기', value: true }]);
          if (!ok) return false;
        }
        if (st && !st.done) seats[0].chips = st.P[0].chips;
        await finish(); return true;
      },
    });
    document.querySelector('.table-screen').classList.add('hd', 'n' + n);
    T.focus(opps[0]);
    const showMoney = () => T.money(`칩 <b>${U.fmt(seats[0].chips)}</b>`);

    let finished = false;
    async function finish() {
      if (finished) return; finished = true; gone = true;
      const st = R2 && R2.st;
      if (st && !st.done) seats.forEach((s, i) => { if (!s.human) s.chips = st.P[i].chips + (st.P[i].folded ? 0 : st.P[i].total); });
      CL.addCoins(seats[0].chips);
      seats.forEach(s => { if (!s.human) CL.aiCoins(s.c.id, s.chips); });
      CL.saveHumanStamina(human);
      const delta = seats[0].chips - bought;
      if (hands > 0) {
        await CL.ui.result({ game: 'holdem', title: '테이블에서 일어났어요', won: delta > 0, delta, room,
          rows: [['플레이한 판', `${hands}판`], ['산 칩', U.fmt(bought)], ['돌려받은 칩', U.fmt(seats[0].chips)]],
          buttons: [{ label: '로비로', value: 'lobby', primary: true }], xpFocus: { poker: 1.3, observe: 1.2, judge: 1.3 } });
      }
      CL.save();
    }

    R2 = makeRunner({ T, seats, human, models, blinds: () => ({ sb: R.sb, bb: R.bb, ante: 0 }), isGone: () => gone,
      onLive: v => { liveTrue = v; }, hands: () => hands, money: () => showMoney() });
    const render = R2.render;
    async function playHand() { hands++; const done = await R2.playHand(button); if (done) button = done.nextLive(button); }

    // 칩이 떨어진 AI는 떠나고 새 AI가 앉는다
    function replaceBusted() {
      seats.forEach((s, i) => {
        if (s.human || s.chips > 0) return;
        const ex = seats.filter(x => !x.human).map(x => x.c.id);
        const c = CL.pickOpponents(room, 1, ex)[0];
        const a = CL.makeAIActor(c);
        const old = s.actor;
        T.replaceSeat(old, a);
        opps[opps.indexOf(old)] = a;
        T.log(`${old.nick}이(가) 칩을 다 잃고 떠났어요. ${a.nick}이(가) 앉았어요.`);
        Object.assign(s, { actor: a, c, chips: aiBuy(c) });
        models.set(i, H.newModel());
        T.focus(a);
      });
    }

    // ---------- 진행 ----------
    render();
    T.log('곧 첫 판을 시작해요.');
    await U.sleep(700);
    while (!gone) {
      replaceBusted();
      if (seats[0].chips <= 0) {
        const can = CL.coins() >= R.min;
        const r = await CL.ui.modal('<h2>칩을 다 잃었어요</h2><p>칩을 다시 사거나 일어날 수 있어요.</p>',
          [{ label: '일어나기', value: 'leave', primary: !can }].concat(can ? [{ label: `칩 ${U.fmt(R.min)} 사기`, value: 'rebuy', primary: true }] : []));
        if (r === 'rebuy') { CL.addCoins(-R.min); seats[0].chips = R.min; bought += R.min; CL.save(); }
        else { await finish(); return CL.ui.lobby(); }
      }
      await playHand();
      if (gone) return;
      const next = await T.ask([{ label: '다음 판', value: 'next', primary: true }, { label: '일어나기', value: 'leave', cls: 'ghost' }]);
      if (gone) return;
      if (next === 'leave') { await finish(); return CL.ui.lobby(); }
    }
  }

  CL.games.holdem = { start, makeRunner, humanHabit };
})();
