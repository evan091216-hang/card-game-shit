// 게임 테이블 공용 화면: 상대 좌석, 관찰 창, 가운데 판, 내 얼굴과 이모지, 손패, 버튼
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, Ps = () => CL.Psych;

  // o: {title, room, opps:[actor], me: actor|null, dealer: actor|null, trueVal: ()=>number, onLeave: async ()=>bool}
  function build(o) {
    if (CL.theme) CL.theme.pick(); // 테이블에 앉을 때마다 아트 테마를 새로 뽑는다
    const app = document.getElementById('app');
    const three = !!(CL.stage && CL.stage.active);
    const emo = CL.Psych.EMOJI.map(([k, e]) => `<button class="emo" data-k="${k}" aria-label="${window.CardLoungeFaces.EXPRESSIONS[k].label}"><span>${e}</span><small>${window.CardLoungeFaces.EXPRESSIONS[k].label}</small></button>`).join('');
    app.innerHTML = `<section class="table-screen${three ? ' three' : ''}">
      <header class="tbar"><button class="btn sm" id="tLeave">나가기</button><span class="t-title">${U.esc(o.title)}</span><span class="t-money" id="tMoney"></span><button class="btn sm" id="tHelp" aria-label="설명서">?</button></header>
      <div class="stage-area">
        <div class="opps" id="tOpps"></div>
        <div class="focus" id="tFocus"><div class="focus-face"></div><div class="focus-label"></div></div>
      </div>
      <div class="center" id="tCenter"></div>
      <div class="tlog" id="tLog" aria-live="polite"></div>
      <div class="me-row">
        <div class="me-seat" id="tMe"></div>
        <div class="emojis" id="tEmoji">${emo}</div>
        <div class="trust" id="tTrust" title="AI가 내 표정 연기를 믿는 정도"></div>
      </div>
      <div class="hand" id="tHand"></div>
      <div class="actions" id="tActions"></div>
    </section>`;
    const els = {
      opps: app.querySelector('#tOpps'), focus: app.querySelector('#tFocus'), center: app.querySelector('#tCenter'),
      log: app.querySelector('#tLog'), me: app.querySelector('#tMe'), hand: app.querySelector('#tHand'),
      actions: app.querySelector('#tActions'), money: app.querySelector('#tMoney'), emoji: app.querySelector('#tEmoji'),
    };
    const seats = new Map();
    const sopt = extra => Object.assign({ noView: three }, extra || {});
    (o.opps || []).forEach(a => { const el = CL.Psych.seatEl(a, sopt()); els.opps.appendChild(el); seats.set(a.uid, el); });
    if (o.dealer) { const el = CL.Psych.seatEl(o.dealer, sopt({ cls: 'dealer' })); els.opps.appendChild(el); seats.set(o.dealer.uid, el); }
    if (o.me) { const el = CL.Psych.seatEl(o.me, sopt({ cls: 'mine', noName: true })); els.me.appendChild(el); seats.set(o.me.uid, el); }
    else { els.emoji.hidden = true; app.querySelector('#tTrust').hidden = true; }
    const trustEl = app.querySelector('#tTrust');
    const showTrust = () => { if (o.me) trustEl.innerHTML = `AI의 믿음<b>${Math.round(CL.Psych.trust() * 100)}%</b>`; };
    showTrust();
    if (three) CL.stage.table({ game: o.game || '', tier: o.room ? o.room.tier : 0, opps: o.opps || [], dealer: o.dealer || null, me: o.me || null, labels: new Map([...seats].filter(([uid]) => !o.me || uid !== o.me.uid)) });

    // 관찰 창: 고른 상대 얼굴을 크게
    const focusFace = els.focus.querySelector('.focus-face');
    let focused = null;
    function focus(a) {
      if (focused && !three) CL.Psych.removeView(focused, focusFace);
      focused = a; focusFace.innerHTML = '';
      if (three) CL.stage.focus(a);
      if (!a) { els.focus.hidden = true; return; }
      els.focus.hidden = false;
      if (!three) CL.Psych.addView(a, focusFace);
      els.focus.querySelector('.focus-label').innerHTML = `<b>${U.esc(a.nick)}</b> 관찰 중${a.kind === 'ai' ? ` · ${CL.TIER_NAMES[a.tier]}` : ''}`;
      seats.forEach((el, uid) => el.classList.toggle('watching', uid === a.uid));
    }
    // 관찰할 사람 바꾸기: 이름표(좌석)를 누르거나, 3D 무대에서 사람을 누르면 그 사람을 본다
    const watchable = () => (o.opps || []).concat(o.dealer ? [o.dealer] : []);
    function pickFocus(a) { if (!a || a === focused) return; CL.sound.click(); focus(a); log(`${a.nick}을(를) 관찰해요.`); }
    els.opps.addEventListener('click', e => {
      const s = e.target.closest('.seat'); if (!s) return;
      pickFocus(watchable().find(x => x.uid === +s.dataset.uid));
    });
    if (three) app.addEventListener('click', e => {
      if (e.target.closest('button, a, input, select, .seat, .focus, .hand, .emojis, .tbar, .modal, .card')) return;
      const uid = CL.stage.pick(e.clientX, e.clientY);
      if (uid) pickFocus(watchable().find(x => x.uid === uid));
    });
    // 표정 연기: 누르면 쿨다운(CL.Psych.EMOJI_COOL) 동안 잠긴다. 실패하면 숨은 속마음(패 수준)이 드러난다
    const emoBtns = () => els.emoji.querySelectorAll('.emo');
    function coolEmoji(ms) {
      els.emoji.classList.add('cool'); els.emoji.style.setProperty('--cool', ms + 'ms');
      emoBtns().forEach(x => { x.disabled = true; });
      clearTimeout(els.emoji._c); els.emoji._c = setTimeout(() => { els.emoji.classList.remove('cool'); emoBtns().forEach(x => { x.disabled = false; }); }, ms);
    }
    els.emoji.addEventListener('click', e => {
      const b = e.target.closest('.emo'); if (!b || !o.me || b.disabled) return;
      const r = CL.Psych.emoji(o.me, b.dataset.k, o.trueVal ? o.trueVal() : 0);
      if (!r) return;
      CL.sound.click();
      emoBtns().forEach(x => x.classList.toggle('on', x === b));
      clearTimeout(els.emoji._t); els.emoji._t = setTimeout(() => emoBtns().forEach(x => x.classList.remove('on')), 3200);
      coolEmoji(r.wait);
      if (!r.ok) log(r.base === 'poker' ? '표정 관리에 실패했어요. 담담한 속마음이 그대로 보였어요.' : `표정 관리에 실패했어요. 감추던 ${r.name}이(가) 얼굴에 드러났어요.`);
    });
    app.querySelector('#tLeave').onclick = async () => { if (!o.onLeave || await o.onLeave()) { CL.ui.lobby(); } };
    app.querySelector('#tHelp').onclick = () => CL.ui.modal(helpHTML(o.help), [{ label: '닫기', value: true, primary: true }], { wide: true });

    function log(msg) { els.log.textContent = msg; }
    function setInfo(a, html) { const el = seats.get(a.uid); if (el) el.querySelector('.info').innerHTML = html; }
    function setTurn(a) {
      seats.forEach((el, uid) => el.classList.toggle('turn', !!a && uid === a.uid));
      if (three && (a ? a.uid : 0) !== lastTurn) { lastTurn = a ? a.uid : 0; CL.stage.turn(a); }
      showTrust();
    }
    let lastTurn = -1;
    // 상대가 바뀌면(홀덤에서 칩을 다 잃고 떠남) 3D 자리도 바꾼다
    function replaceSeat(oldA, newA) {
      const el = seats.get(oldA.uid), nel = CL.Psych.seatEl(newA, sopt());
      if (el) el.replaceWith(nel); seats.delete(oldA.uid); seats.set(newA.uid, nel);
      if (three) CL.stage.replace(oldA, newA, nel);
      return nel;
    }
    // 좌석을 없앤다(홀덤 파산). 관찰 중이던 사람이면 남은 사람으로 바꾼다
    function removeSeat(a) {
      const el = seats.get(a.uid); seats.delete(a.uid);
      if (three) CL.stage.remove(a);
      if (el) { el.classList.add('leaving'); setTimeout(() => el.remove(), 450); }
      if (o.opps) { const k = o.opps.indexOf(a); if (k >= 0) o.opps.splice(k, 1); }
      if (focused === a) focus((o.opps || []).find(x => seats.has(x.uid)) || null);
    }
    function setOut(a, out) { const el = seats.get(a.uid); if (el) el.classList.toggle('out', !!out); }
    function money(html) { els.money.innerHTML = html; }

    // 버튼 묶음을 띄우고 고른 값을 돌려준다
    function ask(buttons) {
      return new Promise(resolve => {
        // b.amount = {min, max, step, word}: 금액을 직접 적는 칸(아래에 범위만 표시). 고른 값은 b.value(to)로 돌려준다
        const html = (b, i) => b.amount
          ? `<div class="amt-box"><div class="amt-row"><input class="amt-in" type="number" inputmode="numeric" min="${b.amount.min}" max="${b.amount.max}" step="${b.amount.step || 1}" value="${b.amount.value || b.amount.min}" aria-label="${b.amount.word} 금액">
             <button class="btn${b.primary ? ' primary' : ''}" data-i="${i}">${b.amount.word}</button></div><small class="amt-range">${U.fmt(b.amount.min)} ~ ${U.fmt(b.amount.max)}</small></div>`
          : `<button class="btn${b.primary ? ' primary' : ''}${b.cls ? ' ' + b.cls : ''}" data-i="${i}"${b.disabled ? ' disabled' : ''}>${b.label}</button>`;
        els.actions.innerHTML = buttons.map(html).join('');
        const done = (i, v) => { CL.sound.click(); els.actions.onclick = null; els.actions.innerHTML = ''; resolve(v); };
        const amountOf = (b, input) => {
          const a = b.amount, raw = Math.round(+String(input.value).replace(/[^0-9]/g, ''));
          if (!raw) return null;
          return Math.max(a.min, Math.min(a.max, raw));
        };
        els.actions.onclick = e => {
          const t = e.target.closest('button'); if (!t || t.disabled) return;
          const b = buttons[+t.dataset.i];
          if (!b.amount) return done(+t.dataset.i, b.value);
          const input = t.closest('.amt-box').querySelector('.amt-in'), v = amountOf(b, input);
          if (v == null) { input.focus(); return; }
          input.value = v;
          done(+t.dataset.i, Object.assign({}, b.value, { to: v }));
        };
        els.actions.querySelectorAll('.amt-in').forEach(inp => {
          inp.addEventListener('focus', () => inp.select()); // 누르면 바로 새로 적을 수 있게
          inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.closest('.amt-box').querySelector('button').click(); });
          // 범위 밖으로 적으면 칸을 빨갛게(누르면 범위 안으로 맞춘다)
          inp.addEventListener('input', () => { const v = +inp.value; inp.classList.toggle('bad', !!inp.value && (v < +inp.min || v > +inp.max)); });
        });
      });
    }
    function clearActions() { els.actions.onclick = null; els.actions.innerHTML = ''; }

    // 3D 연출 훅: 3D 무대가 있으면 넘기고, 없으면 아무 일도 하지 않는다
    const st = () => (CL.stage && CL.stage.active ? CL.stage : null);
    const fx = {
      deal: (as, k) => st() ? st().deal(as, k) : U.sleep(300),
      draw: a => st() && st().draw(a),
      discard: (a, c) => st() && st().discard(a, c),
      meld: (a, cs) => st() && st().meld(a, cs),
      thank: (a, c) => st() && st().thank(a, c),
      play: (a, c) => st() && st().discard(a, c),
      chips: (a, amt, to) => st() && st().chips(a, amt, to),
      pose: (a, name) => st() && st().pose(a, name),
      fan: (a, n) => st() && st().fan(a, n),
      fold: a => st() && st().fold(a),
      check: a => st() && st().check && st().check(a),
      allin: a => st() && st().allin && st().allin(a),
      board: cs => st() && st().board(cs),
      reveal: (a, cs) => st() && st().reveal(a, cs),
      bj: (d, hide, hands) => st() && st().bj(d, hide, hands),
      clear: () => st() && st().clearTable(),
    };
    return { els, seats, focus, log, setInfo, setTurn, setOut, money, ask, clearActions, fx, replaceSeat, removeSeat, three };
  }

  function helpHTML(key) {
    // 설명서 내용을 그대로 보여 준다
    return `<div class="manual">${(CL.ui.manualHTML && CL.ui.manualHTML(key)) || ''}</div>`;
  }

  // 사용자 행위자
  CL.makeHumanActor = function () {
    const p = CL.state.player, st = CL.playerStamina();
    return CL.Psych.makeActor({ kind: 'human', char: CL.playerChar(), nick: p.nick, tier: 2, stats: p.stats, pers: { aggr: .5, bluff: .5, talk: 0 }, stamina: st.now, staminaMax: st.max });
  };
  CL.makeAIActor = function (c) {
    return CL.Psych.makeActor({ kind: 'ai', char: c, nick: c.nick, tier: c.tier, stats: c.stats, pers: c.pers, aiId: c.id });
  };
  // 판이 끝나면 사용자 체력을 저장한다 (끝나면 20% 회복)
  CL.saveHumanStamina = function (h) {
    const p = CL.state.player;
    p.stamina = Math.min(h.staminaMax, h.stamina + h.staminaMax * 0.2);
    p.staminaAt = Date.now();
    CL.save();
  };

  CL.table = { build };
})();
