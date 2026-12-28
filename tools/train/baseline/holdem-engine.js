// 텍사스 홀덤 규칙 엔진과 AI (화면과 분리: 브라우저와 node 시험에서 같이 쓴다)
(function () {
  'use strict';
  const CL = window.CL;

  // ---------- 카드 ----------
  const rk = c => (c.r === 1 ? 14 : c.r);
  const SUIT_I = { S: 0, D: 1, H: 2, C: 3 };
  function fullDeck() { const d = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push(r * 4 + s); return d; }
  const toInt = c => rk(c) * 4 + SUIT_I[c.s];
  const toCard = n => ({ r: (n >> 2) === 14 ? 1 : n >> 2, s: 'SDHC'[n & 3], id: 9000 + n });

  // ---------- 족보 판정 (정수 카드: 랭크*4+무늬) ----------
  const CAT_KO = ['하이카드', '원페어', '투페어', '트리플', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'];
  function straightHigh(m) {
    if (m & (1 << 14)) m |= 2;
    for (let h = 14; h >= 5; h--) if (((m >> (h - 4)) & 31) === 31) return h;
    return 0;
  }
  const cnt = new Int8Array(15), sc = new Int8Array(4), sm = new Int32Array(4);
  function evaluate(cs, n) {
    n = n == null ? cs.length : n;
    cnt.fill(0); sc.fill(0); sm.fill(0);
    let mask = 0;
    for (let i = 0; i < n; i++) { const r = cs[i] >> 2, s = cs[i] & 3; cnt[r]++; sc[s]++; sm[s] |= 1 << r; mask |= 1 << r; }
    let fs = -1;
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
    if (fs >= 0) { const h = straightHigh(sm[fs]); if (h) return pack(8, h); }
    let q = 0, t1 = 0, t2 = 0, p1 = 0, p2 = 0;
    for (let r = 14; r >= 2; r--) {
      const c = cnt[r];
      if (c === 4) q = r;
      else if (c === 3) { if (!t1) t1 = r; else if (!t2) t2 = r; }
      else if (c === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; }
    }
    if (q) return pack(7, q, top(mask, 1, q));
    if (t1 && (t2 || p1)) return pack(6, t1, Math.max(t2, p1));
    if (fs >= 0) { const k = []; for (let r = 14; r >= 2 && k.length < 5; r--) if (sm[fs] & (1 << r)) k.push(r); return pack(5, k[0], k[1], k[2], k[3], k[4]); }
    const sh = straightHigh(mask);
    if (sh) return pack(4, sh);
    if (t1) { const k = top(mask, 2, t1); return pack(3, t1, k[0], k[1]); }
    if (p1 && p2) return pack(2, p1, p2, top(mask, 1, p1, p2)[0]);
    if (p1) { const k = top(mask, 3, p1); return pack(1, p1, k[0], k[1], k[2]); }
    const k = top(mask, 5);
    return pack(0, k[0], k[1], k[2], k[3], k[4]);
  }
  function top(mask, n, x, y) { const out = []; for (let r = 14; r >= 2 && out.length < n; r--) if ((mask & (1 << r)) && r !== x && r !== y) out.push(r); return out; }
  function pack(cat, a, b, c, d, e) {
    if (Array.isArray(b)) b = b[0];
    return ((((cat * 15 + (a || 0)) * 15 + (b || 0)) * 15 + (c || 0)) * 15 + (d || 0)) * 15 + (e || 0);
  }
  const catOf = score => Math.floor(score / 759375);
  function handName(score) {
    const c = catOf(score);
    if (c === 8 && Math.floor(score / 50625) % 15 === 14) return '로열 플러시';
    return CAT_KO[c];
  }

  // ---------- 프리플랍 핸드 순위 (Chen 공식 → 상위 몇 %인지) ----------
  function chen(a, b, suited) {
    const hi = Math.max(a, b), lo = Math.min(a, b);
    let s = hi === 14 ? 10 : hi === 13 ? 8 : hi === 12 ? 7 : hi === 11 ? 6 : hi / 2;
    if (a === b) return Math.max(5, s * 2) + (a === 5 ? 0 : 0);
    if (suited) s += 2;
    const gap = hi - lo - 1;
    s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
    if (gap <= 1 && hi < 12) s += 1;
    return s;
  }
  const PCT = {};
  (function () {
    const list = [];
    for (let a = 2; a <= 14; a++) for (let b = 2; b <= a; b++) {
      if (a === b) list.push([`${a}-${b}`, chen(a, b, false) + a / 100, 6]);
      else { list.push([`${a}-${b}s`, chen(a, b, true) + a / 100, 4]); list.push([`${a}-${b}o`, chen(a, b, false) + a / 100, 12]); }
    }
    list.sort((x, y) => y[1] - x[1]);
    let acc = 0;
    list.forEach(([k, , w]) => { acc += w; PCT[k] = acc / 1326; });
  })();
  function pct(h) { // 0에 가까울수록 강함
    const a = h[0] >> 2, b = h[1] >> 2, hi = Math.max(a, b), lo = Math.min(a, b);
    return PCT[hi === lo ? `${hi}-${lo}` : `${hi}-${lo}${(h[0] & 3) === (h[1] & 3) ? 's' : 'o'}`];
  }

  // ---------- 승률 계산 (몬테카를로) ----------
  // ranges: 상대마다 '상위 몇 %까지 들고 있을 수 있나'(1이면 아무 패나)
  const tmp = new Int32Array(7), tmp2 = new Int32Array(7);
  function equity(hole, board, ranges, samples) {
    const used = new Set(hole.concat(board));
    const rest = fullDeck().filter(c => !used.has(c));
    const nOpp = ranges.length, need = 5 - board.length;
    let win = 0;
    for (let s = 0; s < samples; s++) {
      // 남은 카드를 앞에서부터 섞어 쓰기
      let p = 0;
      const take = () => { const j = p + Math.floor(Math.random() * (rest.length - p)); const t = rest[p]; rest[p] = rest[j]; rest[j] = t; return rest[p++]; };
      const opp = [];
      for (let o = 0; o < nOpp; o++) {
        let a = take(), b = take();
        if (ranges[o] < 1) { let tries = 0; while (pct([a, b]) > ranges[o] && tries++ < 12) { p -= 2; a = take(); b = take(); } }
        opp.push(a, b);
      }
      const bd = board.slice();
      for (let k = 0; k < need; k++) bd.push(take());
      for (let k = 0; k < 5; k++) { tmp[k] = bd[k]; tmp2[k] = bd[k]; }
      tmp[5] = hole[0]; tmp[6] = hole[1];
      const mine = evaluate(tmp, 7);
      let best = 0, ties = 0;
      for (let o = 0; o < nOpp; o++) {
        tmp2[5] = opp[o * 2]; tmp2[6] = opp[o * 2 + 1];
        const v = evaluate(tmp2, 7);
        if (v > best) { best = v; ties = 0; }
        if (v === best) ties++;
      }
      if (mine > best) win += 1;
      else if (mine === best) win += 1 / (ties + 1);
    }
    return win / samples;
  }

  // ---------- 한 판 진행 ----------
  // seats: [{chips}] (칩 0이면 이번 판에 빠짐). button: 버튼 자리
  // ante: 빅 블라인드 앤티(대회). 빅 블라인드 자리가 먼저 낸다(죽은 돈, 메인 팟에 들어간다)
  function newHand(seats, button, sb, bb, ante) {
    const deck = fullDeck();
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(CL.util.rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const n = seats.length;
    const P = seats.map(s => ({ chips: s.chips, start: s.chips, hole: [], bet: 0, total: 0, folded: s.chips <= 0, allin: false, out: s.chips <= 0, acted: false, canRaise: true, last: '' }));
    const st = { P, n, button, sb, bb, deck, board: [], street: 0, cur: 0, minRaise: bb, toAct: -1, need: new Set(), lastAggr: -1, done: false, log: [], preRaises: 0 };
    const live = idx => !P[idx].out;
    const nextLive = i => { for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (live(j)) return j; } return -1; };
    st.nextLive = nextLive;
    const inHand = P.filter(p => !p.out).length;
    if (!live(button)) st.button = button = nextLive(button);
    let sbI, bbI;
    if (inHand === 2) { sbI = button; bbI = nextLive(button); } else { sbI = nextLive(button); bbI = nextLive(sbI); }
    st.sbI = sbI; st.bbI = bbI;
    for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { const j = (sbI + k) % n; if (live(j)) P[j].hole.push(deck.pop()); }
    if (ante > 0) { const a = Math.min(ante, P[bbI].chips); P[bbI].chips -= a; st.dead = a; if (P[bbI].chips === 0) P[bbI].allin = true; }
    post(st, sbI, sb); post(st, bbI, bb);
    st.cur = bb; st.minRaise = bb;
    P.forEach((p, i) => { if (!p.out && !p.allin) st.need.add(i); });
    st.toAct = nextToAct(st, bbI);
    if (st.toAct < 0) runOut(st);
    return st;
  }
  function post(st, i, amt) {
    const p = st.P[i], a = Math.min(amt, p.chips);
    p.chips -= a; p.bet += a; p.total += a;
    if (p.chips === 0) p.allin = true;
  }
  function nextToAct(st, from) {
    for (let k = 1; k <= st.n; k++) { const j = (from + k) % st.n; if (st.need.has(j)) return j; }
    return -1;
  }
  const active = st => st.P.map((p, i) => i).filter(i => !st.P[i].folded && !st.P[i].out);
  function legal(st, i) {
    const p = st.P[i], toCall = Math.min(st.cur - p.bet, p.chips);
    const maxTo = p.bet + p.chips;
    const minTo = Math.min(maxTo, st.cur + st.minRaise);
    const canRaise = p.canRaise && maxTo > st.cur && active(st).filter(j => !st.P[j].allin && j !== i).length > 0;
    return { toCall, check: toCall === 0, minTo, maxTo, canRaise, pot: potSize(st) };
  }
  const potSize = st => st.P.reduce((s, p) => s + p.total, 0) + (st.dead || 0);

  // act: {type:'fold'|'check'|'call'|'raise', to}
  function act(st, i, a) {
    const p = st.P[i];
    st.need.delete(i);
    p.acted = true; p.canRaise = false;
    if (st.street === 0 && (a.type === 'call' || a.type === 'raise')) { if (a.type === 'raise') p.preAggr = true; else p.preCall = true; }
    if (a.type === 'raise') p.streetAggr = true;
    if (a.type === 'fold') { p.folded = true; p.last = '폴드'; }
    else if (a.type === 'check' || (a.type === 'call' && st.cur === p.bet)) { p.last = '체크'; }
    else if (a.type === 'call') { post(st, i, st.cur - p.bet); p.last = p.allin ? '올인' : '콜'; }
    else {
      const L = legal(st, i);
      let to = Math.max(Math.min(a.to, L.maxTo), Math.min(L.minTo, L.maxTo));
      if (to <= st.cur) { post(st, i, st.cur - p.bet); p.last = p.allin ? '올인' : '콜'; }
      else {
        const raiseBy = to - st.cur;
        const wasBet = st.cur === 0;
        post(st, i, to - p.bet);
        if (raiseBy >= st.minRaise) {
          st.minRaise = raiseBy;
          st.P.forEach((q, j) => { if (j !== i && !q.folded && !q.out && !q.allin) { st.need.add(j); q.canRaise = true; } });
        } else {
          st.P.forEach((q, j) => { if (j !== i && !q.folded && !q.out && !q.allin && q.bet < to) st.need.add(j); });
        }
        st.cur = to; st.lastAggr = i;
        if (st.street === 0) st.preRaises++;
        p.last = p.allin ? '올인' : wasBet ? '벳' : '레이즈';
      }
    }
    const act2 = active(st);
    if (act2.length === 1) { st.toAct = -1; finishFold(st, act2[0]); return; }
    st.toAct = nextToAct(st, i);
    if (st.toAct < 0) endStreet(st);
  }
  function endStreet(st) {
    st.P.forEach(p => { p.bet = 0; p.acted = false; p.canRaise = true; p.streetAggr = false; if (!p.folded && !p.out) p.last = p.allin ? '올인' : ''; });
    st.cur = 0; st.minRaise = st.bb;
    const act2 = active(st), canMove = act2.filter(i => !st.P[i].allin);
    if (st.street === 3) { showdown(st); return; }
    st.street++;
    deal(st);
    if (canMove.length <= 1) { st.toAct = -1; if (st.street < 3) return endStreet(st); return showdown(st); }
    canMove.forEach(i => st.need.add(i));
    st.toAct = nextToAct(st, st.button);
    // 헤즈업 플랍 이후: 빅 블라인드(버튼 아닌 쪽)가 먼저
  }
  function deal(st) {
    if (st.street === 1) { st.deck.pop(); st.board.push(st.deck.pop(), st.deck.pop(), st.deck.pop()); }
    else { st.deck.pop(); st.board.push(st.deck.pop()); }
  }
  function runOut(st) { while (st.street < 3) { st.street++; deal(st); } showdown(st); }
  function refundUncalled(st) {
    const tot = st.P.map(p => p.total).sort((a, b) => b - a);
    const top1 = tot[0], top2 = tot[1] || 0;
    if (top1 > top2) { const i = st.P.findIndex(p => p.total === top1); st.P[i].total -= top1 - top2; st.P[i].chips += top1 - top2; st.refund = { i, amt: top1 - top2 }; }
  }
  function finishFold(st, w) {
    refundUncalled(st);
    const pot = potSize(st);
    st.P[w].chips += pot;
    st.result = { pots: [{ amt: pot, winners: [w], score: 0 }], won: { [w]: pot }, fold: true };
    st.done = true;
  }
  function showdown(st) {
    refundUncalled(st);
    const scores = st.P.map((p, i) => (p.folded || p.out ? -1 : evaluate(p.hole.concat(st.board))));
    const levels = [...new Set(st.P.map(p => p.total).filter(v => v > 0))].sort((a, b) => a - b);
    let prev = 0;
    const pots = [], won = {};
    levels.forEach(L => {
      let amt = 0; st.P.forEach(p => { amt += Math.max(0, Math.min(p.total, L) - prev); });
      const elig = st.P.map((p, i) => i).filter(i => scores[i] >= 0 && st.P[i].total >= L);
      prev = L;
      if (!amt) return;
      if (!elig.length) { const last = pots[pots.length - 1]; if (last) last.amt += amt; return; }
      const best = Math.max(...elig.map(i => scores[i]));
      const wins = elig.filter(i => scores[i] === best);
      const last = pots[pots.length - 1];
      if (last && last.winners.join() === wins.join() && last.elig.join() === elig.join()) { last.amt += amt; return; }
      pots.push({ amt, winners: wins, score: best, elig });
    });
    if (st.dead) { if (pots.length) pots[0].amt += st.dead; else { const w = scores.indexOf(Math.max(...scores)); pots.push({ amt: st.dead, winners: [w], score: scores[w], elig: [w] }); } }
    pots.forEach(pt => {
      const share = Math.floor(pt.amt / pt.winners.length);
      let odd = pt.amt - share * pt.winners.length;
      // 남는 칩은 버튼 왼쪽부터
      const order = []; for (let k = 1; k <= st.n; k++) order.push((st.button + k) % st.n);
      order.filter(i => pt.winners.includes(i)).forEach(i => { let g = share; if (odd > 0) { g++; odd--; } st.P[i].chips += g; won[i] = (won[i] || 0) + g; });
    });
    st.scores = scores;
    st.result = { pots, won, fold: false };
    st.done = true;
  }

  // ---------- AI ----------
  // 상대 성향 기록: vpip(돈을 넣은 비율), pfr(프리플랍 레이즈), aggr(공격 비율)
  function newModel() { return { hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0 }; }
  function rangeOf(model, st, j, tier) {
    const p = st.P[j];
    let w = 1;
    if (tier >= 2) {
      // 프리플랍에서 한 행동으로 패 범위를 좁힌다
      const raised = p.preAggr, called = p.preCall;
      w = raised ? 0.18 : called ? 0.45 : 0.75;
      if (tier >= 3 && model && model.hands >= 6) {
        const vp = (model.vpip + 2) / (model.hands + 4), pf = (model.pfr + 1) / (model.hands + 4);
        w = raised ? Math.min(0.6, Math.max(0.06, pf * 1.1)) : called ? Math.min(0.9, Math.max(0.2, vp * 1.1)) : Math.min(1, vp * 1.5 + 0.2);
      }
      if (st.street >= 1 && p.streetAggr) {
        if (tier >= 3 && j === st.lastAggr && st.cur > 0) {
          // 베팅 크기가 클수록 강한 패만 남긴다
          const before = potSize(st) - st.cur, frac = st.cur / Math.max(1, before);
          w *= frac > 0.9 ? 0.45 : frac > 0.6 ? 0.6 : 0.75;
        } else w *= 0.8;
      }
    }
    return Math.max(0.05, Math.min(1, w));
  }
  const SAMPLES = [0, 120, 300, 500];
  // ctx: {tier, pers:{aggr,bluff}, models: Map(seat→model), read(seat)→-1..1, judge 0..1}
  function decide(st, i, ctx) {
    const tier = ctx.tier, pers = ctx.pers || { aggr: 0.5, bluff: 0.3 };
    const p = st.P[i], L = legal(st, i), pot = L.pot;
    const opps = active(st).filter(j => j !== i);
    const potOdds = L.toCall / (pot + L.toCall || 1);
    const r = Math.random();
    const bbs = st.bb;
    // 크기는 고정 비율이 아니라 매번 조금씩 다르게(±18%, 공격적일수록 크게), 스몰 블라인드 단위로 반올림
    const unit = st.sb || bbs;
    const sizeTo = frac => { const f = frac * (0.82 + 0.36 * Math.random()) * (0.9 + 0.2 * (pers.aggr == null ? 0.5 : pers.aggr)); return Math.round((st.cur + Math.max(st.minRaise, (pot + L.toCall) * f)) / unit) * unit; };
    const raiseTo = frac => ({ type: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, sizeTo(frac))) });
    const passive = () => (L.check ? { type: 'check' } : { type: 'fold' });
    const call = () => (L.check ? { type: 'check' } : { type: 'call' });
    const pos = ((i - st.button + st.n) % st.n) / st.n; // 클수록 늦은 자리(버튼에 가까움)
    const late = i === st.button || pos > 0.6;

    // --- Beginner: 패 강도만 보고 콜 위주, 블러핑 없음
    if (tier === 0) {
      let s;
      if (st.street === 0) s = 1 - pct(p.hole);
      else { const c = catOf(evaluate(p.hole.concat(st.board))); s = [0.25, 0.6, 0.8, 0.88, 0.92, 0.94, 0.97, 0.99, 1][c]; }
      if (L.check) return s > 0.85 && L.canRaise && r < 0.5 ? raiseTo(0.5) : { type: 'check' };
      const price = L.toCall / Math.max(1, p.chips + p.bet);
      if (s > 0.93 && L.canRaise && r < 0.4) return raiseTo(0.6);
      return s > 0.3 + price * 0.8 ? call() : passive();
    }

    // --- 프리플랍 (Amateur 이상): 핸드 표 + 자리 + 상대 레이즈 수
    if (st.street === 0) {
      const h = pct(p.hole);
      const nOpp = opps.length;
      const loose = (late ? 0.12 : 0) + (pers.aggr - 0.5) * 0.1 + (tier >= 3 && nOpp <= 2 ? 0.05 : 0);
      if (st.preRaises === 0) {
        if (h < 0.16 + loose) return L.canRaise ? raiseTo(late ? 0.6 : 0.8) : call();
        if (h < 0.32 + loose && (late || L.check)) return L.check ? (L.canRaise && r < 0.4 ? raiseTo(0.6) : { type: 'check' }) : call();
        if (i === st.sbI && h < 0.55 && L.toCall <= st.bb / 2) return call();
        // 마스터는 가끔 약한 패로 스틸
        if (tier >= 2 && late && r < pers.bluff * 0.25 && L.canRaise) return raiseTo(0.6);
        return passive();
      }
      const depth = L.toCall / Math.max(1, p.chips + p.bet);
      const read = tier >= 2 && ctx.read ? avgRead(ctx, opps) : 0;
      const prem = 0.035 + (tier >= 3 ? 0.015 : 0) - read * 0.02;
      if (h < prem) return L.canRaise && st.preRaises < 3 ? raiseTo(0.9) : call();
      const callW = (st.preRaises === 1 ? 0.14 : 0.07) + (late ? 0.04 : 0) - depth * 0.15 - read * 0.04 + (pers.aggr - 0.5) * 0.04;
      if (h < callW) return call();
      if (tier >= 3 && st.preRaises === 1 && h < 0.3 && r < pers.bluff * 0.12 && L.canRaise) return raiseTo(0.9); // 3벳 블러핑
      if (potOdds < 0.2 && h < 0.4) return call();
      return passive();
    }

    // --- 플랍 이후: 승률 계산
    const ranges = opps.map(j => (tier === 1 ? 1 : rangeOf(ctx.models && ctx.models.get(j), st, j, tier)));
    let eq = equity(p.hole, st.board, ranges, SAMPLES[tier]);
    if (tier >= 2 && ctx.read) eq = Math.max(0, Math.min(1, eq - avgRead(ctx, opps) * (tier >= 3 ? 0.1 : 0.06) * (ctx.judge || 0.6)));
    const made = catOf(evaluate(p.hole.concat(st.board)));
    const draw = st.street < 3 && made < 4 && drawOuts(p.hole, st.board) >= 8;
    const multi = Math.max(1, opps.length);
    const valueLine = 0.5 + 0.08 * (multi - 1) - (pers.aggr - 0.5) * 0.08;

    if (L.check) {
      if (eq > valueLine && L.canRaise) return raiseTo(tier >= 3 ? (eq > 0.88 ? 1 : eq > 0.75 ? 0.75 : 0.5) : tier >= 2 ? (eq > 0.8 ? 0.75 : 0.5 + Math.random() * 0.25) : 0.6);
      if (tier >= 2 && draw && L.canRaise && r < 0.35 + pers.aggr * 0.3) return raiseTo(0.55); // 세미블러핑
      const bluffF = tier === 1 ? pers.bluff * 0.12 : tier === 2 ? pers.bluff * 0.25 : 0.12 + pers.bluff * 0.15;
      // 마스터는 일대일에서만, 가장 약한 패로 블러핑해 가치 베팅과 섞는다
      const bluffOK = tier >= 3 ? multi === 1 && eq < 0.2 : multi <= 2 && eq < 0.25;
      if (L.canRaise && bluffOK && r < bluffF) return raiseTo(tier >= 3 ? 0.66 : 0.6);
      return { type: 'check' };
    }
    // 베팅을 마주했을 때
    const need = potOdds + (tier === 1 ? 0.05 : 0.02) - (draw && st.street < 3 ? 0.04 : 0);
    if (eq > Math.max(valueLine + 0.15, 0.7) && L.canRaise && r < 0.55 + pers.aggr * 0.3) return raiseTo(0.7);
    if (eq >= need) return call();
    // 마스터: 공격적인 상대에게는 조금 더 넓게 버틴다
    if (tier >= 3 && ctx.models) { const m = ctx.models.get(st.lastAggr); if (m && m.hands >= 8 && m.bets / Math.max(1, m.bets + m.calls) > 0.55 && eq >= need - 0.06) return call(); }
    if (tier >= 3 && L.canRaise && draw && multi === 1 && r < 0.12) return raiseTo(0.8);
    return { type: 'fold' };
  }
  function avgRead(ctx, opps) { let s = 0, n = 0; opps.forEach(j => { const v = ctx.read(j); if (v != null) { s += v; n++; } }); return n ? s / n : 0; }
  // 다음 카드로 완성될 수 있는 카드 수(대략): 플러시 드로우 9, 양방향 스트레이트 8, 거트샷 4
  function drawOuts(hole, board) {
    const cs = hole.concat(board), suits = [0, 0, 0, 0];
    cs.forEach(c => suits[c & 3]++);
    let outs = Math.max(...suits) === 4 ? 9 : 0;
    let mask = 0; cs.forEach(c => { mask |= 1 << (c >> 2); }); if (mask & (1 << 14)) mask |= 2;
    let open = 0, gut = 0;
    for (let lo = 1; lo <= 10; lo++) {
      const w = (mask >> lo) & 31, bits = popc(w);
      if (bits === 4) { if (w === 15 || w === 30) open = 1; else gut = 1; }
    }
    outs += open ? 8 : gut ? 4 : 0;
    return outs;
  }
  function popc(x) { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; }

  // 사람이 볼 수 있는 대략적인 패 강도(0~1): 표정이 새는 정도와 이모지 판정에 쓴다
  function strength(st, i, samples) {
    const p = st.P[i];
    if (st.street === 0) return 1 - pct(p.hole);
    const opps = active(st).filter(j => j !== i).length || 1;
    return equity(p.hole, st.board, Array(opps).fill(1), samples || 80);
  }

  // ---------- 올인 런아웃 승률(모두의 패를 알 때, TV 그래픽용) ----------
  // holes: 자리마다 [a,b] 또는 null(폴드). 남은 카드가 2장 이하면 전부 세고, 아니면 표본
  function runoutEquity(holes, board, samples) {
    const live = holes.map((h, i) => (h ? i : -1)).filter(i => i >= 0);
    const used = new Set(board); holes.forEach(h => h && h.forEach(c => used.add(c)));
    const rest = fullDeck().filter(c => !used.has(c));
    const need = 5 - board.length, share = holes.map(() => 0);
    let n = 0;
    const score = bd => {
      let best = -1, ws = [];
      for (const i of live) { const v = evaluate(holes[i].concat(bd)); if (v > best) { best = v; ws = [i]; } else if (v === best) ws.push(i); }
      ws.forEach(i => { share[i] += 1 / ws.length; }); n++;
    };
    if (need === 0) score(board);
    else if (need === 1) rest.forEach(c => score(board.concat([c])));
    else if (need === 2) { for (let a = 0; a < rest.length; a++) for (let b = a + 1; b < rest.length; b++) score(board.concat([rest[a], rest[b]])); }
    else {
      const r = rest.slice();
      for (let s = 0; s < (samples || 1500); s++) {
        for (let k = 0; k < need; k++) { const j = k + Math.floor(Math.random() * (r.length - k)); const t = r[k]; r[k] = r[j]; r[j] = t; }
        score(board.concat(r.slice(0, need)));
      }
    }
    return share.map(v => v / Math.max(1, n));
  }

  // ---------- 대회 판단(캐시 게임 AI는 그대로, 대회에서만 겹쳐 쓴다) ----------
  // ctx.tourney = {bubble: 0..1(상금권 직전일수록 1), stackRank: 0..1(1이면 칩 리더)}
  // 10BB 이하: 올인 아니면 폴드(자리·패 순위). Pro·Master는 버블에서 ICM처럼 더 조이고, 칩이 많으면 더 압박한다
  function decideTourney(st, i, ctx) {
    const p = st.P[i], L = legal(st, i), tier = ctx.tier, T = ctx.tourney || {};
    const stackBB = (p.chips + p.bet) / st.bb;
    const icm = tier >= 2 ? (T.bubble || 0) : 0;
    const big = (T.stackRank || 0.5) > 0.7;
    if (st.street === 0 && stackBB <= 10) {
      const h = pct(p.hole);
      const nLeft = active(st).length;
      const late = i === st.button || ((i - st.button + st.n) % st.n) / st.n > 0.6;
      if (L.toCall === 0 && !L.canRaise) return { type: 'check' };
      if (st.preRaises === 0) {
        // 먼저 미는 범위: 짧을수록, 늦은 자리일수록, 사람이 적을수록 넓다
        let w = 0.12 + (10 - stackBB) * 0.035 + (late ? 0.12 : 0) + (6 - nLeft) * 0.03 - icm * 0.12 + (big ? 0.05 : 0);
        if (tier === 0) w = 0.18;
        if (h < w) return L.canRaise ? { type: 'raise', to: L.maxTo } : { type: 'call' };
        return L.check ? { type: 'check' } : { type: 'fold' };
      }
      // 누가 이미 밀었다: 콜 범위는 좁다
      const price = L.toCall / Math.max(1, p.chips + p.bet);
      const w = 0.08 + (price < 0.35 ? 0.06 : 0) + (stackBB < 4 ? 0.1 : 0) - icm * 0.05;
      if (h < w) return L.canRaise && L.maxTo > st.cur ? { type: 'raise', to: L.maxTo } : { type: 'call' };
      return L.check ? { type: 'check' } : { type: 'fold' };
    }
    const a = decide(st, i, ctx);
    if (icm > 0.3 && !big && st.street >= 0) {
      // 버블: 큰 콜은 한 번 더 따진다(상금 가치)
      if (a.type === 'call' && L.toCall > (p.chips + p.bet) * 0.3) {
        const s = st.street === 0 ? 1 - pct(p.hole) : strength(st, i, 120);
        if (s < 0.62 + icm * 0.25) return { type: 'fold' };
      }
    }
    if (big && icm > 0.3 && L.check && L.canRaise && Math.random() < 0.25 * icm) return { type: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, Math.round((st.cur + potSize(st) * 0.6) / st.bb) * st.bb)) };
    return a;
  }

  CL.holdemEngine = { runoutEquity, decideTourney, evaluate, handName, catOf, pct, equity, newHand, legal, act, active, potSize, decide, strength, newModel, toCard, toInt, fullDeck, drawOuts };
})();
