// 카드 덱과 카드 그림
(function () {
  'use strict';
  const CL = window.CL;
  const U = CL.util;

  const SUITS = ['S', 'D', 'H', 'C'];          // 무늬 순서: ♠ > ◆ > ♥ > ♣ (훌라 동점 비교)
  const SUIT_SYM = { S: '♠', D: '♦', H: '♥', C: '♣' };
  const SUIT_KO = { S: '스페이드', D: '다이아', H: '하트', C: '클로버' };
  const RANK_TXT = r => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[r] || String(r);
  const isRed = s => s === 'H' || s === 'D';

  let cid = 0;
  function makeDeck(decks, jokers) {
    const d = [];
    for (let k = 0; k < (decks || 1); k++) {
      SUITS.forEach(s => { for (let r = 1; r <= 13; r++) d.push({ s, r, id: ++cid }); });
      if (jokers) { d.push({ s: 'J', r: 'BW', id: ++cid }); d.push({ s: 'J', r: 'CL', id: ++cid }); }
    }
    return U.shuffle(d);
  }

  function label(c) {
    if (c.s === 'J') return c.r === 'CL' ? '컬러 조커' : '흑백 조커';
    return SUIT_SYM[c.s] + RANK_TXT(c.r);
  }


  // ---------- 카드 그림 (2D 손패와 3D 테이블이 같은 그림을 쓴다) ----------
  // 192×270 캔버스 좌표로 그린다. 크림색 종이 결, 세리프 숫자, 표준 핍 배치, 그림 카드는 장식 액자(인물 그림 없음),
  // 뒷면은 흰 테두리 + 짙은 초록 격자 + 금선.
  const CW = 192, CH = 270, TAU = Math.PI * 2;
  let LITE = false; // 2D 그림 주소용: 종이 결 점을 생략해 파일을 작게
  function noise(g, w, h, n, alpha, light) {
    if (LITE) return;
    for (let i = 0; i < n; i++) {
      g.fillStyle = (light ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (Math.random() * alpha) + ')';
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  function suitPath(g, s, x, y, k) {
    g.save(); g.translate(x, y); g.scale(k, k); g.beginPath();
    if (s === 'H') { g.moveTo(0, 6); g.bezierCurveTo(-14, -4, -8, -16, 0, -8); g.bezierCurveTo(8, -16, 14, -4, 0, 6); }
    else if (s === 'D') { g.moveTo(0, -11); g.lineTo(8, 0); g.lineTo(0, 11); g.lineTo(-8, 0); g.closePath(); }
    else if (s === 'S') { g.moveTo(0, -11); g.bezierCurveTo(10, -2, 13, 6, 4, 6); g.quadraticCurveTo(2, 6, 1, 4); g.lineTo(3, 11); g.lineTo(-3, 11); g.lineTo(-1, 4); g.quadraticCurveTo(-2, 6, -4, 6); g.bezierCurveTo(-13, 6, -10, -2, 0, -11); }
    else { g.arc(0, -5, 4.6, 0, TAU); g.moveTo(-4, 1); g.arc(-5, 1.5, 4.6, 0, TAU); g.moveTo(9.6, 1.5); g.arc(5, 1.5, 4.6, 0, TAU); g.moveTo(-1.2, 3); g.lineTo(-3, 11); g.lineTo(3, 11); g.lineTo(1.2, 3); }
    g.fill(); g.restore();
  }
  const RT = r => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[r] || String(r);
  // 표준 핍 배치 (x, y는 그림 칸 안의 0~1 좌표)
  const PIPS = {
    2: [[.5, 0], [.5, 1]], 3: [[.5, 0], [.5, .5], [.5, 1]], 4: [[0, 0], [1, 0], [0, 1], [1, 1]],
    5: [[0, 0], [1, 0], [.5, .5], [0, 1], [1, 1]], 6: [[0, 0], [1, 0], [0, .5], [1, .5], [0, 1], [1, 1]],
    7: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [0, 1], [1, 1]],
    8: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [.5, .75], [0, 1], [1, 1]],
    9: [[0, 0], [1, 0], [0, 1 / 3], [1, 1 / 3], [.5, .5], [0, 2 / 3], [1, 2 / 3], [0, 1], [1, 1]],
    10: [[0, 0], [1, 0], [.5, 1 / 6], [0, 1 / 3], [1, 1 / 3], [0, 2 / 3], [1, 2 / 3], [.5, 5 / 6], [0, 1], [1, 1]],
  };
  const PAPER = '#fbf8f0', INK = '#16161b', RED = '#b3141f';
  function paintFace(g, r, s) {
    // 종이 결
    g.fillStyle = PAPER; g.fill();
    g.save(); g.clip(); noise(g, CW, CH, 900, 0.035, false);
    const sh = g.createLinearGradient(0, 0, CW, CH); sh.addColorStop(0, 'rgba(255,255,255,0.5)'); sh.addColorStop(1, 'rgba(180,160,120,0.12)');
    g.fillStyle = sh; g.fillRect(0, 0, CW, CH); g.restore();
    g.strokeStyle = 'rgba(120,108,88,0.55)'; g.lineWidth = 1.5; g.stroke();
    const red = s === 'H' || s === 'D', col = red ? RED : INK;
    // 모서리 숫자 + 작은 무늬 (위, 아래 뒤집어서)
    const corner = () => {
      g.fillStyle = col; g.font = `700 ${r === 10 ? 38 : 44}px Georgia, "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText(RT(r), 27, 12); suitPath(g, s, 27, 76, 1.35);
    };
    corner(); g.save(); g.translate(CW, CH); g.rotate(Math.PI); corner(); g.restore();
    if (r === 1) {
      suitPath(g, s, CW / 2, CH / 2, s === 'S' ? 4.6 : 3.6);
      if (s === 'S') { g.strokeStyle = 'rgba(184,145,63,0.9)'; g.lineWidth = 2; g.beginPath(); g.ellipse(CW / 2, CH / 2 + 4, 40, 52, 0, 0, TAU); g.stroke(); }
    } else if (r <= 10) {
      const x0 = 58, x1 = CW - 58, y0 = 52, y1 = CH - 52;
      PIPS[r].forEach(([px, py]) => {
        const x = x0 + (x1 - x0) * px, y = y0 + (y1 - y0) * py;
        g.save(); g.translate(x, y); if (py > .5) g.rotate(Math.PI); suitPath(g, s, 0, 0, 1.9); g.restore();
      });
    } else {
      // 그림 카드: 금테 액자 + 대칭 장식 + 큰 글자 (인물 그림 대신)
      const fx = 44, fy = 40, fw = CW - 88, fh = CH - 80;
      const bg = g.createLinearGradient(0, fy, 0, fy + fh);
      bg.addColorStop(0, red ? '#f7e3dc' : '#e3e7ef'); bg.addColorStop(.5, '#fbf6ea'); bg.addColorStop(1, red ? '#f7e3dc' : '#e3e7ef');
      g.fillStyle = bg; g.fillRect(fx, fy, fw, fh);
      g.strokeStyle = '#b8913f'; g.lineWidth = 3; g.strokeRect(fx, fy, fw, fh); g.lineWidth = 1; g.strokeRect(fx + 5, fy + 5, fw - 10, fh - 10);
      const half = () => {
        g.fillStyle = red ? 'rgba(179,20,31,0.85)' : 'rgba(30,48,110,0.85)';
        g.beginPath(); g.moveTo(fx + 8, fy + 8); g.lineTo(fx + fw - 8, fy + 8); g.lineTo(fx + fw - 8, fy + 30); g.quadraticCurveTo(CW / 2, fy + 52, fx + 8, fy + 30); g.closePath(); g.fill();
        g.fillStyle = '#c9a23c';
        // 왕관/티아라/깃털 모양을 등급마다 조금 다르게
        const cy = fy + 40;
        g.beginPath();
        if (r === 13) { g.moveTo(CW / 2 - 26, cy + 14); g.lineTo(CW / 2 - 26, cy); g.lineTo(CW / 2 - 13, cy + 8); g.lineTo(CW / 2, cy - 8); g.lineTo(CW / 2 + 13, cy + 8); g.lineTo(CW / 2 + 26, cy); g.lineTo(CW / 2 + 26, cy + 14); }
        else if (r === 12) { g.ellipse(CW / 2, cy + 8, 24, 9, 0, Math.PI, TAU); g.lineTo(CW / 2 + 24, cy + 14); g.lineTo(CW / 2 - 24, cy + 14); }
        else { g.moveTo(CW / 2 - 6, cy + 14); g.quadraticCurveTo(CW / 2 - 20, cy - 10, CW / 2 + 14, cy - 12); g.quadraticCurveTo(CW / 2 - 2, cy, CW / 2 + 6, cy + 14); }
        g.closePath(); g.fill();
        suitPath(g, s, fx + 22, fy + fh / 2 - 34, 1.2);
      };
      half(); g.save(); g.translate(CW, CH); g.rotate(Math.PI); half(); g.restore();
      g.fillStyle = col; g.font = '700 76px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(RT(r), CW / 2, CH / 2 + 4);
    }
  }
  function paintBack(g) {
    const th = (CL.theme && CL.theme.cur) || {}, BK = th.back || '#0f3a2b', BL = th.backLine || '#c9a23c', BP = th.backPat || 'rgba(214,180,95,0.42)';
    g.fillStyle = PAPER; g.fill(); g.strokeStyle = 'rgba(120,108,88,0.55)'; g.lineWidth = 1.5; g.stroke();
    const m = 12, x = m, y = m, w = CW - m * 2, h = CH - m * 2;
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 8); g.clip();
    g.fillStyle = BK; g.fillRect(x, y, w, h);
    // 가는 격자 무늬(금선) + 작은 마름모
    g.strokeStyle = BP; g.lineWidth = 1;
    for (let k = -CH; k < CW + CH; k += 11) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + CH, CH); g.stroke(); g.beginPath(); g.moveTo(k, CH); g.lineTo(k + CH, 0); g.stroke(); }
    const vg = g.createRadialGradient(CW / 2, CH / 2, 10, CW / 2, CH / 2, CH * 0.6); vg.addColorStop(0, 'rgba(255,255,255,0.06)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = vg; g.fillRect(x, y, w, h);
    g.restore();
    g.strokeStyle = BL; g.lineWidth = 2.5; g.beginPath(); g.roundRect(x + 5, y + 5, w - 10, h - 10, 6); g.stroke();
    // 가운데 문장(紋章): 이중 원 + 스페이드
    g.fillStyle = BK; g.beginPath(); g.arc(CW / 2, CH / 2, 30, 0, TAU); g.fill();
    g.strokeStyle = BL; g.lineWidth = 2; g.beginPath(); g.arc(CW / 2, CH / 2, 30, 0, TAU); g.stroke(); g.beginPath(); g.arc(CW / 2, CH / 2, 24, 0, TAU); g.stroke();
    g.fillStyle = BL; suitPath(g, 'S', CW / 2, CH / 2, 1.5);
  }

  const urls = new Map();
  // 한 장을 그림 주소(data URL)로: 처음 한 번만 그리고 계속 재사용
  function image(r, s) {
    const key = r ? r + s : 'back';
    let u = urls.get(key);
    if (!u) {
      const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
      g.beginPath(); g.roundRect(3, 3, CW - 6, CH - 6, 14);
      LITE = true; if (r) paintFace(g, r, s); else paintBack(g); LITE = false;
      u = c.toDataURL('image/png'); urls.set(key, u);
    }
    return u;
  }

  // 카드 앞면 SVG (60×84 기준)
  function cardSVG(c, opts) {
    opts = opts || {};
    const W = 60, H = 84;
    let inner = '';
    if (c.s === 'J') {
      const color = c.r === 'CL';
      const star = color ? '#e23b3b' : '#1d1d22';
      inner = `<text x="7" y="16" font-size="9" font-weight="800" fill="${star}" font-family="system-ui,sans-serif" writing-mode="tb">JOKER</text>` +
        `<path d="M30,26 L34,38 L47,38 L37,46 L41,59 L30,51 L19,59 L23,46 L13,38 L26,38 Z" fill="${color ? 'url(#jg' + c.id + ')' : '#1d1d22'}"/>` +
        (color ? `<defs><linearGradient id="jg${c.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e23b3b"/><stop offset=".5" stop-color="#f0c24a"/><stop offset="1" stop-color="#2f5fd0"/></linearGradient></defs>` : '') +
        `<text x="30" y="75" text-anchor="middle" font-size="8" font-weight="700" fill="${star}" font-family="system-ui,sans-serif">${color ? 'COLOR' : 'B&amp;W'}</text>`;
    } else {
      inner = `<image href="${image(c.r, c.s)}" x="0" y="0" width="60" height="84"/>`;
    }
    const cls = 'card' + (opts.cls ? ' ' + opts.cls : '');
    const paper = c.s === 'J' ? '<rect x=".5" y=".5" width="59" height="83" rx="6" fill="#fbf8f0" stroke="#b9b0a0"/>' : '';
    return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" data-id="${c.id}" role="img" aria-label="${label(c)}">${paper}${inner}</svg>`;
  }

  function backSVG(cls) {
    return `<svg class="card back${cls ? ' ' + cls : ''}" viewBox="0 0 60 84" aria-hidden="true"><image href="${image(0)}" x="0" y="0" width="60" height="84"/></svg>`;
  }

  // 테마가 바뀌면 뒷면 그림을 다시 그린다
  function resetBack() { urls.delete('back'); }
  CL.cards = { suitPath, paintFace, paintBack, resetBack, image, SUITS, SUIT_SYM, SUIT_KO, RANK_TXT, isRed, makeDeck, cardSVG, backSVG, label };
})();
