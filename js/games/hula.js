// 훌라 화면 진행: 뽑기 → 등록·붙이기 → 버리기, 땡큐 끼어들기 창, 표정 단서, 정산
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, C = CL.cards, E = CL.hulaEngine;
  const P = () => CL.Psych;

  async function start(room, opts) {
    const n = opts.players || 4, fourSeven = !!opts.fourSeven;
    if (CL.coins() < room.entry) return CL.ui.toast('코인이 부족해요');
    const oppChars = opts.keep || CL.pickOpponents(room, n - 1);
    CL.addCoins(-room.entry);
    oppChars.forEach(c => { CL.aiRelief(c.id); CL.aiCoins(c.id, -room.entry); });
    CL.save();
    const pool = room.entry * n;

    const human = CL.makeHumanActor();
    const ais = oppChars.map(c => CL.makeAIActor(c));
    P().reset(human);
    const g = E.newGame(n, { fourSeven });
    const actors = [human].concat(ais);
    // 내 패의 실제 상태(표정 연기의 정직성 판단): 남은 손패가 적을수록 +
    const deadCount = i => { const h = g.hands[i]; return h.length - E.bestPartition(h).n; };
    const trueVal = () => U.clamp(0.8 - deadCount(0) * 0.3, -1, 1);
    let ended = false;
    const T = CL.table.build({
      title: `훌라 · ${room.name}${fourSeven ? ' · 포세븐' : ''}`, room, opps: ais, me: human, help: 'hula', trueVal, game: 'hula',
      onLeave: async () => {
        if (ended) return true;
        const ok = await CL.ui.modal('<h2>판을 나갈까요?</h2><p>입장료는 돌려받지 못해요.</p>', [{ label: '계속하기', value: false, primary: true }, { label: '나가기', value: true }]);
        if (ok) { ended = true; CL.saveHumanStamina(human); CL.record('hula', false, -room.entry); ais.forEach((a, k) => CL.aiCoins(oppChars[k].id, pool / (n - 1))); CL.save(); }
        return ok;
      },
    });
    T.money(`풀 <b>${U.fmt(pool)}</b>`);
    T.focus(ais[0]);
    const FX = T.fx;

    let sel = new Set();
    const sortHand = h => h.slice().sort((a, b) => (C.SUITS.indexOf(a.s) - C.SUITS.indexOf(b.s)) || (a.r - b.r));
    function render(mode) {
      ais.forEach((a, k) => T.setInfo(a, `${g.hands[k + 1].length}장${g.reg[k + 1] ? ' · 등록' : ''}`));
      T.setInfo(human, `${g.hands[0].length}장`);
      const top = g.discard[g.discard.length - 1];
      const melds = g.melds.map(m => `<div class="hl-meld" data-m="${m.id}"><i>${U.esc(actors[m.owner].nick)}</i>${m.cards.map(c => C.cardSVG(c, { cls: 'mini' })).join('')}</div>`).join('');
      T.els.center.innerHTML = `<div class="hl-center">
        <div class="hl-top"><div class="oc-deck">${C.backSVG()}<span>${g.deck.length}</span></div>
        <div class="oc-pile">${top ? C.cardSVG(top, { cls: 'big' }) : '<div class="hl-empty">버린 카드</div>'}</div>
        <div class="hl-pts">내 점수<b>${E.handPts(g, 0)}</b>${g.reg[0] ? '' : '<small>등록 전 ×2</small>'}</div></div>
        <div class="hl-melds">${melds || '<span class="fine">아직 등록된 조합이 없어요</span>'}</div></div>`;
      const sorted = sortHand(g.hands[0]);
      const part = E.bestPartition(g.hands[0]);
      const inM = new Set(); part.melds.forEach(m => m.forEach(c => inM.add(c.id)));
      const W = Math.max(240, T.els.hand.clientWidth - 12), cnt = sorted.length;
      const cw = parseFloat(getComputedStyle(T.els.hand).getPropertyValue('--cw')) || 56, k = cw / 56; // 노트북은 카드가 더 크다
      const per = cnt > 1 ? Math.max(18 * k, Math.min(44 * k, (W - cw) / (cnt - 1))) : 44 * k;
      const act = mode === 'act';
      T.els.hand.innerHTML = sorted.map(c => `<button class="hcard${act ? ' ok' : ''}${sel.has(c.id) ? ' sel' : ''}${inM.has(c.id) ? ' mk' : ''}" style="margin-left:${Math.round(per - cw)}px" data-id="${c.id}" ${act ? '' : 'disabled'}>${C.cardSVG(c)}</button>`).join('');
      T.setTurn(actors[g.turn]);
    }

    // ---------- 내 차례 ----------
    function humanAct() {
      sel = new Set();
      return new Promise(resolve => {
        const selected = () => g.hands[0].filter(c => sel.has(c.id));
        const attachTarget = () => { const s = selected(); return s.length === 1 && g.reg[0] ? g.melds.findIndex(m => E.canAttach(m, s[0])) : -1; };
        function buttons() {
          const s = selected();
          const canMeld = s.length && E.isNewMeld(s);
          const at = attachTarget();
          const part = E.bestPartition(g.hands[0]);
          const bs = [
            { k: 'hint', label: '추천', dis: !part.melds.length },
            { k: 'meld', label: '등록', dis: !canMeld, primary: canMeld },
            { k: 'attach', label: '붙이기', dis: at < 0, primary: at >= 0 },
            { k: 'discard', label: '버리기', dis: s.length !== 1, primary: s.length === 1 && !canMeld && at < 0 },
          ];
          T.els.actions.innerHTML = bs.map(b => `<button class="btn${b.primary ? ' primary' : ''}" data-k="${b.k}"${b.dis ? ' disabled' : ''}>${b.label}</button>`).join('');
        }
        const refresh = () => { render('act'); buttons(); };
        T.els.hand.onclick = e => {
          const b = e.target.closest('.hcard'); if (!b || b.disabled) return;
          const id = +b.dataset.id; CL.sound.click();
          if (sel.has(id)) sel.delete(id); else sel.add(id);
          refresh();
        };
        T.els.actions.onclick = async e => {
          const b = e.target.closest('button'); if (!b || b.disabled) return;
          CL.sound.click();
          const k = b.dataset.k, s = selected();
          if (k === 'hint') {
            // 추천: 등록할 수 있는 조합을 골라 준다(이미 고른 게 그 조합이면 다음 조합)
            const part = E.bestPartition(g.hands[0]);
            const cur = [...sel].sort().join();
            let idx = part.melds.findIndex(m => m.map(c => c.id).sort().join() === cur);
            const m = part.melds[(idx + 1) % part.melds.length];
            sel = new Set(m.map(c => c.id)); refresh(); return;
          }
          if (k === 'meld') {
            E.meld(g, 0, s.map(c => c.id)); sel = new Set();
            CL.sound.card(); FX.meld(human, s);
            T.log(`등록: ${s.map(C.label).join(' ')}`);
            P().react(ais, 'good');
          } else if (k === 'attach') {
            const mi = attachTarget();
            E.attach(g, 0, s[0].id, mi); sel = new Set();
            CL.sound.card(); FX.meld(human, s);
            T.log(`붙이기: ${C.label(s[0])}`);
          } else if (k === 'discard') {
            T.els.hand.onclick = null; T.els.actions.onclick = null; T.clearActions();
            E.discard(g, 0, s[0].id);
            CL.sound.card(); FX.discard(human, s[0]);
            T.log(`버림: ${C.label(s[0])}`);
            return resolve();
          }
          if (g.finished >= 0) { T.els.hand.onclick = null; T.els.actions.onclick = null; T.clearActions(); return resolve(); }
          refresh();
        };
        refresh();
      });
    }

    // ---------- AI 차례 ----------
    const aiCtx = (i) => {
      const a = actors[i];
      // 남들이 거의 다 됐다고 읽히면(표정) 점수를 서둘러 줄인다
      return { tier: a.tier, pers: a.pers, interest: (j, c) => E.interest(g, a.tier, j, c, P().eff(a, 'judge')) };
    };
    async function aiAct(i) {
      const a = actors[i];
      const plan = E.aiPlan(g, i, aiCtx(i));
      for (const x of plan) {
        if (ended) return;
        await U.sleep(380 + U.rand() * 260);
        if (x.t === 'meld') {
          const cards = g.hands[i].filter(c => x.ids.includes(c.id));
          E.meld(g, i, x.ids); CL.sound.card(); FX.meld(a, cards);
          T.log(`${a.nick} 등록: ${cards.map(C.label).join(' ')}`);
          if (U.rand() < 0.5) P().line(a, 'attack');
          P().react(actors.filter(o => o !== a), 'good');
        } else if (x.t === 'attach') {
          const c = g.hands[i].find(y => y.id === x.id);
          E.attach(g, i, x.id, x.m); CL.sound.card(); FX.meld(a, [c]);
          T.log(`${a.nick} 붙이기: ${C.label(c)}`);
        } else {
          const c = g.hands[i].find(y => y.id === x.id);
          E.discard(g, i, x.id); CL.sound.card(); FX.discard(a, c);
          T.log(`${a.nick} 버림: ${C.label(c)}`);
        }
        render();
        if (g.finished >= 0) return;
      }
    }

    // ---------- 땡큐 창: 방금 버린 카드에 다른 사람들이 반응한다 ----------
    function discardTells() {
      const c = g.lastDisc.card;
      actors.forEach((a, j) => {
        if (j === g.lastDisc.by) return;
        const w = E.wants(g, j, c);
        if (!w) return;
        const r = P().feel(a, w === 2 ? 1 : 'glance', w === 2 ? 0.75 : 0.4);
        if (r) E.noteTell(g, j, c, r.honest ? w / 2 : -0.5, r.honest);
      });
    }
    function thankPhase() {
      return new Promise(resolve => {
        const by = g.lastDisc.by, c = g.lastDisc.card;
        const spd = CL.state.settings.speed || 1;
        let done = false; const timers = [];
        const fin = v => { if (done) return; done = true; timers.forEach(clearTimeout); T.clearActions(); resolve(v); };
        const mine = by !== 0 && E.thankOptions(g, 0).length;
        // AI: 차례가 가까운 사람부터, 등급이 높을수록 빨리 외친다
        let wantAI = null;
        for (let k = 1; k < n; k++) {
          const j = (by + k) % n; if (j === 0) continue;
          const ids = E.aiThank(g, j, aiCtx(j));
          if (ids) { wantAI = { j, ids }; break; }
        }
        if (wantAI) {
          const a = actors[wantAI.j];
          const delay = (mine ? [1700, 1300, 950, 750][a.tier] : 350) * (0.85 + 0.3 * U.rand()) / Math.max(0.6, P().stamFactor(a));
          timers.push(setTimeout(() => fin(wantAI), delay * spd));
        }
        if (mine) {
          T.ask([{ label: `땡큐! ${C.label(c)}`, value: 'thank', primary: true, cls: 'pulse' }, { label: '넘기기', value: 'pass' }]).then(v => {
            if (v === 'thank') { const best = E.bestPartition(g.hands[0].concat([c]), c); fin({ j: 0, ids: best.first.filter(x => x !== c).map(x => x.id) }); }
            else if (!wantAI) fin(null);
          });
          timers.push(setTimeout(() => fin(null), 2600 * spd));
        } else if (!wantAI) fin(null);
      });
    }

    render();
    T.log(`${actors[g.turn].nick}부터 시작해요. 7장씩 받았어요.`);
    await FX.deal(actors, 7);
    await U.sleep(500);

    while (g.finished < 0 && !ended) {
      const i = g.turn, a = actors[i];
      P().drain(a, 0.4, Math.min(1, g.turns / 40));
      if (g.phase === 'draw') {
        const c = E.draw(g, i);
        if (g.finished >= 0) break;
        CL.sound.card(); FX.draw(a);
        // 뽑은 카드가 쓸모 있으면 표정에 스친다
        if (i) { const d = deadCount(i); if (U.rand() < 0.5) P().feel(a, d <= 2 ? 1 : -1, 0.35); }
        if (i === 0) T.log(`${C.label(c)}을(를) 뽑았어요. 등록·붙이기를 하고 1장 버리세요.`);
        else { render(); T.log(`${a.nick}의 차례…`); }
      }
      if (i === 0) await humanAct();
      else {
        const pondering = U.rand() < 0.3;
        if (pondering) P().think(a, true);
        await U.sleep(450 + U.rand() * 500 + (pondering ? 500 : 0));
        P().think(a, false);
        if (ended) break;
        await aiAct(i);
      }
      if (ended || g.finished >= 0) break;
      render();
      discardTells();
      const th = await thankPhase();
      if (ended) break;
      if (th) {
        const ta = actors[th.j], card = g.lastDisc.card;
        const by = actors[g.lastDisc.by];
        E.thank(g, th.j, th.ids);
        CL.sound.alert(); FX.thank(ta, card);
        P().say(ta, '땡큐!', 1400);
        T.log(`${ta.nick}: 땡큐! ${C.label(card)}을(를) 가져가 등록했어요.`);
        if (g.lastDisc === null && by !== ta && by.kind === 'ai') P().setMood(by, 'annoyed', 1400);
        render();
        await U.sleep(500);
      }
    }
    if (ended) return;
    ended = true;
    T.clearActions(); T.els.hand.onclick = null; T.els.actions.onclick = null;
    render();

    // ---------- 정산 ----------
    const order = E.rankOrder(g);
    const res = E.settle(g, pool);
    const winner = actors[g.finished];
    const how = { out: '손패를 다 털었어요', hula: '훌라!', fourSeven: '포세븐!', exhaust: '더미가 바닥났어요' }[g.endReason];
    let myDelta = -room.entry;
    const rows = order.map((k, r) => {
      let prize = res.shares[k];
      let extra = 0;
      if (r === 0) extra = Math.round(prize * room.bonus) + (k === g.finished ? res.bonus : 0);
      if (k === 0) { CL.addCoins(prize + extra); myDelta += prize + extra; }
      else CL.aiCoins(oppChars[k - 1].id, prize + extra);
      return [`${r + 1}위 ${U.esc(actors[k].nick)} (${E.handPts(g, k)}점${g.reg[k] ? '' : ', 등록 못 함 ×2'})`, prize + extra ? `+${U.fmt(prize + extra)}` : '0'];
    });
    if (g.endReason === 'hula') rows.push(['훌라 보너스', `+${U.fmt(res.bonus)}`]);
    const first = order[0];
    if (first !== 0) { P().setMood(actors[first], 'excited', 3000); P().line(actors[first], 'win', true); FX.pose(actors[first], 'cheer'); CL.state.ai[oppChars[first - 1].id - 1].wins++; }
    else P().setMood(human, 'excited', 3000);
    ais.forEach((a, k) => { if (k + 1 !== first && res.shares[k + 1] === 0) { P().setMood(a, 'sad', 2600); if (U.rand() < 0.4) FX.pose(a, 'slump'); } });
    oppChars.forEach(c => CL.state.ai[c.id - 1].played++);
    P().learn(human);
    CL.saveHumanStamina(human);
    CL.save();
    T.log(`${how} ${winner ? winner.nick : ''}`);
    await U.sleep(1100);
    const r = await CL.ui.result({ game: 'hula', title: first === 0 ? (g.endReason === 'hula' ? '훌라! 승리했어요' : '1등! 승리했어요') : `${actors[first].nick} 승리 · ${how}`, won: first === 0, delta: myDelta, room, rows,
      xpFocus: { poker: 1.1, observe: 1.2, judge: 1.1, grit: 1, stamina: 1 } });
    if (r === 'again') {
      if (CL.coins() < room.entry) { CL.ui.toast('코인이 부족해요'); return CL.ui.lobby(); }
      const keep = oppChars.every(c => CL.state.ai[c.id - 1].coins >= room.entry) ? oppChars : null;
      return start(room, Object.assign({}, opts, { keep }));
    }
    CL.ui.lobby();
  }

  CL.games.hula = { start };
})();
