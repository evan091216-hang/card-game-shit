// 텍사스 홀덤 AI: 규칙 엔진(holdem-engine.js)에 판단 함수를 붙인다. 화면 없이 node에서도 그대로 돈다.
// 숫자는 전부 holdem-params.js(학습 결과)에 있고, 여기에는 생각하는 방법만 있다.
//  1) 상대가 지금까지 '공개적으로 한 행동'으로 상대 패의 범위(1326조합 가중치)를 좁힌다
//  2) 그 범위에 대한 내 승률과, 베팅 크기마다 상대가 접을 확률을 어림한다
//  3) 폴드·체크·콜·여러 크기의 베팅 기대값을 견주어 고른다(비슷하면 섞는다)
// 남의 패(st.P[j].hole)와 남은 카드(st.deck)는 절대 읽지 않는다(tests/holdem-ai.js가 확인한다).
(function () {
  'use strict';
  const CL = window.CL, H = CL.holdemEngine;
  const rnd = () => Math.random();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sig = x => 1 / (1 + Math.exp(-x));
  const popc = x => { let c = 0; while (x) { x &= x - 1; c++; } return c; };
  const hiBit = m => 31 - Math.clz32(m);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185 * rnd());

  // ---------- 빠른 족보 비교(값의 크고 작음만 쓴다) ----------
  const POP = new Uint8Array(32768), STR = new Uint8Array(32768), SOUT = new Uint8Array(32768);
  for (let m = 0; m < 32768; m++) { POP[m] = popc(m); const x = m | (m & 16384 ? 2 : 0); for (let h = 14; h >= 5; h--) if (((x >> (h - 4)) & 31) === 31) { STR[m] = h; break; } }
  for (let m = 0; m < 32768; m += 4) if (!STR[m]) for (let r = 2; r <= 14; r++) if (!(m & (1 << r)) && STR[m | (1 << r)]) SOUT[m]++;
  let b1 = 0, b2 = 0, b3 = 0, b4 = 0, bfs = -1, bfm = 0, drop = 0;
  function setBoard(bd, n) {
    b1 = b2 = b3 = b4 = 0; bfs = -1; let sc = 0;
    for (let i = 0; i < n; i++) { const b = 1 << (bd[i] >> 2); b4 |= b3 & b; b3 |= b2 & b; b2 |= b1 & b; b1 |= b; sc += 1 << ((bd[i] & 3) * 4); }
    for (let s = 0; s < 4; s++) if (((sc >> (s * 4)) & 15) >= 3) bfs = s;
    bfm = 0; if (bfs >= 0) for (let i = 0; i < n; i++) if ((bd[i] & 3) === bfs) bfm |= 1 << (bd[i] >> 2);
    drop = n + 2 - 5;
  }
  function ev2(x, y) {
    let m1 = b1, m2 = b2, m3 = b3, m4 = b4, b = 1 << (x >> 2);
    m4 |= m3 & b; m3 |= m2 & b; m2 |= m1 & b; m1 |= b;
    b = 1 << (y >> 2);
    m4 |= m3 & b; m3 |= m2 & b; m2 |= m1 & b; m1 |= b;
    let fl = 0;
    if (bfs >= 0) {
      let f = bfm; if ((x & 3) === bfs) f |= 1 << (x >> 2); if ((y & 3) === bfs) f |= 1 << (y >> 2);
      let pc = POP[f];
      if (pc >= 5) { if (STR[f]) return (8 << 21) | STR[f]; while (pc-- > 5) f &= f - 1; fl = (5 << 21) | (f >> 2); }
    }
    if (m4) { const q = hiBit(m4); return (7 << 21) | (q << 17) | ((1 << hiBit(m1 & ~(1 << q))) >> 2); }
    if (m3) { const t = hiBit(m3), r = m2 & ~(1 << t); if (r) return (6 << 21) | (t << 17) | (hiBit(r) << 13); }
    if (fl) return fl;
    if (STR[m1]) return (4 << 21) | STR[m1];
    if (m3) { const t = hiBit(m3); let k = m1 & ~(1 << t); for (let d = drop; d > 0; d--) k &= k - 1; return (3 << 21) | (t << 17) | (k >> 2); }
    if (m2) {
      const p = hiBit(m2), r = m2 & ~(1 << p);
      if (r) { const q = hiBit(r); return (2 << 21) | (p << 17) | (q << 13) | ((1 << hiBit(m1 & ~(1 << p) & ~(1 << q))) >> 2); }
      let k = m1 & ~(1 << p); for (let d = drop; d > 0; d--) k &= k - 1; return (1 << 21) | (p << 17) | (k >> 2);
    }
    let k = m1; for (let d = drop; d > 0; d--) k &= k - 1;
    return k >> 2;
  }

  // ---------- 1326조합과 169종 ----------
  const CA = new Int32Array(1326), CB = new Int32Array(1326), CCLS = new Uint8Array(1326), CNUM = new Uint8Array(169);
  const clsOf = (x, y) => { const a = (x >> 2) - 2, b = (y >> 2) - 2, h = a > b ? a : b, l = a > b ? b : a; return (x & 3) === (y & 3) ? h * 13 + l : l * 13 + h; };
  { let k = 0; for (let x = 8; x < 60; x++) for (let y = x + 1; y < 60; y++) { CA[k] = x; CB[k] = y; CNUM[CCLS[k] = clsOf(x, y)]++; k++; } }
  let EQ = null, RANK = null, PLAY = null; // 승률표, 순위(0=최강 ~ 1), 플레이하기 좋은 정도
  function prep() {
    const raw = atob(CL.holdemPreEq || ''); EQ = new Float32Array(169 * 169);
    for (let i = 0, k = 0; i < 169; i++) for (let j = i; j < 169; j++) { const v = raw.charCodeAt(k++) / 256; EQ[i * 169 + j] = v; EQ[j * 169 + i] = 1 - v; if (i === j) EQ[i * 169 + j] = 0.5; }
    PLAY = new Float32Array(169);
    for (let c = 0; c < 169; c++) {
      const a = (c / 13) | 0, b = c % 13, h = Math.max(a, b), l = Math.min(a, b), g = h - l;
      PLAY[c] = a === b ? 0.6 : (a > b ? 0.6 : 0) + (g === 1 ? 0.4 : g === 2 ? 0.28 : g === 3 ? 0.14 : 0) - (h < 6 ? 0.1 : 0) - (g > 4 && h < 12 ? 0.25 : 0);
    }
    // 순위: 아무 패 상대 승률 + 상위 30% 상대 승률 + 플레이하기 좋은 정도
    let w = new Float32Array(169).fill(1), sc = null;
    const pctl = s => { const o = [...s.keys()].sort((x, y) => s[y] - s[x]), r = new Float32Array(169); let acc = 0; o.forEach(c => { r[c] = (acc + CNUM[c] / 2) / 1326; acc += CNUM[c]; }); return r; };
    const all = Float32Array.from({ length: 169 }, (_, c) => eqVs(c, w));
    RANK = pctl(all);
    for (let it = 0; it < 4; it++) { for (let c = 0; c < 169; c++) w[c] = RANK[c] < 0.3 ? 1 : 0; sc = Float32Array.from({ length: 169 }, (_, c) => 0.4 * all[c] + 0.6 * eqVs(c, w) + 0.05 * PLAY[c]); RANK = pctl(sc); }
  }
  function eqVs(c, w) { let s = 0, t = 0; for (let j = 0, o = c * 169; j < 169; j++) { const x = w[j] * CNUM[j]; s += x * EQ[o + j]; t += x; } return t > 0 ? s / t : 0.5; }

  // ---------- 보드마다 모든 조합의 세기 순위(q: 0=최강, 1=최약)와 드로우 ----------
  const sortBuf = new Float64Array(1326);
  function boardInfo(bd) {
    const n = bd.length, dead = new Uint8Array(64); for (let i = 0; i < n; i++) dead[bd[i]] = 1;
    setBoard(bd, n);
    const q = new Float32Array(1326).fill(1), dr = new Float32Array(1326);
    const sc = [0, 0, 0, 0]; for (let i = 0; i < n; i++) sc[bd[i] & 3]++;
    let m = 0;
    for (let k = 0; k < 1326; k++) {
      const x = CA[k], y = CB[k]; if (dead[x] || dead[y]) continue;
      const v = ev2(x, y); sortBuf[m++] = v * 2048 + k;
      if (n < 5 && v < (4 << 21)) {
        const sx = x & 3, sy = y & 3; let o = 0;
        if (sx === sy ? sc[sx] === 2 : (sc[sx] === 3 || sc[sy] === 3)) o = 9;
        const all = b1 | (1 << (x >> 2)) | (1 << (y >> 2)); const s = SOUT[all] - SOUT[b1]; if (s > 0) o += s >= 2 ? 7 : 4;
        dr[k] = o;
      }
    }
    const a = sortBuf.subarray(0, m).sort();
    for (let i = m - 1; i >= 0;) { const v = Math.floor(a[i] / 2048); let j = i; while (j >= 0 && Math.floor(a[j] / 2048) === v) j--; const r = (m - 1 - (i + j + 1) / 2) / m; for (let t = i; t > j; t--) q[a[t] % 2048] = r; i = j; }
    return { q, dr, n };
  }
  const memo = new WeakMap(); // 판마다: 보드 순위와 상대 범위(공개 정보만)
  function memoOf(st) { let m = memo.get(st); if (!m) memo.set(st, m = { bd: {}, rg: new Map(), nz: {} }); return m; }
  function infoAt(st, len) { const m = memoOf(st); return m.bd[len] || (m.bd[len] = boardInfo(st.board.slice(0, len))); }

  // ---------- 상대 습관 ----------
  const newModel = () => ({ hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0, tb: 0, tbo: 0, fb: 0, ff: 0, pa: 0, pb: 0 });
  // 행동하기 직전에 부른다. 공개된 행동만 센다
  function observe(st, models, i, a) {
    const m = models.get(i), p = st.P[i]; if (!m) return;
    const faced = st.cur > p.bet, vol = a.type === 'raise' || (a.type === 'call' && faced);
    if (st.street === 0) {
      if (vol && !p._vp) { m.vpip++; p._vp = 1; }
      if (a.type === 'raise' && !p._pf) { m.pfr++; p._pf = 1; }
      if (st.preRaises === 1 && !p._tb && !p.preAggr) { p._tb = 1; m.tbo = (m.tbo || 0) + 1; if (a.type === 'raise') m.tb = (m.tb || 0) + 1; }
    } else if (faced) { m.fb = (m.fb || 0) + 1; if (a.type === 'fold') m.ff = (m.ff || 0) + 1; }
    else { m.pa = (m.pa || 0) + 1; if (a.type === 'raise') m.pb = (m.pb || 0) + 1; }
    if (a.type === 'raise') m.bets++; else if (a.type === 'call') m.calls++; else if (a.type === 'fold') m.folds++;
  }
  // 오래된 기억은 흐려진다(판이 바뀌어도 이어지는 사람 습관용)
  function fade(m, cap) { if (m.hands > cap) { const f = cap / m.hands; Object.keys(m).forEach(k => { m[k] *= f; }); } return m; }
  const NEUTRAL = { op: 1, cl: 1, r3: 1, fold: 0, agg: 0 };
  // 표본이 적으면 보통 사람으로, 많아질수록 실제 기록으로 본다
  function habits(m, P) {
    if (!m || !P.adapt || m.hands < 4) return NEUTRAL;
    const K = P.adaptK, a = P.adapt, n = m.hands;
    const ratio = (x, base, nn, k) => Math.pow(clamp((x + base * k) / ((nn + k) * base), 0.25, 4), a);
    return {
      op: ratio(m.pfr, 0.19, n, K), cl: ratio(Math.max(0, m.vpip - m.pfr), 0.12, n, K), r3: ratio(m.tb || 0, 0.08, m.tbo || 0, K * 0.7),
      fold: a * (((m.ff || 0) + 0.45 * K) / ((m.fb || 0) + K) - 0.45), agg: a * (((m.pb || 0) + 0.38 * K) / ((m.pa || 0) + K) - 0.38),
    };
  }

  // ---------- 상대 범위 ----------
  function openW(P, behind) { return P.open[clamp(behind, 1, 5) - 1]; }
  function jamW(P, bb, behind) { return clamp(P.jam[0] + P.jam[1] / Math.max(1.5, bb) + (behind <= 1 ? P.jam[2] : behind === 2 ? P.jam[2] * 0.4 : 0), 0.04, 1); }
  // 프리플랍 행동 하나 → [하한, 상한, 부드러움]
  function preBand(P, st, h, hb) {
    const bb = h.stack / st.bb;
    if (h.t === 'raise') {
      const shove = h.to >= h.stack;
      if (h.lvl === 0) return [0, clamp((shove && bb < 14 ? jamW(P, bb, h.behind) : openW(P, h.behind)) * hb.op, 0.03, 1)];
      if (h.lvl === 1) return [0, clamp((shove && bb < 14 ? P.est[0] * 1.3 : P.est[0]) * hb.r3, 0.015, 0.6)];
      return [0, clamp(P.est[1] * hb.r3, 0.01, 0.4)];
    }
    if (h.t === 'call') {
      const shoveCall = h.cur >= h.stack * 0.5;
      if (h.lvl === 0) return [P.est[2], clamp(P.est[3] * hb.cl, 0.15, 1)];
      if (h.lvl === 1) return [shoveCall ? 0 : P.est[4], clamp((P.est[5] + (h.i === st.bbI ? P.est[6] : 0)) * (shoveCall ? 0.6 : 1) * hb.cl, 0.06, 0.9)];
      return [shoveCall ? 0 : 0.01, clamp(P.est[7] * hb.cl, 0.03, 0.5)];
    }
    return [P.est[2] * 0.7, 1];
  }
  const FLAT169 = new Float32Array(169).fill(1);
  function rangeOf(st, j, P, model) {
    const M = memoOf(st), key = j * 1000 + P.id; let R = M.rg.get(key);
    if (!R) { R = { at: 0, w169: FLAT169, w: null, wid: 1, hb: habits(model, P) }; M.rg.set(key, R); }
    for (; R.at < st.hist.length; R.at++) {
      const h = st.hist[R.at]; if (h.i !== j || h.t === 'fold') continue;
      const aw = P.aware;
      if (h.s === 0) {
        const [lo, hi] = preBand(P, st, h, R.hb), sH = 0.02 + hi * 0.12, sL = 0.012 + lo * 0.25, w = new Float32Array(169);
        for (let c = 0; c < 169; c++) { let v = sig((hi - RANK[c]) / sH); if (lo > 0) v *= 1 - 0.85 * sig((lo - RANK[c]) / sL); w[c] = 1 - aw + aw * (v + 0.004); }
        // 여러 번 행동했으면 앞의 범위와 겹친다
        if (R.w169 !== FLAT169) for (let c = 0; c < 169; c++) w[c] *= 0.25 + 0.75 * R.w169[c];
        R.w169 = w; R.wid = h.t === 'call' || h.t === 'raise' ? hi : 1;
      } else {
        if (!R.w) spread(R);
        const I = infoAt(st, 2 + h.s), w = R.w, q = I.q, dr = I.dr, s = h.s - 1, f = h.t === 'raise' ? (h.to - h.cur) / Math.max(1, h.pot + h.cur - h.bet) : (h.cur - h.bet) / Math.max(1, h.pot);
        if (h.t === 'raise') {
          const re = h.cur > 0, big = f / (1 + f);
          const t = clamp((re ? P.rgR[0] - P.rgR[1] * big : P.rgB[0] - P.rgB[1] * big) * (1 + 1.5 * R.hb.agg), 0.03, 0.9), bl = clamp(P.rgBl[s] * (re ? 0.6 : 1) * (1 + 2.5 * R.hb.agg), 0.01, 0.9);
          for (let k = 0; k < 1326; k++) if (w[k] > 0) { let v = sig((t - q[k]) * 14); if (dr[k] >= 7) v = Math.max(v, P.rgDr); v = bl + (1 - bl) * v; w[k] *= 1 - aw + aw * v; }
        } else if (h.t === 'call') {
          const t = clamp(P.rgC[0] - P.rgC[1] * f / (1 + f) - R.hb.fold, 0.08, 0.97);
          for (let k = 0; k < 1326; k++) if (w[k] > 0) { let v = sig((t - q[k]) * 14); if (dr[k] >= 4 && v < 0.8) v = Math.max(v, dr[k] >= 8 ? 0.85 : 0.35); if (q[k] < 0.05) v *= P.rgSlow; w[k] *= 1 - aw + aw * (v + 0.01); }
        } else {
          const c = P.rgCk;
          for (let k = 0; k < 1326; k++) if (w[k] > 0) w[k] *= 1 - aw * c * sig((0.3 - q[k]) * 12);
        }
      }
    }
    return R;
  }
  function spread(R) { R.w = new Float32Array(1326); for (let k = 0; k < 1326; k++) R.w[k] = R.w169[CCLS[k]]; }

  // ---------- 승률 표본: 상대 범위에서 패를 뽑아 끝까지 깔아 본다 ----------
  const NS = 400, sWin = new Float32Array(NS), sW = new Float32Array(1326), sQ = [0, 1, 2, 3, 4].map(() => new Float32Array(1326)), sD = [0, 1, 2, 3, 4].map(() => new Float32Array(1326)), CUM = [0, 1, 2, 3, 4].map(() => new Float64Array(1326));
  const sWinX = new Float32Array(1326), bd5 = new Int32Array(5), dead = new Uint8Array(64), pick = new Int32Array(5);
  // 결과는 sWinX(내 몫), sQ[o](상대 세기 순위), sD[o](상대 드로우), sW(무게)에 담고 개수를 돌려준다
  function sample(st, hole, opps, Rs, n) {
    const board = st.board, bn = board.length, I = infoAt(st, bn);
    dead.fill(0); dead[hole[0]] = dead[hole[1]] = 1; for (let i = 0; i < bn; i++) { dead[board[i]] = 1; bd5[i] = board[i]; }
    const no = opps.length;
    if (no === 1 && bn === 5) {
      setBoard(bd5, 5); const me = ev2(hole[0], hole[1]), w = Rs[0].w; let c = 0;
      for (let k = 0; k < 1326; k++) { if (dead[CA[k]] || dead[CB[k]] || w[k] < 1e-5) continue; const v = ev2(CA[k], CB[k]); sWinX[c] = me > v ? 1 : me === v ? 0.5 : 0; sW[c] = w[k]; sQ[0][c] = I.q[k]; sD[0][c] = 0; c++; }
      return c;
    }
    for (let o = 0; o < no; o++) { const w = Rs[o].w, C = CUM[o]; let s = 0; for (let k = 0; k < 1326; k++) { if (!dead[CA[k]] && !dead[CB[k]]) s += w[k] + 1e-7; C[k] = s; } }
    const off = opps.map(() => rnd());
    for (let t = 0; t < n; t++) {
      let ok = true;
      for (let o = 0; o < no; o++) {
        const C = CUM[o], tot = C[1325]; let tries = 0, k;
        do {
          const u = (no === 1 && !tries ? (t + off[0]) / n : rnd()) * tot; let lo = 0, hi = 1325;
          while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] > u) hi = m; else lo = m + 1; }
          k = lo;
        } while ((dead[CA[k]] || dead[CB[k]]) && ++tries < 20);
        if (dead[CA[k]] || dead[CB[k]]) ok = false;
        pick[o] = k; dead[CA[k]] = dead[CB[k]] = 1;
        sQ[o][t] = I.q[k]; sD[o][t] = I.dr[k];
      }
      for (let k = bn; k < 5; k++) { let c; do { c = 8 + ((rnd() * 52) | 0); } while (dead[c]); dead[c] = 1; bd5[k] = c; }
      setBoard(bd5, 5);
      const me = ev2(hole[0], hole[1]); let ties = 0, lose = false;
      for (let o = 0; o < no; o++) { const v = ev2(CA[pick[o]], CB[pick[o]]); if (v > me) { lose = true; } else if (v === me) ties++; }
      sWinX[t] = lose ? 0 : 1 / (1 + ties); sW[t] = ok ? 1 : 0;
      for (let k = bn; k < 5; k++) dead[bd5[k]] = 0;
      for (let o = 0; o < no; o++) { dead[CA[pick[o]]] = 0; dead[CB[pick[o]]] = 0; }
      dead[hole[0]] = dead[hole[1]] = 1; for (let i = 0; i < bn; i++) dead[board[i]] = 1;
    }
    return n;
  }

  // ---------- 성향 ----------
  // style: {loose 느슨함, aggr 공격성, bluff 블러핑, stick 끈기} 0~1, 0.5가 보통
  function styleOf(ch) {
    const T = CL.holdemParams.traits, t = T[ch && ch.trait] || {}, id = (ch && ch.id) || 0;
    const j = k => (((id * 7919 + k * 104729) % 1000) / 1000 - 0.5) * 0.16; // 같은 성격이라도 사람마다 조금 다르게
    const g = ch && ch.stats && ch.stats.grit != null ? (ch.stats.grit - 50) / 400 : 0;
    const v = (k, i) => clamp((t[k] == null ? 0.5 : t[k]) + j(i), 0.05, 0.95);
    return { loose: v('loose', 1), aggr: v('aggr', 2), bluff: v('bluff', 3), stick: clamp(v('stick', 4) + g, 0.05, 0.95) };
  }
  // 틸트: 크게 질수록, 등급이 낮을수록, 승부사 기질이 약할수록 더 흔들린다. 판마다 식는다. 값은 0~1
  function tiltNext(t, o) {
    const K = CL.holdemParams.tilt, base = (t || 0) * K.cool[o.tier];
    if (!(o.lostBB > K.from)) return base < 0.02 ? 0 : base;
    const hit = Math.min(1, (o.lostBB - K.from) / K.span) * (o.badBeat ? K.beat : 1) * K.gain[o.tier] * (1.25 - (o.grit == null ? 50 : o.grit) / 200);
    return clamp(base + hit, 0, K.max[o.tier]);
  }

  // ---------- 판단 ----------
  let seqId = 1;
  function paramsFor(tier) { const S = CL.holdemParams; const P = S.tiers[tier]; if (!P.id) P.id = seqId++; return P; }
  const withId = P => { if (!P.id) P.id = seqId++; return P; };
  // ctx: {tier, style, pers, models, read(seat)→-1..1, judge 0..1, tilt 0..1, tourney{bubble,stackRank}, params(학습용)}
  // 돌려주는 값: {type, to, hard: 고민한 정도 0~1}
  function decide(st, i, ctx) {
    if (!EQ) prep();
    const P = ctx.params ? withId(ctx.params) : paramsFor(ctx.tier), p = st.P[i], L = H.legal(st, i), pot = L.pot, bb = st.bb;
    const s0 = ctx.style || (ctx.pers ? { loose: 0.5, aggr: ctx.pers.aggr, bluff: ctx.pers.bluff, stick: 0.5 } : null), ss = P.styleK, tilt = ctx.tilt || 0;
    const S = { loose: 0, aggr: 0, bluff: 0, stick: 0 };
    if (s0) { S.loose = (s0.loose - 0.5) * ss; S.aggr = (s0.aggr - 0.5) * ss; S.bluff = (s0.bluff - 0.5) * ss; S.stick = (s0.stick - 0.5) * ss; }
    S.loose += tilt * 0.6; S.aggr += tilt * 0.35; S.bluff += tilt * 0.4; S.stick += tilt * 0.6;
    const opps = H.active(st).filter(j => j !== i);
    const T = ctx.tourney || null, big = T && (T.stackRank || 0.5) > 0.7, bub = T ? (T.bubble || 0) : 0;
    let read = 0; if (ctx.read && opps.length) { let n = 0; for (const j of opps) { const v = ctx.read(j); if (v != null) { read += v; n++; } } read = n ? read / n * P.tell * (ctx.judge == null ? 0.6 : ctx.judge) : 0; }
    // 눈대중 오차: 같은 거리에서는 같은 착각을 한다
    const M = memoOf(st), nk = i * 10 + st.street; if (M.nz[nk] == null) M.nz[nk] = gauss();
    const noise = M.nz[nk] * P.noise * (1 + tilt);
    let oppMax = 0; for (const j of opps) oppMax = Math.max(oppMax, st.P[j].chips + st.P[j].bet);
    const mine = p.chips + p.bet, eff = Math.min(mine, oppMax);
    const C = { st, i, ctx, P, p, L, pot, bb, S, opps, T, big, bub, read, noise, eff, mine };
    return st.street === 0 ? preflop(C) : postflop(C);
  }
  const unitOf = st => st.sb || st.bb || 1;
  function raiseTo(C, to) {
    const { L, st, mine, p } = C, u = unitOf(st);
    to = Math.round(to / u) * u;
    if (to - p.bet > (mine - p.bet) * C.P.commit) to = L.maxTo; // 거의 다 넣을 거면 올인
    return { type: 'raise', to: clamp(to, Math.min(L.minTo, L.maxTo), L.maxTo) };
  }
  // 상금 위험: 버블에서 칩을 많이 걸수록 더 큰 이득이 있어야 한다
  function risk(C, amt) { if (!C.bub) return 0; const f = Math.min(1, amt / Math.max(1, C.mine)); return C.bub * C.P.icm * f * f * amt * (C.big ? 0.6 : 1); }

  function preflop(C) {
    const { st, i, ctx, P, p, L, pot, bb, S, opps } = C;
    const c = clsOf(p.hole[0], p.hole[1]), rank = clamp(RANK[c] + C.noise * 0.6, 0, 1);
    const pass = hard => (L.check ? { type: 'check', hard } : { type: 'fold', hard });
    let behind = 0; st.need.forEach(j => { if (j !== i) behind++; });
    const effBB = C.eff / bb, close = (x, y, w) => clamp(1 - Math.abs(x - y) / w, 0, 1);
    const wl = 1 + S.loose * 1.1;
    const press = C.bub * (C.big ? P.press : -P.press);
    if (st.preRaises === 0) {
      let limp = 0; for (const h of st.hist) if (h.s === 0 && h.t === 'call') limp++;
      const short = effBB <= P.jamBB || (ctx.pushFold && effBB <= 10.001);
      if (short && L.canRaise) {
        // 짧은 스택: 올인 기대값 = 모두 접을 때 팟 + 콜당했을 때 승부
        const s = C.eff - p.bet; let pf = 1, evC = 0; const w = new Float32Array(169);
        for (const j of opps) {
          const cw = clamp((P.callJam[0] + P.callJam[1] / Math.max(1.5, effBB) + (j === st.bbI ? P.callJam[2] : 0)) * (1 - C.bub * 0.45), 0.03, 0.9);
          for (let k = 0; k < 169; k++) w[k] = sig((cw - RANK[k]) / 0.03);
          evC += pf * cw * (eqVs(c, w) * (pot + s + Math.max(0, C.eff - st.P[j].bet)) - s); pf *= 1 - cw;
        }
        const evJ = pf * pot + evC - risk(C, s) * (1 - pf) + (C.noise * 2 + S.loose * 0.3 + P.jamBias) * bb;
        const base = L.check ? P.bbCheck * pot : 0;
        if (evJ > base) return { type: 'raise', to: L.maxTo, hard: close(evJ, base, bb) };
        if (ctx.pushFold || !L.check) return pass(close(evJ, base, bb));
        return pass(0.2);
      }
      const nb = Math.max(1, behind);
      let w = (L.check ? P.iso : openW(P, nb) * Math.pow(P.isoK, limp)) * wl * (1 + press) * (1 + S.aggr * 0.3);
      if (effBB < 30) w *= 1 - P.openShort * (30 - effBB) / 30;
      const mult = P.openTo + (i === st.sbI ? 0.4 : 0) + limp * 1.0;
      if (rank < w && L.canRaise) {
        if (P.passive && rnd() < P.passive * clamp(rank / 0.06, 0, 1)) return { type: L.check ? 'check' : 'call', hard: 0.3 };
        return Object.assign(raiseTo(C, bb * mult * (0.92 + 0.2 * rnd() + S.aggr * 0.15)), { hard: close(rank, w, 0.08) });
      }
      if (L.check) return pass(0.1);
      const lw = (i === st.sbI && !limp ? P.limp[0] : limp ? P.limp[1] : P.limp[2]) * wl;
      if (rank < w + lw && lw > 0.02) return { type: 'call', hard: close(rank, w + lw, 0.1) };
      // 가끔 약한 패로 스틸
      if (nb <= 2 && !limp && L.canRaise && rnd() < P.steal * (1 + S.bluff * 2)) return Object.assign(raiseTo(C, bb * mult), { hard: 0.4 });
      return pass(close(rank, w + lw, 0.08));
    }
    // 누군가 올렸다
    const agg = st.lastAggr >= 0 && !st.P[st.lastAggr].folded ? st.lastAggr : opps[0];
    const RA = rangeOf(st, agg, P, ctx.models && ctx.models.get(agg));
    let e = eqVs(c, RA.w169), extra = 0;
    for (const j of opps) { if (j === agg) continue; if (st.P[j].preAggr || (st.P[j].preCall && !st.need.has(j))) { extra++; const Rj = rangeOf(st, j, P, ctx.models && ctx.models.get(j)); const ej = eqVs(c, Rj.w169); e *= 0.25 + 0.75 * Math.pow(ej, 0.8); } }
    e = clamp(e + C.noise - C.read, 0.02, 0.98);
    const call = L.toCall, need = call / (pot + call), lv = clamp(st.preRaises, 1, 3) - 1;
    const commit = call >= p.chips || st.P[agg].allin || call > p.chips * 0.45;
    if (commit) {
      // 사실상 올인 승부: 확률 계산
      const amt = Math.min(call, C.eff), ev = e * (pot + call) - call - risk(C, amt) + (P.jamCall + S.stick * 0.08 + S.loose * 0.05) * pot - (st.need.size > 1 ? P.jamBehind * pot : 0);
      if (ev <= 0) return pass(close(ev, 0, pot * 0.2));
      if (L.canRaise && !st.P[agg].allin && L.maxTo > st.cur) return { type: 'raise', to: L.maxTo, hard: close(ev, 0, pot * 0.2) };
      if (L.canRaise && st.need.size > 1 && e > 0.55 && L.maxTo > st.cur && opps.some(j => !st.P[j].allin)) return { type: 'raise', to: L.maxTo, hard: 0.3 };
      return { type: 'call', hard: close(ev, 0, pot * 0.2) };
    }
    if (ctx.pushFold) return e > need + 0.06 + C.bub * 0.08 && e > 0.5 - 0.04 ? { type: L.canRaise ? 'raise' : 'call', to: L.maxTo, hard: 0.5 } : pass(0.3);
    const ip = posAfter(st, i, agg), depth = clamp((effBB - 15) / 85, 0, 1.2);
    const real = e + PLAY[c] * P.play * depth + (ip ? P.ip : -P.oop) + (i === st.bbI ? P.bbDef : 0) - (st.need.size > 1 ? P.squeezeRisk * (st.need.size - 1) : 0) + S.loose * 0.1;
    const rv = P.r3[lv] - S.aggr * 0.05 - (effBB < 30 ? P.r3Short : 0) + C.bub * (C.big ? -0.02 : 0.05), cm = need + P.cm[lv] - S.stick * 0.05 + C.bub * (C.big ? 0 : 0.05);
    const size = () => {
      const to = st.cur * (ip ? P.sz3[0] : P.sz3[1]) * (lv ? P.sz4 : 1) * (0.93 + 0.14 * rnd()) + extra * st.cur * 0.8;
      return raiseTo(C, effBB < 25 && lv === 0 ? Math.max(to, st.cur * 2.2) : lv >= 1 && effBB < 120 && to > C.eff * 0.33 ? L.maxTo : to);
    };
    if (L.canRaise && st.preRaises < 5) {
      if (e > rv && !(rnd() < P.passive * 0.9)) return Object.assign(rnd() < P.trap && e < 0.75 + 0.2 * rnd() ? { type: 'call' } : size(), { hard: close(e, rv, 0.08) });
      if (e <= rv && Math.abs(real - cm) < 0.05 && rnd() < P.bl3[lv] * (1 + S.bluff * 2) * (1 + press)) return Object.assign(size(), { hard: 0.7 });
    }
    if (real > cm) return { type: 'call', hard: close(real, cm, 0.08) };
    return pass(close(real, cm, 0.08));
  }
  // 플랍 이후 내가 j보다 나중에 행동하는가
  const orderOf = (st, i) => (i - st.button - 1 + st.n * 2) % st.n;
  const posAfter = (st, i, j) => orderOf(st, i) > orderOf(st, j);

  const EVS = new Float64Array(12), TOS = new Float64Array(12);
  function postflop(C) {
    const { st, i, ctx, P, p, L, pot, S, opps } = C, s = st.street - 1;
    const Rs = opps.map(j => { const R = rangeOf(st, j, P, ctx.models && ctx.models.get(j)); if (!R.w) spread(R); return R; });
    const n = sample(st, p.hole, opps, Rs, P.samples), no = opps.length;
    let W = 0, E = 0; for (let t = 0; t < n; t++) { W += sW[t]; E += sW[t] * sWinX[t]; }
    if (!(W > 0)) return L.check ? { type: 'check', hard: 0 } : { type: 'fold', hard: 0 };
    const raw = E / W, shift = C.noise - C.read; E = clamp(raw + shift, 0, 1);
    let ip = true; for (const j of opps) if (!st.P[j].allin && !posAfter(st, i, j)) ip = false;
    const draws = st.street < 3 ? myDraw(st, p.hole) : 0;
    const deep = clamp((C.eff - p.bet) / Math.max(1, pot), 0, 4);
    const call = L.toCall, R0 = (ip ? P.realIP : P.realOOP)[s];
    // 가만히 있기 / 콜 / 폴드
    let base, passive, foldEV = -1e9;
    if (L.check) { base = E * pot * (R0 + (E - 0.5) * P.realE) ; passive = { type: 'check' }; }
    else {
      const allin = call >= p.chips || opps.every(j => st.P[j].allin);
      base = E * (pot + call) * (allin ? 1 : R0 + (E - 0.5) * P.realE) - call - risk(C, call) + (allin ? 0 : draws * P.implied * Math.min(deep, 2) * pot / 10) + (P.biasCall[s] + S.stick * 0.12 + (draws >= 4 ? P.drawLove : 0) + (raw > 0.3 ? P.station : 0)) * pot;
      passive = { type: 'call' }; foldEV = 0;
    }
    let k = 0;
    if (L.canRaise) {
      const face = !L.check, sizes = face ? P.rsz : P.bsz, jam = L.maxTo;
      for (let z = 0; z <= sizes.length; z++) {
        let to;
        if (z === sizes.length) { if ((C.eff - p.bet) > (pot + call) * P.jamSPR) break; to = Math.min(jam, Math.max(L.minTo, C.eff)); if (C.eff >= C.mine * 0.98) to = jam; }
        else { to = st.cur + Math.max(st.minRaise, (pot + call) * sizes[z]); if (to - p.bet > (C.eff - p.bet) * P.commit) continue; if (to < L.minTo) to = L.minTo; }
        const f = (to - st.cur) / (pot + call), b = to - p.bet, mdf = 1 / (1 + f);
        const c0 = (face ? P.contR : P.contB)[s] - P.contF * (1 - mdf);
        let F = 0, win = 0, cont = 0, cpot = 0;
        for (let t = 0; t < n; t++) {
          let nf = 1, extra = 0;
          for (let o = 0; o < no; o++) {
            const q = st.P[opps[o]]; if (q.allin) { nf = 0; continue; }
            let x = sig((clamp(c0 - Rs[o].hb.fold, 0.05, 0.98) - sQ[o][t]) * 14); const d = sD[o][t]; if (d >= 4) x = Math.max(x, d >= 8 ? P.contD : P.contD * 0.5);
            nf *= 1 - x; extra += x * Math.min(q.chips, to - q.bet);
          }
          const w = sW[t], cc = w * (1 - nf); F += w * nf; cont += cc;
          win += cc * sWinX[t]; cpot += w * sWinX[t] * extra;
        }
        F /= W; cont /= W; win /= W; cpot /= W;
        const lose = Math.max(0, shift * cont);
        const isJam = to >= C.eff * 0.98, rl = isJam ? 1 : P.realB[s] + (ip ? P.realBip : 0);
        let ev = F * pot + (win + (shift > 0 ? lose : shift * cont)) * (pot + b) * rl + cpot * rl - cont * b - risk(C, b) * cont;
        ev += ((face ? P.biasRaise : P.biasBet)[s] + S.aggr * 0.12 + (E < 0.4 ? P.bluff + S.bluff * 0.16 : 0) - P.multi * (no - 1) - P.timid + C.bub * (C.big ? P.press * 0.2 : 0)) * pot;
        if (E > 0.4) ev -= P.passive * 0.25 * pot * (1 - E) * 2;
        EVS[k] = ev; TOS[k] = to; k++;
      }
    }
    // 고르기: 비슷한 것끼리는 섞는다
    let best = Math.max(base, foldEV); for (let z = 0; z < k; z++) if (EVS[z] > best) best = EVS[z];
    let sec = -1e9; [base, foldEV].concat(Array.from(EVS.subarray(0, k)).length ? [Math.max(...EVS.subarray(0, k))] : []).forEach(v => { if (v < best && v > sec) sec = v; });
    const hard = clamp(1 - (best - sec) / (0.3 * pot), 0, 1), tau = Math.max(1e-6, P.temp * pot), g = v => Math.exp(Math.max(-30, (v - best) / tau));
    let r = rnd(), tot = g(base) + (foldEV > -1e8 ? g(foldEV) : 0); for (let z = 0; z < k; z++) tot += g(EVS[z]) / k * 1.5;
    r *= tot;
    if ((r -= g(base)) < 0) return Object.assign(passive, { hard });
    if (foldEV > -1e8 && (r -= g(foldEV)) < 0) return { type: 'fold', hard };
    for (let z = 0; z < k; z++) if ((r -= g(EVS[z]) / k * 1.5) < 0 || z === k - 1) {
      const to = TOS[z] >= C.eff * 0.98 ? TOS[z] : TOS[z] + (TOS[z] - st.cur) * (rnd() - 0.5) * 0.24;
      return Object.assign(raiseTo(C, to), { hard });
    }
    return Object.assign(passive, { hard });
  }
  function myDraw(st, hole) {
    const I = infoAt(st, st.board.length), a = Math.min(hole[0], hole[1]), b = Math.max(hole[0], hole[1]), x = a - 8;
    return I.dr[x * 51 - (x * (x - 1)) / 2 + (b - a - 1)];
  }

  // 대회 판단: 10BB 이하 프리플랍은 올인 아니면 폴드. 버블 위험(ctx.tourney)은 decide 안에서 함께 따진다
  function decideTourney(st, i, ctx) {
    const p = st.P[i], short = st.street === 0 && (p.chips + p.bet) / st.bb <= 10;
    if (!short) return decide(st, i, ctx);
    const L = H.legal(st, i), a = decide(st, i, Object.assign({}, ctx, { pushFold: true }));
    if (a.type === 'raise') a.to = L.maxTo;
    return a;
  }

  // ---------- 생각 시간(ms) ----------
  // 주로 '누구나 보는 상황'(팟 크기, 콜 금액, 거리)으로 정하고 속마음(hard)은 조금만, 우연은 크게 섞는다.
  // 속마음은 폴드에 넣고 콜에는 조금만 넣는다(체크·베팅·레이즈는 공개 상황만): 오래 걸린 베팅이 블러핑이라는 단서가 되지 않게
  function thinkTime(st, i, a, tier) {
    const K = CL.holdemParams.time, L = H.legal(st, i), p = st.P[i];
    const potBB = L.pot / st.bb, price = L.toCall / Math.max(1, L.pot), stake = Math.min(1, L.toCall / Math.max(1, p.chips));
    const pub = clamp(0.1 * st.street + 0.35 * Math.min(1, price) + 0.4 * stake + 0.25 * Math.min(1, potBB / 60), 0, 1);
    const mind = a.type === 'raise' || a.type === 'check' || a.hard == null ? 0.5 : a.type === 'call' ? 0.3 + 0.4 * a.hard : a.hard;
    const ln = Math.exp(gauss() * K.spread);
    let ms = (K.base + K.pub * pub * (0.45 + K.mind[tier] * mind)) * ln;
    if (rnd() < K.tank) ms += 500 + rnd() * 1300; // 이유 없이 뜸 들이기
    return clamp(ms, K.min, K.max);
  }

  Object.assign(H, { decide, decideTourney, newModel, observe, fade, styleOf, tiltNext, thinkTime });
  CL.holdemAI = { CA, CB, CCLS, CNUM, clsOf, setBoard, ev2, boardInfo, eqVs, prep, rangeOf, paramsFor, get EQ() { if (!EQ) prep(); return EQ; }, get RANK() { if (!EQ) prep(); return RANK; }, get PLAY() { if (!EQ) prep(); return PLAY; } };
})();
