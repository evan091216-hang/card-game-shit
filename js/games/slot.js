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
      <p class="fine center">${relief ? `파산 구제 모드 · 무료 스핀 ${RELIEF_SPINS}번 (스핀마다 ${U.fmt(RELIEF_BET)}코인을 건 것으로 계산, 최소 ${U.fmt(RELIEF_MIN)}코인 보장)` : '일반 모드 · 평균 환수율 92%'}</p>
      <div class="machine"><div class="reels">${[0, 1, 2].map(i => `<div class="reel" id="r${i}">${symSVG('SEVEN')}</div>`).join('')}</div><div class="payline"></div></div>
      <p class="slot-msg" id="sMsg">${relief ? `남은 무료 스핀 ${RELIEF_SPINS}번` : '베팅을 고르고 레버를 당기세요'}</p>
      ${relief ? '' : `<div class="chips center" id="bets">${BETS.map(b => `<button class="chip" aria-pressed="${b === bet}" data-b="${b}">${U.fmt(b)}</button>`).join('')}</div>`}
      <button class="btn primary big wide" id="spin">${relief ? '무료 스핀' : '레버 당기기'}</button>
      ${relief ? '' : `<button class="btn big wide gift-spin" id="free" ${P.freeSpins > 0 ? '' : 'hidden'}>선물 무료 스핀 · <span id="freeN">${P.freeSpins || 0}</span>회 남음</button>`}
      <details class="paytable"><summary>배당표</summary><table class="rec">
        ${Object.entries(PAY3).map(([k, v]) => `<tr><td>${NAME[k]} 세 개</td><td class="r">${v}배</td></tr>`).join('')}
        <tr><td>체리 두 개</td><td class="r">3배</td></tr><tr><td>체리 한 개</td><td class="r">1배(본전)</td></tr></table></details>
    </section>`;
    const $ = s => app.querySelector(s);
    const upd = () => { $('#sCoins').textContent = U.fmt(CL.coins()); };
    upd();
    $('#back').onclick = () => { if (!busy) { if (relief && spinsLeft > 0 && spinsLeft < RELIEF_SPINS) return CL.ui.toast('남은 무료 스핀을 모두 돌려 주세요'); CL.ui.lobby(); } };
    const bets = $('#bets');
    if (bets) bets.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b || busy) return; bet = +b.dataset.b; bets.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); });

    async function animate(res) {
      const reels = [0, 1, 2].map(i => $('#r' + i));
      reels.forEach(r => r.classList.add('spinning'));
      const t0 = performance.now();
      await new Promise(done => {
        const stopAt = [700, 1050, 1400];
        const tick = () => {
          const t = performance.now() - t0; let all = true;
          reels.forEach((r, i) => {
            if (t < stopAt[i] * (CL.state.settings.speed || 1)) { all = false; r.innerHTML = symSVG(STRIP[Math.floor(Math.random() * STRIP.length)]); }
            else if (r.classList.contains('spinning')) { r.classList.remove('spinning'); r.innerHTML = symSVG(res[i]); CL.sound.card(); }
          });
          if (!all) { CL.sound.tick(); setTimeout(tick, 70); } else done();
        };
        tick();
      });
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
