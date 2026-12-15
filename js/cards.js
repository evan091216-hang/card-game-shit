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
      const col = isRed(c.s) ? '#c62f2f' : '#1d1d22';
      const sym = SUIT_SYM[c.s], rt = RANK_TXT(c.r);
      inner = `<text x="5" y="15" font-size="13" font-weight="800" fill="${col}" font-family="system-ui,sans-serif">${rt}</text>` +
        `<text x="5" y="27" font-size="11" fill="${col}" font-family="system-ui,sans-serif">${sym}</text>` +
        `<g transform="rotate(180 30 42)"><text x="5" y="15" font-size="13" font-weight="800" fill="${col}" font-family="system-ui,sans-serif">${rt}</text>` +
        `<text x="5" y="27" font-size="11" fill="${col}" font-family="system-ui,sans-serif">${sym}</text></g>`;
      if (c.r >= 11) {
        inner += `<rect x="15" y="20" width="30" height="44" rx="4" fill="${isRed(c.s) ? '#fbe3e3' : '#e6e8ef'}" stroke="${col}" stroke-width="1.2"/>` +
          `<path d="M21,32 L25,26 L30,31 L35,26 L39,32 Z" fill="#d4af37" stroke="#8a6d1d" stroke-width=".8"/>` +
          `<text x="30" y="55" text-anchor="middle" font-size="20" font-weight="800" fill="${col}" font-family="Georgia,serif">${rt}</text>`;
      } else {
        inner += `<text x="30" y="${c.r === 1 ? 56 : 53}" text-anchor="middle" font-size="${c.r === 1 ? 34 : 26}" fill="${col}" font-family="system-ui,sans-serif">${sym}</text>`;
      }
    }
    const cls = 'card' + (opts.cls ? ' ' + opts.cls : '');
    return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" data-id="${c.id}" role="img" aria-label="${label(c)}"><rect x=".5" y=".5" width="59" height="83" rx="6" fill="#fffdf7" stroke="#b9b0a0"/>${inner}</svg>`;
  }

  function backSVG(cls) {
    return `<svg class="card back${cls ? ' ' + cls : ''}" viewBox="0 0 60 84" aria-hidden="true"><rect x=".5" y=".5" width="59" height="83" rx="6" fill="#7d1f2b" stroke="#d4af37"/>` +
      `<rect x="5" y="5" width="50" height="74" rx="4" fill="none" stroke="#d4af37" stroke-width="1"/>` +
      `<path d="M30,18 L44,42 L30,66 L16,42 Z" fill="none" stroke="#d4af37" stroke-width="1.4"/><circle cx="30" cy="42" r="5" fill="#d4af37"/></svg>`;
  }

  CL.cards = { SUITS, SUIT_SYM, SUIT_KO, RANK_TXT, isRed, makeDeck, cardSVG, backSVG, label };
})();
