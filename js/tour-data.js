// 글로벌 투어 설정: 투어·도시·정거장·이벤트·블라인드표·상금표·시즌 달력 (화면과 분리: node 테스트에서도 쓴다)
// 새 투어나 도시를 넣을 때는 이 파일만 고치면 된다. 투어 이름은 실제 이름을 쓰되 공식 로고는 쓰지 않는다(팬 제작 게임).
(function () {
  'use strict';
  const CL = window.CL = window.CL || {};

  // ---------- 투어 ----------
  // color: 테두리·강조색. bg: 패널 바탕. 글꼴은 css/tour.css에서 [data-tour]로
  const TOURS = {
    wsop: { id: 'wsop', short: 'WSOP', name: 'World Series of Poker', ko: '월드 시리즈 오브 포커', color: '#d4af37', color2: '#f3d77a', bg: '#0b0b0c', ink: '#f6ecd0', trophy: 'bracelet' },
    ept: { id: 'ept', short: 'EPT', name: 'European Poker Tour', ko: '유러피언 포커 투어', color: '#e5cf9a', color2: '#f7e7bf', bg: '#0c1730', ink: '#f2ead6', trophy: 'ept' },
    wpt: { id: 'wpt', short: 'WPT', name: 'World Poker Tour', ko: '월드 포커 투어', color: '#3aa0ff', color2: '#c9d3df', bg: '#071631', ink: '#e8f1ff', trophy: 'wpt' },
    triton: { id: 'triton', short: 'TRITON', name: 'Triton Poker Series', ko: '트리톤 포커 시리즈', color: '#d9dde3', color2: '#e5cf9a', bg: '#08080a', ink: '#f4f4f5', trophy: 'triton', minimal: true },
  };
  const TOUR_ORDER = ['wsop', 'ept', 'wpt', 'triton'];

  // ---------- 도시(위도, 경도) ----------
  const CITIES = {
    vegas: { id: 'vegas', name: 'LAS VEGAS', ko: '라스베이거스', country: 'NEVADA, USA', lat: 36.17, lon: -115.14, amb: 'casino' },
    rozvadov: { id: 'rozvadov', name: 'ROZVADOV', ko: '로즈바도프', country: 'CZECH REPUBLIC', lat: 49.80, lon: 12.68, amb: 'forest' },
    paradise: { id: 'paradise', name: 'PARADISE ISLAND', ko: '바하마 파라다이스섬', country: 'BAHAMAS', lat: 25.08, lon: -77.32, amb: 'waves' },
    paris: { id: 'paris', name: 'PARIS', ko: '파리', country: 'FRANCE', lat: 48.86, lon: 2.35, amb: 'city' },
    barcelona: { id: 'barcelona', name: 'BARCELONA', ko: '바르셀로나', country: 'SPAIN', lat: 41.39, lon: 2.17, amb: 'waves' },
    prague: { id: 'prague', name: 'PRAGUE', ko: '프라하', country: 'CZECH REPUBLIC', lat: 50.08, lon: 14.44, amb: 'city' },
    malta: { id: 'malta', name: 'MALTA', ko: '몰타', country: 'MALTA', lat: 35.90, lon: 14.51, amb: 'waves' },
    montecarlo: { id: 'montecarlo', name: 'MONTE CARLO', ko: '몬테카를로', country: 'MONACO', lat: 43.74, lon: 7.42, amb: 'waves' },
    la: { id: 'la', name: 'LOS ANGELES', ko: '로스앤젤레스', country: 'CALIFORNIA, USA', lat: 34.05, lon: -118.24, amb: 'city' },
    taipei: { id: 'taipei', name: 'TAIPEI', ko: '타이베이', country: 'TAIWAN', lat: 25.03, lon: 121.57, amb: 'city' },
    phnompenh: { id: 'phnompenh', name: 'PHNOM PENH', ko: '프놈펜', country: 'CAMBODIA', lat: 11.56, lon: 104.93, amb: 'city' },
    jeju: { id: 'jeju', name: 'JEJU', ko: '제주', country: 'SOUTH KOREA', lat: 33.25, lon: 126.56, amb: 'waves' },
    budva: { id: 'budva', name: 'BUDVA', ko: '몬테네그로 부드바', country: 'MONTENEGRO', lat: 42.29, lon: 18.84, amb: 'waves' },
  };

  // ---------- 이벤트 틀 ----------
  // buyin: 상금 풀로 가는 몫(코인). 수수료 10%는 따로 붙는다(사라지는 돈). stack: 시작 칩
  // kind: daily(레벨당 5판) | normal(7판) | main(8판). field: 참가 인원 범위
  // re: 재참가(4레벨까지 1번). bounty: 참가비 절반이 현상금. mystery: 상금권 이후 봉투. sat: 위성(참가권)
  const EV = {
    wsop_daily: { name: '데일리 브레이슬릿 이벤트', en: 'DAILY BRACELET EVENT', buyin: 1500, stack: 10000, kind: 'daily', field: [18, 27], re: true, bracelet: true, rotate: true },
    wsop_deep: { name: '딥스택', en: 'DEEPSTACK', buyin: 600, stack: 20000, kind: 'normal', field: [24, 48], re: true },
    wsop_mystery: { name: '미스터리 밀리언스', en: 'MYSTERY MILLIONS', buyin: 1000, stack: 10000, kind: 'normal', field: [30, 72], re: true, mystery: true, bracelet: true },
    wsop_champ: { name: '챔피언십 이벤트', en: 'CHAMPIONSHIP EVENT', buyin: 5000, stack: 15000, kind: 'normal', field: [24, 48], re: true, bracelet: true, points: 1.5 },
    wsop_hr: { name: '하이롤러', en: 'HIGH ROLLER', buyin: 25000, stack: 20000, kind: 'normal', field: [18, 36], re: true, bracelet: true },
    wsop_main: { name: '메인 이벤트', en: 'MAIN EVENT', buyin: 10000, stack: 20000, kind: 'main', field: [72, 120], re: false, bracelet: true, main: true, points: 2, trophy: 'wsop_main' },
    ept_daily: { name: '데일리 토너먼트', en: 'DAILY TOURNAMENT', buyin: 300, stack: 10000, kind: 'daily', field: [18, 27], re: true },
    ept_deep: { name: '딥스택', en: 'DEEPSTACK', buyin: 1100, stack: 20000, kind: 'normal', field: [24, 48], re: true },
    ept_mystery: { name: '미스터리 바운티', en: 'MYSTERY BOUNTY', buyin: 2200, stack: 15000, kind: 'normal', field: [24, 48], re: true, mystery: true },
    ept_main: { name: '메인 이벤트', en: 'MAIN EVENT', buyin: 5300, stack: 20000, kind: 'main', field: [48, 108], re: true, main: true, points: 2 },
    ept_hr: { name: '하이롤러', en: 'HIGH ROLLER', buyin: 25000, stack: 20000, kind: 'normal', field: [18, 36], re: true },
    ept_sat: { name: '메인 이벤트 위성', en: 'MAIN EVENT SATELLITE', buyin: 530, stack: 5000, kind: 'daily', field: [18, 27], re: false, sat: 'ept_main' },
    wpt_daily: { name: '데일리 토너먼트', en: 'DAILY TOURNAMENT', buyin: 300, stack: 10000, kind: 'daily', field: [18, 27], re: true },
    wpt_prime: { name: 'WPT 프라임', en: 'WPT PRIME', buyin: 1100, stack: 15000, kind: 'normal', field: [24, 48], re: true },
    wpt_main: { name: '메인 투어', en: 'MAIN TOUR', buyin: 3500, stack: 20000, kind: 'main', field: [48, 108], re: true, main: true, points: 2.5 },
    wpt_special: { name: '스페셜 이벤트', en: 'SPECIAL EVENT', buyin: 2000, stack: 10000, kind: 'normal', field: [18, 48], re: true, rotate: true },
    wpt_hr: { name: '하이롤러', en: 'HIGH ROLLER', buyin: 10000, stack: 20000, kind: 'normal', field: [18, 36], re: true },
    wpt_sat: { name: '메인 투어 위성', en: 'MAIN TOUR SATELLITE', buyin: 350, stack: 5000, kind: 'daily', field: [18, 27], re: false, sat: 'wpt_main' },
    wpt_champ: { name: 'WPT 챔피언십', en: 'WPT WORLD CHAMPIONSHIP', buyin: 10400, stack: 30000, kind: 'main', field: [60, 120], re: true, main: true, points: 2, trophy: 'wpt' },
    tri_main: { name: '메인 이벤트', en: 'MAIN EVENT', buyin: 50000, stack: 30000, kind: 'main', field: [24, 48], re: false, main: true, points: 2 },
    tri_shr: { name: '슈퍼 하이롤러', en: 'SUPER HIGH ROLLER', buyin: 100000, stack: 30000, kind: 'normal', field: [18, 30], re: false },
    tri_inv: { name: '인비테이셔널', en: 'INVITATIONAL', buyin: 200000, stack: 30000, kind: 'normal', field: [12, 12], re: false, invite: true },
    tri_plo: { name: '팟리밋 오마하', en: 'POT-LIMIT OMAHA', buyin: 50000, stack: 30000, kind: 'normal', field: [18, 30], re: false, game: 'plo', later: true },
    tri_short: { name: '숏덱', en: 'SHORT DECK', buyin: 25000, stack: 30000, kind: 'normal', field: [18, 30], re: false, game: 'short', later: true },
  };
  Object.keys(EV).forEach(k => { EV[k].id = k; EV[k].tour = k.startsWith('tri') ? 'triton' : k.split('_')[0]; EV[k].fee = Math.round(EV[k].buyin * 0.1); EV[k].game = EV[k].game || 'holdem'; });

  // 데일리·스페셜은 요일마다 형식이 바뀐다(0=월). WSOP 데일리: 터보·6인·바운티, WPT 스페셜: 헤즈업·쇼트핸드 등
  const ROTATE = {
    wsop_daily: ['turbo', 'sixmax', 'bounty', 'turbo', 'bounty', 'sixmax', 'deep'],
    wpt_special: ['headsup', 'shorthanded', 'bounty', 'turbo', 'headsup', 'shorthanded', 'bounty'],
  };
  const FORMAT_KO = { turbo: '터보', sixmax: '6인', bounty: '바운티', deep: '딥', headsup: '헤즈업', shorthanded: '쇼트핸드' };

  // ---------- 정거장(시즌 주차) ----------
  // weeks: 열리는 주(1~13). days: 열리는 요일(0=월~6=일). grand: 시즌 마지막 무대. onlyDay: 그 이벤트만 열리는 날(주차, 요일)
  const STOPS = [
    { id: 'ept_paris', tour: 'ept', city: 'paris', weeks: [1], events: ['ept_daily', 'ept_sat', 'ept_deep', 'ept_mystery', 'ept_main', 'ept_hr'] },
    { id: 'wpt_vegas', tour: 'wpt', city: 'vegas', weeks: [2], events: ['wpt_daily', 'wpt_sat', 'wpt_prime', 'wpt_special', 'wpt_main', 'wpt_hr'] },
    { id: 'wsop_europe', tour: 'wsop', city: 'rozvadov', weeks: [2], label: 'WSOP EUROPE', events: ['wsop_daily', 'wsop_deep', 'wsop_mystery', 'wsop_champ', 'wsop_hr'] },
    { id: 'ept_barcelona', tour: 'ept', city: 'barcelona', weeks: [3], events: ['ept_daily', 'ept_sat', 'ept_deep', 'ept_mystery', 'ept_main', 'ept_hr'] },
    { id: 'wpt_la', tour: 'wpt', city: 'la', weeks: [4], events: ['wpt_daily', 'wpt_sat', 'wpt_prime', 'wpt_special', 'wpt_main', 'wpt_hr'] },
    { id: 'tri_jeju', tour: 'triton', city: 'jeju', weeks: [4], days: [4, 5, 6], events: ['tri_main', 'tri_shr', 'tri_inv', 'tri_plo', 'tri_short'] },
    { id: 'ept_prague', tour: 'ept', city: 'prague', weeks: [5], events: ['ept_daily', 'ept_sat', 'ept_deep', 'ept_mystery', 'ept_main', 'ept_hr'] },
    { id: 'wpt_taipei', tour: 'wpt', city: 'taipei', weeks: [6], events: ['wpt_daily', 'wpt_sat', 'wpt_prime', 'wpt_special', 'wpt_main', 'wpt_hr'] },
    { id: 'wsop_paradise', tour: 'wsop', city: 'paradise', weeks: [6], label: 'WSOP PARADISE', events: ['wsop_daily', 'wsop_deep', 'wsop_mystery', 'wsop_champ', 'wsop_hr'] },
    { id: 'ept_malta', tour: 'ept', city: 'malta', weeks: [7], events: ['ept_daily', 'ept_sat', 'ept_deep', 'ept_mystery', 'ept_main', 'ept_hr'] },
    { id: 'wpt_phnompenh', tour: 'wpt', city: 'phnompenh', weeks: [8], events: ['wpt_daily', 'wpt_sat', 'wpt_prime', 'wpt_special', 'wpt_main', 'wpt_hr'] },
    { id: 'ept_montecarlo', tour: 'ept', city: 'montecarlo', weeks: [9], grand: true, label: 'EPT MONTE CARLO GRAND FINAL', events: ['ept_daily', 'ept_sat', 'ept_deep', 'ept_mystery', 'ept_main', 'ept_hr'] },
    { id: 'tri_budva', tour: 'triton', city: 'budva', weeks: [9], days: [4, 5, 6], events: ['tri_main', 'tri_shr', 'tri_inv', 'tri_plo', 'tri_short'] },
    { id: 'wsop_vegas', tour: 'wsop', city: 'vegas', weeks: [10, 11], grand: true, label: 'WSOP LAS VEGAS', events: ['wsop_daily', 'wsop_deep', 'wsop_mystery', 'wsop_champ', 'wsop_hr', 'wsop_main'], onlyDay: { wsop_main: [11, 6] } },
    { id: 'wpt_champ', tour: 'wpt', city: 'vegas', weeks: [12], grand: true, label: 'WPT WORLD CHAMPIONSHIP', events: ['wpt_daily', 'wpt_prime', 'wpt_champ'] },
  ];
  STOPS.forEach(s => { s.days = s.days || [0, 1, 2, 3, 4, 5, 6]; s.onlyDay = s.onlyDay || {}; });

  // ---------- 블라인드: 시작 50/100, 레벨마다 약 1.5배, 3레벨부터 빅 블라인드 앤티 ----------
  const BB = [100, 150, 200, 300, 500, 800, 1200, 1800, 2500, 4000, 6000, 9000, 12000, 18000, 25000, 40000, 60000, 90000, 120000, 180000, 250000, 400000, 600000, 900000, 1200000, 1800000, 2500000];
  const HANDS_PER_LEVEL = { daily: 5, normal: 7, main: 8 };
  function level(lv) { const bb = BB[Math.min(BB.length - 1, Math.max(0, lv - 1))]; return { lv, sb: bb / 2, bb, ante: lv >= 3 ? bb : 0 }; }
  function handsPerLevel(ev, format) { const base = HANDS_PER_LEVEL[ev.kind] || 7; return format === 'turbo' ? Math.max(3, Math.round(base * 0.6)) : base; }

  // ---------- 상금표: 상위 약 15%, 1등 약 25~30%(입상 인원이 적으면 더 크다) ----------
  function paidCount(n) { return n <= 7 ? (n <= 3 ? 1 : 2) : Math.max(3, Math.round(n * 0.15)); }
  function payouts(n, pool) {
    const k = paidCount(n);
    const target = k <= 1 ? 1 : k === 2 ? 0.65 : k <= 3 ? 0.5 : k <= 6 ? 0.38 : k <= 9 ? 0.30 : k <= 13 ? 0.28 : 0.27;
    // 등수 k에 w=1/k^a. a를 맞춰 1등 몫을 target에 가깝게
    const share = a => { let s = 0; for (let i = 1; i <= k; i++) s += Math.pow(i, -a); return 1 / s; };
    let lo = 0, hi = 4;
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (share(m) < target) lo = m; else hi = m; }
    const a = (lo + hi) / 2;
    let sum = 0; const w = []; for (let i = 1; i <= k; i++) { w.push(Math.pow(i, -a)); sum += w[i - 1]; }
    const out = w.map(x => Math.floor(pool * x / sum));
    out[0] += pool - out.reduce((s, v) => s + v, 0);
    return out; // out[0] = 1등
  }

  // ---------- 시즌 달력(한국 시간) ----------
  // 시즌 = 분기(13주), 1·4·7·10월 첫 월요일 시작. 13주가 지나면 다음 시즌 시작 전까지 13주차(시상 주간)
  const KST = 9 * 3600 * 1000, DAY = 86400000, WEEK = DAY * 7;
  function kstParts(t) { const d = new Date(t + KST); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: (d.getUTCDay() + 6) % 7 }; }
  // 그해 그달 첫 월요일 0시(한국 시간)의 타임스탬프
  function firstMonday(y, m) { const t0 = Date.UTC(y, m, 1) - KST; const dow = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; return t0 + ((7 - dow) % 7) * DAY; }
  function seasonOf(t) {
    t = t == null ? Date.now() : t;
    const p = kstParts(t);
    let y = p.y, q = Math.floor(p.m / 3);
    let start = firstMonday(y, q * 3);
    if (t < start) { q--; if (q < 0) { q = 3; y--; } start = firstMonday(y, q * 3); }
    const nq = q === 3 ? [y + 1, 0] : [y, (q + 1) * 3];
    const next = firstMonday(nq[0], nq[1]);
    const week = Math.min(13, Math.floor((t - start) / WEEK) + 1);
    const dow = p.dow;
    return { id: `${y}Q${q + 1}`, y, q: q + 1, start, next, week, dow, label: `${y} 시즌 ${q + 1}` };
  }
  // 정거장 상태: done(끝남) | live(진행 중) | soon(다가옴). 날짜 범위도 돌려준다
  function stopWhen(stop, season) {
    const w0 = stop.weeks[0], w1 = stop.weeks[stop.weeks.length - 1];
    const from = season.start + (w0 - 1) * WEEK + stop.days[0] * DAY;
    const to = season.start + (w1 - 1) * WEEK + (stop.days[stop.days.length - 1] + 1) * DAY - 1;
    return { from, to };
  }
  function stopState(stop, season, t) {
    t = t == null ? Date.now() : t;
    const w = stopWhen(stop, season);
    return t > w.to ? 'done' : t >= w.from ? 'live' : 'soon';
  }
  // 이벤트를 오늘 할 수 있나: 정거장이 진행 중이고, onlyDay가 있으면 그날만
  function eventOpen(stop, evId, season, t) {
    if (stopState(stop, season, t) !== 'live') return false;
    const od = stop.onlyDay[evId];
    if (od) return season.week === od[0] && season.dow === od[1];
    return true;
  }
  function fmtDate(t) { const p = kstParts(t); return `${p.m + 1}월 ${p.d}일`; }
  function fmtRange(stop, season) { const w = stopWhen(stop, season); return `${fmtDate(w.from)} ~ ${fmtDate(w.to)}`; }
  const dayKey = t => { const p = kstParts(t == null ? Date.now() : t); return `${p.y}-${p.m + 1}-${p.d}`; };

  // 요일별 형식(데일리·스페셜)
  function formatOf(evId, season) { const r = ROTATE[evId]; return r ? r[season.dow] : (EV[evId].mystery ? 'mystery' : null); }

  // ---------- 시즌 포인트: 입상 순위·참가 인원·참가비. 메인·챔피언십은 2배 이상 ----------
  function points(ev, place, n) {
    const paid = paidCount(n);
    if (place > paid) return 0;
    const base = Math.sqrt(n) * Math.pow(ev.buyin / 100, 0.35) * 6;
    return Math.round(base * Math.pow(1 / place, 0.7) * (ev.points || 1));
  }

  // 사진·그림이 준비된 도시(assets/tour/city_<id>.jpg). GPT 아트가 assets/raw/에서 다듬어져 들어오면 여기에 id를 넣는다(없는 파일을 요청하지 않게)
  const ART = { city: [] };

  CL.tourData = { ART, TOURS, TOUR_ORDER, CITIES, EV, STOPS, ROTATE, FORMAT_KO, BB, level, handsPerLevel, paidCount, payouts, seasonOf, stopWhen, stopState, eventOpen, fmtDate, fmtRange, dayKey, formatOf, points, WEEK, DAY };
})();
