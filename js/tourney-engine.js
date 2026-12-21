// 대회 엔진(순수 함수): 참가자 뽑기, 자리 배정, 레벨, 테이블 합치기, 탈락, 상금·바운티, 다른 테이블 빠른 계산.
// 화면과 분리되어 node 테스트(tests/tourney.js)에서 그대로 돈다. 상태는 순수 JSON이라 그대로 저장·복원(이어 하기)한다.
(function () {
  'use strict';
  const CL = window.CL = window.CL || {};
  const D = () => CL.tourData;
  const SEATS = 6;
  const SKILL = [0.9, 1.0, 1.1, 1.22];
  // 테이블 크기: 헤즈업 2명, 쇼트핸드 4명, 나머지 6명
  const sizeOf = T => T.size || SEATS;

  // ---------- 참가자 뽑기 ----------
  // AI는 참가비의 5배 이상 가진 사람 중에서, 참가비가 비쌀수록 높은 등급이 많이 온다.
  // 모자라면 코인이 많은 순서로 '후원 출전'(보장 상금, 하우스가 낸다)으로 채운다.
  // roster: [{id, tier, pers}], coinsOf(id) → 코인, rng: () → 0..1
  function pickField(ev, roster, coinsOf, n, rng, exclude) {
    const ex = new Set(exclude || []);
    const cost = ev.buyin + ev.fee;
    const stakes = Math.min(1, Math.log10(Math.max(100, ev.buyin)) / 5); // 0.4(300)~1(100k)
    const rich = roster.filter(c => !ex.has(c.id) && coinsOf(c.id) >= cost * 5);
    const out = [], sponsored = [];
    const pool = rich.slice();
    while (out.length < n && pool.length) {
      const w = pool.map(c => 1 + c.tier * stakes * 1.6 + (c.pers ? c.pers.aggr * 0.3 : 0));
      let r = rng() * w.reduce((a, b) => a + b, 0), k = 0;
      for (; k < pool.length - 1; k++) { r -= w[k]; if (r <= 0) break; }
      out.push(pool[k].id); pool.splice(k, 1);
    }
    if (out.length < n) {
      const rest = roster.filter(c => !ex.has(c.id) && !out.includes(c.id)).sort((a, b) => coinsOf(b.id) - coinsOf(a.id) || b.tier - a.tier);
      for (const c of rest) { if (out.length >= n) break; out.push(c.id); if (coinsOf(c.id) < cost) sponsored.push(c.id); }
    }
    return { ids: out, sponsored };
  }

  // ---------- 대회 만들기 ----------
  // opts: {evId, stopId, season, format, field:[AI id], human: bool, tierOf(id), rng}
  function create(opts) {
    const ev = D().EV[opts.evId];
    const rng = opts.rng || Math.random;
    const ids = opts.field.slice();
    if (opts.human) ids.push(0);
    const players = {};
    const fmt = opts.format || null;
    const bountyOn = fmt === 'bounty' || !!ev.bounty;
    ids.forEach(id => {
      const tier = id === 0 ? 2 : opts.tierOf(id);
      players[id] = { id, chips: ev.stack, tier, skill: id === 0 ? 1.05 : SKILL[tier] * (0.95 + rng() * 0.1), alive: true, place: 0, prize: 0, bounty: bountyOn ? Math.floor(ev.buyin / 2) : 0, bountyWon: 0, mystery: 0, ko: 0, re: 0, ticket: false };
    });
    const T = {
      v: 1, evId: ev.id, stopId: opts.stopId || null, season: opts.season || null, format: fmt, game: ev.game,
      entries: ids.length, size: fmt === 'headsup' ? 2 : fmt === 'shorthanded' ? 4 : SEATS, stack: ev.stack, hpl: D().handsPerLevel(ev, fmt), hand: 0, level: 1,
      players, tables: [], nextTable: 1, humanTable: null, order: [], btn: {}, done: false, winner: null, log: [],
      bountyOn, mysteryOn: !!ev.mystery, envelopes: [], sat: ev.sat || null,
    };
    seat(T, rng);
    recalcPrizes(T, rng);
    return T;
  }

  // 자리 배정: 무작위로 섞어 6인 테이블에 고르게
  function seat(T, rng) {
    const ids = Object.keys(T.players).map(Number);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const nt = Math.ceil(ids.length / sizeOf(T));
    T.tables = Array.from({ length: nt }, () => ({ id: T.nextTable++, seats: [] }));
    ids.forEach((id, k) => T.tables[k % nt].seats.push(id));
    T.tables.forEach(t => { T.btn[t.id] = Math.floor(rng() * t.seats.length); });
    const ht = T.tables.find(t => t.seats.includes(0));
    T.humanTable = ht ? ht.id : null;
  }

  // 상금 풀(참가비의 상금 몫 × 참가 수)과 상금표. 바운티·미스터리면 절반이 현상금으로 간다
  function recalcPrizes(T, rng) {
    const ev = D().EV[T.evId];
    const full = T.entries * ev.buyin;
    const bountyPart = (T.bountyOn || T.mysteryOn) ? Math.floor(full / 2) : 0;
    T.pool = full - bountyPart;
    T.bountyPool = bountyPart;
    T.paid = D().paidCount(T.entries);
    if (T.sat) {
      // 위성: 본 대회 참가권(참가비+수수료 값)을 상위 몇 명에게, 남는 돈은 그다음 순위에게
      const tgt = D().EV[T.sat], seatVal = tgt.buyin + tgt.fee;
      T.tickets = Math.max(1, Math.floor(T.pool / seatVal));
      const left = T.pool - Math.min(T.pool, T.tickets * seatVal);
      T.prizes = Array(T.tickets).fill(seatVal).concat(left > 0 ? [left] : []);
      T.paid = T.prizes.length;
      T.ticketValue = seatVal;
    } else T.prizes = D().payouts(T.entries, T.pool);
    if (T.mysteryOn) {
      // 봉투: 상금권 탈락자 수 + 우승자 몫. 하나는 아주 크다(현상금 풀의 30%)
      const k = Math.max(2, T.paid);
      const big = Math.floor(T.bountyPool * 0.3);
      const rest = T.bountyPool - big;
      const w = Array.from({ length: k - 1 }, () => 0.3 + rng() * rng() * 3);
      const sw = w.reduce((a, b) => a + b, 0);
      const env = w.map(x => Math.floor(rest * x / sw));
      env.push(big);
      env[0] += T.bountyPool - env.reduce((a, b) => a + b, 0);
      for (let i = env.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [env[i], env[j]] = [env[j], env[i]]; }
      T.envelopes = env;
    }
  }

  const alive = T => Object.values(T.players).filter(p => p.alive);
  const aliveCount = T => alive(T).length;
  const blinds = T => D().level(T.level);
  function tableOf(T, id) { return T.tables.find(t => t.seats.includes(id)) || null; }
  function avgStack(T) { const a = alive(T); return a.length ? a.reduce((s, p) => s + p.chips, 0) / a.length : 0; }
  function totalChips(T) { return Object.values(T.players).reduce((s, p) => s + p.chips, 0); }
  function standings(T) {
    const a = alive(T).sort((x, y) => y.chips - x.chips);
    const out = Object.values(T.players).filter(p => !p.alive).sort((x, y) => x.place - y.place);
    return a.concat(out);
  }
  function bubbleInfo(T) {
    const n = aliveCount(T);
    return { left: n, paid: T.paid, toMoney: Math.max(0, n - T.paid), bubble: n > T.paid && n <= T.paid + 3, handForHand: n > T.paid && n <= T.paid + 1, itm: n <= T.paid, ft: n <= sizeOf(T) };
  }
  // AI 판단용 버블 압박(0..1): 상금권 직전일수록, 파이널 테이블 상금 차이가 클수록
  function pressure(T) {
    const n = aliveCount(T);
    if (n > T.paid) return Math.max(0, 1 - (n - T.paid) / (T.paid * 0.3 + 3));
    if (n <= sizeOf(T)) return 0.45;
    return 0.15;
  }

  // ---------- 탈락 처리 ----------
  // list: [{id, start(판 시작 칩), killer}]. 같은 판에 여럿이면 시작 칩이 적은 사람이 낮은 순위
  function eliminate(T, list, rng) {
    if (!list.length) return [];
    list.sort((a, b) => a.start - b.start);
    const out = [];
    for (const e of list) {
      const p = T.players[e.id];
      if (!p || !p.alive) continue;
      const place = aliveCount(T);
      p.alive = false; p.place = place; p.chips = 0;
      p.prize = T.prizes[place - 1] || 0;
      if (T.sat && place <= T.tickets) p.ticket = true;
      T.order.push(e.id);
      const t = tableOf(T, e.id); if (t) t.seats.splice(t.seats.indexOf(e.id), 1);
      const k = e.killer != null ? T.players[e.killer] : null;
      let bounty = 0, mystery = 0;
      if (k && k.alive) {
        k.ko++;
        if (T.bountyOn && p.bounty) { bounty = p.bounty; k.bountyWon += bounty; p.bounty = 0; }
        if (T.mysteryOn && place <= T.paid && T.envelopes.length > 1) {
          const j = Math.floor(rng() * (T.envelopes.length));
          mystery = T.envelopes.splice(j, 1)[0]; k.mystery += mystery;
        }
      }
      out.push({ id: e.id, place, prize: p.prize, killer: e.killer, bounty, mystery, ticket: p.ticket });
    }
    const a = alive(T);
    if (a.length === 1) {
      const w = a[0]; w.place = 1; w.prize = T.prizes[0] || 0; w.alive = true; T.done = true; T.winner = w.id;
      if (T.sat) w.ticket = true;
      if (T.bountyOn) { w.bountyWon += w.bounty; w.bounty = 0; }
      if (T.mysteryOn) { const rest = T.envelopes.reduce((s, v) => s + v, 0); w.mystery += rest; T.envelopes = []; }
      // 재참가가 있었으면 순위를 탈락 순서로 다시 매긴다(상금권은 재참가가 끝난 뒤라 그대로)
      const np = Object.keys(T.players).length;
      T.order.forEach((id, k) => { T.players[id].place = np - k; });
    }
    return out;
  }

  // 재참가: 재참가가 되는 대회에서 4레벨까지 1번
  function canReenter(T, id) { const ev = D().EV[T.evId]; const p = T.players[id]; return !!(ev.re && p && !p.alive && !p.re && T.level <= 4 && !T.done && aliveCount(T) > T.paid); }
  function reenter(T, id, rng) {
    const p = T.players[id];
    // 순위·상금 되돌리기
    T.order.splice(T.order.indexOf(id), 1);
    Object.assign(p, { alive: true, place: 0, prize: 0, chips: T.stack, re: 1, ticket: false });
    if (T.bountyOn) p.bounty = Math.floor(D().EV[T.evId].buyin / 2);
    T.entries++;
    recalcPrizes(T, rng || Math.random);
    const t = T.tables.slice().sort((a, b) => a.seats.length - b.seats.length)[0];
    if (t.seats.length < sizeOf(T)) t.seats.push(id);
    else { const nt = { id: T.nextTable++, seats: [id] }; T.tables.push(nt); T.btn[nt.id] = 0; }
    balance(T, rng || Math.random);
    if (id === 0) T.humanTable = tableOf(T, 0).id;
    return tableOf(T, id).id;
  }

  // ---------- 다른 테이블 빠른 계산(한 판) ----------
  // 블라인드·앤티를 내고, 짧은 스택의 올인·큰 대결·작은 팟 중 하나가 일어난다. 칩은 늘 보존된다.
  function winProb(a, b) { return Math.max(0.3, Math.min(0.7, 0.5 + 0.75 * (a.skill - b.skill) / (a.skill + b.skill))); }
  function simTableHand(T, t, rng) {
    const ids = t.seats.filter(id => T.players[id].alive);
    const k = ids.length;
    if (k < 2) return [];
    const L = blinds(T);
    const bi = (T.btn[t.id] || 0) % k;
    const P = ids.map(id => T.players[id]);
    const start = P.map(p => p.chips);
    const put = P.map(() => 0);
    const pay = (i, amt) => { const a = Math.min(amt, P[i].chips - put[i]); put[i] += a; return a; };
    const sbI = k === 2 ? bi : (bi + 1) % k, bbI = k === 2 ? (bi + 1) % k : (bi + 2) % k;
    pay(bbI, L.ante); pay(sbI, L.sb); pay(bbI, L.bb);
    let winner;
    const shorts = P.map((p, i) => i).filter(i => P[i].chips - put[i] > 0 && start[i] <= L.bb * 12);
    const pick = (arr, w) => { let r = rng() * w.reduce((a, b) => a + b, 0); for (let j = 0; j < arr.length; j++) { r -= w[j]; if (r <= 0) return arr[j]; } return arr[arr.length - 1]; };
    const duel = (a, b, frac) => {
      const eff = Math.min(start[a], start[b]) * frac;
      put[a] = Math.max(put[a], Math.min(start[a], Math.round(eff)));
      put[b] = Math.max(put[b], Math.min(start[b], Math.round(eff)));
      return rng() < winProb(P[a], P[b]) ? a : b;
    };
    if (shorts.length && rng() < Math.min(0.6, 0.2 * shorts.length)) {
      const s = pick(shorts, shorts.map(i => 1 / Math.max(1, start[i] / L.bb)));
      const others = P.map((p, i) => i).filter(i => i !== s && start[i] > 0);
      const pc = start[s] <= L.bb * 4 ? 0.8 : 0.5;
      if (others.length && rng() < pc) { const c = pick(others, others.map(i => start[i])); winner = duel(s, c, 1); }
      else { put[s] = Math.max(put[s], start[s]); winner = s; }
    } else if (rng() < 0.05) {
      const a = Math.floor(rng() * k); let b = Math.floor(rng() * (k - 1)); if (b >= a) b++;
      winner = duel(a, b, rng() < 0.4 ? 1 : 0.15 + rng() * 0.35);
    } else {
      winner = pick(P.map((p, i) => i), P.map(p => p.skill * p.skill));
      const o = Math.floor(rng() * k);
      if (o !== winner) { const x = Math.round(L.bb * (1 + rng() * 3)); pay(o, x); pay(winner, x); }
    }
    // 정산: 이긴 사람이 다른 사람 몫(이긴 사람이 낸 만큼까지)을 가져가고, 넘치는 건 돌려준다
    let pot = 0;
    for (let i = 0; i < k; i++) { if (i === winner) continue; const take = Math.min(put[i], Math.max(put[winner], L.bb + L.ante)); pot += take; P[i].chips -= take; }
    P[winner].chips += pot;
    T.btn[t.id] = (bi + 1) % k;
    return P.map((p, i) => ({ id: p.id, start: start[i], end: p.chips, killer: P[winner].id })).filter(x => x.end <= 0);
  }

  // ---------- 테이블 합치기·균형 ----------
  // 필요 테이블 수보다 많으면 가장 적은 테이블을 깨고(사람 테이블은 마지막에), 인원 차이가 2 이상이면 옮긴다
  function balance(T, rng) {
    const moves = [];
    T.tables = T.tables.filter(t => t.seats.length > 0);
    const n = aliveCount(T);
    const need = Math.max(1, Math.ceil(n / sizeOf(T)));
    while (T.tables.length > need) {
      const order = T.tables.slice().sort((a, b) => (a.seats.length - b.seats.length) || ((a.id === T.humanTable) - (b.id === T.humanTable)));
      let br = order[0];
      if (br.id === T.humanTable && order.length > 1 && order[1].seats.length === br.seats.length) br = order[1];
      T.tables.splice(T.tables.indexOf(br), 1);
      for (const id of br.seats) {
        const to = T.tables.slice().sort((a, b) => a.seats.length - b.seats.length)[0];
        to.seats.push(id); moves.push({ id, from: br.id, to: to.id, broke: true });
        if (id === 0) T.humanTable = to.id;
      }
    }
    for (let guard = 0; guard < 50; guard++) {
      const s = T.tables.slice().sort((a, b) => a.seats.length - b.seats.length);
      const lo = s[0], hi = s[s.length - 1];
      if (hi.seats.length - lo.seats.length <= 1) break;
      const cand = hi.seats.filter(id => id !== 0);
      const id = cand[Math.floor(rng() * cand.length)];
      hi.seats.splice(hi.seats.indexOf(id), 1); lo.seats.push(id);
      moves.push({ id, from: hi.id, to: lo.id });
    }
    return moves;
  }

  // ---------- 한 걸음(모든 테이블이 한 판씩) ----------
  // human: 사람 테이블을 화면에서 실제로 친 결과 {start:{id:칩}, end:{id:칩}, winner:id} (없으면 그 테이블도 빠른 계산)
  function step(T, rng, human) {
    if (T.done) return { elims: [], moves: [] };
    const elims = [];
    for (const t of T.tables) {
      if (human && t.id === T.humanTable) continue;
      simTableHand(T, t, rng).forEach(e => elims.push({ id: e.id, start: e.start, killer: e.killer }));
    }
    if (human && T.humanTable != null) {
      Object.keys(human.end).forEach(k => { const id = +k; const p = T.players[id]; if (p) p.chips = human.end[k]; });
      Object.keys(human.end).forEach(k => { if (human.end[k] <= 0 && T.players[+k] && T.players[+k].alive) elims.push({ id: +k, start: human.start[k] || 0, killer: human.killer != null ? human.killer : null }); });
    }
    const out = eliminate(T, elims, rng);
    const before = T.level;
    T.hand++;
    T.level = Math.floor(T.hand / T.hpl) + 1;
    const moves = T.done ? [] : balance(T, rng);
    const levelUp = T.level > before;
    const brk = levelUp && (T.level - 1) % 4 === 0;
    if (T.players[0] && !T.players[0].alive) T.humanTable = null;
    return { elims: out, moves, levelUp, brk, ft: !T.done && T.tables.length === 1 && aliveCount(T) <= sizeOf(T), done: T.done };
  }

  // 끝까지 빠르게(사람이 탈락했거나 AI끼리만 치는 대회). maxSteps는 안전장치
  function runToEnd(T, rng, maxSteps) {
    let s = 0;
    while (!T.done && s++ < (maxSteps || 5000)) step(T, rng, null);
    return T;
  }

  CL.tourneyEngine = { SEATS, sizeOf, pickField, create, recalcPrizes, alive, aliveCount, blinds, tableOf, avgStack, totalChips, standings, bubbleInfo, pressure, eliminate, canReenter, reenter, simTableHand, balance, step, runToEnd };
})();
