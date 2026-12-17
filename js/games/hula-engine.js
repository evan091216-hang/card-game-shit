// 훌라 규칙 엔진 + AI (화면과 분리, node 테스트에서 그대로 돈다)
// 규칙: docs/HANDOFF.md §4 훌라. 2~5인, 52장, 7장씩, 스톱 없음, 땡큐, 훌라, 포세븐(선택)
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, C = CL.cards;

  // ---------- 카드 값 ----------
  const PTS = c => (c.r === 7 ? 14 : c.r);           // A=1, J=11, Q=12, K=13, 7=14
  const SUIT_ORD = { S: 4, D: 3, H: 2, C: 1 };       // ♠ > ◆ > ♥ > ♣
  const HI = c => (c.r === 1 ? 14 : c.r);            // 동점 비교용: A가 가장 높다
  const byRankDesc = (a, b) => HI(b) - HI(a) || SUIT_ORD[b.s] - SUIT_ORD[a.s];

  // ---------- 조합 판정 ----------
  function consecutive(rs) { for (let i = 1; i < rs.length; i++) if (rs[i] !== rs[i - 1] + 1) return false; return true; }
  // 같은 무늬 연속인지: A는 1(A-2-3) 또는 14(Q-K-A)로 쓸 수 있고, K-A-2처럼 돌아가지는 않는다
  function runOrder(cards) {
    if (!cards.length || cards.some(c => c.s !== cards[0].s)) return null;
    const rs = cards.map(c => c.r).sort((a, b) => a - b);
    if (consecutive(rs)) return rs;
    if (rs[0] === 1) { const hs = rs.slice(1).concat(14); if (consecutive(hs)) return hs; }
    return null;
  }
  // 바닥에 있을 수 있는 조합인지 (7 한 장에 붙여 만든 2장짜리도 포함)
  function kind(cards) {
    const n = cards.length;
    if (!n) return null;
    if (cards.every(c => c.r === cards[0].r)) {
      if (n >= 3 && n <= 4) return 'set';
      if (cards[0].r === 7 && n <= 4) return n === 1 ? 'seven' : 'set';
      return null;
    }
    if (runOrder(cards) && (n >= 3 || (n === 2 && cards.some(c => c.r === 7)))) return 'run';
    return null;
  }
  // 새로 등록할 수 있는 조합: 같은 숫자 3~4장, 같은 무늬 연속 3장 이상, 7 한 장
  function isNewMeld(cards) {
    const k = kind(cards);
    if (k === 'seven') return true;
    if (k === 'set') return cards.length >= 3;
    if (k === 'run') return cards.length >= 3;
    return false;
  }
  function sortMeld(cards) {
    const ro = runOrder(cards);
    if (ro && cards.length > 1 && !cards.every(c => c.r === cards[0].r)) {
      const hiA = ro[ro.length - 1] === 14;
      return cards.slice().sort((a, b) => (a.r === 1 && hiA ? 14 : a.r) - (b.r === 1 && hiA ? 14 : b.r));
    }
    return cards.slice().sort((a, b) => SUIT_ORD[b.s] - SUIT_ORD[a.s]);
  }
  const canAttach = (meld, c) => !!kind(meld.cards.concat([c]));

  // ---------- 손패에서 조합 찾기 ----------
  // 가능한 새 조합 후보를 모두 만든다
  function candidates(hand) {
    const out = [];
    const byR = {}, byS = {};
    hand.forEach(c => { (byR[c.r] = byR[c.r] || []).push(c); (byS[c.s] = byS[c.s] || []).push(c); });
    Object.values(byR).forEach(g => {
      if (g.length >= 3) {
        if (g.length === 4) out.push(g.slice());
        for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) for (let d = b + 1; d < g.length; d++) out.push([g[a], g[b], g[d]]);
      }
    });
    Object.values(byS).forEach(g => {
      // A를 1과 14 양쪽으로 놓고 연속 구간을 찾는다
      const slots = {};
      g.forEach(c => { slots[c.r] = c; if (c.r === 1) slots[14] = c; });
      for (let lo = 1; lo <= 12; lo++) {
        if (!slots[lo]) continue;
        const seq = [slots[lo]];
        for (let r = lo + 1; r <= 14 && slots[r]; r++) {
          if (seq.includes(slots[r])) break;
          seq.push(slots[r]);
          if (seq.length >= 3) out.push(seq.slice());
        }
      }
    });
    hand.forEach(c => { if (c.r === 7) out.push([c]); });
    return out;
  }
  // 겹치지 않게 골라 점수를 가장 많이 덜어 내는 조합 묶음
  function bestPartition(hand, must) {
    const cands = candidates(hand), used = new Set();
    const init = () => ({ melds: [], covered: 0, n: 0 });
    let best = init();
    function dfs(start, melds, covered, n) {
      if (covered > best.covered || (covered === best.covered && n > best.n)) best = { melds: melds.slice(), covered, n };
      for (let k = start; k < cands.length; k++) {
        const m = cands[k];
        if (m.some(c => used.has(c))) continue;
        m.forEach(c => used.add(c)); melds.push(m);
        dfs(k + 1, melds, covered + m.reduce((s, c) => s + PTS(c), 0), n + m.length);
        melds.pop(); m.forEach(c => used.delete(c));
      }
    }
    if (!must) { dfs(0, [], 0, 0); return best; }
    // must 카드를 꼭 포함하는 조합 하나를 먼저 고르고 나머지를 최선으로
    let top = null;
    cands.filter(m => m.includes(must)).forEach(m => {
      best = init();
      m.forEach(c => used.add(c));
      dfs(0, [], 0, 0);
      m.forEach(c => used.delete(c));
      const val = best.covered + m.reduce((s, c) => s + PTS(c), 0);
      if (!top || val > top.covered) top = { melds: [m].concat(best.melds), covered: val, n: best.n + m.length, first: m };
    });
    return top;
  }

  // ---------- 판 ----------
  function newGame(n, opts) {
    opts = opts || {};
    const deck = C.makeDeck(1, false);
    const hands = [];
    for (let i = 0; i < n; i++) hands.push(deck.splice(-7, 7));
    const first = opts.first == null ? U.randInt(0, n - 1) : opts.first;
    return {
      n, hands, deck, discard: [], discBy: [], melds: [], reg: Array(n).fill(false), regAtStart: Array(n).fill(false),
      sevens: Array(n).fill(0), turn: first, phase: 'draw', turns: 0, finished: -1, endReason: null,
      lastDisc: null, fourSeven: !!opts.fourSeven, tells: [], firstTurn: true,
    };
  }
  const next = (g, i) => (i + 1) % g.n;
  const handPts = (g, i) => g.hands[i].reduce((s, c) => s + PTS(c), 0) * (g.reg[i] ? 1 : 2);

  function take(g, i, ids) {
    const h = g.hands[i], out = [];
    ids.forEach(id => { const k = h.findIndex(c => c.id === id); if (k < 0) throw new Error('손에 없는 카드'); out.push(h.splice(k, 1)[0]); });
    return out;
  }
  function checkFourSeven(g, i) {
    if (!g.fourSeven || g.finished >= 0) return false;
    if (g.hands[i].filter(c => c.r === 7).length + g.sevens[i] >= 4) { g.finished = i; g.endReason = 'fourSeven'; return true; }
    return false;
  }
  function checkOut(g, i) {
    if (g.hands[i].length) return false;
    g.finished = i; g.endReason = g.regAtStart[i] ? 'out' : 'hula';
    return true;
  }

  // 차례 시작: 더미에서 1장. 더미가 비었으면 판이 끝난다
  function draw(g, i) {
    if (g.phase !== 'draw' || g.turn !== i) throw new Error('뽑을 차례가 아님');
    if (!g.deck.length) { g.finished = rankOrder(g)[0]; g.endReason = 'exhaust'; return null; }
    const c = g.deck.pop();
    g.hands[i].push(c);
    g.regAtStart[i] = g.reg[i];
    g.phase = 'act'; g.lastDisc = null;
    checkFourSeven(g, i);
    return c;
  }
  function meld(g, i, ids) {
    if (g.phase !== 'act' || g.turn !== i) throw new Error('등록할 차례가 아님');
    const cards = g.hands[i].filter(c => ids.includes(c.id));
    if (cards.length !== ids.length || !isNewMeld(cards)) throw new Error('등록할 수 없는 조합');
    take(g, i, ids);
    const m = { cards: sortMeld(cards), owner: i, id: g.melds.length };
    g.melds.push(m);
    g.reg[i] = true;
    g.sevens[i] += cards.filter(c => c.r === 7).length;
    checkOut(g, i);
    return m;
  }
  function attach(g, i, id, mi) {
    if (g.phase !== 'act' || g.turn !== i) throw new Error('붙일 차례가 아님');
    if (!g.reg[i]) throw new Error('먼저 등록해야 붙일 수 있음');
    const c = g.hands[i].find(x => x.id === id), m = g.melds[mi];
    if (!c || !m || !canAttach(m, c)) throw new Error('붙일 수 없는 카드');
    take(g, i, [id]);
    m.cards = sortMeld(m.cards.concat([c]));
    if (c.r === 7) g.sevens[i]++;
    checkOut(g, i);
    return m;
  }
  function discard(g, i, id) {
    if (g.phase !== 'act' || g.turn !== i) throw new Error('버릴 차례가 아님');
    const [c] = take(g, i, [id]);
    g.discard.push(c); g.discBy.push(i);
    g.turns++;
    if (checkOut(g, i)) return c;
    g.lastDisc = { card: c, by: i };
    g.turn = next(g, i); g.phase = 'draw'; g.firstTurn = false;
    return c;
  }
  // 땡큐로 등록할 수 있는 조합들 (버려진 카드 + 내 손패)
  function thankOptions(g, j) {
    if (!g.lastDisc || g.lastDisc.by === j || g.finished >= 0) return [];
    const c = g.lastDisc.card;
    return candidates(g.hands[j].concat([c])).filter(m => m.includes(c));
  }
  // 땡큐: 방금 버려진 카드를 가져와 바로 등록하고, 차례가 이 사람에게 넘어온다 (뽑지 않고 등록·붙이기 후 버리기)
  function thank(g, j, ids) {
    const c = g.lastDisc && g.lastDisc.card;
    if (!c || g.lastDisc.by === j) throw new Error('땡큐할 수 없음');
    const mine = g.hands[j].filter(x => ids.includes(x.id));
    if (mine.length !== ids.length || !isNewMeld(mine.concat([c]))) throw new Error('땡큐 조합이 아님');
    g.discard.pop(); g.discBy.pop();
    g.regAtStart[j] = g.reg[j];
    g.turn = j; g.phase = 'act'; g.lastDisc = null;
    g.hands[j].push(c);
    const m = meld(g, j, ids.concat([c.id]));
    if (g.finished < 0) checkFourSeven(g, j);
    return m;
  }

  // ---------- 끝 ----------
  // 순위: 손패 점수 낮은 순, 같으면 가장 높은 카드가 높은 사람이 앞(A>K>…>2, 무늬 ♠>◆>♥>♣, 다음 카드…)
  function tieCmp(g, a, b) {
    const ha = g.hands[a].slice().sort(byRankDesc), hb = g.hands[b].slice().sort(byRankDesc);
    for (let k = 0; k < Math.max(ha.length, hb.length); k++) {
      if (!ha[k]) return 1; if (!hb[k]) return -1;
      const d = byRankDesc(ha[k], hb[k]);
      if (d) return d;
    }
    return 0;
  }
  function rankOrder(g) {
    const idx = g.hands.map((h, k) => k).sort((a, b) => handPts(g, a) - handPts(g, b) || tieCmp(g, a, b));
    if (g.finished >= 0 && g.endReason !== 'exhaust') { idx.splice(idx.indexOf(g.finished), 1); idx.unshift(g.finished); }
    return idx;
  }
  // 정산(입장료 풀만): 털거나 훌라·포세븐으로 끝나면 승자가 풀 전부, 훌라는 풀만큼 보너스.
  // 더미가 바닥나면 '최고 점수 − 자기 점수'에 비례해 나눈다
  function settle(g, pool) {
    const out = Array(g.n).fill(0);
    let bonus = 0;
    if (g.endReason !== 'exhaust') {
      out[g.finished] = pool;
      if (g.endReason === 'hula') bonus = pool;
      return { shares: out, bonus };
    }
    const sc = g.hands.map((h, i) => handPts(g, i));
    const mx = Math.max.apply(null, sc);
    const w = sc.map(s => mx - s), tot = w.reduce((a, b) => a + b, 0);
    if (!tot) { const each = Math.floor(pool / g.n); out.fill(each); out[rankOrder(g)[0]] += pool - each * g.n; return { shares: out, bonus }; }
    let given = 0;
    w.forEach((x, i) => { out[i] = Math.floor(pool * x / tot); given += out[i]; });
    out[rankOrder(g)[0]] += pool - given;
    return { shares: out, bonus };
  }

  // ---------- AI ----------
  // 아직 못 본 카드(내 손패·버린 더미·바닥 조합을 뺀 나머지)
  function unseen(g, i) {
    const seen = new Set();
    g.hands[i].forEach(c => seen.add(c.s + c.r));
    g.discard.forEach(c => seen.add(c.s + c.r));
    g.melds.forEach(m => m.cards.forEach(c => seen.add(c.s + c.r)));
    const out = new Set();
    C.SUITS.forEach(s => { for (let r = 1; r <= 13; r++) if (!seen.has(s + r)) out.add(s + r); });
    return out;
  }
  const has = (set, s, r) => set.has(s + (r === 14 ? 1 : r));
  // 이 카드를 남겨 두면 조합이 될 가능성 (짝·연속 후보와 남은 아웃 수)
  function keepValue(c, hand, un) {
    let v = 0;
    const same = hand.filter(x => x !== c && x.r === c.r).length;
    if (same >= 1) v += 0.9 + (C.SUITS.filter(s => s !== c.s && has(un, s, c.r)).length) * 0.6 * (same >= 2 ? 0.2 : 1);
    const rr = [c.r].concat(c.r === 1 ? [14] : []);
    rr.forEach(r => {
      [-2, -1, 1, 2].forEach(d => {
        const nb = hand.find(x => x !== c && x.s === c.s && (x.r === r + d || (x.r === 1 && r + d === 14)));
        if (!nb) return;
        // 사이가 한 칸이면 가운데 1장, 붙어 있으면 양 끝 2장이 아웃
        const outs = Math.abs(d) === 2 ? [r + d / 2] : [Math.min(r, r + d) - 1, Math.max(r, r + d) + 1];
        const live = outs.filter(o => o >= 1 && o <= 14 && has(un, c.s, o)).length;
        v += 0.5 + live * 0.55;
      });
    });
    return v;
  }
  // 이 카드를 버리면 남이 땡큐할 가능성
  function danger(g, i, c, un, ctx) {
    if (c.r === 7) return 1;
    const U2 = Math.max(4, un.size);
    let d = 0;
    for (let j = 0; j < g.n; j++) {
      if (j === i) continue;
      const h = g.hands[j].length, p2 = (h / U2) * ((h - 1) / (U2 - 1));
      let pairs = 0;
      const sr = C.SUITS.filter(s => s !== c.s && has(un, s, c.r)).length;
      pairs += sr * (sr - 1) / 2;
      const rr = [c.r].concat(c.r === 1 ? [14] : []);
      rr.forEach(r => { [[-2, -1], [-1, 1], [1, 2]].forEach(([a, b]) => { if (r + a >= 1 && r + b <= 14 && has(un, c.s, r + a) && has(un, c.s, r + b)) pairs++; }); });
      // 그 사람이 비슷한 카드를 버렸다면 덜 위험하다
      let mem = 1;
      if (ctx.tier >= 3) g.discard.forEach((x, k) => { if (g.discBy[k] === j && (x.r === c.r || (x.s === c.s && Math.abs(x.r - c.r) <= 2))) mem *= 0.7; });
      let pj = Math.min(1, pairs * p2) * mem;
      if (ctx.interest) pj = U.clamp(pj + ctx.interest(j, c) * 0.35, 0, 1);
      d += pj * (j === next(g, i) ? 1.15 : 1);
    }
    return Math.min(1, d);
  }

  // 등급별 가중치 (tests/hula.js 시뮬레이션으로 정함)
  const AIW = [
    { keep: 0, danger: 0, hold: 0, lap: 0.02 },
    { keep: 3.2, danger: 0, hold: 0 },
    { keep: 13, danger: 3, hold: 0 },
    { keep: 35, danger: 3, hold: 0 },
  ];
  // AI 한 차례의 행동(뽑은 뒤): [{t:'meld',ids}|{t:'attach',id,m}|{t:'discard',id}] 를 돌려준다
  // ctx: {tier, pers, interest:(j, card)=>-1..1}
  function aiPlan(g, i, ctx) {
    const tier = ctx.tier, hand = g.hands[i].slice(), acts = [];
    const W = Object.assign({}, AIW[tier], ctx.w);
    const deckFrac = g.deck.length / 38;
    const part = bestPartition(hand);
    const inMeld = new Set(); part.melds.forEach(m => m.forEach(c => inMeld.add(c)));
    let dead = hand.filter(c => !inMeld.has(c));
    const allOut = dead.length <= 1;
    // 등록할지: 훌라를 노릴 수 있으면 한 번에, 아니면 등급별 판단
    let doMeld;
    if (allOut) doMeld = true;
    else if (tier === 0) doMeld = Math.random() < 0.55;
    else if (W.hold && !g.reg[i]) doMeld = !(dead.length <= W.hold && deckFrac > 0.55 && part.melds.length);
    else doMeld = true;
    let regNow = g.reg[i];
    const shadow = g.melds.map(m => ({ cards: m.cards.slice() }));
    if (doMeld) {
      part.melds.forEach(m => {
        // 비기너는 조합을 가끔 놓친다
        if (tier === 0 && Math.random() < 0.2 && !allOut) { m.forEach(c => dead.push(c)); return; }
        acts.push({ t: 'meld', ids: m.map(c => c.id) }); regNow = true;
        shadow.push({ cards: m.slice() });
      });
    }
    // 붙이기: 등록했으면 바닥(남의 것 포함)에 붙일 수 있는 카드를 붙인다
    if (regNow) {
      let changed = true;
      while (changed) {
        changed = false;
        for (const c of dead.slice().sort((a, b) => PTS(b) - PTS(a))) {
          if (tier === 0 && Math.random() < 0.35) continue;
          const mi = shadow.findIndex(m => canAttach(m, c));
          if (mi < 0) continue;
          acts.push({ t: 'attach', id: c.id, m: mi, card: c });
          shadow[mi].cards.push(c);
          dead = dead.filter(x => x !== c);
          changed = true;
          break;
        }
      }
    }
    // 다 털었으면 끝
    const gone = new Set();
    acts.forEach(a => { if (a.t === 'meld') a.ids.forEach(x => gone.add(x)); else gone.add(a.id); });
    const remain = hand.filter(c => !gone.has(c.id));
    if (!remain.length) return acts;
    // 버릴 카드: 조합에 안 든 카드 중에서 (등록을 미뤘으면 조합 카드는 남긴다)
    const pool = dead.length ? dead : remain;
    let pick;
    if (tier === 0) {
      pick = U.weighted(pool, pool.map(c => 1 + PTS(c) / 7));
    } else {
      const un = unseen(g, i);
      const restHand = hand.filter(c => pool.includes(c));
      let bestS = -1e9;
      const late = 1 - deckFrac;
      // 한 수 앞보기(프로·마스터): 이 카드를 버리고 다음에 못 본 카드 1장을 뽑았을 때 남는 점수의 기댓값
      const unList = W.la ? [...un].map(k => ({ s: k[0], r: +k.slice(1) })) : null;
      const board = W.la ? shadow : null;
      const deadPts = (cards) => {
        const p = bestPartition(cards);
        const inM = new Set(); p.melds.forEach(m => m.forEach(c => inM.add(c)));
        let rest = 0;
        cards.forEach(c => { if (!inM.has(c) && !((regNow || W.la > 1) && board.some(m => canAttach(m, c)))) rest += 1 + PTS(c) * W.lap; });
        return rest;
      };
      pool.forEach(c => {
        if (W.la) {
          const rest = hand.filter(x => x !== c && !gone.has(x.id));
          let ev = 0;
          unList.forEach(u => { ev += deadPts(rest.concat([u])); });
          ev /= Math.max(1, unList.length);
          let s = -ev;
          if (W.danger) s -= danger(g, i, c, un, ctx) * W.danger;
          s += (Math.random() - 0.5) * 0.3;
          if (s > bestS) { bestS = s; pick = c; }
          return;
        }
        let s = PTS(c) * (0.5 + late * 0.6) * (regNow ? 1 : 1.4);
        s -= keepValue(c, restHand, un) * W.keep * (1 - late * 0.5);
        if (W.danger) s -= danger(g, i, c, un, ctx) * W.danger;
        // 아직 등록 전이면 바닥 조합에 붙일 수 있는 카드는 나중에 공짜로 털 수 있으니 남긴다
        if (W.akeep && !regNow && g.melds.some(m => canAttach(m, c))) s -= W.akeep;
        else if (c.r === 7) s -= 20;
        s += (Math.random() - 0.5) * [0, 3, 1.5, 0.6][tier];
        if (s > bestS) { bestS = s; pick = c; }
      });
    }
    acts.push({ t: 'discard', id: pick.id });
    return acts;
  }

  // 땡큐할지: 가져오면 점수가 나아지는지 본다. 돌려주는 값: 손패에서 낼 카드 id 목록 또는 null
  function aiThank(g, j, ctx) {
    const opts = thankOptions(g, j);
    if (!opts.length) return null;
    const tier = ctx.tier;
    if (Math.random() > [0.55, 0.9, 1, 1][tier]) return null;
    const c = g.lastDisc.card, hand = g.hands[j];
    const before = bestPartition(hand);
    const after = bestPartition(hand.concat([c]), c);
    if (!after) return null;
    // 훌라를 노리던 마스터는 거의 다 됐을 때 땡큐로 등록을 서두르지 않는다 (단 손을 털 수 있으면 받는다)
    const deadAfter = hand.length + 1 - after.n;
    if (tier === 3 && !g.reg[j] && deadAfter > 1 && hand.length - before.n <= 1 && g.deck.length > 20) return null;
    if (tier >= 1 && after.covered - PTS(c) < before.covered - 3 && deadAfter > 1) return null;
    return after.first.filter(x => x !== c).map(x => x.id);
  }

  // 남이 버린 카드가 이 사람에게 쓸모 있는지 (표정 텔의 근거): 땡큐 가능 2, 짝·연속 후보 1, 없음 0
  function wants(g, j, c) {
    if (thankOptions(g, j).length) return 2;
    const h = g.hands[j];
    if (h.some(x => x.r === c.r) || h.some(x => x.s === c.s && Math.abs(x.r - c.r) <= 1)) return 1;
    return 0;
  }

  // 표정 단서 기록: 버려진 카드에 누가 관심을 보였는지 (honest=false면 일부러 지은 가짜 표정)
  function noteTell(g, j, card, v, honest) {
    g.tells.push({ j, card, v, honest, at: g.turns });
    if (g.tells.length > 60) g.tells.shift();
  }
  // 관찰자가 읽은 j의 관심: 비슷한 카드(같은 숫자, 같은 무늬 ±2)에 관심을 보였으면 +
  // 판단력이 높을수록(등급) 가짜 표정을 알아채 뒤집어 읽는다
  function interest(g, tier, j, c, judge) {
    const detect = (judge == null ? 0.6 : judge / 100) * [0.25, 0.45, 0.65, 0.85][tier];
    let s = 0;
    g.tells.forEach(t => {
      if (t.j !== j || g.turns - t.at > g.n * 2) return;
      const rel = t.card.r === c.r ? 1 : (t.card.s === c.s && Math.abs(t.card.r - c.r) <= 2 ? 0.8 : 0);
      if (!rel) return;
      let v = t.v;
      if (!t.honest && Math.random() < detect) v = -v;
      s += v * rel;
    });
    return U.clamp(s, -1, 1);
  }

  CL.hulaEngine = {
    noteTell, interest,
    PTS, HI, SUIT_ORD, kind, isNewMeld, runOrder, sortMeld, canAttach, candidates, bestPartition,
    newGame, draw, meld, attach, discard, thankOptions, thank, handPts, rankOrder, settle, next,
    AIW, aiPlan, aiThank, wants, unseen, keepValue, danger,
  };
})();
