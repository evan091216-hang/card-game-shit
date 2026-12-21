// 대회 연출: 도착 시네마틱(켄 번스·시차·자막·환경음), 대회장 입장, TV 중계 그래픽(로어서드·탈락 카드·칩 리더 티커),
// 레벨·휴식·데이 전환 카드, 버블(어둡게·심장 소리·박수), 파이널 테이블 소개 카드, 시상식(꽃가루·트로피·상금 세기).
// 모두 건너뛸 수 있고, 두 번째부터는 짧게, 움직임 줄이기(설정 또는 ?motion=reduced)면 정지 화면 한 장으로 줄인다.
(function () {
  'use strict';
  const CL = window.CL, U = CL.util;
  const D = () => CL.tourData;
  const stage = () => (CL.stage && CL.stage.active ? CL.stage : null);
  const reduced = () => CL.motion && CL.motion.reduced();
  const esc = s => U.esc(s);

  // ---------- 겹치는 층 ----------
  function layer(cls) {
    const el = document.createElement('div');
    el.className = 'tfx ' + cls;
    document.body.appendChild(el);
    return el;
  }
  // 누르면 건너뛰는 대기. ms가 지나거나 건너뛰면 끝난다
  function hold(el, ms) {
    return new Promise(res => {
      let done = false;
      const end = () => { if (done) return; done = true; clearTimeout(h); el.removeEventListener('click', end); res(); };
      const h = setTimeout(end, ms);
      el.addEventListener('click', end);
      const sk = el.querySelector('.tfx-skip'); if (sk) sk.addEventListener('click', e => { e.stopPropagation(); end(); });
    });
  }
  const fadeOut = (el, ms) => new Promise(r => { el.classList.add('out'); setTimeout(() => { el.remove(); r(); }, reduced() ? 0 : (ms || 450)); });
  const skipBtn = () => '<button class="tfx-skip btn sm" aria-label="건너뛰기">건너뛰기 ›</button>';
  // 본 적 있는 연출은 짧게
  function seen(key) {
    const t = CL.state && CL.state.tour; if (!t) return false;
    t.seen = t.seen || {};
    const was = !!t.seen[key]; t.seen[key] = 1; return was;
  }

  // ---------- 환경음(Web Audio로 직접 만든다) ----------
  let AC = null, amb = null;
  function ac() {
    if (!(CL.state && CL.state.settings && CL.state.settings.sound)) return null;
    try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { AC = null; }
    return AC;
  }
  function noiseBuf(c) {
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } // 갈색 잡음
    return b;
  }
  // kind: casino(웅성임+칩 소리) | waves(파도) | city(도시 웅웅+경적) | forest(바람+새) | hall(대회장 웅성임) | heart(심장 소리)
  function ambience(kind, gainV) {
    stopAmb();
    const c = ac(); if (!c) return;
    const out = c.createGain(); out.gain.value = 0; out.connect(c.destination);
    out.gain.linearRampToValueAtTime(gainV || 0.5, c.currentTime + 1.2);
    const nodes = [out], timers = [];
    const src = c.createBufferSource(); src.buffer = noiseBuf(c); src.loop = true;
    const f = c.createBiquadFilter(); const g = c.createGain();
    src.connect(f); f.connect(g); g.connect(out); src.start(); nodes.push(src);
    const tick = (fn, ms) => { const h = setInterval(() => { if (c.state === 'running') fn(c.currentTime); }, ms); timers.push(h); };
    const blip = (freq, t, dur, v, type) => { const o = c.createOscillator(), og = c.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(v, t + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(og); og.connect(out); o.start(t); o.stop(t + dur + 0.05); };
    if (kind === 'waves') {
      f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0.5;
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo);
      tick(t => { if (Math.random() < 0.3) blip(2400 + Math.random() * 800, t, 0.12, 0.01); }, 900); // 갈매기 비슷한 높은 소리 가끔
    } else if (kind === 'forest') {
      f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.5; g.gain.value = 0.35;
      tick(t => { if (Math.random() < 0.5) { const b = 2600 + Math.random() * 1600; for (let k = 0; k < 3; k++) blip(b + k * 180, t + k * 0.09, 0.07, 0.03); } }, 1100);
    } else if (kind === 'city') {
      f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0.7;
      tick(t => { if (Math.random() < 0.18) { blip(392, t, 0.35, 0.025, 'sawtooth'); blip(330, t + 0.05, 0.35, 0.02, 'sawtooth'); } }, 1800);
    } else if (kind === 'heart') {
      f.type = 'lowpass'; f.frequency.value = 120; g.gain.value = 0.15;
      tick(t => { blip(55, t, 0.16, 0.5); blip(48, t + 0.22, 0.2, 0.4); }, 1000);
    } else { // casino / hall: 사람 웅성임(대역 잡음) + 칩 소리
      f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7; g.gain.value = 0.6;
      tick(t => { const k = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < k; i++) blip(2600 + Math.random() * 1500, t + i * 0.05, 0.05, 0.012); }, kind === 'hall' ? 1300 : 800);
    }
    amb = { out, nodes, timers, c };
  }
  function stopAmb() {
    if (!amb) return;
    const a = amb; amb = null;
    a.timers.forEach(clearInterval);
    try { a.out.gain.cancelScheduledValues(a.c.currentTime); a.out.gain.setTargetAtTime(0, a.c.currentTime, 0.3); } catch (e) { /* 이미 끝남 */ }
    setTimeout(() => a.nodes.forEach(n => { try { n.stop ? n.stop() : n.disconnect(); } catch (e) { /* 무시 */ } }), 1200);
  }
  // 박수: 짧은 잡음 펄스를 여러 겹
  function applause(sec) {
    const c = ac(); if (!c) return;
    const b = noiseBuf(c), t0 = c.currentTime;
    for (let i = 0; i < sec * 40; i++) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1400 + Math.random() * 1800; f.Q.value = 1.4;
      const t = t0 + Math.random() * sec, env = Math.min(1, (sec - (t - t0)) / sec + 0.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * env, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(f); f.connect(g); g.connect(c.destination); s.start(t, Math.random()); s.stop(t + 0.07);
    }
  }
  function sting(tour) { // 투어 소개 음(짧은 화음)
    const c = ac(); if (!c) return;
    const t = c.currentTime, base = { wsop: 220, ept: 246.9, wpt: 261.6, triton: 196 }[tour] || 220;
    [1, 1.26, 1.5, 2].forEach((m, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = base * m; g.gain.setValueAtTime(0.0001, t + i * 0.06); g.gain.exponentialRampToValueAtTime(0.08, t + i * 0.06 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2); o.connect(g); g.connect(c.destination); o.start(t + i * 0.06); o.stop(t + 2.4); });
  }

  // ---------- 도시 그림(진짜 사진이 오기 전 대체): 하늘 그라디언트 + 시차 스카이라인 3겹 ----------
  function seeded(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  function skyline(id, layerK, color) {
    const r = seeded(id + layerK), W = 1600, H = 400;
    let x = 0, d = `M0 ${H}`;
    const coast = CL.tourData.CITIES[id] && CL.tourData.CITIES[id].amb === 'waves';
    while (x < W) {
      const w = 30 + r() * (90 - layerK * 20), base = H * (0.35 + layerK * 0.18);
      let h = (coast && r() < 0.35 ? 0.2 : 1) * (base * (0.3 + r() * 0.9));
      if (r() < 0.06 && layerK === 0) h *= 1.8; // 가끔 높은 탑
      d += ` L${x.toFixed(0)} ${(H - h).toFixed(0)} L${(x + w).toFixed(0)} ${(H - h).toFixed(0)}`;
      if (r() < 0.2) { d += ` L${(x + w).toFixed(0)} ${(H - h * 0.7).toFixed(0)}`; }
      x += w;
    }
    d += ` L${W} ${H} Z`;
    // 창문 불빛
    let win = '';
    const wr = seeded(id + 'w' + layerK);
    for (let i = 0; i < 140 - layerK * 40; i++) win += `<rect x="${(wr() * W).toFixed(0)}" y="${(H * (0.55 + wr() * 0.42)).toFixed(0)}" width="3" height="4" fill="rgba(255,214,140,${(0.25 + wr() * 0.6).toFixed(2)})"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice"><path d="${d}" fill="${color}"/>${layerK > 0 ? win : ''}</svg>`;
  }
  const SKY = { casino: ['#0b0820', '#3a1846', '#d0703a'], waves: ['#0a1a33', '#1f4f7a', '#f0a868'], city: ['#08101e', '#283b5e', '#c98a5a'], forest: ['#0a1410', '#24403a', '#b98a56'] };
  // 나중에 GPT 아트가 assets/tour/city_<id>.jpg로 들어오면 그걸 쓴다(없으면 위 대체 그림)
  const cityImg = id => `assets/tour/city_${id}.jpg`;

  // ---------- 도착 시네마틱(약 8초, 다시 보면 약 3.5초) ----------
  async function arrival(stop) {
    const D_ = D(), city = D_.CITIES[stop.city], tour = D_.TOURS[stop.tour];
    const first = !seen('arr_' + stop.id);
    const ms = reduced() ? 1600 : first ? 8000 : 3500;
    const sky = SKY[city.amb] || SKY.city;
    const el = layer('arrival' + (reduced() ? ' still' : ''));
    el.dataset.tour = tour.id;
    el.style.setProperty('--dur', ms + 'ms');
    el.innerHTML = `<div class="arr-bg" style="background:linear-gradient(180deg,${sky[0]} 0%,${sky[1]} 55%,${sky[2]} 100%)"></div>
      ${(D_.ART && D_.ART.city.includes(city.id)) ? `<img class="arr-photo" alt="" src="${cityImg(city.id)}" onerror="this.remove()">` : ''}
      <div class="arr-l l3">${skyline(city.id, 0, 'rgba(10,12,24,.55)')}</div>
      <div class="arr-l l2">${skyline(city.id, 1, 'rgba(8,9,18,.8)')}</div>
      <div class="arr-l l1">${skyline(city.id, 2, '#05060c')}</div>
      <div class="arr-vig"></div>
      <div class="arr-cap"><div class="arr-tour">${esc(stop.label || tour.short + ' ' + city.name)}</div>
        <h1>${esc(city.name)}</h1><div class="arr-country">${esc(city.country)}</div>
        <div class="arr-ko">${esc(city.ko)} · ${esc(D_.fmtRange(stop, D_.seasonOf()))}</div></div>
      <div class="lbox t"></div><div class="lbox b"></div>${skipBtn()}`;
    ambience(city.amb, 0.45); sting(tour.id);
    requestAnimationFrame(() => el.classList.add('go'));
    await hold(el, ms);
    stopAmb();
    await fadeOut(el, 600);
  }

  // ---------- 대회장 입장(약 5초): 3D 대회장 뒤 높은 곳에서 날아와 내 자리로 ----------
  async function hallEntrance(o) {
    // o: {tour, title, sub, final}
    const first = !seen(o.final ? 'ft_enter' : 'hall_enter');
    const ms = reduced() ? 1200 : first ? 5000 : 2600;
    const el = layer('hallin');
    el.dataset.tour = o.tour;
    el.innerHTML = `<div class="lbox t"></div><div class="lbox b"></div><div class="hall-cap"><small>${esc(D().TOURS[o.tour].name)}</small><h2>${esc(o.title)}</h2><p>${esc(o.sub || '')}</p></div>${skipBtn()}`;
    ambience('hall', 0.32);
    requestAnimationFrame(() => el.classList.add('go'));
    await hold(el, ms);
    await fadeOut(el, 500);
  }
  // 테이블에 앉은 뒤 카메라를 날려 보낸다(table() 직후 카메라가 자리 잡은 다음)
  function flyIn(kind) { const S = stage(); if (S && !reduced()) setTimeout(() => S.enter(kind), 140); }

  // ---------- TV 중계 그래픽 ----------
  let hud = null;
  function hudEl() {
    if (hud && document.body.contains(hud)) return hud;
    hud = layer('tvhud');
    hud.innerHTML = '<div class="tv-top"></div><div class="tv-side"></div><div class="tv-l3"></div><div class="tv-tick"><div class="tv-tick-in"></div></div>';
    return hud;
  }
  function hudShow(on, tour) { const h = hudEl(); h.hidden = !on; if (tour) h.dataset.tour = tour; if (!on) { stopAmb(); document.body.classList.remove('tfx-bubble'); } }
  function hudRemove() { if (hud) { hud.remove(); hud = null; } stopAmb(); document.body.classList.remove('tfx-bubble'); }
  // 위쪽 띠: 대회 이름 · 레벨 · 블라인드 · 남은 인원
  function hudTop(html) {
    const h = hudEl(); h.querySelector('.tv-top').innerHTML = html;
    // TV 띠는 3D 쪽(왼쪽 칸)에만: 오른쪽 판·버튼 칸이 시작하는 곳까지
    const c = document.getElementById('tCenter'), r = c && c.getBoundingClientRect();
    h.style.setProperty('--colw', (r && r.left > 100 && r.left < innerWidth - 50 ? r.left : innerWidth) + 'px');
  }
  function hudSide(html) { hudEl().querySelector('.tv-side').innerHTML = html; }
  // 칩 리더 티커
  function ticker(items) {
    const el = hudEl().querySelector('.tv-tick-in');
    const html = items.map(t => `<span>${t}</span>`).join('<i>◆</i>');
    if (el._h === html) return; el._h = html;
    el.innerHTML = html + '<i>◆</i>' + html; // 이어 흐르게 두 번
    el.style.animationDuration = Math.max(18, items.length * 5) + 's';
  }
  // 로어서드(이름 자막)
  let l3T = 0;
  function lowerThird(title, sub, ms) {
    const el = hudEl().querySelector('.tv-l3');
    el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${sub}</span>` : ''}`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(l3T); l3T = setTimeout(() => el.classList.remove('on'), ms || 3800);
  }
  // 탈락 카드(가운데 크게, 2.4초)
  async function eliminated(nick, place, prize, extra) {
    const el = layer('elim');
    el.innerHTML = `<div class="elim-card"><small>ELIMINATED</small><b>${esc(nick)}</b><span>${place}위${prize ? ` · ${U.fmt(prize)}코인` : ''}${extra ? ' · ' + extra : ''}</span></div>`;
    requestAnimationFrame(() => el.classList.add('go'));
    await hold(el, reduced() ? 900 : 2400);
    await fadeOut(el, 300);
  }
  // 레벨·데이·휴식 등 전환 카드
  async function card(kicker, title, sub, ms) {
    const el = layer('tcard');
    el.innerHTML = `<div class="tcard-in"><small>${esc(kicker)}</small><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
    requestAnimationFrame(() => el.classList.add('go'));
    await hold(el, reduced() ? 700 : (ms || 1800));
    await fadeOut(el, 300);
  }
  function levelUp(L, hpl) { return card(`LEVEL ${L.lv}`, `${U.fmt(L.sb)} / ${U.fmt(L.bb)}`, L.ante ? `빅 블라인드 앤티 ${U.fmt(L.ante)} · 레벨당 ${hpl}판` : `레벨당 ${hpl}판`, 1500); }

  // ---------- 버블 ----------
  function bubble(on, hfh) {
    document.body.classList.toggle('tfx-bubble', !!on);
    const S = stage(); if (S && S.tension) S.tension(on ? 'bubble' : 'calm');
    if (on) ambience('heart', hfh ? 0.6 : 0.35); else stopAmb();
  }
  async function burst(n) {
    bubble(false); applause(3);
    await card('BUBBLE BURST', '상금권 진입!', `남은 ${n}명 모두 상금을 받아요`, 2200);
  }

  // ---------- 파이널 테이블 소개 ----------
  // players: [{nick, chips, sub, faceHTML}] 칩 적은 순서로 소개
  async function finalTable(o) {
    const first = !seen('ft_intro');
    const el = layer('ftintro');
    el.dataset.tour = o.tour;
    const list = o.players.slice().sort((a, b) => a.chips - b.chips);
    el.innerHTML = `<div class="ft-head"><small>${esc(D().TOURS[o.tour].name)}</small><h2>FINAL TABLE</h2><p>${esc(o.title)}</p></div><div class="ft-cards"></div>${skipBtn()}`;
    requestAnimationFrame(() => el.classList.add('go'));
    applause(2.2); sting(o.tour);
    const box = el.querySelector('.ft-cards');
    let skipped = false;
    el.addEventListener('click', () => { skipped = true; });
    const per = reduced() ? 0 : first ? 1100 : 450;
    for (let i = 0; i < list.length && !skipped; i++) {
      const p = list[i];
      box.insertAdjacentHTML('beforeend', `<div class="ft-p${p.me ? ' me' : ''}"><div class="ft-face">${p.face || ''}</div><b>${esc(p.nick)}</b><span>${U.fmt(p.chips)}</span><small>${p.sub || ''}</small><em>SEAT ${p.seat || i + 1}</em></div>`);
      await new Promise(r => setTimeout(r, per));
    }
    if (skipped) box.innerHTML = list.map((p, i) => `<div class="ft-p show${p.me ? ' me' : ''}"><div class="ft-face">${p.face || ''}</div><b>${esc(p.nick)}</b><span>${U.fmt(p.chips)}</span><small>${p.sub || ''}</small><em>SEAT ${p.seat || i + 1}</em></div>`).join('');
    else await hold(el, reduced() ? 600 : 1600);
    await fadeOut(el, 400);
  }

  // ---------- 시상식 ----------
  // o: {tour, title, nick, me, prize, extra:[[label, value]], trophy}
  function trophySVG(kind, col) {
    if (kind === 'bracelet') return `<svg viewBox="0 0 120 120"><ellipse cx="60" cy="64" rx="44" ry="30" fill="none" stroke="${col}" stroke-width="10"/><ellipse cx="60" cy="64" rx="44" ry="30" fill="none" stroke="#fff6" stroke-width="2"/><rect x="44" y="26" width="32" height="22" rx="4" fill="${col}"/><circle cx="60" cy="37" r="6" fill="#fff9"/></svg>`;
    return `<svg viewBox="0 0 120 120"><path d="M34 18h52v18c0 22-12 36-26 38-14-2-26-16-26-38z" fill="${col}"/><path d="M34 26H18c0 16 8 24 18 26M86 26h16c0 16-8 24-18 26" fill="none" stroke="${col}" stroke-width="6"/><rect x="54" y="74" width="12" height="16" fill="${col}"/><rect x="38" y="90" width="44" height="12" rx="2" fill="${col}"/><path d="M44 24c2 14 6 24 14 30" stroke="#fff7" stroke-width="3" fill="none"/></svg>`;
  }
  function confetti(el, colors) {
    if (reduced()) return () => {};
    const cv = document.createElement('canvas'); cv.className = 'confetti'; el.appendChild(cv);
    const g = cv.getContext('2d'); let W, H;
    const fit = () => { W = cv.width = el.clientWidth; H = cv.height = el.clientHeight; }; fit();
    const P = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: -Math.random() * H, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 8, w: 5 + Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)] }));
    let last = performance.now(), on = true;
    const tick = t => {
      if (!on) return;
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      g.clearRect(0, 0, W, H);
      P.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; } g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); g.restore(); });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => { on = false; };
  }
  function ceremony(o) {
    return new Promise(res => {
      const tour = D().TOURS[o.tour];
      const el = layer('ceremony');
      el.dataset.tour = o.tour;
      el.innerHTML = `<div class="cer-in"><div class="cer-trophy">${trophySVG(o.trophy || tour.trophy, tour.color)}</div>
        <small>${esc(tour.name)}</small><h2>${esc(o.title)}</h2><h1>${esc(o.nick)}</h1>
        <div class="cer-prize"><b class="cnt">0</b> 코인</div>
        ${(o.extra || []).map(r => `<div class="cer-row"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}
        <button class="btn primary big" id="cerOk">${o.button || '계속'}</button></div>`;
      const stop = confetti(el, [tour.color, tour.color2, '#ffffff', '#ff5d73']);
      applause(4); sting(o.tour);
      requestAnimationFrame(() => el.classList.add('go'));
      CL.countUp(el.querySelector('.cnt'), 0, o.prize, reduced() ? 0 : 2400);
      el.querySelector('#cerOk').onclick = () => { CL.sound.click(); stop(); fadeOut(el, 400).then(res); };
    });
  }

  CL.tourFx = { arrival, hallEntrance, flyIn, hudShow, hudRemove, hudTop, hudSide, ticker, lowerThird, eliminated, card, levelUp, bubble, burst, finalTable, ceremony, ambience, stopAmb, applause, seen };
})();
