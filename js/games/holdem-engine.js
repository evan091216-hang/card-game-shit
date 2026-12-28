// 텍사스 홀덤 규칙 엔진 (화면과 분리: 브라우저와 node 시험에서 같이 쓴다)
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
    const st = { P, n, button, sb, bb, deck, board: [], street: 0, cur: 0, minRaise: bb, toAct: -1, need: new Set(), lastAggr: -1, done: false, log: [], hist: [], preRaises: 0 };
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
    // 공개된 행동 기록(AI가 상대 범위를 추정할 때 쓴다. 규칙에는 영향 없음)
    let behind = 0; st.need.forEach(j => { if (j !== i) behind++; });
    st.hist.push({ i, s: st.street, t: a.type, cur: st.cur, bet: p.bet, pot: potSize(st), lvl: st.preRaises, behind, stack: p.chips + p.bet, to: 0 });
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
    { const h = st.hist[st.hist.length - 1]; h.to = p.bet; if (h.t === 'raise' && p.bet <= h.cur) h.t = 'call'; if (h.t === 'call' && h.bet === h.cur) h.t = 'check'; }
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

  // 판단(decide, decideTourney, newModel 등)은 holdem-ai.js가 여기에 붙인다
  CL.holdemEngine = { runoutEquity, evaluate, handName, catOf, pct, equity, newHand, legal, act, active, potSize, strength, toCard, toInt, fullDeck, drawOuts };
})();
