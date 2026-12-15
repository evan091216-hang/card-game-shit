// 효과음과 배경음악 (Web Audio로 직접 합성, 외부 파일 없음)
(function () {
  'use strict';
  const CL = window.CL;
  let ctx = null, master = null, bgmGain = null, bgmTimer = null, nextBar = 0, bar = 0;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      bgmGain = ctx.createGain(); bgmGain.gain.value = 0.0; bgmGain.connect(master);
    } catch (e) { ctx = null; }
    return ctx;
  }
  const on = () => CL.state && CL.state.settings.sound;

  function tone(freq, dur, type, vol, when, dest) {
    const c = ensure(); if (!c) return;
    const t = when || c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq, when, dest) {
    const c = ensure(); if (!c) return;
    const t = when || c.currentTime;
    const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 3000; f.Q.value = 0.8;
    const g = c.createGain(); g.gain.value = vol || 0.15;
    src.connect(f); f.connect(g); g.connect(dest || master); src.start(t);
  }

  const S = CL.sound = {
    unlock() { ensure(); if (CL.state && CL.state.settings.bgm) S.bgm(true); },
    card() { if (on()) noise(0.07, 0.25, 2600); },
    chip() { if (!on()) return; tone(2300, 0.08, 'sine', 0.12); tone(3150, 0.07, 'sine', 0.08, ensure() && ctx.currentTime + 0.03); },
    click() { if (on()) tone(880, 0.05, 'triangle', 0.08); },
    tick() { if (on()) tone(1400, 0.03, 'square', 0.04); },
    win() { if (!on() || !ensure()) return; const t = ctx.currentTime;[523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.16, t + i * 0.09)); },
    big() { if (!on() || !ensure()) return; const t = ctx.currentTime;[523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.35, 'triangle', 0.18, t + i * 0.08)); noise(0.6, 0.08, 6000, t + 0.3); },
    lose() { if (!on() || !ensure()) return; const t = ctx.currentTime;[392, 330, 262].forEach((f, i) => tone(f, 0.28, 'sine', 0.14, t + i * 0.12)); },
    alert() { if (on()) { tone(988, 0.12, 'square', 0.07); } },
    vibe(ms) { try { if (CL.state.settings.vibe && navigator.vibrate) navigator.vibrate(ms || 30); } catch (e) { } },

    // 라운지 재즈풍 배경음악: Dm7 - G7 - Cmaj7 - A7, 84bpm
    bgm(play) {
      const c = ensure(); if (!c) return;
      clearInterval(bgmTimer); bgmTimer = null;
      if (!play) { bgmGain.gain.setTargetAtTime(0.0, c.currentTime, 0.3); return; }
      bgmGain.gain.setTargetAtTime(0.07, c.currentTime, 0.6);
      const beat = 60 / 84;
      const chords = [[146.8, 174.6, 220, 261.6], [196, 246.9, 293.7, 349.2], [130.8, 164.8, 196, 246.9], [110, 138.6, 164.8, 196]];
      const bass = [[73.4, 87.3, 110, 98], [98, 123.5, 146.8, 110], [65.4, 82.4, 98, 110], [55, 69.3, 82.4, 92.5]];
      nextBar = Math.max(nextBar, c.currentTime + 0.1);
      const schedule = () => {
        while (nextBar < c.currentTime + 2.5) {
          const ch = chords[bar % 4], bs = bass[bar % 4];
          ch.forEach(f => { tone(f * 2, beat * 3.6, 'triangle', 0.05, nextBar, bgmGain); tone(f * 2, beat * 1.2, 'sine', 0.035, nextBar + beat * 2, bgmGain); });
          bs.forEach((f, i) => tone(f, beat * 0.9, 'sine', 0.22, nextBar + i * beat, bgmGain));
          for (let i = 0; i < 4; i++) { noise(0.05, 0.05, 8000, nextBar + i * beat + beat * 0.5, bgmGain); }
          nextBar += beat * 4; bar++;
        }
      };
      schedule(); bgmTimer = setInterval(schedule, 600);
    },
  };
})();
