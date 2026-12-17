// 원카드: 조커/노조커, 공격·방어·역공격, 특수 카드, 원카드 선언·잡기, 순위 분배, AI 4등급
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, C = CL.cards;

  // ---------- 규칙 엔진 (화면과 분리) ----------
  const isJoker = c => c.s === 'J';
  const isSA = c => c.s === 'S' && c.r === 1;
  const ATTACK = c => isJoker(c) || c.r === 2 || c.r === 1;
  const SPECIAL = c => !isJoker(c) && (c.r === 11 || c.r === 12 || c.r === 13 || c.r === 7);
  const atkVal = c => isJoker(c) ? (c.r === 'CL' ? 10 : 7) : c.r === 2 ? 2 : c.r === 1 ? (c.s === 'S' ? 5 : 3) : 0;
  const needsSuit = c => isJoker(c) || (!isJoker(c) && c.r === 7);

  function newGame(n, jokers, rules) {
    rules = rules || {};
    const deck = C.makeDeck(rules.decks || 1, jokers);
    const hands = [];
    for (let i = 0; i < n; i++) hands.push(deck.splice(-7, 7));
    // 첫 카드는 일반 숫자 카드로
    let first;
    for (; ;) { first = deck.pop(); if (!ATTACK(first) && !SPECIAL(first)) break; deck.unshift(first); }
    return { n, hands, deck, pile: [first], suit: first.s, attack: null, dir: 1, turn: U.randInt(0, n - 1), jokers, decks: rules.decks || 1, turns: 0, finished: -1, cap: rules.cap || 0 };
  }
  const top = g => g.pile[g.pile.length - 1];
  const step = (g, i, k) => (((i + g.dir * k) % g.n) + g.n) % g.n;

  function canCounter(g, c) {
    const t = g.attack.top;
    if (isJoker(t)) return t.r === 'BW' && ((isJoker(c) && c.r === 'CL') || isSA(c));
    if (t.r === 2) return isJoker(c) || c.r === 2 || (c.r === 1 && c.s === t.s) || (c.r === 3 && c.s === t.s);
    if (t.r === 1) return isJoker(c) || c.r === 1;
    return false;
  }
  function legal(g, i) {
    const hand = g.hands[i], last = hand.length === 1;
    return hand.filter(c => {
      if (last && (SPECIAL(c) || ATTACK(c))) return false;
      if (g.attack) return canCounter(g, c);
      if (isJoker(c)) return true;
      const t = top(g);
      if (c.s === g.suit) return true;
      if (!isJoker(t) && c.r === t.r) return true;
      return false;
    });
  }
  function refill(g) {
    if (g.deck.length) return;
    const t = g.pile.pop();
    g.deck = g.sim ? fastShuffle(g.pile) : U.shuffle(g.pile); g.pile = [t];
  }
  // 카드를 낸다. 반환: {next, extra, nullified, attack}
  function play(g, i, card, suit) {
    const hand = g.hands[i];
    hand.splice(hand.findIndex(c => c.id === card.id), 1);
    g.pile.push(card);
    let extra = false, skip = 0, nullified = false;
    if (isJoker(card)) { g.suit = suit || g.suit; g.attack = { count: (g.attack ? g.attack.count : 0) + atkVal(card), top: card }; }
    else if (g.attack && card.r === 3) { g.attack = null; g.suit = card.s; nullified = true; }
    else if (ATTACK(card)) { g.attack = { count: (g.attack ? g.attack.count : 0) + atkVal(card), top: card }; g.suit = card.s; }
    else {
      g.suit = card.r === 7 ? (suit || card.s) : card.s;
      if (card.r === 11) skip = 1;
      if (card.r === 12) { if (g.n === 2) extra = true; else g.dir *= -1; }
      if (card.r === 13) extra = true;
    }
    g.turns++;
    if (!hand.length) { g.finished = i; return { next: -1, extra: false, nullified }; }
    g.turn = extra ? i : step(g, i, 1 + skip);
    return { next: g.turn, extra, nullified, attack: !!g.attack };
  }
  // 낼 카드가 없거나 공격을 받으면 먹는다
  function drawFor(g, i) {
    const k = g.attack ? (g.cap ? Math.min(g.cap, g.attack.count) : g.attack.count) : 1;
    let got = 0;
    for (let x = 0; x < k; x++) { refill(g); if (!g.deck.length) break; g.hands[i].push(g.deck.pop()); got++; }
    g.attack = null;
    g.turns++;
    g.turn = step(g, i, 1);
    // 더 먹을 카드가 없으면(모든 카드가 손에 있음) 판을 끝내고 손패가 가장 적은 사람이 이긴다
    if (got < k && !g.deck.length) { g.exhausted = true; g.finished = rankOrder(g)[0]; }
    return got;
  }
  const handScore = h => h.reduce((s, c) => s + (isJoker(c) ? 20 : Math.min(10, c.r)), 0);
  // 순위: 손패가 적은 순, 같으면 카드 숫자 합이 작은 순
  function rankOrder(g, first) {
    const idx = g.hands.map((h, k) => k).filter(k => k !== first)
      .sort((x, y) => g.hands[x].length - g.hands[y].length || handScore(g.hands[x]) - handScore(g.hands[y]));
    if (first != null && first >= 0) idx.unshift(first);
    return idx;
  }
  function penalty(g, i, k) { for (let x = 0; x < k; x++) { refill(g); if (g.deck.length) g.hands[i].push(g.deck.pop()); } }

  // ---------- AI ----------
  function suitPick(hand) {
    const cnt = { S: 0, D: 0, H: 0, C: 0 };
    hand.forEach(c => { if (!isJoker(c) && !needsSuit(c)) cnt[c.s] += 1 + (ATTACK(c) ? 0.3 : 0); });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  }
  // 아직 못 본 카드 중 이 공격을 받아칠 수 있는 카드의 비율로 다음 사람이 받아칠 확률을 어림한다
  function pCounter(g, me, card, handSize) {
    const fake = { attack: { count: 1, top: card } };
    const seen = new Set(g.hands[me].map(c => c.id).concat(g.pile.map(c => c.id)));
    const full = C.makeDeck(1, g.jokers);
    // makeDeck는 새 id를 쓰므로 모양으로 비교
    const key = c => c.s + c.r;
    const seenKeys = {};
    g.hands[me].concat(g.pile).forEach(c => { seenKeys[key(c)] = (seenKeys[key(c)] || 0) + 1; });
    let unknown = 0, good = 0;
    full.forEach(c => { const k = key(c); if (seenKeys[k]) { seenKeys[k]--; return; } unknown++; if (canCounter(fake, c)) good++; });
    if (!unknown || !good) return 0;
    let pNone = 1;
    for (let k = 0; k < handSize; k++) pNone *= Math.max(0, (unknown - good - k) / (unknown - k));
    return 1 - pNone;
  }

  // ---------- 몬테카를로: 남의 패를 가능한 경우로 뽑아 끝까지 굴려 본다 (Pro·Master) ----------
  const fastShuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  const templates = {};
  function template(decks, jokers) {
    const k = decks + (jokers ? 'j' : '');
    if (!templates[k]) templates[k] = C.makeDeck(decks, jokers);
    return templates[k];
  }
  function determinize(g, me) {
    const key = c => c.s + c.r;
    const known = {};
    g.hands[me].concat(g.pile).forEach(c => { known[key(c)] = (known[key(c)] || 0) + 1; });
    const unknown = fastShuffle(template(g.decks || 1, g.jokers).filter(c => { const k = key(c); if (known[k]) { known[k]--; return false; } return true; }));
    const hands = g.hands.map((h, k) => k === me ? h.slice() : unknown.splice(0, h.length));
    return { sim: true, n: g.n, hands, deck: unknown, pile: g.pile.slice(), suit: g.suit, attack: g.attack ? Object.assign({}, g.attack) : null, dir: g.dir, turn: g.turn, jokers: g.jokers, decks: g.decks, turns: 0, finished: -1, cap: g.cap };
  }
  const PLAYOUT_CTX = { tier: 1, pers: { aggr: .5, bluff: .3, talk: 0 } };
  function rollout(s, me, firstMove, limit) {
    if (firstMove.type === 'draw') drawFor(s, me); else play(s, me, s.hands[me].find(c => c.id === firstMove.card.id), firstMove.suit);
    let guard = 0;
    while (s.finished < 0 && guard++ < limit) {
      const i = s.turn, mv = heuristicMove(s, i, PLAYOUT_CTX);
      if (mv.type === 'draw') drawFor(s, i); else play(s, i, mv.card, mv.suit);
    }
    if (s.finished === me) return 1;
    const order = rankOrder(s, s.finished >= 0 ? s.finished : null);
    const pos = order.indexOf(me);
    return 0.5 * (s.n - 1 - pos) / (s.n - 1);
  }
  function mcMove(g, i, ctx, samples) {
    const moves = legal(g, i);
    if (!moves.length) return { type: 'draw' };
    const hand = g.hands[i];
    const cands = moves.map(c => ({ type: 'play', card: c, suit: suitPick(hand.filter(x => x !== c)) }));
    if (g.attack) cands.push({ type: 'draw' });
    // 같은 모양 카드는 한 번만 평가
    const seen = new Set(); const uniq = cands.filter(m => { const k = m.type === 'draw' ? 'draw' : m.card.s + m.card.r; if (seen.has(k)) return false; seen.add(k); return true; });
    if (uniq.length === 1) return uniq[0];
    const base = heuristicMove(g, i, ctx);
    let best = null, bestV = -1;
    uniq.forEach(m => {
      let v = 0;
      for (let k = 0; k < samples; k++) {
        const s = determinize(g, i);
        // 표정으로 읽은 단서: 다음 사람이 막을 카드가 있어 보이면 공격 가치를 낮춘다
        v += rollout(s, i, m, 160);
      }
      v /= samples;
      if (m.type === 'play' && base.type === 'play' && m.card.id === base.card.id) v += 0.03; // 비슷하면 휴리스틱 선택 쪽으로
      if (m.type === 'play' && ATTACK(m.card) && !g.attack && ctx.readNext) v -= ctx.readNext() * 0.05 * (ctx.tier === 3 ? 1.5 : 1);
      if (v > bestV) { bestV = v; best = m; }
    });
    return best;
  }

  // ctx: {tier, pers, readNext: ()=>score}
  function aiMove(g, i, ctx) {
    if (ctx.tier >= 2 && legal(g, i).length > 1) return mcMove(g, i, ctx, ctx.tier === 3 ? 30 : 8);
    return heuristicMove(g, i, ctx);
  }
  function heuristicMove(g, i, ctx) {
    const moves = legal(g, i);
    if (!moves.length) return { type: 'draw' };
    const hand = g.hands[i], tier = ctx.tier;
    if (tier === 0) {
      if (g.attack && Math.random() < 0.2) return { type: 'draw' };
      const c = moves[(Math.random() * moves.length) | 0]; return { type: 'play', card: c, suit: suitPick(hand.filter(x => x !== c)) };
    }
    const nextI = step(g, i, 1);
    const nextSize = g.hands[nextI].length;
    const tell = tier >= 2 && ctx.readNext ? ctx.readNext() : 0;
    const noise = [0, 9, 4, 1.5][tier];
    const finishable = c => !SPECIAL(c) && !ATTACK(c);
    let best = null, bestS = -1e9;
    moves.forEach(c => {
      let s = 0;
      const rest = hand.filter(x => x !== c);
      const finRest = rest.filter(finishable).length;
      if (g.attack) {
        // 받아치기는 먹는 것보다 낫다. 3으로 무마할 수 있으면 가장 좋다
        if (!isJoker(c) && c.r === 3) s = 70;
        else s = 50 - atkVal(c) * (nextSize <= 2 ? -1 : 0.8);
      } else if (ATTACK(c)) {
        s = 13 + ctx.pers.aggr * 6;
        if (nextSize <= 2) s += 25;
        if (tier >= 2) {
          let p = pCounter(g, i, c, nextSize);
          p = U.clamp(p + tell * (tier === 3 ? 0.35 : 0.22), 0, 1);
          s += (1 - p) * atkVal(c) * 1.6 - p * atkVal(c) * (g.n === 2 ? 1.4 : 0.8);
        }
      } else if (c.r === 13) {
        // K는 한 번 더: 이어서 낼 카드가 있으면 두 장을 한꺼번에 털 수 있다
        const follow = rest.filter(x => isJoker(x) || x.s === c.s || x.r === 13);
        s = follow.length ? 18 + (rest.length === 1 && finishable(rest[0]) && follow.length ? 80 : 0) : 7;
      } else if (c.r === 11) s = 12 + (nextSize <= 3 ? 10 : 0);
      else if (c.r === 12) { const prevI = step(g, i, -1); s = g.n === 2 ? 17 : 10 + (g.hands[prevI].length > nextSize ? 6 : 0); }
      else if (c.r === 7) { const cur = rest.filter(x => x.s === g.suit).length; s = 11 + (cur === 0 ? 6 : 0); }
      else {
        s = 8 + rest.filter(x => x.s === c.s).length * 1.2;
        if (finRest === 0 && rest.length) s -= 9; // 마지막에 낼 일반 카드는 남겨 둔다
      }
      // 마지막 카드 계획: 특수·공격 카드만 남기지 않기
      if (tier >= 1 && rest.length === 1 && !finishable(rest[0]) && c.r !== 13) s -= 20;
      if (rest.length === 0) s += 100;
      if (tier >= 2 && rest.length <= 4) s += SPECIAL(c) || ATTACK(c) ? 4 : 0; // 막판엔 특수 카드를 먼저 정리
      s += (Math.random() - 0.5) * noise * 2;
      if (s > bestS) { bestS = s; best = c; }
    });
    // 공격받았을 때 받아치는 게 손해라고 보면(아주 드묾) 그냥 먹기
    return { type: 'play', card: best, suit: suitPick(hand.filter(x => x !== best)) };
  }

  CL.onecardEngine = { rankOrder, newGame, legal, play, drawFor, penalty, aiMove, canCounter, atkVal, ATTACK, SPECIAL, top, step, isJoker };

  // ---------- 화면 진행 ----------
  async function start(room, opts) {
    const n = opts.players || 4, jokers = opts.jokers !== false;
    if (CL.coins() < room.entry) return CL.ui.toast('코인이 부족해요');
    const oppChars = opts.keep || CL.pickOpponents(room, n - 1);
    CL.addCoins(-room.entry);
    oppChars.forEach(c => { CL.aiRelief(c.id); CL.aiCoins(c.id, -room.entry); });
    CL.save();
    const pool = room.entry * n;

    const human = CL.makeHumanActor();
    const ais = oppChars.map(c => CL.makeAIActor(c));
    CL.Psych.reset(human);
    const decks = n <= 2 ? 1 : n <= 4 ? 2 : 3; // 인원이 많으면 덱을 늘려 카드가 바닥나지 않게
    const g = newGame(n, jokers, { decks });
    // 0번 자리가 사용자, 나머지는 AI (시계 방향)
    const actors = [human].concat(ais);
    const holdsDefense = i => g.hands[i].some(c => ATTACK(c) || c.r === 3);
    const trueVal = () => (holdsDefense(0) ? 0.6 : -0.5) + (g.hands[0].length <= 2 ? 0.4 : 0);
    let ended = false;
    const T = CL.table.build({ game: 'onecard',
      title: `원카드 · ${room.name}${jokers ? '' : ' · 조커 없음'} · 덱 ${decks}벌`, room, opps: ais, me: human, help: 'onecard', trueVal,
      onLeave: async () => {
        if (ended) return true;
        const ok = await CL.ui.modal('<h2>판을 나갈까요?</h2><p>입장료는 돌려받지 못해요.</p>', [{ label: '계속하기', value: false, primary: true }, { label: '나가기', value: true }]);
        if (ok) { ended = true; CL.saveHumanStamina(human); CL.record('onecard', false, -room.entry); ais.forEach((a, k) => CL.aiCoins(oppChars[k].id, pool / (n - 1))); CL.save(); }
        return ok;
      },
    });
    T.money(`풀 <b>${U.fmt(pool)}</b>`);
    T.focus(ais[0]);

    const center = T.els.center;
    const suitBadge = s => `<span class="suit ${C.isRed(s) ? 'red' : ''}">${C.SUIT_SYM[s]}</span>`;
    function render(highlight) {
      ais.forEach((a, k) => T.setInfo(a, `${g.hands[k + 1].length}장${g.hands[k + 1].length === 1 ? ' · <b>원카드</b>' : ''}`));
      T.setInfo(human, `${g.hands[0].length}장`);
      center.innerHTML = `<div class="oc-center">
        <div class="oc-deck">${C.backSVG()}<span>${g.deck.length}</span></div>
        <div class="oc-pile">${C.cardSVG(top(g), { cls: 'big' })}</div>
        <div class="oc-state"><div>무늬 ${suitBadge(g.suit)}</div><div class="dir">${g.dir === 1 ? '↻' : '↺'}</div>${g.attack ? `<div class="atk">공격 +${g.attack.count}</div>` : ''}</div></div>`;
      const legalIds = new Set((highlight || []).map(c => c.id));
      const sorted = g.hands[0].slice().sort((a, b) => (a.s + String(a.r).padStart(2, '0')).localeCompare(b.s + String(b.r).padStart(2, '0')));
      // 손패가 많아지면 카드를 더 겹쳐서 한 화면에 들어오게
      const W = Math.max(240, T.els.hand.clientWidth - 12), cnt = sorted.length;
      const cw = parseFloat(getComputedStyle(T.els.hand).getPropertyValue('--cw')) || 56, k = cw / 56; // 노트북은 카드가 더 크다
      const per = cnt > 1 ? Math.max(13 * k, Math.min(40 * k, (W - cw) / (cnt - 1))) : 40 * k;
      T.els.hand.innerHTML = sorted.map(c => `<button class="hcard${legalIds.has(c.id) ? ' ok' : (highlight ? ' no' : '')}" style="margin-left:${Math.round(per - cw)}px" data-id="${c.id}" ${legalIds.has(c.id) ? '' : 'disabled'}>${C.cardSVG(c)}</button>`).join('');
      T.setTurn(actors[g.turn]);
    }

    async function pickSuit() {
      return CL.ui.modal('<h2>다음 무늬를 고르세요</h2>', C.SUITS.map(s => ({ label: `${C.SUIT_SYM[s]} ${C.SUIT_KO[s]}`, value: s })));
    }
    function humanTurn() {
      const moves = legal(g, 0);
      render(moves);
      T.log(g.attack ? `공격 +${g.attack.count}! 받아치거나 먹으세요.` : moves.length ? '낼 카드를 고르세요.' : '낼 카드가 없어요.');
      return new Promise(resolve => {
        T.els.hand.onclick = async e => {
          const b = e.target.closest('.hcard'); if (!b || b.disabled) return;
          const card = g.hands[0].find(c => c.id === +b.dataset.id);
          T.els.hand.onclick = null; T.clearActions();
          let suit = null;
          if (needsSuit(card)) suit = await pickSuit();
          resolve({ type: 'play', card, suit });
        };
        T.ask([{ label: g.attack ? `${g.attack.count}장 먹기` : '1장 먹기', value: 'draw', primary: !moves.length }]).then(v => { if (v === 'draw') { T.els.hand.onclick = null; resolve({ type: 'draw' }); } });
      });
    }

    // 원카드 선언 순간: 늦으면 다른 사람이 잡는다
    function declarePhase(i) {
      return new Promise(resolve => {
        let done = false; const timers = [];
        const spd = CL.state.settings.speed || 1;
        const fin = who => { if (done) return; done = true; timers.forEach(clearTimeout); T.clearActions(); resolve(who); };
        if (i === 0) {
          T.ask([{ label: '원카드!', value: 'declare', primary: true, cls: 'pulse' }]).then(v => fin('declared'));
        } else {
          const a = actors[i];
          if (U.rand() < [0.6, 0.85, 0.97, 1][a.tier]) timers.push(setTimeout(() => fin('declared'), (250 + U.rand() * 850) * spd));
          T.ask([{ label: `${a.nick} 원카드 잡기!`, value: 'catch', primary: true }]).then(() => fin({ catcher: 0 }));
        }
        actors.forEach((a, j) => {
          if (j === i || j === 0) return;
          if (U.rand() < [0.5, 0.7, 0.9, 0.98][a.tier] * CL.Psych.stamFactor(a))
            timers.push(setTimeout(() => fin({ catcher: j }), [2100, 1600, 1200, 950][a.tier] * (0.85 + 0.3 * U.rand()) * spd));
        });
        timers.push(setTimeout(() => fin('timeout'), 2300 * spd));
      });
    }

    // 차례마다 공격·방어 카드를 들고 있는지가 표정에 스친다
    function turnTell(i) {
      if (U.rand() < 0.45) CL.Psych.feel(actors[i], holdsDefense(i) ? 1 : -1, 0.35);
    }

    render();
    T.log(`${actors[g.turn].nick}부터 시작해요.`);
    await T.fx.deal(actors, 7);
    T.fx.discard(null, top(g));
    await U.sleep(500);

    while (g.finished < 0 && !ended) {
      const i = g.turn, a = actors[i];
      const progress = Math.min(1, g.turns / 70);
      CL.Psych.drain(a, 0.35 + (g.attack ? g.attack.count / 8 : 0), progress);
      turnTell(i);
      let mv;
      if (i === 0) mv = await humanTurn();
      else {
        render(); T.log(`${a.nick}의 차례…`);
        const pondering = U.rand() < 0.35;
        if (pondering) CL.Psych.think(a, true);
        await U.sleep(550 + U.rand() * 600 + (pondering ? 500 : 0));
        CL.Psych.think(a, false);
        if (ended) break;
        const nextI = step(g, i, 1);
        mv = aiMove(g, i, { tier: a.tier, pers: a.pers, readNext: () => CL.Psych.readTells(a, actors[nextI]).score });
      }
      if (ended) break;
      if (mv.type === 'draw') {
        const wasAttack = !!g.attack, cnt = g.attack ? g.attack.count : 1;
        const got = drawFor(g, i);
        CL.sound.card();
        for (let k = 0; k < Math.min(got, 4); k++) setTimeout(() => T.fx.draw(a), k * 120);
        if (i) T.fx.fan(a, g.hands[i].length);
        T.log(`${a.nick}: ${got}장 먹었어요${wasAttack ? ' (공격)' : ''}.`);
        if (wasAttack) {
          if (i !== 0) { CL.Psych.setMood(a, cnt >= 7 ? 'sad' : 'annoyed', 1800); CL.Psych.line(a, 'attacked'); }
          else CL.Psych.setMood(a, 'annoyed', 1200);
          CL.Psych.react(actors.filter((x, k) => k !== i), 'bad');
          CL.sound.vibe(40);
        }
        render(); await U.sleep(420);
        if (g.exhausted) { T.log('더 먹을 카드가 없어서 판이 끝났어요. 손패가 가장 적은 사람이 이겨요.'); await U.sleep(1200); }
        continue;
      }
      const card = mv.card, wasAttack = !!g.attack;
      const res = play(g, i, card, mv.suit);
      CL.sound.card();
      T.fx.discard(a, card);
      if (i) T.fx.fan(a, g.hands[i].length);
      let msg = `${a.nick}: ${C.label(card)}`;
      if (mv.suit && needsSuit(card)) msg += ` → ${C.SUIT_SYM[mv.suit]}`;
      if (res.nullified) { msg += ' (공격 무마)'; if (i) CL.Psych.line(a, 'counter'); }
      else if (g.attack) {
        msg += ` (공격 +${g.attack.count})`;
        if (i) CL.Psych.line(a, wasAttack ? 'counter' : 'attack');
        // 공격을 받는 사람의 표정: 막을 카드가 있으면 안도가, 없으면 긴장이 스친다
        const v = g.turn;
        if (v >= 0) CL.Psych.feel(actors[v], legal(g, v).length ? 1 : -1, Math.min(1, 0.4 + g.attack.count / 10));
      }
      if (res.extra) msg += ' (한 번 더)';
      if (card.r === 11) msg += ' (건너뛰기)';
      if (card.r === 12 && g.n > 2) msg += ' (방향 전환)';
      T.log(msg);
      render();
      if (g.finished >= 0) break;
      if (g.hands[i].length === 1) {
        await U.sleep(80);
        const who = await declarePhase(i);
        if (who === 'declared') { CL.Psych.say(a, '원카드!'); T.log(`${a.nick}: 원카드!`); CL.sound.alert(); }
        else if (who && who.catcher != null) {
          const ca = actors[who.catcher];
          penalty(g, i, 1);
          CL.Psych.say(ca, who.catcher === 0 ? '잡았다!' : U.pick(['원카드 안 외쳤지?', '잡았다!', '딱 걸렸어']));
          if (i) CL.Psych.line(a, 'caught', true);
          T.log(`${ca.nick}이(가) ${a.nick}을(를) 잡았어요. 1장 벌칙!`);
          CL.sound.alert(); CL.sound.vibe(60);
        }
        render();
        await U.sleep(300);
      }
      await U.sleep(250);
    }
    if (ended) return;
    ended = true;
    T.clearActions(); T.els.hand.onclick = null;

    // 순위: 1등, 나머지는 남은 장수 → 남은 카드 숫자 합
    const order = rankOrder(g, g.finished);
    const shares = CL.splitShares(n);
    let myDelta = -room.entry;
    const rows = order.map((k, r) => {
      const prize = Math.round(pool * (shares[r] || 0));
      if (k === 0) {
        const bonus = r === 0 ? Math.round(prize * room.bonus) : 0;
        CL.addCoins(prize + bonus); myDelta += prize + bonus;
      } else CL.aiCoins(oppChars[k - 1].id, prize);
      return [`${r + 1}위 ${U.esc(actors[k].nick)} (${g.hands[k].length}장)`, prize ? `+${U.fmt(prize)}` : '0'];
    });
    const winner = actors[g.finished];
    T.fx.pose(winner, 'cheer');
    order.slice(1).forEach(k => { if (k && g.hands[k].length >= 8) T.fx.pose(actors[k], U.rand() < 0.5 ? 'slam' : 'slump'); });
    CL.Psych.learn(human);
    if (g.finished !== 0) { CL.Psych.setMood(winner, 'excited', 3000); CL.Psych.line(winner, 'win', true); CL.state.ai[oppChars[g.finished - 1].id - 1].wins++; }
    else CL.Psych.setMood(human, 'excited', 3000);
    oppChars.forEach(c => CL.state.ai[c.id - 1].played++);
    CL.saveHumanStamina(human);
    CL.save();
    await U.sleep(900);
    const r = await CL.ui.result({ game: 'onecard', title: g.finished === 0 ? '1등! 승리했어요' : `${winner.nick} 승리`, won: g.finished === 0, delta: myDelta, room, rows,
      xpFocus: { poker: 1.2, observe: 1.1, judge: 1, grit: 1, stamina: 1 } });
    if (r === 'again') {
      if (CL.coins() < room.entry) { CL.ui.toast('코인이 부족해요'); return CL.ui.lobby(); }
      const keep = oppChars.every(c => CL.state.ai[c.id - 1].coins >= room.entry) ? oppChars : null;
      return start(room, Object.assign({}, opts, { keep }));
    }
    CL.ui.lobby();
  }

  CL.games.onecard = { start };
})();
