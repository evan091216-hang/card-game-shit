// 소리: 효과음 · 배경음악 · 캐릭터 목소리 (모두 Web Audio로 합성, 외부 파일 없음)
// 소리를 꺼도 게임은 그대로 진행된다. 모든 함수는 소리가 안 될 때 조용히 아무것도 하지 않는다.
(function () {
  'use strict';
  const CL = window.CL;
  let ctx = null, master = null, sfxBus = null, bgmBus = null, voiceBus = null, verb = null, noiseBuf = null;
  let bgmOn = false, bgmTimer = null, nextBar = 0, bar = 0, duckUntil = 0;

  function impulse(c, sec) {
    const len = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return b;
  }
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
      master = ctx.createGain(); master.gain.value = 0.85; master.connect(comp); comp.connect(ctx.destination);
      verb = ctx.createConvolver(); verb.buffer = impulse(ctx, 2.4);
      const wet = ctx.createGain(); wet.gain.value = 0.32; verb.connect(wet); wet.connect(master);
      const mk = (v, send) => { const g = ctx.createGain(); g.gain.value = v; g.connect(master); if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(verb); } return g; };
      sfxBus = mk(0.9, 0.18); bgmBus = mk(0.0, 0.55); voiceBus = mk(0.95, 0.22);
      // 2초짜리 흰 소음을 한 번만 만들어 두고 계속 재사용한다
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }
  const st = () => (CL.state && CL.state.settings) || {};
  const on = () => st().sound && ensure();

  // ---------- 기본 음원 ----------
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function tone(freq, dur, type, vol, when, dest, attack) {
    const t = when || ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    env(g, t, attack || 0.006, vol, dur);
    o.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function noise(dur, vol, freq, when, dest, type, q, sweepTo) {
    const t = when || ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq || 3000, t); f.Q.value = q || 0.8;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    env(g, t, 0.004, vol, dur);
    src.connect(f); f.connect(g); g.connect(dest || sfxBus);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }
  // 전자 피아노(로즈) 느낌: 사인 FM + 느린 감쇠
  function epiano(freq, t, dur, vol, dest) {
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    car.frequency.value = freq; mod.frequency.value = freq * 1.0;
    mg.gain.setValueAtTime(freq * 1.6, t); mg.gain.exponentialRampToValueAtTime(freq * 0.15, t + 0.6);
    lp.type = 'lowpass'; lp.frequency.value = 2200;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mod.connect(mg); mg.connect(car.frequency); car.connect(lp); lp.connect(g); g.connect(dest);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }
  // 비브라폰: 사인 + 트레몰로
  function vibe(freq, t, dur, vol, dest) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), tr = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.frequency.value = freq; o2.frequency.value = freq * 4; const g2 = ctx.createGain(); g2.gain.value = 0.08;
    lfo.frequency.value = 5.2; lg.gain.value = 0.25; tr.gain.value = 0.75; lfo.connect(lg); lg.connect(tr.gain);
    env(g, t, 0.004, vol, dur);
    o.connect(tr); o2.connect(g2); g2.connect(tr); tr.connect(g); g.connect(dest);
    [o, o2, lfo].forEach(x => { x.start(t); x.stop(t + dur + 0.05); });
  }
  // 콘트라베이스: 삼각파 + 저역 통과, 손가락으로 튕기는 감쇠
  function bass(freq, t, dur, vol, dest) {
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(freq * 1.01, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(vol * 0.4, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------- 효과음 ----------
  const S = CL.sound = {
    unlock() { ensure(); if (st().bgm) S.bgm(true); },
    card() { if (!on()) return; const t = ctx.currentTime; noise(0.09, 0.22, 3800, t, sfxBus, 'bandpass', 1.2, 1600); noise(0.025, 0.18, 5200, t + 0.07, sfxBus, 'highpass', 0.7); },
    flip() { if (!on()) return; const t = ctx.currentTime; noise(0.05, 0.2, 4200, t, sfxBus, 'bandpass', 1.5, 2200); tone(1900, 0.03, 'triangle', 0.04, t + 0.04); },
    chip() {
      if (!on()) return; const t = ctx.currentTime;
      for (let i = 0; i < 2; i++) { const f = 2600 + Math.random() * 900; tone(f, 0.07, 'sine', 0.1, t + i * 0.045); tone(f * 1.48, 0.05, 'sine', 0.05, t + i * 0.045); noise(0.02, 0.07, 6000, t + i * 0.045, sfxBus, 'highpass'); }
    },
    bet(n) { if (!on()) return; const k = Math.min(6, Math.max(2, n || 3)), t = ctx.currentTime; for (let i = 0; i < k; i++) { const f = 2400 + Math.random() * 1200; tone(f, 0.06, 'sine', 0.08, t + i * 0.06 + Math.random() * 0.02); noise(0.02, 0.06, 6500, t + i * 0.06, sfxBus, 'highpass'); } },
    slam() {
      if (!on()) return; const t = ctx.currentTime;
      const o = tone(110, 0.35, 'sine', 0.5, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
      noise(0.25, 0.35, 380, t, sfxBus, 'lowpass', 0.7); noise(0.18, 0.12, 2500, t + 0.03, sfxBus, 'bandpass', 0.6, 900);
    },
    thank() { if (!on()) return; const t = ctx.currentTime; vibe(1174.7, t, 0.9, 0.16, sfxBus); vibe(1568, t + 0.12, 1.1, 0.14, sfxBus); },
    fold() { if (!on()) return; noise(0.22, 0.12, 2200, ctx.currentTime, sfxBus, 'bandpass', 0.8, 700); },
    click() { if (on()) tone(1250, 0.035, 'triangle', 0.06); },
    tick() { if (on()) tone(1400, 0.03, 'square', 0.035); },
    alert() { if (!on()) return; const t = ctx.currentTime; vibe(987.8, t, 0.5, 0.14, sfxBus); vibe(987.8, t + 0.16, 0.6, 0.12, sfxBus); },
    win() { if (!on()) return; const t = ctx.currentTime; [587.3, 740, 880, 1108.7, 1318.5].forEach((f, i) => vibe(f, t + i * 0.085, 1.2, 0.13, sfxBus)); },
    big() {
      if (!on()) return; const t = ctx.currentTime;
      [587.3, 740, 880, 1108.7, 1318.5, 1760, 2217].forEach((f, i) => vibe(f, t + i * 0.07, 1.5, 0.13, sfxBus));
      for (let i = 0; i < 10; i++) tone(3000 + Math.random() * 2500, 0.08, 'sine', 0.04, t + 0.4 + i * 0.06);
    },
    lose() { if (!on()) return; const t = ctx.currentTime; [[392, 466.2], [349.2, 415.3], [293.7, 349.2]].forEach((c, i) => c.forEach(f => epiano(f, t + i * 0.22, 1.1, 0.06, sfxBus))); },
    vibe(ms) { try { if (st().vibe && navigator.vibrate) navigator.vibrate(ms || 30); } catch (e) { } },

    // ---------- 배경음악: 어둡고 느린 라운지 재즈 (D단조, 68bpm, 스윙) ----------
    // 8마디: Dm9 Dm9 Gm9 Gm9 Em7b5 A7b9 Dm9 A7b13. 로즈 컴핑 + 워킹 베이스 + 브러시/라이드 + 가끔 비브라폰 멜로디
    bgm(play) {
      const c = ensure(); if (!c) return;
      clearInterval(bgmTimer); bgmTimer = null; bgmOn = !!play;
      bgmBus.gain.cancelScheduledValues(c.currentTime);
      if (!play) { bgmBus.gain.setTargetAtTime(0.0, c.currentTime, 0.4); return; }
      bgmBus.gain.setTargetAtTime(0.5, c.currentTime, 1.2);
      nextBar = Math.max(nextBar, c.currentTime + 0.15);
      schedule(); bgmTimer = setInterval(schedule, 700);
    },
  };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // [루트, 보이싱(미디 번호), 워킹 베이스용 음계]
  const PROG = [
    [38, [53, 57, 60, 64], [38, 41, 45, 43]], [38, [53, 57, 60, 64], [38, 45, 41, 42]],
    [43, [53, 58, 62, 69], [43, 46, 50, 48]], [43, [53, 58, 62, 69], [43, 50, 46, 41]],
    [40, [50, 55, 58, 62], [40, 43, 46, 44]], [45, [55, 58, 61, 67], [45, 49, 52, 46]],
    [38, [53, 57, 60, 64], [38, 41, 45, 44]], [45, [55, 61, 65, 67], [45, 43, 41, 37]],
  ];
  const MEL = [62, 65, 67, 69, 72, 74, 77, 76, 70]; // D 도리안/블루스에서 고른 음
  let melPos = 4;
  function schedule() {
    if (!bgmOn || !ctx) return;
    const beat = 60 / 68, sw = beat * 0.66; // 스윙 8분음표: 2/3 지점
    while (nextBar < ctx.currentTime + 3) {
      const t0 = nextBar, [, voic, walk] = PROG[bar % 8];
      // 로즈: 1박, 가끔 2박 엇박
      voic.forEach(m => epiano(hz(m), t0 + 0.01, beat * 2.6, 0.055, bgmBus));
      if (Math.random() < 0.55) voic.forEach(m => epiano(hz(m), t0 + beat + sw, beat * 1.4, 0.035, bgmBus));
      // 워킹 베이스
      walk.forEach((m, i) => bass(hz(m), t0 + i * beat, beat * 0.95, 0.3, bgmBus));
      // 라이드(딩 딩-다 딩)와 2·4박 브러시
      for (let i = 0; i < 4; i++) {
        noise(0.35, 0.028, 7600, t0 + i * beat, bgmBus, 'highpass', 0.5);
        if (i % 2 === 1) { noise(0.12, 0.022, 7600, t0 + i * beat + sw, bgmBus, 'highpass', 0.5); noise(0.22, 0.03, 2600, t0 + i * beat, bgmBus, 'bandpass', 0.6, 1400); }
      }
      // 멜로디: 4마디 쉬고 4마디 연주, 음을 조금씩 걸어 다닌다
      if ((bar >> 2) % 2 === 1) {
        for (let i = 0; i < 8; i++) {
          if (Math.random() > 0.32) continue;
          melPos = Math.max(0, Math.min(MEL.length - 1, melPos + Math.round((Math.random() - 0.5) * 3)));
          vibe(hz(MEL[melPos]), t0 + (i >> 1) * beat + (i & 1) * sw, beat * 2.2, 0.06, bgmBus);
        }
      }
      nextBar += beat * 4; bar++;
    }
    // 목소리가 나오는 동안 배경음악을 살짝 낮춘다
    const target = ctx.currentTime < duckUntil ? 0.3 : 0.5;
    bgmBus.gain.setTargetAtTime(target, ctx.currentTime, 0.3);
  }

  // ---------- 캐릭터 목소리 ----------
  // 실제 단어 대신 한글 음절의 모음·자음 모양을 따라 웅얼거리는 '게임식 목소리'.
  // 캐릭터마다 음높이, 성도 길이(포먼트), 말 빠르기, 숨소리, 떨림이 달라 목소리로도 구별된다.
  const VOWEL = { a: [800, 1200, 2500], eo: [620, 1050, 2450], o: [480, 820, 2400], u: [330, 850, 2300], eu: [360, 1500, 2400], i: [290, 2250, 3000], e: [500, 1850, 2550], ae: [620, 1750, 2500] };
  // 한글 중성 21개 → 모음 묶음
  const JUNG = ['a', 'ae', 'a', 'ae', 'eo', 'e', 'eo', 'e', 'o', 'a', 'ae', 'e', 'o', 'u', 'eo', 'e', 'i', 'u', 'eu', 'i', 'i'];
  const FRIC = new Set([9, 10, 12, 14, 15, 16, 17, 18]); // ㅅㅆㅈㅊㅋㅌㅍㅎ: 숨/마찰 소리
  const STOP = new Set([0, 1, 3, 4, 7, 8, 13]);          // ㄱㄲㄷㄸㅂㅃㅉ: 짧은 터짐
  const NASAL = new Set([2, 6]);                         // ㄴ ㅁ
  const TRAIT = {
    '조용한': { rate: 1.1, vol: 0.7, breath: 0.25, pitch: 0.95 }, '웃는': { rate: 0.9, vol: 1, pitch: 1.08, swing: 1.3 },
    '차가운': { rate: 1.05, vol: 0.8, pitch: 0.9, swing: 0.5 }, '느긋한': { rate: 1.3, vol: 0.85, pitch: 0.95, swing: 0.8 },
    '날쌘': { rate: 0.72, vol: 1, pitch: 1.05 }, '엉뚱한': { rate: 0.85, vol: 1, pitch: 1.12, swing: 1.6 },
    '신중한': { rate: 1.15, vol: 0.85, pitch: 0.97 }, '대담한': { rate: 0.95, vol: 1.15, pitch: 0.92, swing: 1.1 },
    '졸린': { rate: 1.45, vol: 0.7, breath: 0.35, pitch: 0.9, swing: 0.6 }, '수상한': { rate: 1.05, vol: 0.8, breath: 0.4, pitch: 0.88 },
    '다정한': { rate: 1.05, vol: 0.9, pitch: 1.05, vib: 1.6 }, '까칠한': { rate: 0.82, vol: 1.05, pitch: 1.02, buzz: 1 },
  };
  const voices = new Map(), busy = new Map();
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function voiceOf(a) {
    const key = a.char ? 'c' + (a.char.id || a.nick) : 'n' + a.nick;
    if (voices.has(key)) return voices.get(key);
    const h = hash(key), r = k => ((h >>> (k * 3)) & 255) / 255;
    const male = a.char ? a.char.gender === '남성' : r(0) < 0.5;
    const tr = TRAIT[a.char && a.char.trait] || TRAIT[(CL.roster || []).find(c => c.nick === a.nick)?.trait] || {};
    const v = {
      f0: (male ? 92 + r(1) * 50 : 172 + r(1) * 75) * (tr.pitch || 1),
      formant: (male ? 0.9 + r(2) * 0.1 : 1.06 + r(2) * 0.14),
      syl: (0.085 + r(3) * 0.04) * (tr.rate || 1),
      breath: (tr.breath || 0.08) + r(4) * 0.08,
      swing: (tr.swing || 1) * (0.12 + r(5) * 0.1),
      vib: (tr.vib || 1) * (2 + r(6) * 3),
      wave: tr.buzz || r(7) > 0.6 ? 'square' : 'sawtooth',
      vol: (tr.vol || 1) * 0.55,
    };
    voices.set(key, v); return v;
  }
  function nonverbal(text) {
    if (/ㅋ|하하|호호|히히/.test(text)) return 'laugh';
    if (/^\s*(흠|음|어디)/.test(text)) return 'hmm';
    if (/으악|아차|헉|앗/.test(text)) return 'gasp';
    if (/아쉽|아이고|에휴|너무해/.test(text)) return 'sigh';
    return null;
  }
  // 한 발화: 성대(톱니파) → 포먼트 필터 3개(병렬) + 자음용 소음
  function utter(v, plan, t0, kind) {
    const src = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), out = ctx.createGain();
    src.type = v.wave; vib.frequency.value = v.vib; vg.gain.value = v.f0 * 0.018;
    vib.connect(vg); vg.connect(src.frequency);
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    src.connect(amp);
    const fs = [0, 1, 2].map(i => { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [6, 9, 11][i]; const g = ctx.createGain(); g.gain.value = [1, 0.55, 0.25][i]; amp.connect(f); f.connect(g); g.connect(out); return f; });
    const nsrc = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    nsrc.buffer = noiseBuf; nsrc.loop = true; nf.type = 'bandpass'; nf.frequency.value = 3600; nf.Q.value = 0.9; ng.gain.value = 0.0001;
    nsrc.connect(nf); nf.connect(ng); ng.connect(out);
    out.gain.value = v.vol; out.connect(voiceBus);
    let t = t0;
    plan.forEach(p => {
      const d = p.dur, fm = VOWEL[p.vowel], pf = v.f0 * p.pitch;
      if (p.onset === 'fric') { ng.gain.setTargetAtTime(0.5 * v.vol * 4, t, 0.01); ng.gain.setTargetAtTime(0.0001, t + d * 0.3, 0.015); nf.frequency.setValueAtTime(p.cons === 18 ? 1800 : 4200, t); }
      else if (p.onset === 'stop') { ng.gain.setValueAtTime(0.35 * v.vol * 4, t); ng.gain.setTargetAtTime(0.0001, t + 0.012, 0.008); }
      const vs = t + (p.onset === 'fric' ? d * 0.25 : p.onset === 'stop' ? 0.018 : 0);
      src.frequency.setTargetAtTime(pf, t, 0.02); if (p.glide) src.frequency.setTargetAtTime(pf * p.glide, t + d * 0.4, d * 0.4);
      fs.forEach((f, i) => f.frequency.setTargetAtTime(fm[i] * v.formant * (p.onset === 'nasal' && i === 0 ? 0.6 : 1), vs, 0.025));
      amp.gain.setTargetAtTime(p.amp * (p.onset === 'nasal' ? 0.5 : 1), vs, 0.012);
      amp.gain.setTargetAtTime(p.amp * 0.7, vs + d * 0.5, 0.03);
      if (p.close || p.gap) amp.gain.setTargetAtTime(0.0001, t + d * 0.82, 0.015);
      if (p.breath) { ng.gain.setTargetAtTime(p.breath * v.vol * 3, t, 0.04); ng.gain.setTargetAtTime(0.0001, t + d * 0.9, 0.06); nf.frequency.setValueAtTime(1400, t); }
      t += d + (p.gap || 0);
    });
    amp.gain.setTargetAtTime(0.0001, t, 0.03);
    const end = t + 0.25;
    [src, vib, nsrc].forEach(x => x.start(t0)); nsrc.stop(end); src.stop(end); vib.stop(end);
    if (kind !== 'quiet') duckUntil = Math.max(duckUntil, end + 0.3);
    return end;
  }
  function planText(v, text) {
    const plan = [];
    const ask = /\?\s*$/.test(text), excl = /!\s*$/.test(text), trail = /…|\.\.\.|~\s*$/.test(text);
    const syls = Array.from(text).filter(ch => { const c = ch.charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 || /[a-z]/i.test(ch); }).slice(0, 12);
    if (!syls.length) return plan;
    syls.forEach((ch, i) => {
      const c = ch.charCodeAt(0), x = c - 0xac00, hangul = c >= 0xac00;
      const cho = hangul ? Math.floor(x / 588) : 11, jung = hangul ? Math.floor((x % 588) / 28) : (i * 7) % 21, jong = hangul ? x % 28 : 0;
      const pos = i / Math.max(1, syls.length - 1);
      let pitch = 1 + (excl ? 0.18 : 0) + Math.sin(i * 1.7 + v.f0) * v.swing * 0.5 - pos * 0.12;
      if (ask && i === syls.length - 1) pitch += 0.25;
      if (trail && i === syls.length - 1) pitch -= 0.12;
      plan.push({
        vowel: JUNG[jung], cons: cho, dur: v.syl * (i === syls.length - 1 ? (trail ? 2.2 : 1.5) : 1) * (0.9 + ((c * 7) % 5) * 0.05),
        onset: FRIC.has(cho) ? 'fric' : STOP.has(cho) ? 'stop' : NASAL.has(cho) ? 'nasal' : null,
        pitch, amp: excl ? 1 : 0.8, close: jong > 0, glide: ask && i === syls.length - 1 ? 1.2 : 0,
        gap: (i % 4 === 3 && i < syls.length - 1) ? v.syl * 0.4 : 0,
      });
    });
    return plan;
  }
  function planReact(v, kind) {
    if (kind === 'laugh') return [0, 1, 2, 3].map(i => ({ vowel: 'a', cons: 18, onset: 'fric', dur: v.syl * 1.1, pitch: 1.35 - i * 0.07, amp: 0.9 - i * 0.12, gap: v.syl * 0.35 }));
    if (kind === 'hmm') return [{ vowel: 'u', onset: 'nasal', dur: v.syl * 5, pitch: 1.0, glide: 0.88, amp: 0.55 }];
    if (kind === 'gasp') return [{ vowel: 'a', cons: 18, onset: 'fric', dur: v.syl * 1.6, pitch: 1.45, glide: 1.15, amp: 0.8, breath: 0.6 }, { vowel: 'eu', onset: null, dur: v.syl * 1.5, pitch: 1.2, glide: 0.8, amp: 0.6 }];
    if (kind === 'sigh') return [{ vowel: 'e', cons: 18, onset: 'fric', dur: v.syl * 3, pitch: 1.05, glide: 0.75, amp: 0.45, breath: 0.9 }, { vowel: 'u', dur: v.syl * 3, pitch: 0.85, glide: 0.8, amp: 0.35, breath: 0.6 }];
    return [];
  }
  CL.voice = {
    // a: Psych 배우(actor). 말풍선이 뜰 때마다 불린다
    say(a, text) {
      if (!a || a.kind === 'human' || !st().sound || st().voice === false || !ensure()) return;
      const now = ctx.currentTime;
      if ((busy.get(a.uid) || 0) > now) return; // 이미 말하는 중이면 겹치지 않는다
      let talking = 0; busy.forEach(e => { if (e > now) talking++; });
      if (talking >= 2) return;
      const v = voiceOf(a), kind = nonverbal(String(text || ''));
      const plan = kind ? planReact(v, kind) : planText(v, String(text || ''));
      if (!plan.length) return;
      busy.set(a.uid, utter(v, plan, now + 0.03, kind));
    },
    react(a, kind) {
      if (!a || a.kind === 'human' || !st().sound || st().voice === false || !ensure()) return;
      const now = ctx.currentTime; if ((busy.get(a.uid) || 0) > now) return;
      const v = voiceOf(a); busy.set(a.uid, utter(v, planReact(v, kind), now + 0.03, kind));
    },
    profile: a => Object.assign({}, voiceOf(a)),
  };
})();
