// 카드 라운지 공통: 유틸, 방, 캐릭터 명단, 저장, 코인, 랭킹, 능력치 성장
(function () {
  'use strict';
  const CL = window.CL = window.CL || {};
  const F = window.CardLoungeFaces;

  // ---------- 유틸 ----------
  const hasCrypto = typeof crypto !== 'undefined' && crypto.getRandomValues;
  function rand() {
    if (hasCrypto) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
    return Math.random();
  }
  const U = CL.util = {
    rand,
    randInt: (a, b) => a + Math.floor(rand() * (b - a + 1)),
    pick: arr => arr[Math.floor(rand() * arr.length)],
    shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    fmt: n => Math.round(n).toLocaleString('ko-KR'),
    esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    sleep: ms => new Promise(r => setTimeout(r, ms * ((CL.state && CL.state.settings && CL.state.settings.speed) || 1))),
    today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
    weighted(items, w) { const tot = w.reduce((a, b) => a + b, 0); let r = rand() * tot; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; },
  };

  // ---------- 방(테이블 등급) ----------
  CL.TIER_NAMES = ['Beginner', 'Amateur', 'Professional', 'Master'];
  CL.TIER_KO = ['비기너', '아마추어', '프로', '마스터'];
  CL.ROOMS = [
    { key: 'B', tier: 0, name: 'Beginner', entry: 100, bj: [10, 500], holdem: { sb: 10, bb: 20, min: 400, max: 2000 }, bonus: 0, mix: [0, 0, 0, 1] },
    { key: 'A', tier: 1, name: 'Amateur', entry: 500, bj: [50, 2500], holdem: { sb: 50, bb: 100, min: 2000, max: 10000 }, bonus: 0.05, mix: [1, 1, 0, 2] },
    { key: 'P', tier: 2, name: 'Professional', entry: 2000, bj: [200, 10000], holdem: { sb: 200, bb: 400, min: 8000, max: 40000 }, bonus: 0.10, mix: [2, 2, 1, 3] },
    { key: 'M', tier: 3, name: 'Master', entry: 5000, bj: [500, 25000], holdem: { sb: 500, bb: 1000, min: 20000, max: 100000 }, bonus: 0.15, mix: [3, 3, 2] },
  ];
  CL.SEED_MONEY = 10000;
  CL.DAILY_BONUS = 500;

  // ---------- 캐릭터 명단 ----------
  const ADJ = ['조용한', '웃는', '차가운', '느긋한', '날쌘', '엉뚱한', '신중한', '대담한', '졸린', '수상한', '다정한', '까칠한'];
  const PERS = {
    '조용한': { aggr: .4, bluff: .3, talk: .2 }, '웃는': { aggr: .5, bluff: .4, talk: .8 }, '차가운': { aggr: .6, bluff: .5, talk: .3 },
    '느긋한': { aggr: .3, bluff: .3, talk: .5 }, '날쌘': { aggr: .8, bluff: .5, talk: .6 }, '엉뚱한': { aggr: .5, bluff: .8, talk: .8 },
    '신중한': { aggr: .3, bluff: .2, talk: .4 }, '대담한': { aggr: .9, bluff: .7, talk: .6 }, '졸린': { aggr: .3, bluff: .2, talk: .3 },
    '수상한': { aggr: .5, bluff: .9, talk: .5 }, '다정한': { aggr: .3, bluff: .2, talk: .9 }, '까칠한': { aggr: .7, bluff: .4, talk: .7 },
  };
  const NOUN = ['여우', '늑대', '고양이', '곰', '매', '판다', '수달', '부엉이', '상어', '다람쥐'];
  // 캐릭터 이름 (성별마다 60개, 겹치지 않음). 성격은 내부적으로 형용사(trait)로 정한다
  const MALE_NAMES = ['Jack', 'Davis', 'Liam', 'Noah', 'Ethan', 'Mason', 'Lucas', 'Logan', 'Owen', 'Caleb', 'Ryan', 'Nathan', 'Henry', 'Leo', 'Miles',
    'Felix', 'Oscar', 'Hugo', 'Theo', 'Arthur', 'Victor', 'Marcus', 'Elliot', 'Jasper', 'Silas', 'Wesley', 'Dylan', 'Carter', 'Grant', 'Reid',
    'Simon', 'Bruno', 'Dante', 'Kai', 'Ivan', 'Rafael', 'Diego', 'Mateo', 'Andre', 'Malik', 'Jamal', 'Tyrone', 'Darius', 'Andrew', 'Kevin',
    'Brian', 'Jason', 'Eric', 'Sean', 'Tony', 'Max', 'Sam', 'Ben', 'Paul', 'Frank', 'George', 'Louis', 'Vincent', 'Harvey', 'Rex'];
  const FEMALE_NAMES = ['Emma', 'Olivia', 'Ava', 'Mia', 'Sophia', 'Chloe', 'Lily', 'Grace', 'Zoe', 'Ruby', 'Ella', 'Nora', 'Hazel', 'Ivy', 'Luna',
    'Stella', 'Violet', 'Clara', 'Alice', 'Iris', 'Jade', 'Rose', 'Daisy', 'Eva', 'Nina', 'Lena', 'Maya', 'Sara', 'Tessa', 'Vera',
    'Hannah', 'Leah', 'Naomi', 'Ruth', 'Diana', 'Bella', 'Kira', 'Yuna', 'Mina', 'Hana', 'Amara', 'Zara', 'Nia', 'Imani', 'Keisha',
    'Aaliyah', 'Monica', 'Rachel', 'Kelly', 'Jenny', 'Amy', 'Lucy', 'Molly', 'Penny', 'Holly', 'Fiona', 'Gloria', 'Paula', 'Sylvia', 'Wendy'];
  CL.STAT_KEYS = ['poker', 'observe', 'judge', 'grit', 'stamina'];
  CL.STAT_KO = { poker: '포커페이스', observe: '관찰력', judge: '판단력', grit: '승부사 기질', stamina: '체력' };

  function buildRoster() {
    const chars = F.buildCharacters();
    const tiers = F.shuffle([].concat(Array(12).fill(0), Array(24).fill(1), Array(48).fill(2), Array(36).fill(3)), 4242);
    const names = [];
    ADJ.forEach(a => NOUN.forEach(n => names.push([a, n])));
    const nameOrder = F.shuffle(names, 99);
    let mi = 0, fi = 0;
    return chars.map((c, i) => {
      const r = F.mulberry32(5000 + i * 31);
      const t = tiers[i];
      const lo = [15, 30, 45, 60][t], span = 30;
      const stats = {};
      CL.STAT_KEYS.forEach(k => { stats[k] = Math.round(lo + r() * span); });
      const [adj] = nameOrder[i];
      const male = c.gender === '남성';
      const nick = male ? MALE_NAMES[mi++] : FEMALE_NAMES[fi++];
      return Object.assign({}, c, { tier: t, nick, trait: adj, stats, pers: PERS[adj] });
    });
  }
  CL.roster = buildRoster();
  CL.byId = id => CL.roster[id - 1];

  CL.dealerChar = F.makeCharacter({ race: '황인', glasses: '미착용', gender: '남성', hair: '검정', style: 1, face: 2, outfitType: 8, colorIdx: 9, accentIdx: 0, visor: true, facialHair: 'mustache' });
  CL.dealerChar.nick = '딜러';
  CL.dealerChar.sheet = '000';

  // ---------- 저장 ----------
  const KEY = 'cardLounge.v1';
  function freshState() {
    return {
      v: 1, created: Date.now(), lastSeen: Date.now(),
      player: null,
      ai: CL.roster.map(() => ({ coins: CL.SEED_MONEY, played: 0, wins: 0 })),
      settings: { sound: true, voice: true, bgm: true, vibe: true, speed: 1 },
      news: [],
    };
  }
  CL.newPlayer = function (nick, avatar) {
    return {
      nick, avatar, coins: CL.SEED_MONEY,
      stats: { poker: 30, observe: 30, judge: 30, grit: 30, stamina: 30 },
      xp: { poker: 0, observe: 0, judge: 0, grit: 0, stamina: 0 },
      stamina: null, staminaAt: Date.now(),
      lastDaily: '', lastRelief: '',
      records: {},
    };
  };
  CL.load = function () {
    let s = null;
    try { const raw = localStorage.getItem(KEY); if (raw) s = JSON.parse(raw); } catch (e) { s = null; }
    if (!s || s.v !== 1 || !Array.isArray(s.ai) || s.ai.length !== CL.roster.length) s = freshState();
    s.settings = Object.assign({ sound: true, voice: true, bgm: true, vibe: true, speed: 1 }, s.settings || {});
    CL.state = s;
    return s;
  };
  CL.save = function () {
    if (!CL.state) return;
    CL.state.lastSeen = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(CL.state)); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
  };
  CL.exportCode = function () {
    const json = JSON.stringify(CL.state);
    return 'CL1.' + btoa(unescape(encodeURIComponent(json)));
  };
  CL.importCode = function (code) {
    code = String(code || '').trim();
    if (!code.startsWith('CL1.')) throw new Error('세이브 코드 형식이 아니에요.');
    const s = JSON.parse(decodeURIComponent(escape(atob(code.slice(4)))));
    if (!s || s.v !== 1 || !s.player || !Array.isArray(s.ai)) throw new Error('세이브 코드를 읽을 수 없어요.');
    CL.state = s; CL.save();
  };
  CL.resetAll = function () { CL.state = freshState(); CL.save(); };

  // ---------- 코인 ----------
  CL.coins = () => CL.state.player.coins;
  CL.addCoins = function (n) { CL.state.player.coins = Math.max(0, Math.round(CL.state.player.coins + n)); CL.save(); };
  CL.canDaily = () => CL.state.player.lastDaily !== U.today();
  CL.claimDaily = function () { if (!CL.canDaily()) return 0; CL.state.player.lastDaily = U.today(); CL.addCoins(CL.DAILY_BONUS); return CL.DAILY_BONUS; };
  CL.needRelief = () => CL.state.player.coins < CL.ROOMS[0].entry;
  CL.canRelief = () => CL.needRelief() && CL.state.player.lastRelief !== U.today();

  // 순위별 분배 비율
  CL.splitShares = function (n) {
    return ({ 2: [1], 3: [0.7, 0.3], 4: [0.6, 0.25, 0.15], 5: [0.55, 0.25, 0.15, 0.05] })[n] || [1];
  };

  // ---------- 체력 ----------
  CL.staminaMax = stat => Math.round(60 + stat * 0.8);
  CL.playerStamina = function () {
    const p = CL.state.player, max = CL.staminaMax(p.stats.stamina);
    if (p.stamina == null) p.stamina = max;
    // 로비에 있는 동안 6초에 1씩 회복
    const gain = Math.floor((Date.now() - (p.staminaAt || Date.now())) / 6000);
    if (gain > 0) { p.stamina = Math.min(max, p.stamina + gain); p.staminaAt = Date.now(); }
    return { now: p.stamina, max };
  };

  // ---------- 경험치·능력치 ----------
  // 판의 방 등급과 승패에 따라 경험치가 다르고, 능력치는 아주 조금씩 오른다
  CL.grantXP = function (room, won, focus) {
    const p = CL.state.player;
    const base = [10, 14, 20, 28][room.tier] * (won ? 1.5 : 1);
    const ups = [];
    CL.STAT_KEYS.forEach(k => {
      let g = base * (focus && focus[k] ? focus[k] : 1);
      p.xp[k] = (p.xp[k] || 0) + g;
      const need = 60 + p.stats[k] * 4;
      while (p.xp[k] >= need && p.stats[k] < 100) {
        p.xp[k] -= need; p.stats[k] += 1; ups.push(k);
      }
    });
    CL.save();
    return ups;
  };

  CL.record = function (game, won, delta) {
    const r = CL.state.player.records[game] = CL.state.player.records[game] || { played: 0, wins: 0, streak: 0, bestStreak: 0, best: 0 };
    r.played++; if (won) { r.wins++; r.streak++; r.bestStreak = Math.max(r.bestStreak, r.streak); } else r.streak = 0;
    if (delta > r.best) r.best = delta;
    CL.save();
  };

  // ---------- 랭킹 ----------
  CL.ranking = function () {
    const list = CL.roster.map((c, i) => ({ id: c.id, nick: c.nick, tier: c.tier, coins: CL.state.ai[i].coins, me: false }));
    list.push({ id: 0, nick: CL.state.player.nick, tier: -1, coins: CL.state.player.coins, me: true });
    list.sort((a, b) => b.coins - a.coins);
    list.forEach((x, i) => { x.rank = i + 1; });
    return list;
  };
  CL.myRank = () => CL.ranking().find(x => x.me).rank;

  // AI 코인 변동 기록 (실제 판에서)
  CL.aiCoins = function (id, delta) {
    const a = CL.state.ai[id - 1];
    a.coins = Math.max(0, Math.round(a.coins + delta));
  };
  CL.aiRelief = function (id) {
    const a = CL.state.ai[id - 1];
    if (a.coins < CL.ROOMS[0].entry) a.coins += 1000 + Math.floor(U.rand() * 4000);
  };

  // 사용자가 없는 동안 AI끼리 한 대전을 한꺼번에 계산한다
  CL.simOffline = function () {
    const s = CL.state;
    const elapsed = Date.now() - (s.lastSeen || Date.now());
    const rounds = Math.min(240, Math.floor(elapsed / (3 * 60 * 1000)));
    if (rounds <= 0) return 0;
    const skill = c => [1, 1.4, 1.9, 2.6][c.tier] * (0.8 + (c.stats.judge + c.stats.poker + c.stats.observe) / 750);
    let biggest = null;
    for (let k = 0; k < rounds; k++) {
      const n = U.randInt(3, 5);
      const seats = U.shuffle(CL.roster).slice(0, n);
      const room = CL.ROOMS[Math.round(seats.reduce((a, c) => a + c.tier, 0) / n)];
      const pool = room.entry * n;
      seats.forEach(c => { CL.aiRelief(c.id); CL.aiCoins(c.id, -room.entry); s.ai[c.id - 1].played++; });
      // 실력에 비례한 확률로 순위를 뽑는다
      const left = seats.slice(), order = [];
      while (left.length) { const w = left.map(skill); const pick = U.weighted(left, w); order.push(pick); left.splice(left.indexOf(pick), 1); }
      const shares = CL.splitShares(n);
      order.forEach((c, i) => { if (shares[i]) CL.aiCoins(c.id, pool * shares[i]); });
      s.ai[order[0].id - 1].wins++;
      const gain = pool * shares[0] - room.entry;
      if (!biggest || gain > biggest.gain) biggest = { nick: order[0].nick, gain };
    }
    s.news = [`자리를 비운 동안 AI들이 ${rounds}판을 했어요.`].concat(biggest ? [`가장 많이 딴 캐릭터는 ${biggest.nick} (+${U.fmt(biggest.gain)})이에요.`] : []);
    CL.save();
    return rounds;
  };

  // 실제 판에 앉힐 AI 고르기: 방의 등급 구성대로, 코인이 있는 캐릭터 중에서
  CL.pickOpponents = function (room, n, exclude) {
    const ex = new Set(exclude || []);
    const out = [];
    for (let i = 0; i < n; i++) {
      const tier = room.mix[i % room.mix.length];
      const pool = CL.roster.filter(c => c.tier === tier && !ex.has(c.id));
      const c = U.pick(pool.length ? pool : CL.roster.filter(x => !ex.has(x.id)));
      ex.add(c.id); out.push(c);
    }
    return U.shuffle(out);
  };
})();
