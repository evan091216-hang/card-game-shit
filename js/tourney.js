// 글로벌 투어 대회 모드 화면: 지구본 로비 → 투어·도시 → 이벤트 → 등록·대기실 → 경기장(스타디움 테이블 + TV 중계) → 결과·시상 → 명예의 전당.
// 규칙·계산은 tour-data.js / tourney-engine.js(순수 함수), 연출은 tourney-fx.js. 진행 중 대회는 state.tourney, 시즌 기록은 state.tour.
// 지구본(globe3d.js)과 지구 텍스처는 대회 모드에 처음 들어올 때만 불러온다.
(function () {
  'use strict';
  const CL = window.CL, U = CL.util;
  const D = () => CL.tourData, E = () => CL.tourneyEngine, FX = () => CL.tourFx, H = () => CL.holdemEngine;
  const $ = s => document.querySelector(s);
  const app = () => document.getElementById('app');
  const stage = () => (CL.stage && CL.stage.active ? CL.stage : null);
  const esc = s => U.esc(s);
  const FAN = '실제 대회와 무관한 팬 제작 게임이에요. 투어 이름만 빌려 왔고 공식 로고·상표는 쓰지 않아요.';

  // ---------- 저장: state.tour(시즌 기록) ----------
  function TS() {
    const s = CL.state;
    const t = s.tour = s.tour || {};
    ['pts', 'aiPts', 'results', 'tickets', 'seen'].forEach(k => { t[k] = t[k] || {}; });
    ['trophies', 'history'].forEach(k => { t[k] = t[k] || []; });
    return t;
  }
  const nickOf = id => (id === 0 ? CL.state.player.nick : (CL.byId(id) || {}).nick || '?');
  const charOf = id => (id === 0 ? CL.playerChar() : CL.byId(id));
  const coinsOf = id => (CL.state.ai[id - 1] ? CL.state.ai[id - 1].coins : 0);
  const costOf = ev => ev.buyin + ev.fee;
  const evTier = ev => (ev.buyin < 1000 ? 0 : ev.buyin < 5000 ? 1 : ev.buyin < 25000 ? 2 : 3);

  // ---------- 지구본(3D) 또는 평면 지도(2D) ----------
  let globe = null, globeReq = null;
  function loadGlobe() {
    if (!stage()) return Promise.resolve(null);
    if (!globeReq) globeReq = import('./globe3d.js').then(m => { globe = m; return m; }, e => { console.warn('지구본을 못 불러왔어요', e); return null; });
    return globeReq;
  }
  function leaveGlobe() { if (globe) globe.leave(); }

  // 도시 표시: 같은 도시에 정거장이 여럿이면 하나로(진행 중 > 다가옴 > 끝남)
  function cityMarkers(season, onlyTour) {
    const map = new Map(), rank = { live: 3, soon: 2, done: 1 };
    D().STOPS.forEach(s => {
      if (onlyTour && s.tour !== onlyTour) return;
      const st = D().stopState(s, season), c = D().CITIES[s.city];
      const cur = map.get(c.id);
      if (!cur || rank[st] > rank[cur.state]) map.set(c.id, { id: c.id, lat: c.lat, lon: c.lon, name: c.name, state: st, special: !!s.grand || (cur && cur.special), tour: s.tour });
      else if (s.grand) cur.special = true;
    });
    return [...map.values()];
  }
  function flatMap(cities) {
    const pt = c => [(c.lon + 180) / 360 * 100, (90 - c.lat) / 180 * 100];
    return `<div class="flatmap"><img src="assets/tour/earth_day.jpg" alt="세계 지도">${cities.map(c => { const [x, y] = pt(c); return `<button class="fm-dot ${c.state}${c.special ? ' special' : ''}" data-city="${c.id}" style="left:${x}%;top:${y}%" aria-label="${esc(c.name)}"><span>${esc(c.name)}</span></button>`; }).join('')}</div>`;
  }
  // 왼쪽 지구본 + 오른쪽 패널 화면 틀. 지구본을 돌리거나 도시를 누를 수 있다
  async function globeScreen(cls, panelHTML, o) {
    o = o || {};
    const season = D().seasonOf();
    const cities = cityMarkers(season, o.tour);
    app().innerHTML = `<section class="tour-scr ${cls}"${o.tourAttr ? ` data-tour="${o.tourAttr}"` : ''}>
      <div class="tl-globe" id="tlGlobe">${stage() ? '' : flatMap(cities)}<p class="tl-hint">${stage() ? '지구본을 돌려 보고 도시를 눌러요' : '도시를 눌러요'}</p></div>
      <aside class="tl-panel" id="tlPanel">${panelHTML}</aside></section>`;
    const pick = c => { CL.sound.click(); openCity(c.id); };
    if (!stage()) {
      $('#tlGlobe').addEventListener('click', e => { const b = e.target.closest('.fm-dot'); if (b) pick({ id: b.dataset.city }); });
      return;
    }
    { const m = stage()._internals().ST.mode; if (m !== 'lobby' && m !== 'globe') stage().lobby(); }
    const g = await loadGlobe();
    if (!g || !document.getElementById('tlGlobe')) return;
    const panelW = () => { const p = document.getElementById('tlPanel'); return p && innerWidth > innerHeight ? p.offsetWidth : 0; };
    g.enter({ el: $('#tlGlobe'), panel: panelW(), onPick: pick, still: !!o.focus });
    g.setCities(cities);
    const route = o.tour ? D().STOPS.filter(s => s.tour === o.tour).map(s => D().CITIES[s.city]) : null;
    g.setRoute(route, o.tour ? D().TOURS[o.tour].color : null);
    if (o.focus) g.focus(o.focus.lat, o.focus.lon, o.dist || 1.9);
    window.removeEventListener('resize', globeScreen._rs || (() => {}));
    globeScreen._rs = () => g.setPanel(panelW());
    window.addEventListener('resize', globeScreen._rs);
  }

  // ---------- AI끼리 이미 끝난 대회 결과를 채운다(시즌 진행) ----------
  function fillPast(season) {
    const t = TS(), R = t.results[season.id] = t.results[season.id] || {};
    const ap = t.aiPts[season.id] = t.aiPts[season.id] || {};
    const news = [];
    D().STOPS.forEach(s => {
      if (D().stopState(s, season) !== 'done' || R[s.id]) return;
      R[s.id] = {};
      s.events.forEach(evId => {
        const ev = D().EV[evId];
        if (ev.later) return;
        const n = ev.field[0] + Math.floor(U.rand() * (ev.field[1] - ev.field[0] + 1));
        const pf = E().pickField(ev, CL.roster, coinsOf, n, U.rand);
        const T = E().create({ evId, stopId: s.id, season: season.id, format: D().ROTATE[evId] ? D().ROTATE[evId][6] : null, field: pf.ids, human: false, tierOf: id => CL.byId(id).tier, rng: U.rand });
        E().runToEnd(T, U.rand);
        const top = E().standings(T).slice(0, 3).map(p => p.id);
        R[s.id][evId] = { w: T.winner, n: T.entries, prize: T.prizes[0], top };
        Object.values(T.players).forEach(p => { const pt = D().points(ev, p.place, T.entries); if (pt) ap[p.id] = (ap[p.id] || 0) + pt; });
        if (ev.main) news.push(`${s.label || D().TOURS[s.tour].short + ' ' + D().CITIES[s.city].name} ${ev.name}: ${nickOf(T.winner)} 우승 (${T.entries}명)`);
      });
    });
    if (news.length) { CL.state.news = (CL.state.news || []).concat(news.slice(-3)); }
    CL.save();
  }
  function seasonRank(season) {
    const t = TS(), ap = t.aiPts[season.id] || {}, me = (t.pts[season.id] || 0);
    const list = CL.roster.map(c => ({ id: c.id, nick: c.nick, pts: ap[c.id] || 0 })).concat([{ id: 0, nick: CL.state.player.nick, pts: me, me: true }]);
    list.sort((a, b) => b.pts - a.pts || (a.me ? -1 : b.me ? 1 : a.id - b.id));
    list.forEach((x, i) => { x.rank = i + 1; });
    return list;
  }
  // 트리톤: 코인 랭킹 20위 안이거나 다른 투어 메인 이벤트 우승자. 인비테이셔널: 시즌 순위 12위 안
  function gate(ev, season) {
    if (ev.later) return '오마하·숏덱은 준비 중이에요';
    if (ev.tour === 'triton') {
      const won = TS().trophies.some(x => x.main && x.tour !== 'triton' && x.place === 1);
      if (CL.myRank() > 20 && !won) return '코인 랭킹 20위 안이거나 다른 투어 메인 이벤트 우승자만 들어갈 수 있어요';
    }
    if (ev.invite) { const me = seasonRank(season).find(x => x.me); if (me.rank > 12) return `시즌 순위 12위 안만 초대돼요 (지금 ${me.rank}위)`; }
    return '';
  }

  // =================== 화면 ===================
  // ---------- 투어 로비 ----------
  async function open() {
    CL.Psych.reset();
    const season = D().seasonOf();
    fillPast(season);
    const t = TS();
    const live = CL.state.tourney;
    const stopsOf = id => D().STOPS.filter(s => s.tour === id);
    const nextStop = id => stopsOf(id).find(s => D().stopState(s, season) !== 'done');
    const card = id => {
      const tr = D().TOURS[id], s = nextStop(id), st = s ? D().stopState(s, season) : null;
      return `<button class="tour-card" data-tour="${id}" data-t="${id}"><b class="tc-name">${tr.short}</b><span class="tc-full">${esc(tr.name)}</span>
        <span class="tc-next">${s ? `${st === 'live' ? '<i class="live">진행 중</i>' : '<i>다음</i>'} ${esc(D().CITIES[s.city].name)} · ${D().fmtRange(s, season)}` : '이번 시즌 일정 끝'}</span></button>`;
    };
    const me = seasonRank(season).find(x => x.me);
    const panel = `<header class="tl-head"><button class="btn sm" id="tlBack">로비</button><div><small>${season.label} · ${season.week}주차</small><h2>글로벌 투어</h2></div><span class="coins">${U.fmt(CL.coins())}</span></header>
      <p class="fine fan top">${FAN}</p>
      ${live ? `<button class="btn primary wide" id="tlResume">진행 중인 대회 이어 하기 · ${esc(D().EV[live.evId].name)}</button>` : ''}
      <div class="tour-cards">${D().TOUR_ORDER.map(card).join('')}</div>
      <div class="tl-row"><span>시즌 포인트 <b>${U.fmt(me.pts)}</b> · ${me.rank}위</span><span>트로피 <b>${t.trophies.length}</b></span></div>
      <div class="tl-btns"><button class="btn" id="tlHof">명예의 전당</button><button class="btn" id="tlRank">시즌 순위</button></div>`;
    await globeScreen('tour-lobby', panel);
    if (!$('#tlBack')) return;
    $('#tlBack').onclick = () => { CL.sound.click(); leaveGlobe(); CL.ui.lobby(); };
    $('#tlHof').onclick = () => { CL.sound.click(); hallOfFame(); };
    $('#tlRank').onclick = () => { CL.sound.click(); hallOfFame('rank'); };
    if ($('#tlResume')) $('#tlResume').onclick = () => { CL.sound.click(); resume(); };
    app().querySelector('.tour-cards').addEventListener('click', e => { const b = e.target.closest('.tour-card'); if (b) { CL.sound.click(); tourPage(b.dataset.t); } });
  }

  // ---------- 한 투어 일정 ----------
  async function tourPage(id) {
    const season = D().seasonOf(), tr = D().TOURS[id];
    const rows = D().STOPS.filter(s => s.tour === id).map(s => {
      const st = D().stopState(s, season), c = D().CITIES[s.city];
      const res = (TS().results[season.id] || {})[s.id];
      const mainEv = s.events.map(e => D().EV[e]).find(e => e.main);
      const champ = res && mainEv && res[mainEv.id] ? ` · 우승 ${esc(nickOf(res[mainEv.id].w))}` : '';
      return `<button class="stop-row ${st}${s.grand ? ' grand' : ''}" data-s="${s.id}"><b>${esc(s.label || c.name)}</b><span>${D().fmtRange(s, season)} · ${s.weeks.length > 1 ? `${s.weeks[0]}~${s.weeks[s.weeks.length - 1]}주차` : `${s.weeks[0]}주차`}</span>
        <i>${st === 'live' ? '진행 중' : st === 'done' ? '끝남' + champ : '예정'}</i></button>`;
    }).join('');
    const panel = `<header class="tl-head"><button class="btn sm" id="tlBack">투어</button><div><small>${esc(tr.ko)}</small><h2>${tr.short}</h2></div><span></span></header>
      <div class="stops">${rows}</div><p class="fine fan">${FAN}</p>`;
    await globeScreen('tour-page', panel, { tour: id, tourAttr: id });
    if (!$('#tlBack')) return;
    $('#tlBack').onclick = () => { CL.sound.click(); open(); };
    app().querySelector('.stops').addEventListener('click', e => { const b = e.target.closest('.stop-row'); if (b) { CL.sound.click(); stopPage(b.dataset.s); } });
  }

  // 도시 표시를 눌렀을 때: 정거장이 하나면 바로, 여럿이면 고르기
  function openCity(cityId) {
    const season = D().seasonOf();
    const list = D().STOPS.filter(s => s.city === cityId);
    if (!list.length) return;
    if (list.length === 1) return stopPage(list[0].id);
    const live = list.find(s => D().stopState(s, season) === 'live');
    if (live) return stopPage(live.id);
    CL.ui.modal(`<h2>${esc(D().CITIES[cityId].name)}</h2><p>이 도시에서 열리는 투어를 골라요.</p>`, list.map(s => ({ label: s.label || D().TOURS[s.tour].short, value: s.id })).concat([{ label: '닫기', value: null }]))
      .then(v => { if (v) stopPage(v); });
  }

  // ---------- 정거장(도시) ----------
  async function stopPage(stopId, noArrive) {
    const season = D().seasonOf();
    const s = D().STOPS.find(x => x.id === stopId), c = D().CITIES[s.city], tr = D().TOURS[s.tour];
    const st = D().stopState(s, season);
    if (st === 'live' && !noArrive) { leaveGlobe(); await FX().arrival(s); }
    const res = (TS().results[season.id] || {})[s.id] || {};
    const rows = s.events.map(evId => {
      const ev = D().EV[evId], fm = D().formatOf(evId, season);
      const open_ = D().eventOpen(s, evId, season);
      const g = gate(ev, season);
      const od = s.onlyDay[evId];
      const tag = [ev.main ? '메인' : '', ev.bracelet ? '브레이슬릿' : '', ev.re ? '재참가' : '', ev.mystery ? '미스터리' : '', ev.sat ? '위성' : '', fm && D().FORMAT_KO[fm] ? D().FORMAT_KO[fm] : ''].filter(Boolean).join(' · ');
      const r = res[evId];
      const status = st === 'done' ? (r ? `우승 ${esc(nickOf(r.w))} · ${r.n}명` : '끝남') : st === 'soon' ? '예정' : g ? '조건' : open_ ? '오늘 참가 가능' : od ? `${od[0]}주차 ${['월', '화', '수', '목', '금', '토', '일'][od[1]]}요일만` : '닫힘';
      return `<button class="ev-row${open_ && !g ? ' open' : ''}${ev.main ? ' main' : ''}" data-e="${evId}"><b>${esc(ev.name)}</b><span class="en">${esc(ev.en)}</span>
        <span>${U.fmt(ev.buyin)} + ${U.fmt(ev.fee)} · 시작 칩 ${U.fmt(ev.stack)}${tag ? ' · ' + tag : ''}</span><i>${status}</i></button>`;
    }).join('');
    const panel = `<header class="tl-head"><button class="btn sm" id="tlBack">${tr.short}</button><div><small>${esc(c.country)} · ${D().fmtRange(s, season)}</small><h2>${esc(s.label || c.name)}</h2></div><span class="coins">${U.fmt(CL.coins())}</span></header>
      <p class="fine">${esc(c.ko)} · ${st === 'live' ? '지금 열려 있어요' : st === 'done' ? '이번 시즌 일정이 끝났어요' : '아직 열리지 않았어요'}</p>
      <div class="events">${rows}</div><p class="fine fan">${FAN}</p>`;
    await globeScreen('stop-page', panel, { tour: s.tour, tourAttr: s.tour, focus: c, dist: 2.3 });
    if (!$('#tlBack')) return;
    $('#tlBack').onclick = () => { CL.sound.click(); tourPage(s.tour); };
    app().querySelector('.events').addEventListener('click', e => { const b = e.target.closest('.ev-row'); if (b) { CL.sound.click(); eventPage(s.id, b.dataset.e); } });
  }

  // ---------- 이벤트 상세 ----------
  function eventPage(stopId, evId) {
    const season = D().seasonOf();
    const s = D().STOPS.find(x => x.id === stopId), ev = D().EV[evId], tr = D().TOURS[s.tour];
    const fm = D().formatOf(evId, season);
    const hpl = D().handsPerLevel(ev, fm);
    const est = Math.round((ev.field[0] + ev.field[1]) / 2);
    const pool = est * ev.buyin, pay = D().payouts(est, (ev.bounty || ev.mystery || fm === 'bounty') ? pool / 2 : pool);
    const ticket = TS().tickets[evId] || 0;
    const open_ = D().eventOpen(s, evId, season), g = gate(ev, season);
    const can = open_ && !g && (ticket > 0 || CL.coins() >= costOf(ev));
    const why = !open_ ? '오늘은 참가할 수 없어요' : g || (ticket > 0 ? '' : CL.coins() < costOf(ev) ? `코인이 부족해요 (${U.fmt(costOf(ev))} 필요)` : '');
    const size = fm === 'headsup' ? 2 : fm === 'shorthanded' ? 4 : 6;
    leaveGlobe();
    if (stage()) stage().lobby();
    app().innerHTML = `<section class="page ev-page" data-tour="${s.tour}">
      <header class="bar"><button class="btn" id="back">${esc(D().CITIES[s.city].name)}</button><h2>${esc(ev.name)}</h2><span class="coins">${U.fmt(CL.coins())}</span></header>
      <div class="ev-grid">
        <div class="ev-info"><small>${tr.short} · ${esc(ev.en)}${fm && D().FORMAT_KO[fm] ? ' · ' + D().FORMAT_KO[fm] : ''}</small>
          <table class="rec">
            <tr><td>참가비</td><td class="r">${U.fmt(ev.buyin)} + 수수료 ${U.fmt(ev.fee)}</td></tr>
            <tr><td>시작 칩</td><td class="r">${U.fmt(ev.stack)} (${Math.round(ev.stack / 100)}BB)</td></tr>
            <tr><td>블라인드</td><td class="r">50/100부터 레벨마다 약 1.5배 · ${hpl}판마다 · 3레벨부터 BB 앤티</td></tr>
            <tr><td>테이블</td><td class="r">${size}인 · 4레벨마다 휴식</td></tr>
            <tr><td>참가 인원</td><td class="r">${ev.field[0]}~${ev.field[1]}명(예상)</td></tr>
            <tr><td>상금</td><td class="r">상위 약 15% · 1등 약 ${Math.round(pay[0] / pool * 100)}%</td></tr>
            ${ev.re ? '<tr><td>재참가</td><td class="r">4레벨까지 1번</td></tr>' : ''}
            ${ev.sat ? `<tr><td>위성</td><td class="r">상위 입상자에게 ${esc(D().EV[ev.sat].name)} 참가권</td></tr>` : ''}
            ${ev.mystery ? '<tr><td>미스터리 바운티</td><td class="r">상금권부터 탈락시키면 봉투(하나는 아주 큼)</td></tr>' : ''}
            ${(ev.bounty || fm === 'bounty') ? '<tr><td>바운티</td><td class="r">탈락시킨 사람 현상금(참가비 절반)</td></tr>' : ''}
          </table>
          ${ticket ? `<p class="gift">참가권 ${ticket}장이 있어요. 코인 대신 참가권으로 들어가요.</p>` : ''}
          <p class="fine">대회 중 나가도 저장돼서 이어 할 수 있어요. 휴식 시간마다 자동 저장돼요.</p></div>
        <div class="ev-side"><h3>예상 상금(${est}명 기준)</h3><ol class="pay">${pay.slice(0, 6).map((v, i) => `<li><span>${i + 1}위</span><b>${U.fmt(v)}</b></li>`).join('')}${pay.length > 6 ? `<li class="fine">… ${pay.length}위까지</li>` : ''}</ol>
          <button class="btn primary big wide" id="reg"${can && !CL.state.tourney ? '' : ' disabled'}>${ticket ? '참가권으로 등록' : `등록 ${U.fmt(costOf(ev))}코인`}</button>
          <p class="fine" id="why">${CL.state.tourney ? '진행 중인 대회를 먼저 끝내야 해요' : esc(why)}</p></div>
      </div><p class="fine fan">${FAN}</p></section>`;
    $('#back').onclick = () => stopPage(stopId, true);
    $('#reg').onclick = () => { CL.sound.unlock(); register(s, ev, fm); };
  }

  // ---------- 등록 → 대기실(10초) ----------
  async function register(s, ev, fm) {
    const season = D().seasonOf(), t = TS();
    const useTicket = (t.tickets[ev.id] || 0) > 0;
    if (!useTicket && CL.coins() < costOf(ev)) return CL.ui.toast('코인이 부족해요');
    const ok = await CL.ui.modal(`<h2>${esc(ev.name)} 등록</h2><p>${useTicket ? '참가권 1장을 써요.' : `${U.fmt(costOf(ev))}코인(참가비 ${U.fmt(ev.buyin)} + 수수료 ${U.fmt(ev.fee)})을 내요.`}</p>`, [{ label: '취소', value: false }, { label: '등록', value: true, primary: true }]);
    if (!ok) return;
    if (useTicket) t.tickets[ev.id]--; else CL.addCoins(-costOf(ev));
    const n = ev.field[0] + Math.floor(U.rand() * (ev.field[1] - ev.field[0] + 1)) - 1;
    const pf = E().pickField(ev, CL.roster, coinsOf, n, U.rand);
    // AI 참가비: 후원 출전이 아니면 자기 코인에서
    pf.ids.forEach(id => { if (!pf.sponsored.includes(id)) CL.aiCoins(id, -costOf(ev)); });
    const T = E().create({ evId: ev.id, stopId: s.id, season: season.id, format: fm, field: pf.ids, human: true, tierOf: id => CL.byId(id).tier, rng: U.rand });
    const M = { T, evId: ev.id, stopId: s.id, season: season.id, format: fm, cost: useTicket ? 0 : costOf(ev), ticket: useTicket, sponsored: pf.sponsored, hbtn: null, flags: {}, news: [], at: Date.now() };
    CL.state.tourney = M; CL.save();
    await waitingRoom(M);
    arena(M, true);
  }
  function waitingRoom(M) {
    return new Promise(res => {
      const ev = D().EV[M.evId], tr = D().TOURS[ev.tour], T = M.T;
      const ids = Object.keys(T.players).map(Number).filter(id => id !== 0);
      const tbl = E().tableOf(T, 0);
      app().innerHTML = `<section class="page wait-room" data-tour="${tr.id}">
        <header class="bar"><span></span><h2>${tr.short} · ${esc(ev.name)}</h2><span class="coins">${U.fmt(CL.coins())}</span></header>
        <div class="wr-main"><div class="wr-count"><small>곧 시작해요</small><b id="wrN">10</b><span>테이블 ${tbl.id} · ${tbl.seats.indexOf(0) + 1}번 자리</span>
          <p class="fine">참가 ${T.entries}명 · 상금 풀 ${U.fmt(T.pool + T.bountyPool)} · ${T.paid}위까지 상금</p>
          <button class="btn primary" id="wrGo">바로 시작</button></div>
          <ul class="wr-list" id="wrList"></ul></div></section>`;
      const list = $('#wrList');
      let i = 0, k = 10, done = false;
      const add = () => { if (i >= ids.length) return; const c = CL.byId(ids[i++]); list.insertAdjacentHTML('afterbegin', `<li><b>${esc(c.nick)}</b><span>${CL.TIER_KO[c.tier]}</span>${M.sponsored.includes(c.id) ? '<i>후원 출전</i>' : ''}</li>`); };
      const ai = setInterval(() => { add(); if (U.rand() < 0.5) add(); }, Math.max(60, 9000 / ids.length));
      const end = () => { if (done) return; done = true; clearInterval(ai); clearInterval(cd); res(); };
      const cd = setInterval(() => { k--; const el = $('#wrN'); if (el) el.textContent = k; if (k <= 0) end(); }, 1000);
      $('#wrGo').onclick = () => { CL.sound.click(); end(); };
      FX().ambience('hall', 0.25);
    });
  }

  // =================== 경기장 ===================
  function resume() {
    const M = CL.state.tourney;
    if (!M) return open();
    arena(M, true);
  }
  // 칩 많은 순서 등수(0..1, 1이 칩 리더)
  function stackRank(T, id) { const a = E().alive(T); const me = T.players[id]; return a.length > 1 ? a.filter(p => p.chips < me.chips).length / (a.length - 1) : 1; }

  async function arena(M, entering) {
    const T = M.T, ev = D().EV[M.evId], tr = D().TOURS[ev.tour];
    const s = D().STOPS.find(x => x.id === M.stopId);
    leaveGlobe();
    if (!T.players[0].alive || T.done) return afterBust(M);
    const actors = new Map();
    const human = CL.makeHumanActor();
    CL.Psych.reset(human);
    actors.set(0, human);
    const actorOf = id => { if (!actors.has(id)) actors.set(id, CL.makeAIActor(CL.byId(id))); return actors.get(id); };
    const dealer = CL.Psych.makeActor({ kind: 'dealer', char: CL.dealerChar, nick: '딜러', tier: 2, stats: { poker: 70, observe: 60, judge: 60, grit: 60, stamina: 90 }, pers: { aggr: .5, bluff: .2, talk: .4 } });
    let gone = false, Tb = null, R = null, order = [], seats = [], liveTrue = 0, models = new Map(), builtKey = '';
    const habits = new Map([[0, CL.games.holdem.humanHabit()]]); // 테이블을 옮겨도 이어지는 상대 습관 기억
    const isFT = () => E().aliveCount(T) <= E().sizeOf(T);
    const title = () => `${tr.short} ${ev.en}${isFT() ? ' · FINAL TABLE' : ''}`;

    FX().stopAmb();
    if (stage()) stage().env(isFT() ? 'final' : 'hall', tr);

    function leave() {
      return CL.ui.modal('<h2>대회를 잠시 나갈까요?</h2><p>지금 상태가 저장돼요. 투어 로비에서 이어 할 수 있어요.</p><p class="fine">이번 판에 건 칩은 판이 끝난 것으로 치지 않고, 판 시작 때 칩으로 돌아가요.</p>', [{ label: '계속하기', value: false, primary: true }, { label: '나가기', value: true }])
        .then(ok => {
          if (!ok) return false;
          gone = true; CL.saveHumanStamina(human); CL.save();
          FX().hudRemove(); open();
          return false;
        });
    }
    // 내 테이블을 (다시) 차린다: 자리 구성이 바뀌었을 때만
    function build() {
      const t = E().tableOf(T, 0);
      const k = t.seats.indexOf(0);
      order = t.seats.slice(k).concat(t.seats.slice(0, k));
      const key = t.id + ':' + order.join(',');
      if (key === builtKey && Tb) return false;
      builtKey = key;
      actors.forEach(a => { a.views = []; });
      seats = order.map(id => ({ actor: actorOf(id), chips: T.players[id].chips, human: id === 0, id, c: id ? CL.byId(id) : null }));
      seats.forEach(x => { if (!habits.has(x.id)) habits.set(x.id, H().newModel()); });
      models = new Map(seats.map((x, i) => [i, habits.get(x.id)]));
      Tb = CL.table.build({ game: 'holdem', title: title(), room: { tier: evTier(ev) }, shape: 'stadium', tour: tr, opps: seats.slice(1).map(x => x.actor), dealer, me: human, help: 'holdem', trueVal: () => liveTrue, onLeave: leave });
      const sec = document.querySelector('.table-screen'); sec.classList.add('hd', 'n' + seats.length, 'tourney'); sec.dataset.tour = tr.id;
      Tb.focus(seats[1] ? seats[1].actor : null);
      R = CL.games.holdem.makeRunner({ T: Tb, seats, human, models,
        blinds: () => E().blinds(T), isGone: () => gone, onLive: v => { liveTrue = v; }, hands: () => T.hand + 1,
        money: () => Tb.money(`칩 <b>${U.fmt(seats[0].chips)}</b> · ${E().aliveCount(T)}/${T.entries}`),
        decide: (st, i, ctx) => H().decideTourney(st, i, Object.assign(ctx, { tourney: { bubble: E().pressure(T), stackRank: stackRank(T, seats[i].id) } })),
        quick: () => !!(R && R.st && R.st.P[0] && (R.st.P[0].folded || R.st.P[0].out)),
        pressure: () => 1 + E().pressure(T) * 0.8,
        tag: i => { const p = T.players[seats[i].id]; return p && p.bounty && T.bountyOn ? ` <span class="hd-bounty">🎯${U.fmt(p.bounty)}</span>` : ''; },
        tv: (k2, d) => { if (k2 === 'allin') FX().lowerThird('ALL-IN', esc(d.nick)); },
      });
      R.render();
      return true;
    }
    function hudUpdate() {
      const L = E().blinds(T), b = E().bubbleInfo(T), meP = T.players[0];
      const left = T.hpl - (T.hand % T.hpl);
      const rank = E().standings(T).findIndex(p => p.id === 0) + 1;
      FX().hudTop(`<b class="tv-brand">${tr.short}</b><span>${esc(ev.en)}</span><span>LV ${L.lv} · ${U.fmt(L.sb)}/${U.fmt(L.bb)}${L.ante ? ` (${U.fmt(L.ante)})` : ''}</span><span>다음 레벨 ${left}판</span>`);
      FX().hudSide(`<div><small>남은 인원</small><b>${b.left}/${T.entries}</b></div><div><small>평균</small><b>${U.fmt(E().avgStack(T))}</b></div><div><small>내 순위</small><b>${meP.alive ? rank : '-'}</b></div><div><small>${b.itm ? '상금권' : '상금까지'}</small><b>${b.itm ? 'ITM' : b.toMoney + '명'}</b></div>${b.handForHand ? '<div class="hfh">핸드 포 핸드</div>' : ''}`);
      const top = E().standings(T).filter(p => p.alive).slice(0, 5).map((p, i) => `${i + 1}. ${esc(nickOf(p.id))} <b>${U.fmt(p.chips)}</b>`);
      FX().ticker(['CHIP LEADERS'].concat(top).concat(M.news.slice(-4)));
      if (stage() && stage().envScreen) stage().envScreen(isFT() ? 'FINAL TABLE' : 'CHIP COUNTS', E().standings(T).filter(p => p.alive).slice(0, 9).map(p => [nickOf(p.id), U.fmt(p.chips)]), tr);
    }
    async function breakTime() {
      human.stamina = Math.min(human.staminaMax, human.stamina + human.staminaMax * 0.25);
      CL.saveHumanStamina(human); CL.save();
      const day = ev.kind === 'main' ? Math.floor((T.level - 1) / 4) + 1 : 0;
      const v = await CL.ui.modal(`<h2>휴식 시간${day ? ` · DAY ${day} 끝` : ''}</h2><p>4레벨마다 쉬어요. 체력이 회복됐고 대회가 저장됐어요.</p><p class="fine">다음 레벨 ${T.level}: ${U.fmt(E().blinds(T).sb)}/${U.fmt(E().blinds(T).bb)} · 남은 ${E().aliveCount(T)}명</p>`, [{ label: '나가서 나중에 이어 하기', value: 'leave' }, { label: '계속', value: 'go', primary: true }]);
      if (v === 'leave') { gone = true; FX().hudRemove(); open(); return false; }
      if (day) await FX().card(`DAY ${day + 1}`, ev.name, `남은 ${E().aliveCount(T)}명`, 2000);
      return true;
    }

    FX().hudShow(true, tr.id);
    build(); hudUpdate();
    // 첫 입장: 대회장 뒤 높은 곳에서 날아와 내 자리에 앉는 동안 자막
    if (entering) {
      FX().flyIn(isFT() ? 'final' : 'hall');
      await FX().hallEntrance({ tour: tr.id, title: ev.name, sub: `${s.label || D().CITIES[s.city].name} · ${T.entries}명 · 레벨 ${T.level}`, final: isFT() });
    }
    Tb.log(`${ev.name}. 시작 칩 ${U.fmt(T.stack)}, ${T.entries}명이 겨뤄요.`);
    await U.sleep(900);

    while (!gone) {
      if (T.done || !T.players[0].alive) break;
      // 파이널 테이블: 한 번 소개하고 무대를 바꾼다
      if (isFT() && !M.flags.ft) {
        M.flags.ft = 1; CL.save();
        FX().bubble(false);
        const t = E().tableOf(T, 0);
        await FX().finalTable({ tour: tr.id, title: ev.name, players: t.seats.map((id, i) => ({ nick: nickOf(id), chips: T.players[id].chips, me: id === 0, seat: i + 1, sub: id ? CL.TIER_KO[CL.byId(id).tier] : '나', face: CL.ui.faceHTML(charOf(id), 'confident') })) });
        if (stage()) stage().env('final', tr);
        builtKey = ''; build(); FX().flyIn('final');
      } else if (build()) Tb.log(`테이블 ${E().tableOf(T, 0).id}로 옮겼어요.`);
      seats.forEach(x => { x.chips = T.players[x.id].chips; });
      let bi = M.hbtn != null ? order.indexOf(M.hbtn) : -1;
      if (bi < 0) bi = Math.floor(U.rand() * seats.length);
      const start = {}; seats.forEach(x => { start[x.id] = x.chips; });
      hudUpdate();
      const st = await R.playHand(bi);
      if (!st || gone) return;
      const end = {}; seats.forEach(x => { end[x.id] = x.chips; });
      const won = st.result.won, wk = Object.keys(won).sort((a, b) => won[b] - won[a])[0];
      const killer = wk != null ? seats[+wk].id : null;
      const nb = st.nextLive(st.button);
      M.hbtn = nb >= 0 ? order[nb] : null;
      const before = E().bubbleInfo(T);
      const r = E().step(T, U.rand, { start, end, killer });
      // 탈락 소식
      for (const e of r.elims) {
        const at = order.includes(e.id);
        const extra = [e.bounty ? `바운티 ${U.fmt(e.bounty)}` : '', e.mystery ? `봉투 ${U.fmt(e.mystery)}` : '', e.ticket ? '참가권' : ''].filter(Boolean).join(' · ');
        M.news.push(`${esc(nickOf(e.id))} 탈락 ${e.place}위${e.prize ? ' · ' + U.fmt(e.prize) : ''}`);
        if (at && e.id !== 0) {
          Tb.setOut(actorOf(e.id), true);
          await FX().eliminated(nickOf(e.id), e.place, e.prize, extra);
          if (e.killer === 0 && e.mystery) await FX().card('MYSTERY BOUNTY', `+${U.fmt(e.mystery)}`, '봉투를 열었어요', 2200);
          else if (e.killer === 0 && e.bounty) FX().lowerThird('BOUNTY', `+${U.fmt(e.bounty)}`);
        }
      }
      M.news = M.news.slice(-12);
      CL.save();
      if (r.done || !T.players[0].alive) break;
      const b = E().bubbleInfo(T);
      if (b.bubble && !b.itm && !before.bubble) { FX().bubble(true, b.handForHand); FX().lowerThird('BUBBLE', `${b.toMoney}명만 더 떨어지면 상금권`); }
      else if (b.bubble && b.handForHand && !before.handForHand) FX().bubble(true, true);
      if (b.itm && !before.itm) await FX().burst(b.left);
      if (r.levelUp) await FX().levelUp(E().blinds(T), T.hpl);
      if (r.brk && !(await breakTime())) return;
      await U.sleep(R.st && R.st.P[0].folded ? 250 : 700);
    }
    if (gone) return;
    FX().bubble(false);
    if (!T.players[0].alive && !T.done) {
      const meP = T.players[0];
      await FX().eliminated(CL.state.player.nick, meP.place, meP.prize);
    }
    CL.saveHumanStamina(human);
    afterBust(M);
  }

  // ---------- 탈락 뒤: 재참가 · 빠르게 보기 · 결과 바로 ----------
  async function afterBust(M) {
    const T = M.T, ev = D().EV[M.evId];
    if (T.done) return finish(M);
    const canRe = E().canReenter(T, 0) && CL.coins() >= costOf(ev);
    const meP = T.players[0];
    const v = await CL.ui.modal(`<h2>${meP.place}위로 탈락했어요</h2><p>${meP.prize ? `상금 ${U.fmt(meP.prize)}코인을 받아요(대회가 끝나면 들어와요).` : '상금권 밖이에요.'} 남은 ${E().aliveCount(T)}명</p>
      ${E().canReenter(T, 0) ? `<p class="fine">4레벨까지 1번 재참가할 수 있어요(${U.fmt(costOf(ev))}코인).</p>` : ''}`,
      (canRe ? [{ label: `재참가 ${U.fmt(costOf(ev))}`, value: 're', primary: true }] : []).concat([{ label: '빠르게 지켜보기', value: 'watch', primary: !canRe }, { label: '결과 바로 보기', value: 'skip' }]));
    if (v === 're') {
      CL.addCoins(-costOf(ev)); M.cost += costOf(ev);
      E().reenter(T, 0, U.rand); M.hbtn = null; M.flags.ft = 0; CL.save();
      FX().lowerThird('RE-ENTRY', '새 칩으로 다시 앉아요');
      return arena(M, false);
    }
    if (v === 'skip') { E().runToEnd(T, U.rand); return finish(M); }
    return watch(M);
  }
  // 남은 대회를 빠르게: 칩 순위표가 바뀌는 걸 본다
  function watch(M) {
    const T = M.T, ev = D().EV[M.evId], tr = D().TOURS[ev.tour];
    FX().hudShow(false);
    if (stage()) stage().lobby();
    app().innerHTML = `<section class="page tour-watch" data-tour="${tr.id}"><header class="bar"><span></span><h2>${tr.short} · ${esc(ev.name)}</h2><button class="btn" id="wSkip">결과 바로</button></header>
      <p class="fine" id="wInfo"></p><ol class="w-list" id="wList"></ol></section>`;
    let stop = false;
    $('#wSkip').onclick = () => { stop = true; E().runToEnd(T, U.rand); finish(M); };
    const draw = () => {
      const L = E().blinds(T);
      $('#wInfo').textContent = `레벨 ${L.lv} · ${U.fmt(L.sb)}/${U.fmt(L.bb)} · 남은 ${E().aliveCount(T)}명 / ${T.entries}`;
      $('#wList').innerHTML = E().standings(T).filter(p => p.alive).slice(0, 12).map(p => `<li><b>${esc(nickOf(p.id))}</b><span>${U.fmt(p.chips)}</span></li>`).join('');
    };
    const tick = () => {
      if (stop || !document.getElementById('wList')) return;
      for (let k = 0; k < 3 && !T.done; k++) E().step(T, U.rand, null);
      draw();
      if (T.done) { stop = true; setTimeout(() => finish(M), 600); return; }
      setTimeout(tick, CL.motion.reduced() ? 20 : 90);
    };
    draw(); tick();
  }

  // ---------- 끝: 상금·포인트·트로피 정산 → 시상식 → 결과 ----------
  async function finish(M) {
    const T = M.T, ev = D().EV[M.evId], tr = D().TOURS[ev.tour], t = TS();
    const s = D().STOPS.find(x => x.id === M.stopId);
    if (M.settled) return results(M);
    M.settled = true;
    const season = M.season;
    t.pts[season] = t.pts[season] || 0;
    const ap = t.aiPts[season] = t.aiPts[season] || {};
    let myGain = 0, ticketWon = false;
    Object.values(T.players).forEach(p => {
      let cash = p.prize + p.bountyWon + p.mystery;
      if (p.id === 0) {
        if (T.sat && p.ticket) { cash -= T.ticketValue; t.tickets[T.sat] = (t.tickets[T.sat] || 0) + 1; ticketWon = true; }
        myGain = cash; CL.addCoins(cash);
      } else if (cash) CL.aiCoins(p.id, cash);
      const pt = D().points(ev, p.place, T.entries);
      if (pt) { if (p.id === 0) t.pts[season] += pt; else ap[p.id] = (ap[p.id] || 0) + pt; }
    });
    const me = T.players[0];
    const myPts = D().points(ev, me.place, T.entries);
    M.res = { place: me.place, gain: myGain, pts: myPts, ticket: ticketWon, n: T.entries, winner: T.winner };
    t.history.unshift({ ev: ev.id, stop: s.id, season, place: me.place, n: T.entries, prize: myGain, cost: M.cost, at: Date.now() });
    t.history = t.history.slice(0, 60);
    if (me.place === 1) t.trophies.unshift({ ev: ev.id, tour: ev.tour, stop: s.id, city: s.city, season, place: 1, prize: myGain, n: T.entries, main: !!ev.main, bracelet: !!ev.bracelet, at: Date.now() });
    // 이번 시즌 이 이벤트 우승자 기록(가장 최근)
    const R = t.results[season] = t.results[season] || {};
    R[s.id] = R[s.id] || {};
    R[s.id][ev.id] = { w: T.winner, n: T.entries, prize: T.prizes[0], top: E().standings(T).slice(0, 3).map(p => p.id), live: true };
    CL.grantXP({ tier: evTier(ev) }, me.place <= T.paid, { judge: 1.3, poker: 1.2, grit: 1.3 });
    CL.record('tourney', me.place <= T.paid, myGain - M.cost);
    CL.state.tourney = null; CL.save();
    FX().hudRemove();
    // 시상식: 우승자(나든 AI든)를 무대에서
    const w = T.players[T.winner];
    await FX().ceremony({ tour: tr.id, title: ev.name + (ev.bracelet ? ' · 브레이슬릿' : ''), nick: nickOf(T.winner), prize: w.prize + w.bountyWon + w.mystery,
      trophy: ev.bracelet ? 'bracelet' : tr.trophy,
      extra: [['참가', `${T.entries}명`], [T.winner === 0 ? '시즌 포인트' : '내 순위', T.winner === 0 ? `+${myPts}` : `${me.place}위`]] });
    results(M);
  }
  function results(M) {
    const T = M.T, ev = D().EV[M.evId], tr = D().TOURS[ev.tour], r = M.res;
    if (stage()) stage().lobby();
    const rows = E().standings(T).slice(0, Math.max(T.paid, 6)).map(p => `<tr class="${p.id === 0 ? 'me' : ''}"><td>${p.place}</td><td>${esc(nickOf(p.id))}</td><td class="r">${p.prize ? U.fmt(p.prize) : '-'}</td><td class="r">${p.ko}</td></tr>`).join('');
    app().innerHTML = `<section class="page tour-result" data-tour="${tr.id}">
      <header class="bar"><button class="btn" id="back">투어</button><h2>${tr.short} · ${esc(ev.name)}</h2><span class="coins">${U.fmt(CL.coins())}</span></header>
      <div class="tr-grid"><div class="tr-me"><small>내 순위</small><b class="tr-place">${r.place}<i>/${r.n}</i></b>
        <p class="delta ${r.gain - M.cost >= 0 ? 'plus' : 'minus'}">받은 상금 ${U.fmt(r.gain)}코인 (참가비 ${U.fmt(M.cost)})</p>
        ${r.ticket ? `<p class="gift">${esc(D().EV[T.sat].name)} 참가권을 얻었어요!</p>` : ''}
        <p>시즌 포인트 +${r.pts}</p>
        <div class="row2"><button class="btn" id="hof">명예의 전당</button><button class="btn primary" id="again">투어 로비</button></div></div>
        <table class="rec standings"><tr><th>순위</th><th>이름</th><th class="r">상금</th><th class="r">KO</th></tr>${rows}</table></div></section>`;
    $('#back').onclick = open; $('#again').onclick = open;
    $('#hof').onclick = () => hallOfFame();
  }

  // ---------- 명예의 전당 ----------
  function hallOfFame(tab) {
    tab = tab || 'trophy';
    const t = TS(), season = D().seasonOf();
    leaveGlobe();
    if (stage()) stage().lobby();
    const evName = id => D().EV[id] ? D().EV[id].name : id;
    const stopName = id => { const s = D().STOPS.find(x => x.id === id); return s ? (s.label || D().TOURS[s.tour].short + ' ' + D().CITIES[s.city].name) : id; };
    let body = '';
    if (tab === 'trophy') {
      body = t.trophies.length ? `<div class="trophies">${t.trophies.map(x => `<div class="trophy" data-tour="${x.tour}"><b>${D().TOURS[x.tour].short}</b><span>${esc(evName(x.ev))}</span><small>${esc(stopName(x.stop))} · ${x.season} · ${x.n}명 · ${U.fmt(x.prize)}</small></div>`).join('')}</div>`
        : '<p class="fine">아직 트로피가 없어요. 데일리부터 도전해 봐요.</p>';
      body += `<h3>최근 기록</h3><table class="rec">${t.history.slice(0, 12).map(h => `<tr><td>${esc(stopName(h.stop))} · ${esc(evName(h.ev))}</td><td class="r">${h.place}/${h.n}</td><td class="r">${h.prize ? '+' + U.fmt(h.prize) : '-'}</td></tr>`).join('') || '<tr><td class="fine">아직 기록이 없어요</td></tr>'}</table>`;
    } else if (tab === 'rank') {
      const list = seasonRank(season), me = list.find(x => x.me);
      body = `<p class="fine">${season.label} · 12위까지 트리톤 인비테이셔널 초대</p><ol class="rank-list">${list.slice(0, 30).map(x => `<li class="${x.me ? 'me' : ''}"><span>${x.rank}</span><b>${esc(x.nick)}</b><i>${U.fmt(x.pts)}</i></li>`).join('')}${me.rank > 30 ? `<li class="me"><span>${me.rank}</span><b>${esc(me.nick)}</b><i>${U.fmt(me.pts)}</i></li>` : ''}</ol>`;
    } else {
      const R = t.results[season.id] || {};
      body = D().STOPS.filter(s => R[s.id] && Object.keys(R[s.id]).length).map(s => `<h3>${esc(stopName(s.id))}</h3><table class="rec">${Object.keys(R[s.id]).map(e => `<tr><td>${esc(evName(e))}</td><td>${esc(nickOf(R[s.id][e].w))}</td><td class="r">${R[s.id][e].n}명</td></tr>`).join('')}</table>`).join('') || '<p class="fine">이번 시즌에 끝난 대회가 아직 없어요.</p>';
    }
    app().innerHTML = `<section class="page hof"><header class="bar"><button class="btn" id="back">투어</button><h2>명예의 전당</h2><span></span></header>
      <div class="seg" id="hofTab"><button data-t="trophy" aria-pressed="${tab === 'trophy'}">내 트로피</button><button data-t="rank" aria-pressed="${tab === 'rank'}">시즌 순위</button><button data-t="champ" aria-pressed="${tab === 'champ'}">이번 시즌 우승자</button></div>
      ${body}<p class="fine fan">${FAN}</p></section>`;
    $('#back').onclick = open;
    $('#hofTab').onclick = e => { const b = e.target.closest('button'); if (b) { CL.sound.click(); hallOfFame(b.dataset.t); } };
  }

  CL.tourney = { open, resume, FAN, seasonRank, fillPast, _dbg: { stopPage, eventPage, arena, hallOfFame, register } };
})();
