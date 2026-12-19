// 슬롯머신: 파산 구제(하루 1회 무료 5스핀) + 일반 모드(1회 500~2,000)
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, F = window.CardLoungeFaces;

  // 릴마다 23칸: 7×1, BAR×3, 벨×5, 레몬×3, 체리×3, 빈칸×8 → 환수율 92.0%
  const COUNTS = { SEVEN: 1, BAR: 3, BELL: 5, LEMON: 3, CHERRY: 3, BLANK: 8 };
  const STRIP = F.shuffle(Object.entries(COUNTS).flatMap(([k, n]) => Array(n).fill(k)), 31337);
  const PAY3 = { SEVEN: 200, BAR: 50, BELL: 30, CHERRY: 15, LEMON: 10 };
  const RELIEF_BET = 600, RELIEF_SPINS = 5, RELIEF_MIN = 1000;
  const BETS = [500, 1000, 2000];

  function payout(r) {
    if (r[0] === r[1] && r[1] === r[2] && PAY3[r[0]]) return PAY3[r[0]];
    const ch = r.filter(x => x === 'CHERRY').length;
    return ch === 2 ? 3 : ch === 1 ? 1 : 0;
  }
  const spinOnce = () => [0, 1, 2].map(() => STRIP[Math.floor(U.rand() * STRIP.length)]);

  const SYM = {
    SEVEN: '<text x="30" y="44" text-anchor="middle" font-size="40" font-weight="900" fill="#d62828" stroke="#7a0f0f" stroke-width="1.5" font-family="Georgia,serif">7</text>',
    BAR: '<rect x="8" y="20" width="44" height="20" rx="4" fill="#1d1d22" stroke="#d4af37" stroke-width="2"/><text x="30" y="35" text-anchor="middle" font-size="13" font-weight="900" fill="#f3ead3" font-family="system-ui,sans-serif">BAR</text>',
    BELL: '<path d="M30,12 C40,12 44,22 44,32 C44,40 48,42 50,46 L10,46 C12,42 16,40 16,32 C16,22 20,12 30,12 Z" fill="#f0c24a" stroke="#8a6d1d" stroke-width="2"/><circle cx="30" cy="49" r="4" fill="#8a6d1d"/>',
    LEMON: '<ellipse cx="30" cy="32" rx="19" ry="14" fill="#f5dc3b" stroke="#a88f12" stroke-width="2"/><ellipse cx="24" cy="27" rx="6" ry="3" fill="#fff" opacity=".45"/>',
    CHERRY: '<path d="M22,40 C24,26 30,18 40,12 M38,40 C38,28 38,20 40,12" stroke="#2f7a3a" stroke-width="2.5" fill="none"/><circle cx="21" cy="42" r="9" fill="#d62828" stroke="#7a0f0f" stroke-width="1.5"/><circle cx="39" cy="42" r="9" fill="#d62828" stroke="#7a0f0f" stroke-width="1.5"/>',
    BLANK: '',
  };
  const symSVG = k => `<svg viewBox="0 0 60 60" class="sym">${SYM[k]}</svg>`;
  // 릴 띠: 맨 위에 마지막 칸 하나, 아래에 처음 두 칸을 덧붙여 위·가운데·아래 세 줄이 늘 이어 보이게
  const L = STRIP.length;
  const STRIP_HTML = [STRIP[L - 1], ...STRIP, STRIP[0], STRIP[1]].map(k => `<div class="cell">${symSVG(k)}</div>`).join('');
  const NAME = { SEVEN: '7', BAR: 'BAR', BELL: '벨', LEMON: '레몬', CHERRY: '체리', BLANK: '빈칸' };

  function open() {
    const O = CL.online, P = CL.state.player;
    const relief = CL.canRelief();
    if (CL.needRelief() && !relief && !(P.freeSpins > 0)) { CL.ui.toast('오늘 구제는 이미 받았어요. 내일 다시 받을 수 있어요'); return; }
    const FREE_BET = (O && O.FREE_SPIN_BET) || 1000;
    const evMult = () => (O && O.slotMult ? O.slotMult() : 1);
    const evText = () => { const m = evMult(); return m > 1 ? `<p class="ev-banner">슬롯 이벤트: 당첨금 ${m}배${O.event.note ? ` · ${U.esc(O.event.note)}` : ''} · ${new Date(O.event.until).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지</p>` : ''; };
    let bet = BETS[0], busy = false, spinsLeft = relief ? RELIEF_SPINS : 0, reliefTotal = 0;
    const app = document.getElementById('app');
    app.innerHTML = `<section class="slot-screen">
      <header class="bar"><button class="btn" id="back">로비</button><h2>슬롯머신</h2><span class="coins" id="sCoins"></span></header>
      <div id="evBox">${evText()}</div>
      <div class="slot-main">
      <p class="fine center">${relief ? `파산 구제 모드 · 무료 스핀 ${RELIEF_SPINS}번 (스핀마다 ${U.fmt(RELIEF_BET)}코인을 건 것으로 계산, 최소 ${U.fmt(RELIEF_MIN)}코인 보장)` : '일반 모드 · 평균 환수율 92%'}</p>
      <div class="machine"><div class="reels">${[0, 1, 2].map(i => `<div class="reel" id="r${i}"><div class="strip">${STRIP_HTML}</div></div>`).join('')}</div><div class="payline"></div></div>
      <p class="slot-msg" id="sMsg">${relief ? `남은 무료 스핀 ${RELIEF_SPINS}번` : '베팅을 고르고 레버를 당기세요'}</p>
      </div><div class="slot-side">
      ${relief ? '' : `<div class="chips center" id="bets">${BETS.map(b => `<button class="chip" aria-pressed="${b === bet}" data-b="${b}">${U.fmt(b)}</button>`).join('')}</div>`}
      <button class="btn primary big wide" id="spin">${relief ? '무료 스핀' : '레버 당기기'}</button>
      ${relief ? '' : `<button class="btn big wide gift-spin" id="free" ${P.freeSpins > 0 ? '' : 'hidden'}>선물 무료 스핀 · <span id="freeN">${P.freeSpins || 0}</span>회 남음</button>`}
      <details class="paytable"><summary>배당표</summary><table class="rec">
        ${Object.entries(PAY3).map(([k, v]) => `<tr><td>${NAME[k]} 세 개</td><td class="r">${v}배</td></tr>`).join('')}
        <tr><td>체리 두 개</td><td class="r">3배</td></tr><tr><td>체리 한 개</td><td class="r">1배(본전)</td></tr></table></details>
      </div>
    </section>`;
    const $ = s => app.querySelector(s);
    // 코인 숫자는 세어 올라가듯 바뀐다
    let shownCoins = CL.coins();
    const upd = () => { const c = CL.coins(); if (CL.countUp && c > shownCoins) CL.countUp($('#sCoins'), shownCoins, c); else $('#sCoins').textContent = U.fmt(c); shownCoins = c; };
    $('#sCoins').textContent = U.fmt(shownCoins);
    // 릴 위치(칸 단위). 처음엔 아무 데나
    const pos = [0, 1, 2].map(() => Math.floor(Math.random() * L));
    const place = (i, p) => { const r = $('#r' + i), sh = r.firstElementChild.firstElementChild.offsetHeight || 70; r.firstElementChild.style.transform = `translateY(${-(((p % L) + L) % L) * sh}px)`; };
    pos.forEach((p, i) => place(i, p));
    $('#back').onclick = () => { if (!busy) { if (relief && spinsLeft > 0 && spinsLeft < RELIEF_SPINS) return CL.ui.toast('남은 무료 스핀을 모두 돌려 주세요'); CL.ui.lobby(); } };
    const bets = $('#bets');
    if (bets) bets.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b || busy) return; bet = +b.dataset.b; bets.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); });

    // 릴 연출(결과는 이미 정해짐): 살짝 위로 당겼다가(예비) 빠르게 돌고, 감속해서 조금 지나쳤다 제자리로 튕긴다
    async function animate(res) {
      const m = $('.machine'); m.classList.remove('win'); app.querySelectorAll('.cell.hit').forEach(c => c.classList.remove('hit'));
      const K = CL.state.settings.speed || 1, T = [700, 1050, 1400].map(x => x * K);
      const st = pos.slice(), fin = res.map((sym, i) => {
        const cand = STRIP.map((k, j) => k === sym ? j : -1).filter(j => j >= 0), j = cand[Math.floor(Math.random() * cand.length)];
        const turns = 2 + i; let f = Math.floor(st[i] / L) * L + j + turns * L; while (f - st[i] < turns * L) f += L; return f;
      });
      const t0 = performance.now(); let lastTick = 0;
      await new Promise(done => {
        const frame = () => {
          const t = performance.now() - t0; let all = true;
          for (let i = 0; i < 3; i++) {
            const u = Math.min(1, t / T[i]), D = fin[i] - st[i], A = 0.1, O = 0.22;
            let p;
            if (u < A) p = st[i] - 0.3 * Math.sin(Math.PI * u / A);                               // 예비: 살짝 거꾸로
            else if (u < 0.9) { const w = (u - A) / (0.9 - A); p = st[i] + (D + O) * (1 - Math.pow(1 - w, 3)); }  // 돌다가 감속
            else { const w = (u - 0.9) / 0.1; p = fin[i] + O * Math.cos(w * Math.PI) * Math.pow(1 - w, 1.5); } // 튕기며 제자리
            if (u < 1) all = false; else p = fin[i];
            if (pos[i] !== p) { if (u >= 1 && pos[i] !== fin[i]) CL.sound.card(); pos[i] = p; place(i, p); }
          }
          if (t - lastTick > 90 && !all) { lastTick = t; CL.sound.tick(); }
          if (!all) requestAnimationFrame(frame); else done();
        };
        requestAnimationFrame(frame);
      });
      for (let i = 0; i < 3; i++) pos[i] = fin[i] % L;
      // 당첨이면 기계가 빛나고 당첨 칸이 톡 튄다
      const mult = payout(res);
      if (mult > 0) {
        m.classList.add('win');
        res.forEach((k, i) => { if (mult >= 10 || k === 'CHERRY') { const cell = $('#r' + i).firstElementChild.children[(pos[i] % L) + 1]; if (cell) cell.classList.add('hit'); } });
      }
    }

    // 관리자가 선물한 무료 스핀: 1회 = FREE_BET(1,000)코인을 건 것으로 계산, 코인은 나가지 않는다
    const freeBtn = $('#free');
    if (freeBtn) freeBtn.onclick = async () => {
      if (busy || !(P.freeSpins > 0)) return;
      CL.sound.unlock();
      P.freeSpins--; CL.save();
      busy = true; freeBtn.disabled = true; $('#spin').disabled = true;
      const res = spinOnce();
      await animate(res);
      const mult = payout(res), win = mult * FREE_BET * evMult();
      if (win) CL.addCoins(win);
      CL.record('slot', win > 0, win);
      $('#sMsg').textContent = (mult ? `${mult}배${evMult() > 1 ? ` ×이벤트 ${evMult()}` : ''}! +${U.fmt(win)}코인` : '꽝') + ` · 남은 선물 스핀 ${P.freeSpins}회`;
      if (mult >= 30) { CL.sound.big(); CL.sound.vibe([60, 40, 60]); } else if (mult >= 3) CL.sound.win();
      $('#freeN').textContent = P.freeSpins; freeBtn.hidden = !(P.freeSpins > 0);
      upd(); busy = false; freeBtn.disabled = false; $('#spin').disabled = false;
    };
    $('#spin').onclick = async () => {
      if (busy) return;
      CL.sound.unlock();
      if (relief) {
        if (spinsLeft <= 0) return;
        if (spinsLeft === RELIEF_SPINS) { CL.state.player.lastRelief = U.today(); CL.save(); }
      } else {
        if (CL.coins() < bet) { CL.ui.toast('코인이 부족해요'); return; }
        CL.addCoins(-bet); upd();
      }
      busy = true; $('#spin').disabled = true;
      const res = spinOnce();
      await animate(res);
      const mult = payout(res);
      const stake = relief ? RELIEF_BET : bet;
      const win = mult * stake * evMult(); // 슬롯 이벤트 중이면 당첨금 배수
      if (relief) {
        spinsLeft--; reliefTotal += win;
        let msg = mult ? `${mult}배! +${U.fmt(win)}` : '꽝';
        msg += ` · 남은 무료 스핀 ${spinsLeft}번`;
        if (spinsLeft === 0) {
          const pay = Math.max(RELIEF_MIN, reliefTotal);
          CL.addCoins(pay);
          msg = `구제 완료: ${U.fmt(pay)}코인을 받았어요${reliefTotal < RELIEF_MIN ? ' (최소 보장)' : ''}`;
          $('#spin').textContent = '로비로';
          $('#spin').onclick = () => CL.ui.lobby();
          CL.record('slot', true, pay);
        }
        $('#sMsg').textContent = msg;
      } else {
        if (win) CL.addCoins(win);
        $('#sMsg').textContent = mult ? `${mult}배${evMult() > 1 ? ` ×이벤트 ${evMult()}` : ''}! +${U.fmt(win)}코인` : '꽝';
        CL.record('slot', win > bet, win - bet);
      }
      if (mult >= 30) { CL.sound.big(); CL.sound.vibe([60, 40, 60]); } else if (mult >= 3) CL.sound.win();
      upd();
      busy = false; $('#spin').disabled = false;
    };
  }

  CL.games.slot = { open, payout, STRIP, PAY3 };
})();
