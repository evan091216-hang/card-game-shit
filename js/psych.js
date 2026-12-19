// 심리전 엔진: 얼굴 좌석, 미세 표정 텔(정직/거짓), 이모지, 말풍선, 체력
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, F = window.CardLoungeFaces;

  const POKER = F.EXPRESSIONS.poker.p;
  // 내 표정 연기 버튼은 3개: 무표정 / 자신만만 / 초조
  const EMOJI = [['poker', '😐'], ['confident', '😏'], ['nervous', '😰']];
  const EMOJI_VAL = { poker: 0, confident: 0.8, excited: 1, sad: -0.8, surprised: 0.3, nervous: -0.7, annoyed: -0.5 };
  const MICRO_VAL = { goodHand: 1, badHand: -1, hiddenShock: 0.6, holdAnger: -0.6, glance: 0.3 };
  // 미세 표정이 화면에 보이는 최소 세기(내 관찰력 0일 때). 표시만 바꾸고 AI가 읽는 값(tellLog)은 그대로다
  const VIS0 = 0.55;
  // 표정 연기 버튼 쿨다운(ms): tests/psych_sim.js 결과. 4초부터 연타로 AI 읽기가 포화되지 않고, 5초면 결정 한 번에 두 번까지만
  const EMOJI_COOL = 5000;
  // AI가 레이즈할 때 짓는 겉 표정 [자신만만, 무표정, 초조] 확률. 강한 패 / 약한 패(블러프). 등급이 높을수록 섞는다(psych_sim.js)
  const COVER = {
    strong: [[0.62, 0.23, 0.15], [0.45, 0.35, 0.20], [0.34, 0.36, 0.30], [0.33, 0.34, 0.33]],
    weak: [[0.22, 0.20, 0.58], [0.34, 0.31, 0.35], [0.36, 0.34, 0.30], [0.34, 0.33, 0.33]],
  };
  const COVER_KEY = ['confident', 'poker', 'nervous'];
  // 숨은 속마음(화면에 표시하지 않음): 패 수준 → 감정. 표정 관리에 실패하면 이게 드러난다
  const BASE = { confident: '자신감', nervous: '불안', poker: '담담함' };
  const OPPOSITE = { goodHand: 'badHand', badHand: 'goodHand', hiddenShock: 'holdAnger', holdAnger: 'hiddenShock', glance: 'badHand' };

  const LINES = {
    attack: ['받아라!', '미안~', '이건 아플걸?', '선물이야', '하하, 먹어!'],
    attacked: ['으악!', '너무해…', '이걸 나한테?', '기억해 둘게', '흠…'],
    counter: ['어림없지!', '돌려줄게', '반사!', '그럴 줄 알았어'],
    onecard: ['원카드!'],
    catch: ['원카드 안 외쳤지?', '잡았다!', '딱 걸렸어'],
    caught: ['아차…', '깜빡했네'],
    win: ['오늘 운이 좋네', '고마워~', '역시 나야', '한 판 더?'],
    lose: ['다음엔 안 져', '아쉽다', '흠, 봐줬어'],
    think: ['흠…', '어디 보자', '음…'],
    tease: ['표정 보니 별로인가 봐?', '긴장한 거 다 보여', '손이 떨리는데?', '그 패로 되겠어?'],
    bluff: ['자신 있으면 따라와', '나 이번엔 좋아', '포기하는 게 좋을걸'],
    laugh: ['ㅋㅋ', '하하', '아이고~', '저런…'],
    dealerGreet: ['어서 오세요.', '행운을 빕니다.', '베팅해 주세요.'],
    dealerBust: ['버스트입니다.'], dealerWin: ['딜러 승입니다.'], dealerLose: ['축하드립니다.'], dealerPush: ['푸시입니다.'],
  };

  let uidSeq = 0, viewer = null, raf = 0, lastFrame = 0;
  const actors = new Set();
  let tellLog = [];

  function makeActor(o) {
    const max = o.staminaMax || CL.staminaMax(o.stats.stamina);
    return {
      uid: ++uidSeq, kind: o.kind, char: o.char, nick: o.nick, tier: o.tier == null ? 1 : o.tier,
      stats: o.stats, pers: o.pers || { aggr: 0.5, bluff: 0.3, talk: 0.5 },
      stamina: o.stamina == null ? max : o.stamina, staminaMax: max,
      target: Object.assign({}, POKER), shown: Object.assign({}, POKER), revertAt: 0,
      micro: null, nextBlink: performance.now() + 1500 + Math.random() * 3000, blinkT0: -1,
      views: [], bubbleEl: null, bubbleTimer: 0, stamEl: null, lastKey: '',
    };
  }

  const stamFactor = a => 0.55 + 0.45 * (a.stamina / a.staminaMax);
  const eff = (a, k) => a.stats[k] * stamFactor(a);

  // ---------- 화면 ----------
  function seatEl(a, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'seat' + (opts.cls ? ' ' + opts.cls : '');
    el.dataset.uid = a.uid;
    el.innerHTML = `<div class="bubble" hidden></div><div class="face"></div>` +
      (opts.noName ? '' : `<div class="nick">${U.esc(a.nick)}</div>`) +
      `<div class="info"></div><div class="stam" title="체력"><i></i></div>`;
    a.bubbleEl = el.querySelector('.bubble');
    a.stamEl = el.querySelector('.stam i');
    // 3D 무대에서는 얼굴을 3D로 그리므로 SVG 얼굴을 붙이지 않는다
    if (!opts.noView) addView(a, el.querySelector('.face'));
    updateStamina(a);
    return el;
  }
  function addView(a, faceEl) { a.views.push(faceEl); a.lastKey = ''; actors.add(a); ensureLoop(); }
  function removeView(a, faceEl) { a.views = a.views.filter(v => v !== faceEl); }
  function updateStamina(a) {
    if (!a.stamEl) return;
    const r = a.stamina / a.staminaMax;
    a.stamEl.style.width = Math.round(r * 100) + '%';
    a.stamEl.style.background = r > 0.5 ? '#5fd38d' : r > 0.25 ? '#f0c24a' : '#e5533d';
  }

  function ensureLoop() { if (!raf) raf = requestAnimationFrame(loop); }
  function envelope(t) {
    if (t <= 0 || t >= 1) return 0;
    const s = x => x * x * (3 - 2 * x);
    if (t < 0.25) return s(t / 0.25);
    if (t < 0.6) return 1;
    return 1 - s((t - 0.6) / 0.4);
  }
  // 이 순간 얼굴에 보이는 표정 수치: 기본 표정으로 부드럽게 옮겨 가고, 미세 표정과 깜빡임을 더한다.
  // 2D 얼굴(SVG)과 3D 무대가 같은 값을 쓴다. 같은 시각에 여러 번 불러도 한 번만 계산한다
  function frameParams(a, now) {
    if (a._pt === now) return a._p;
    if (a.revertAt && now > a.revertAt) { a.target = Object.assign({}, POKER); a.revertAt = 0; a.moodKey = null; if (hook('onMood')) CL.stage.onMood(a, null); }
    const dt = a._pt ? Math.min(200, now - a._pt) : 30;
    a._pt = now;
    a.shown = F.lerpParams(a.shown, a.target, 1 - Math.pow(0.78, dt / 30));
    let p = a.shown;
    if (a.micro) {
      const t = (now - a.micro.t0) / a.micro.dur;
      if (t >= 1) a.micro = null;
      else {
        let k = a.micro.strength;
        if (a.kind !== 'human' && viewer) k *= VIS0 + (1 - VIS0) * eff(viewer, 'observe') / 100;
        if (k > 0.12) p = F.addDelta(p, F.MICRO[a.micro.key].d, envelope(t) * k);
      }
    }
    a._pRaw = p; // 깜빡임 넣기 전 값(3D 모션 2는 깜빡임을 따로 그린다)
    if (now > a.nextBlink) { a.blinkT0 = now; a.nextBlink = now + 2200 + Math.random() * 3800; }
    const bt = (now - a.blinkT0) / 150;
    if (bt >= 0 && bt <= 1) p = Object.assign({}, p, { open: p.open * Math.abs(1 - 2 * bt) });
    a._p = p;
    return p;
  }
  const hook = k => CL.stage && CL.stage.active && CL.stage[k];

  function loop(now) {
    raf = 0;
    if (now - lastFrame < 30) { ensureLoop(); return; }
    lastFrame = now;
    let any = false;
    actors.forEach(a => {
      if (!a.views.length || !a.views.some(v => v.isConnected)) { if (!a.views.some(v => v.isConnected)) actors.delete(a); return; }
      any = true;
      const p = frameParams(a, now);
      if (CL.sheets && CL.sheets.ready(a.char)) { sheetFrame(a, now); return; }
      const svg = F.renderFace(a.char, p);
      const key = svg.replace(/f\d+_/g, '');
      if (key !== a.lastKey) { a.views.forEach(v => { if (v.isConnected) v.innerHTML = svg; }); a.lastKey = key; }
    });
    if (any) ensureLoop();
  }

  // 3D 표정 시트가 있는 캐릭터: 같은 시계로 그림 칸을 바꿔 끼운다
  function sheetFrame(a, now) {
    const S = CL.sheets;
    let base = 0;
    if (a.moodKey && S.CELL[a.moodKey] != null) base = S.CELL[a.moodKey];
    else if (a.thinking) base = S.CELL.think;
    else if (a.stamina / a.staminaMax < 0.22) base = S.CELL.tired;
    else if (now < (a.asideUntil || 0)) base = a.asideCell;
    else if (now > (a.nextAside || 0)) {
      if (a.nextAside) { a.asideCell = Math.random() < 0.6 ? S.CELL.aside : S.CELL.down; a.asideUntil = now + 500 + Math.random() * 700; }
      a.nextAside = now + 5000 + Math.random() * 7000;
    }
    let micro = -1, microOp = 0;
    if (a.micro) {
      const t = (now - a.micro.t0) / a.micro.dur;
      let k = a.micro.strength;
      if (a.kind !== 'human' && viewer) k *= VIS0 + (1 - VIS0) * eff(viewer, 'observe') / 100;
      if (k > 0.12 && t < 1) { micro = S.MICRO_CELL[a.micro.key]; microOp = Math.min(1, envelope(t) * k * 1.1); }
    }
    const bt = (now - a.blinkT0) / 150;
    const blink = bt > 0.08 && bt < 0.92 && base !== S.CELL.excited ? 1 : 0;
    const id = S.sheetId(a.char);
    a.views.forEach(v => {
      if (!v.isConnected) return;
      if (!v._sv || v._sv.id !== id) { v._sv = S.mount(v, a.char); v._sv.id = id; }
      S.update(v._sv, { base, micro, microOp, blink });
    });
  }
  function think(a, on) { a.thinking = !!on; ensureLoop(); if (hook('onThink')) CL.stage.onThink(a, !!on); }

  // ---------- 표정 ----------
  function setMood(a, key, holdMs) {
    a.target = Object.assign({}, F.EXPRESSIONS[key] ? F.EXPRESSIONS[key].p : POKER);
    a.moodKey = key === 'poker' ? null : key;
    a.revertAt = holdMs === 0 ? 0 : performance.now() + (holdMs || 2600);
    ensureLoop();
    if (hook('onMood')) CL.stage.onMood(a, a.moodKey, holdMs);
  }
  function playMicro(a, key, strength, dur) {
    a.micro = { key, strength: U.clamp(strength, 0, 1), dur: dur || 350, t0: performance.now() };
    ensureLoop();
  }

  // AI가 상황을 느낄 때: 포커페이스 능력치와 체력에 따라 진짜 속마음이 새거나, 높은 등급은 일부러 거짓 신호를 보낸다
  // val: +1(좋음) / -1(나쁨) / 'shock' / 'anger' / 'glance'
  function feel(a, val, intensity, opts) {
    opts = opts || {};
    intensity = intensity == null ? 0.6 : intensity;
    const key = val === 'shock' ? 'hiddenShock' : val === 'anger' ? 'holdAnger' : val === 'glance' ? 'glance' : (val > 0 ? 'goodHand' : 'badHand');
    const pk = eff(a, 'poker');
    const leakP = U.clamp((1 - pk / 110) * intensity * (opts.leakMul || 1), 0.03, 0.95);
    let fakeP = 0;
    if (a.kind !== 'human') fakeP = (opts.fakeP != null ? opts.fakeP : [0, 0.06, 0.16, 0.3][a.tier] * (0.5 + a.pers.bluff));
    const r = U.rand();
    let shown = null, honest = true;
    if (r < fakeP) { shown = OPPOSITE[key]; honest = false; }
    else if (r < fakeP + leakP) shown = key;
    if (!shown) return null;
    const strength = honest ? U.clamp(0.3 + 0.7 * (1 - pk / 100), 0.2, 1) * (0.6 + 0.4 * intensity) : 0.5 + 0.3 * U.rand();
    const dur = honest ? 220 + 300 * (1 - pk / 100) : 360 + U.rand() * 120;
    playMicro(a, shown, strength, dur);
    tellLog.push({ t: performance.now(), uid: a.uid, val: MICRO_VAL[shown], honest, strength });
    if (tellLog.length > 400) tellLog = tellLog.slice(-300);
    return { shown, honest };
  }

  // AI가 베팅할 때의 겉 표정(연기). 사람에게 보이는 표현일 뿐 tellLog에는 남기지 않아 AI끼리의 읽기·밸런스는 그대로다
  function cover(a, strong) {
    if (a.kind === 'human') return null;
    const w = COVER[strong ? 'strong' : 'weak'][U.clamp(a.tier, 0, 3)];
    let r = U.rand(), k = 0;
    while (k < 2 && r >= w[k]) { r -= w[k]; k++; }
    const key = COVER_KEY[k];
    if (key === 'poker') { a.target = Object.assign({}, POKER); a.moodKey = null; a.revertAt = 0; ensureLoop(); if (hook('onMood')) CL.stage.onMood(a, null); }
    else setMood(a, key, 1500 + U.rand() * 700);
    return key;
  }
  // 숨은 속마음: 패 수준(trueVal)에서 정해진다. 화면에는 표시하지 않는다
  function baseOf(trueVal) { return trueVal > 0.2 ? 'confident' : trueVal < -0.2 ? 'nervous' : 'poker'; }
  // 표정 연기 쿨다운: 남은 ms (0이면 누를 수 있음)
  function emojiWait(h) { return Math.max(0, (h._emoT || 0) + EMOJI_COOL - performance.now()); }

  // 사용자가 이모지를 고르면: 포커페이스 능력치만큼의 확률로 그 표정이 되고, 실패하면 숨은 속마음이 드러난다
  // 돌려주는 값: {ok, base(속마음 키), name(속마음 이름)} / 쿨다운 중이면 null
  function emoji(h, key, trueVal) {
    if (emojiWait(h) > 0) return null;
    h._emoT = performance.now();
    const base = baseOf(trueVal), res = { ok: true, base, name: BASE[base], wait: EMOJI_COOL };
    const pShow = 0.3 + 0.7 * eff(h, 'poker') / 100;
    const ev = EMOJI_VAL[key] || 0;
    if (U.rand() < pShow) {
      setMood(h, key, 3200);
      const honest = ev === 0 ? Math.abs(trueVal) < 0.4 : Math.sign(ev) === Math.sign(trueVal);
      tellLog.push({ t: performance.now(), uid: h.uid, val: ev, honest, strength: 0.8, emoji: true });
      return res;
    }
    const k = trueVal > 0.2 ? 'goodHand' : trueVal < -0.2 ? 'badHand' : 'glance';
    playMicro(h, k, 0.95, 520);
    setMood(h, base, 1600);
    tellLog.push({ t: performance.now(), uid: h.uid, val: Math.sign(trueVal) || 0, honest: true, strength: 0.95 });
    res.ok = false;
    return res;
  }

  // 사람의 표정 연기를 AI가 기억한다: 패가 공개될 때(판 끝, 쇼다운) 연기가 진짜였는지 맞춰 보고 믿음을 고친다.
  // 저장: CL.state.player.readModel = {h: 진짜였던 횟수, f: 속였던 횟수} (판이 바뀌어도 이어진다)
  function model() {
    const p = CL.state && CL.state.player;
    if (!p) return { h: 2, f: 1 };
    return (p.readModel = p.readModel || { h: 2, f: 1 });
  }
  // 사람 연기에 대한 신뢰도 0~1: 0.5보다 낮으면 반대로 읽는다
  function trust() { const m = model(); return (m.h + 1) / (m.h + m.f + 2); }
  function learn(h) {
    const m = model();
    tellLog.forEach(ev => {
      if (ev.uid !== h.uid || !ev.emoji || ev.learned) return;
      ev.learned = true;
      if (ev.val === 0) return;
      if (ev.honest) m.h++; else m.f++;
    });
    // 오래된 기억은 조금씩 흐려진다
    const tot = m.h + m.f;
    if (tot > 40) { m.h *= 40 / tot; m.f *= 40 / tot; }
    if (CL.save) CL.save();
  }

  // AI가 다른 플레이어의 표정을 읽는다: 관찰력은 보는 확률, 판단력과 등급은 거짓 신호를 알아채는 확률
  // 사람의 이모지 연기는 지금까지 배운 신뢰도로 가중한다(등급이 높을수록 기억을 잘 쓴다)
  function readTells(reader, target, windowMs) {
    const now = performance.now(); let s = 0, n = 0;
    const seeP = 0.25 + 0.75 * eff(reader, 'observe') / 100;
    const detect = (eff(reader, 'judge') / 100) * [0.25, 0.45, 0.65, 0.85][reader.tier];
    const useMem = [0.2, 0.5, 0.8, 1][reader.tier];
    const tw = 2 * trust() - 1;
    for (const ev of tellLog) {
      if (ev.uid !== target.uid || now - ev.t > (windowMs || 7000)) continue;
      if (U.rand() > seeP * Math.min(1, ev.strength * 1.3)) continue;
      let v = ev.val;
      if (ev.emoji) v *= (1 - useMem) + useMem * tw;
      else if (!ev.honest && U.rand() < detect) v = -v;
      s += v * ev.strength; n++;
    }
    return { score: U.clamp(s, -1, 1), n };
  }

  // ---------- 말풍선 ----------
  function say(a, text, ms) {
    if (hook('onSay')) CL.stage.onSay(a, text);
    if (CL.voice) CL.voice.say(a, text);
    if (!a.bubbleEl) return;
    a.bubbleEl.textContent = text; a.bubbleEl.hidden = false;
    clearTimeout(a.bubbleTimer);
    a.bubbleTimer = setTimeout(() => { if (a.bubbleEl) a.bubbleEl.hidden = true; }, ms || 1800);
  }
  function line(a, type, force) {
    const arr = LINES[type]; if (!arr) return;
    if (force || U.rand() < 0.25 + a.pers.talk * 0.6) say(a, U.pick(arr));
  }
  // 다른 사람에게 일이 생기면 AI끼리도 반응한다
  function react(others, kind) {
    others.forEach(o => {
      if (o.kind !== 'ai') return;
      if (U.rand() < 0.18 + o.pers.talk * 0.25) {
        if (kind === 'bad') { setMood(o, U.rand() < 0.5 ? 'excited' : 'confident', 1500); if (U.rand() < o.pers.talk) line(o, 'laugh', true); }
        else if (kind === 'good') { setMood(o, U.rand() < 0.5 ? 'annoyed' : 'sad', 1500); }
      }
    });
  }

  // ---------- 체력 ----------
  // 판이 후반으로 갈수록 더 많이 깎이고, 승부사 기질이 높을수록 덜 깎인다
  function drain(a, amount, progress) {
    const grit = a.stats.grit / 100;
    const d = amount * (1 + (progress || 0) * (1.3 - grit)) * (1.15 - grit * 0.4);
    a.stamina = Math.max(0, a.stamina - d);
    updateStamina(a);
  }

  function reset(humanViewer) { tellLog = []; viewer = humanViewer || null; }
  function setViewer(h) { viewer = h; }

  CL.Psych = { frameParams, learn, trust, EMOJI, EMOJI_VAL, makeActor, seatEl, addView, removeView, setMood, playMicro, feel, emoji, emojiWait, cover, baseOf, EMOJI_COOL, readTells, say, line, react, drain, eff, stamFactor, reset, setViewer, updateStamina, think };
})();
