// 카드 라운지 캐릭터 얼굴 생성기
// 인종 3 × 안경 4 × 성별 2 × 머리 5 = 120 조합, 착장 120종 모두 다름, 표정 7종
(function (global) {
  'use strict';

  // ---------- 유틸 ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, seed) {
    const r = mulberry32(seed); const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function hexToRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }
  function rgbToHex(c) { return '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
  // amt < 0 어둡게, amt > 0 밝게
  function shade(hex, amt) {
    const c = hexToRgb(hex);
    return rgbToHex(c.map(v => amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
  }

  // ---------- 조합 기준 ----------
  const RACES = ['백인', '황인', '흑인'];
  const GLASSES = ['미착용', '동그란 안경', '네모난 안경', '선글라스'];
  const GENDERS = ['남성', '여성'];
  const HAIRS = ['검정', '파랑', '노랑', '빨강', '대머리'];

  const SKIN = { '백인': '#F4D3BE', '황인': '#E8C29A', '흑인': '#8A5A3C' };
  const HAIR_COLOR = { '검정': '#1f1d24', '파랑': '#2f5fd0', '노랑': '#f0c24a', '빨강': '#c7372f' };
  const MALE_STYLES = ['짧은 머리', '가르마', '삐죽 머리', '곱슬 머리', '올백'];
  const FEMALE_STYLES = ['긴 생머리', '단발', '포니테일', '똥머리', '긴 웨이브'];

  const OUTFIT_TYPES = ['정장·넥타이', '정장·보타이', '후드티', '터틀넥', '셔츠', '프린트 티셔츠',
    'V넥 니트', '가죽 재킷', '조끼·셔츠', '스트라이프 티', '체크 셔츠', '멜빵·셔츠'];
  const OUTFIT_COLORS = [
    ['남색', '#2b3a67'], ['차콜', '#3a3d44'], ['버건디', '#7d2b3a'], ['숲초록', '#2f5d46'], ['머스타드', '#c99a2e'],
    ['하늘색', '#6fa8dc'], ['코랄', '#e07a5f'], ['라벤더', '#9c89b8'], ['크림', '#e6dcc3'], ['블랙', '#24252b']];
  const ACCENTS = [['빨강', '#c8382e'], ['금색', '#d4af37'], ['흰색', '#f2f2f2'], ['청록', '#2a9d8f'], ['주황', '#e8833a'], ['검정', '#1e1e1e']];
  const FRAME_COLORS = ['#2a2a2e', '#7a4a2a', '#b08d57', '#8a1f2b', '#3d5a80'];

  // ---------- 표정 (모두 연속 수치) ----------
  // bLi/bLo/bRi/bRo: 왼쪽·오른쪽 눈썹 안쪽/바깥쪽 높이(+는 아래)
  // open: 눈 뜬 정도, low: 아래 눈꺼풀이 올라온 정도(웃는 눈), gx/gy: 시선, pupil: 동공 크기
  // mw: 입 너비, curve: 입 가운데 휨(+는 웃음), cL/cR: 입꼬리 높이(-는 위), mOpen: 입 벌림, round: 둥근 입, wobble: 떨리는 입
  // blush/sweat/tear/vein: 효과 진하기(0~1)
  const BASE = { bLi: 0, bLo: 0, bRi: 0, bRo: 0, open: 1, low: 0, gx: 0, gy: 0, pupil: 1,
    mw: 11, curve: 0, cL: 0, cR: 0, mOpen: 0, round: 0, wobble: 0, blush: 0, sweat: 0, tear: 0, vein: 0 };
  const P = o => Object.assign({}, BASE, o);
  const EXPRESSIONS = {
    poker:     { label: '포커페이스', p: P({}) },
    confident: { label: '자신만만', p: P({ bLi: 1, bLo: -1, bRi: -4, bRo: -8, open: 0.68, low: 0.15, mw: 13, curve: 1, cL: 1, cR: -6 }) },
    excited:   { label: '신남', p: P({ bLi: -6, bLo: -5, bRi: -6, bRo: -5, open: 0.95, low: 0.95, mw: 17, curve: 6, cL: -4, cR: -4, mOpen: 9, blush: 1 }) },
    sad:       { label: '우울', p: P({ bLi: -7, bLo: 4, bRi: -7, bRo: 4, open: 0.58, gy: 3, mw: 11, curve: -3, cL: 4, cR: 4, tear: 1 }) },
    surprised: { label: '놀람', p: P({ bLi: -11, bLo: -9, bRi: -11, bRo: -9, open: 1.3, pupil: 0.66, mw: 6.5, mOpen: 9, round: 1 }) },
    nervous:   { label: '초조', p: P({ bLi: -5, bLo: 1, bRi: -5, bRo: 1, gx: 4, mw: 12, cL: 1, cR: -1, wobble: 1, sweat: 1 }) },
    annoyed:   { label: '짜증', p: P({ bLi: 6, bLo: -2, bRi: 6, bRo: -2, open: 0.6, low: 0.2, mw: 9, curve: -1.5, cL: 2, cR: 2, vein: 1 }) },
  };
  const EXPRESSION_KEYS = Object.keys(EXPRESSIONS);

  // 두 표정 사이를 섞는다 (t: 0~1)
  function lerpParams(a, b, t) {
    const o = {};
    for (const k in BASE) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }
  // 기준 표정에 변화량을 더한다 (k: 세기)
  function addDelta(p, d, k) {
    const o = Object.assign({}, p);
    for (const key in d) o[key] = (o[key] || 0) + d[key] * k;
    return o;
  }

  // 게임에서 쓸 미세 표정: 포커페이스 위에 0.2~0.5초 스치는 변화
  const MICRO = {
    goodHand:  { label: '좋은 패를 봤을 때', desc: '입꼬리가 아주 잠깐 올라가고 눈이 살짝 가늘어져요.', d: { cL: -3.2, cR: -3.2, curve: 1.6, low: 0.3, bLo: -1.2, bRo: -1.2 } },
    badHand:   { label: '나쁜 패를 봤을 때', desc: '눈썹 안쪽이 살짝 올라가고 입꼬리가 처져요.', d: { bLi: -4.5, bRi: -4.5, cL: 2.8, cR: 2.8, gy: 1.6 } },
    hiddenShock: { label: '놀람을 숨길 때', desc: '눈썹이 순간 튀어 올랐다 내려오고 동공이 작아져요.', d: { bLi: -6, bLo: -5, bRi: -6, bRo: -5, open: 0.18, pupil: -0.3 } },
    holdAnger: { label: '짜증을 참을 때', desc: '눈썹 안쪽이 내려오고 입술을 꾹 다물어요.', d: { bLi: 3.5, bRi: 3.5, mw: -2.5, curve: -0.6, cL: 1.2, cR: 1.2, open: -0.12 } },
    glance:    { label: '내 패를 다시 볼 때', desc: '시선이 아래로 내려갔다가 돌아와요. 좋은 패일수록 자주 봐요.', d: { gy: 4, gx: -1, open: -0.15 } },
  };
  const MICRO_KEYS = Object.keys(MICRO);

  // ---------- 캐릭터 목록 ----------
  function buildCharacters() {
    const combos = [];
    for (const race of RACES) for (const glasses of GLASSES) for (const gender of GENDERS) for (const hair of HAIRS)
      combos.push({ race, glasses, gender, hair });

    // 착장 120종: 종류 12 × 바탕색 10, 겹치는 조합 없음
    const outfits = [];
    OUTFIT_TYPES.forEach((tname, t) => {
      OUTFIT_COLORS.forEach(([cname, c1], ci) => {
        let ai = (ci * 5 + t * 3) % ACCENTS.length;
        // 바탕색과 비슷한 포인트색은 피함
        if ((cname === '블랙' && ACCENTS[ai][0] === '검정') || (cname === '크림' && ACCENTS[ai][0] === '흰색') ||
            (cname === '버건디' && ACCENTS[ai][0] === '빨강') || (cname === '머스타드' && ACCENTS[ai][0] === '금색'))
          ai = (ai + 1) % ACCENTS.length;
        const [aname, c2] = ACCENTS[ai];
        outfits.push({ type: t, typeName: tname, colorName: cname, c1, accentName: aname, c2 });
      });
    });

    const order = shuffle(combos, 20261214);
    const outfitOrder = shuffle(outfits, 777);

    // 머리 모양·얼굴형·수염은 고르게 돌아가도록 성별마다 차례로 배정
    const styleCount = { '남성': 0, '여성': 0 }, genderCount = { '남성': 0, '여성': 0 };
    return order.map((combo, i) => {
      const r = mulberry32(1000 + i * 97);
      const male = combo.gender === '남성';
      const gi = genderCount[combo.gender]++;
      const shapeIdx = (gi * 2 + (male ? 0 : 1)) % 3;
      const styleIdx = combo.hair === '대머리' ? -1 : (styleCount[combo.gender]++ % 5);
      const o = outfitOrder[i];
      let outfitName = `${o.colorName} ${o.typeName}`;
      if (o.type === 0) outfitName += ` (${o.accentName} 넥타이)`;
      else if (o.type === 1) outfitName += ` (${o.accentName} 보타이)`;
      else if (o.type === 9) outfitName += ` (${o.accentName} 줄무늬)`;
      else if (o.type === 10) outfitName += ` (${o.accentName} 체크)`;
      return {
        id: i + 1,
        no: String(i + 1).padStart(3, '0'),
        ...combo,
        skin: shade(SKIN[combo.race], (r() - 0.5) * 0.08),
        face: shapeIdx, // 0 갸름, 1 둥근, 2 각진
        faceName: ['갸름한 얼굴', '둥근 얼굴', '각진 얼굴'][shapeIdx],
        style: styleIdx,
        styleName: styleIdx < 0 ? '대머리' : (male ? MALE_STYLES : FEMALE_STYLES)[styleIdx],
        eyeGap: 19 + Math.round(r() * 3),
        frame: combo.glasses === '선글라스' ? '#151518' : FRAME_COLORS[Math.floor(r() * FRAME_COLORS.length)],
        facialHair: male ? (gi % 5 === 1 ? 'mustache' : (gi % 5 === 3 ? 'stubble' : 'none')) : 'none',
        earring: !male && gi % 2 === 0,
        outfit: o,
        outfitName,
      };
    });
  }

  // 사용자 아바타·딜러처럼 직접 고른 조합으로 캐릭터를 만든다
  function makeCharacter(o) {
    const male = o.gender === '남성';
    const t = o.outfitType || 0, ci = o.colorIdx || 0, ai = o.accentIdx || 0;
    const outfit = { type: t, typeName: OUTFIT_TYPES[t], colorName: OUTFIT_COLORS[ci][0], c1: OUTFIT_COLORS[ci][1], accentName: ACCENTS[ai][0], c2: ACCENTS[ai][1] };
    const style = o.hair === '대머리' ? -1 : (o.style || 0);
    return {
      id: o.id || 0, no: o.no || 'ME', race: o.race, glasses: o.glasses, gender: o.gender, hair: o.hair,
      skin: SKIN[o.race], face: o.face || 0, faceName: '', style,
      styleName: style < 0 ? '대머리' : (male ? MALE_STYLES : FEMALE_STYLES)[style],
      eyeGap: 20, frame: o.glasses === '선글라스' ? '#151518' : (o.frame || FRAME_COLORS[0]),
      facialHair: o.facialHair || 'none', earring: !!o.earring, visor: !!o.visor,
      outfit, outfitName: `${outfit.colorName} ${outfit.typeName}`,
    };
  }

  // ---------- 그리기 ----------
  let uid = 0;

  function headGeom(ch) {
    const female = ch.gender === '여성';
    const g = [{ w: 50, jaw: 26, chin: 156 }, { w: 53, jaw: 34, chin: 152 }, { w: 52, jaw: 40, chin: 154 }][ch.face];
    return { w: g.w, jaw: female ? g.jaw * 0.82 : g.jaw, chin: female ? g.chin - 2 : g.chin };
  }

  function headPath(w, jaw, chin) {
    return `M100,36 C${100 + w * 0.78},36 ${100 + w},60 ${100 + w},96 C${100 + w},124 ${100 + jaw},${chin - 6} 100,${chin} ` +
      `C${100 - jaw},${chin - 6} ${100 - w},124 ${100 - w},96 C${100 - w},60 ${100 - w * 0.78},36 100,36 Z`;
  }

  function hairParts(ch, w) {
    if (ch.hair === '대머리') {
      return { back: '', side: '', front: `<ellipse cx="80" cy="54" rx="13" ry="6" fill="#fff" opacity="0.28" transform="rotate(-22 80 54)"/>` };
    }
    const hc = HAIR_COLOR[ch.hair];
    const hl = shade(hc, 0.35), hd = shade(hc, -0.25);
    const L = 100 - w - 3, R = 100 + w + 3;
    const fill = `fill="${hc}" stroke="${hd}" stroke-width="2" stroke-linejoin="round"`;
    let back = '', side = '', front = '';
    if (ch.gender === '남성') {
      switch (ch.style) {
        case 0: front = `<path ${fill} d="M${L},96 C${L - 3},52 72,30 100,30 C128,30 ${R + 3},52 ${R},96 C${R - 3},76 ${R - 10},64 ${R - 22},58 C112,64 88,64 ${L + 22},58 C${L + 10},64 ${L + 3},76 ${L},96 Z"/>`; break;
        case 1: front = `<path ${fill} d="M${L},98 C${L - 5},50 70,26 104,27 C138,28 ${R + 4},52 ${R},98 C${R - 2},76 ${R - 8},64 ${R - 16},58 C118,66 96,60 82,48 C70,60 ${L + 6},72 ${L},98 Z"/>` +
          `<path d="M84,40 C96,36 112,36 124,42" fill="none" stroke="${hl}" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>`; break;
        case 2: {
          const pts = [[L, 92], [L + 2, 62], [56, 40], [66, 50], [72, 24], [84, 42], [96, 16], [104, 40], [118, 18], [124, 42], [138, 28], [140, 52], [R - 1, 46], [R, 92]];
          front = `<path ${fill} d="M${pts.map(p => p.join(',')).join(' L')} C${R - 6},70 132,60 100,60 C70,60 ${L + 6},70 ${L},92 Z"/>`; break;
        }
        case 3: {
          let circles = '';
          for (let k = 0; k <= 10; k++) {
            const a = Math.PI * (1.05 + k * 0.09);
            const cx = 100 + Math.cos(a) * (w + 2), cy = 82 + Math.sin(a) * 52;
            circles += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" ${fill}/>`;
          }
          front = `<path fill="${hc}" d="M${L + 4},88 C${L},48 72,32 100,32 C128,32 ${R},48 ${R - 4},88 C${R - 10},70 120,62 100,62 C80,62 ${L + 10},70 ${L + 4},88 Z"/>` + circles; break;
        }
        default: front = `<path ${fill} d="M${L},90 C${L - 2},46 74,24 100,24 C128,24 ${R + 2},46 ${R},90 C${R - 2},64 136,50 100,48 C64,50 ${L + 2},64 ${L},90 Z"/>` +
          `<path d="M78,34 C92,30 110,30 124,36 M74,42 C90,38 112,38 128,44" fill="none" stroke="${hl}" stroke-width="2" stroke-linecap="round" opacity="0.6"/>`;
      }
    } else {
      const slick = `<path ${fill} d="M${L},92 C${L - 2},46 74,26 100,26 C128,26 ${R + 2},46 ${R},92 C${R - 4},66 132,52 100,52 C68,52 ${L + 4},66 ${L},92 Z"/>` +
        `<path d="M80,36 C92,32 110,32 122,38" fill="none" stroke="${hl}" stroke-width="2" stroke-linecap="round" opacity="0.6"/>`;
      const strands = `<path ${fill} d="M${L},92 C${L - 9},128 ${L - 7},160 ${L + 1},188 C${L + 10},186 ${L + 16},180 ${L + 18},172 C${L + 10},150 ${L + 8},120 ${L + 11},96 Z"/>` +
        `<path ${fill} d="M${R},92 C${R + 9},128 ${R + 7},160 ${R - 1},188 C${R - 10},186 ${R - 16},180 ${R - 18},172 C${R - 10},150 ${R - 8},120 ${R - 11},96 Z"/>`;
      switch (ch.style) {
        case 0:
          back = `<path ${fill} d="M${L - 6},96 C${L - 10},38 70,20 100,20 C130,20 ${R + 10},38 ${R + 6},96 L${R + 12},180 C140,190 60,190 ${L - 12},180 Z"/>`;
          side = strands;
          front = `<path ${fill} d="M${L},100 C${L - 4},50 70,28 100,28 C132,28 ${R + 4},50 ${R},100 C${R - 2},76 ${R - 12},62 ${R - 26},58 C110,70 86,70 70,52 C60,62 ${L + 4},78 ${L},100 Z"/>`; break;
        case 1:
          back = `<path ${fill} d="M${L - 6},96 C${L - 8},38 70,20 100,20 C130,20 ${R + 8},38 ${R + 6},96 C${R + 8},126 ${R + 4},144 ${R - 6},154 L${L + 6},154 C${L - 4},144 ${L - 8},126 ${L - 6},96 Z"/>`;
          front = `<path ${fill} d="M${L},86 C${L - 2},44 72,26 100,26 C128,26 ${R + 2},44 ${R},86 C${R - 12},74 ${L + 12},74 ${L},86 Z"/>`; break;
        case 2:
          back = `<path ${fill} d="M124,40 C170,38 184,100 170,152 C162,124 150,92 132,66 Z"/>`;
          front = slick + `<rect x="${R - 12}" y="40" width="10" height="8" rx="3" fill="${shade(hc, -0.45)}" transform="rotate(35 ${R - 7} 44)"/>`; break;
        case 3:
          back = `<circle cx="100" cy="22" r="21" ${fill}/><path d="M86,16 C94,10 106,10 114,16" fill="none" stroke="${hl}" stroke-width="2" opacity="0.6"/>`;
          front = slick; break;
        default:
          back = `<path ${fill} d="M${L - 6},96 C${L - 12},38 70,18 100,18 C130,18 ${R + 12},38 ${R + 6},96 C${R + 18},120 ${R + 2},142 ${R + 16},168 C${R},186 ${L},186 ${L - 16},168 C${L - 2},142 ${L - 18},120 ${L - 6},96 Z"/>`;
          side = strands;
          front = `<path ${fill} d="M${L},100 C${L - 4},48 72,26 100,28 C128,26 ${R + 4},48 ${R},100 C${R - 4},74 ${R - 14},58 100,44 C${L + 14},58 ${L + 4},74 ${L},100 Z"/>`;
      }
    }
    return { back, side, front };
  }

  function outfitParts(o, id) {
    const c1 = o.c1, c2 = o.c2, d = shade(c1, -0.28), l = shade(c1, 0.3);
    const T = 'M22,222 C24,192 52,176 100,174 C148,176 176,192 178,222 Z';
    const torso = fill => `<path d="${T}" fill="${fill}" stroke="${shade(typeof fill === 'string' && fill[0] === '#' ? fill : c1, -0.3)}" stroke-width="1.5"/>`;
    const collarPts = (col) => `<path d="M86,172 L100,186 L84,193 L77,178 Z" fill="${col}" stroke="${shade(col, -0.25)}" stroke-width="1"/>` +
      `<path d="M114,172 L100,186 L116,193 L123,178 Z" fill="${col}" stroke="${shade(col, -0.25)}" stroke-width="1"/>`;
    let under = '', over = '';
    switch (o.type) {
      case 0:
        under = torso(c1) + `<path d="M84,175 L100,206 L116,175 Z" fill="#f3f1ec"/>` +
          `<path d="M95,182 L105,182 L107,212 L100,222 L93,212 Z" fill="${c2}"/><path d="M95,178 L105,178 L103,186 L97,186 Z" fill="${shade(c2, -0.25)}"/>` +
          `<path d="M84,174 L100,206 L78,196 L68,180 Z" fill="${d}"/><path d="M116,174 L100,206 L122,196 L132,180 Z" fill="${d}"/>`;
        over = collarPts('#f3f1ec'); break;
      case 1:
        under = torso(c1) + `<path d="M82,175 L100,212 L118,175 Z" fill="#f3f1ec"/>` +
          `<path d="M84,174 L100,210 L78,198 L68,180 Z" fill="${d}"/><path d="M116,174 L100,210 L122,198 L132,180 Z" fill="${d}"/>`;
        over = collarPts('#f3f1ec') + `<path d="M100,192 L87,185 L87,199 Z" fill="${c2}"/><path d="M100,192 L113,185 L113,199 Z" fill="${c2}"/><circle cx="100" cy="192" r="3.2" fill="${shade(c2, -0.25)}"/>`; break;
      case 2:
        under = torso(c1) + `<path d="M64,182 C60,156 140,156 136,182 C124,196 76,196 64,182 Z" fill="${d}"/>` +
          `<path d="M74,212 L126,212" stroke="${d}" stroke-width="2"/>`;
        over = `<path d="M92,186 L90,208 M108,186 L110,208" stroke="${c2}" stroke-width="2.6" stroke-linecap="round"/><circle cx="90" cy="209" r="2.4" fill="${c2}"/><circle cx="110" cy="209" r="2.4" fill="${c2}"/>`; break;
      case 3:
        under = torso(c1);
        over = `<rect x="83" y="150" width="34" height="32" rx="9" fill="${d}"/>` +
          [90, 96, 102, 108].map(x => `<path d="M${x},153 L${x},179" stroke="${shade(d, -0.2)}" stroke-width="1.2"/>`).join('') +
          `<circle cx="100" cy="204" r="5" fill="${c2}" opacity="0.9"/>`; break;
      case 4:
        under = torso(c1);
        over = collarPts(l) + [196, 207, 218].map(y => `<circle cx="100" cy="${y}" r="2.2" fill="${c2}"/>`).join('') +
          `<path d="M100,186 L100,222" stroke="${d}" stroke-width="1.2"/>`; break;
      case 5: {
        under = torso(c1);
        const s = [];
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 4.2 : 10; s.push(`${(100 + Math.cos(a) * rr).toFixed(1)},${(205 + Math.sin(a) * rr).toFixed(1)}`); }
        over = `<path d="M85,176 Q100,192 115,176" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round"/><polygon points="${s.join(' ')}" fill="${c2}"/>`; break;
      }
      case 6:
        under = torso(c1) + [200, 208, 216].map(y => `<path d="M34,${y} L166,${y}" stroke="${d}" stroke-width="1" opacity="0.35"/>`).join('');
        over = `<path d="M84,175 L100,198 L116,175 Z" fill="${c2}"/><path d="M84,175 L100,198 L116,175" fill="none" stroke="${d}" stroke-width="4" stroke-linejoin="round"/>`; break;
      case 7:
        under = torso(c1);
        over = `<path d="M88,175 L100,214 L112,175 Z" fill="${c2}"/>` +
          `<path d="M88,174 L100,200 L74,194 L64,178 Z" fill="${d}"/><path d="M112,174 L100,200 L126,194 L136,178 Z" fill="${d}"/>` +
          `<path d="M113,200 L117,222" stroke="#cfcfcf" stroke-width="1.6" stroke-dasharray="2 2"/>`; break;
      case 8:
        under = torso('#efece4') + `<path d="M30,222 C34,198 58,184 84,177 L100,212 L116,177 C142,184 166,198 170,222 Z" fill="${c1}" stroke="${d}" stroke-width="1.5"/>` +
          [200, 210].map(y => `<circle cx="${104 - (y - 200) * 0}" cy="${y + 6}" r="2.2" fill="${c2}"/>`).join('');
        over = collarPts('#efece4'); break;
      case 9:
        under = `<defs><pattern id="${id}st" width="12" height="11" patternUnits="userSpaceOnUse"><rect width="12" height="11" fill="${c1}"/><rect width="12" height="4" fill="${c2}"/></pattern></defs>` +
          `<path d="${T}" fill="url(#${id}st)" stroke="${d}" stroke-width="1.5"/>`;
        over = `<path d="M85,176 Q100,192 115,176" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round"/>`; break;
      case 10:
        under = `<defs><pattern id="${id}ck" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="${c1}"/>` +
          `<rect width="4" height="14" fill="${c2}" opacity="0.55"/><rect width="14" height="4" fill="${c2}" opacity="0.55"/></pattern></defs>` +
          `<path d="${T}" fill="url(#${id}ck)" stroke="${d}" stroke-width="1.5"/>`;
        over = collarPts(d) + `<path d="M100,186 L100,222" stroke="${d}" stroke-width="1.4"/>`; break;
      default: {
        const shirt = shade(c2, 0.6);
        under = torso(shirt) + `<path d="M64,183 L80,222 L90,222 L75,181 Z" fill="${c1}"/><path d="M136,183 L120,222 L110,222 L125,181 Z" fill="${c1}"/>` +
          `<circle cx="82" cy="212" r="2.6" fill="#d4af37"/><circle cx="118" cy="212" r="2.6" fill="#d4af37"/>`;
        over = collarPts(shirt);
      }
    }
    return { under, over };
  }

  const f1 = v => (Math.round(v * 10) / 10).toString();

  function eyeSVG(cx, cy, p, id, skin, lineC, female, side) {
    const open = Math.max(0, p.open);
    if (open < 0.12) {
      return `<path d="M${cx - 9},${cy + 2} Q${cx},${cy + 5} ${cx + 9},${cy + 2}" fill="none" stroke="${lineC}" stroke-width="3" stroke-linecap="round"/>` +
        (female ? `<path d="M${cx + side * 9},${cy + 2} l${side * 4},-2" stroke="${lineC}" stroke-width="2" stroke-linecap="round"/>` : '');
    }
    const rx = 10, ry = 8 * Math.max(1, open);
    const lid = open < 1 ? (1 - open) * 2 * ry : 0;
    const low = Math.max(0, Math.min(1, p.low));
    const pr = 5 * Math.max(0.5, p.pupil);
    const px = cx + p.gx, py = cy + p.gy;
    const lowEdge = cy + ry - low * ry * 0.7, lowPeak = cy + ry - low * ry * 2.5;
    let s = `<clipPath id="${id}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${f1(ry)}"/></clipPath>` +
      `<g clip-path="url(#${id})"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${f1(ry)}" fill="#fff"/>` +
      `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(pr)}" fill="#2a1d17"/><circle cx="${f1(px + 1.8)}" cy="${f1(py - 1.8)}" r="1.5" fill="#fff"/>` +
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${f1(ry)}" fill="none" stroke="${lineC}" stroke-width="3"/>` +
      (low > 0.02 ? `<path d="M${cx - 12},${f1(cy + ry + 2)} L${cx - 12},${f1(lowEdge)} Q${cx},${f1(lowPeak)} ${cx + 12},${f1(lowEdge)} L${cx + 12},${f1(cy + ry + 2)} Z" fill="${skin}"/>` : '') +
      (lid ? `<rect x="${cx - 12}" y="${f1(cy - ry - 2)}" width="24" height="${f1(lid + 2)}" fill="${skin}"/>` : '') + `</g>`;
    const topY = cy - ry + lid;
    if (lid) s += `<path d="M${cx - 10},${f1(topY)} Q${cx},${f1(topY - 1.5)} ${cx + 10},${f1(topY)}" fill="none" stroke="${lineC}" stroke-width="2.8" stroke-linecap="round"/>`;
    if (low > 0.3) s += `<path d="M${cx - 9},${f1(lowEdge - 0.6)} Q${cx},${f1(lowPeak + 1.2)} ${cx + 9},${f1(lowEdge - 0.6)}" fill="none" stroke="${lineC}" stroke-width="${f1(1.4 + low * 1.4)}" stroke-linecap="round" opacity="${f1(Math.min(1, (low - 0.3) * 2))}"/>`;
    if (female) {
      const ox = cx + side * 9, oy = lid ? topY + 1 : cy - ry * 0.55;
      s += `<path d="M${ox},${f1(oy)} l${side * 4.5},-3.5 M${ox - side * 2.5},${f1(oy - 2.5)} l${side * 3},-4" stroke="${lineC}" stroke-width="2" stroke-linecap="round"/>`;
    }
    return s;
  }

  function glassesSVG(ch, eL, eR, y, L, R) {
    if (ch.glasses === '미착용') return '';
    const f = ch.frame;
    if (ch.glasses === '동그란 안경') {
      return `<circle cx="${eL}" cy="${y}" r="14.5" fill="#cfe8ff" fill-opacity="0.14" stroke="${f}" stroke-width="2.6"/>` +
        `<circle cx="${eR}" cy="${y}" r="14.5" fill="#cfe8ff" fill-opacity="0.14" stroke="${f}" stroke-width="2.6"/>` +
        `<path d="M${eL + 14.5},${y - 2} Q100,${y - 8} ${eR - 14.5},${y - 2} M${eL - 14.5},${y - 2} L${L + 3},${y - 4} M${eR + 14.5},${y - 2} L${R - 3},${y - 4}" fill="none" stroke="${f}" stroke-width="2.6" stroke-linecap="round"/>`;
    }
    if (ch.glasses === '네모난 안경') {
      return `<rect x="${eL - 16}" y="${y - 11}" width="32" height="22" rx="4" fill="#cfe8ff" fill-opacity="0.14" stroke="${f}" stroke-width="2.8"/>` +
        `<rect x="${eR - 16}" y="${y - 11}" width="32" height="22" rx="4" fill="#cfe8ff" fill-opacity="0.14" stroke="${f}" stroke-width="2.8"/>` +
        `<path d="M${eL + 16},${y - 3} Q100,${y - 7} ${eR - 16},${y - 3} M${eL - 16},${y - 4} L${L + 3},${y - 5} M${eR + 16},${y - 4} L${R - 3},${y - 5}" fill="none" stroke="${f}" stroke-width="2.8" stroke-linecap="round"/>`;
    }
    // 선글라스: 눈이 가려진다
    const lens = (cx) => `<path d="M${cx - 17},${y - 10} L${cx + 17},${y - 10} C${cx + 18},${y + 4} ${cx + 12},${y + 13} ${cx},${y + 13} C${cx - 12},${y + 13} ${cx - 18},${y + 4} ${cx - 17},${y - 10} Z" fill="#121216" stroke="${f}" stroke-width="2.4"/>` +
      `<path d="M${cx - 10},${y - 5} L${cx - 3},${y + 6}" stroke="#fff" stroke-width="2.2" opacity="0.28" stroke-linecap="round"/>`;
    return lens(eL) + lens(eR) +
      `<path d="M${eL + 17},${y - 7} Q100,${y - 10} ${eR - 17},${y - 7} M${eL - 17},${y - 8} L${L + 3},${y - 6} M${eR + 17},${y - 8} L${R - 3},${y - 6}" fill="none" stroke="${f}" stroke-width="2.6" stroke-linecap="round"/>`;
  }

  // 2차 베지어 위의 점들
  function quadPts(x0, y0, cx, cy, x1, y1, n, wob) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      let x = u * u * x0 + 2 * u * t * cx + t * t * x1;
      let y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      if (wob) y += Math.sin(t * Math.PI * 3) * wob * 2.3 * Math.sin(t * Math.PI);
      pts.push([x, y]);
    }
    return pts;
  }
  const ptsPath = pts => 'M' + pts.map(p => f1(p[0]) + ',' + f1(p[1])).join(' L');

  function mouthSVG(p, id, lineC, lipC) {
    const y0 = 132, w = Math.max(4, p.mw);
    const xL = 100 - w, xR = 100 + w, yL = y0 + p.cL, yR = y0 + p.cR, mid = (yL + yR) / 2;
    if (p.mOpen < 0.8) {
      const pts = quadPts(xL, yL, 100, mid + p.curve * 2, xR, yR, 14, p.wobble);
      return `<path d="${ptsPath(pts)}" fill="none" stroke="${lipC}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    const up = mid + p.curve * 0.6 - p.mOpen * p.round;
    const lo = mid + p.curve * 2 + p.mOpen;
    const d = `M${f1(xL)},${f1(yL)} Q100,${f1(up)} ${f1(xR)},${f1(yR)} Q100,${f1(lo)} ${f1(xL)},${f1(yL)} Z`;
    let s = `<clipPath id="${id}m"><path d="${d}"/></clipPath><path d="${d}" fill="#6b1f24"/>`;
    s += `<g clip-path="url(#${id}m)">`;
    if (p.curve > 2 && p.mOpen > 3) s += `<ellipse cx="100" cy="${f1((yL + yR) / 2 + p.curve * 0.3 - 1)}" rx="${f1(w * 0.85)}" ry="4" fill="#fff"/>`;
    if (p.mOpen > 5) s += `<ellipse cx="100" cy="${f1((up + lo) / 2 + (lo - up) * 0.35)}" rx="${f1(w * 0.45)}" ry="4" fill="#d9596a"/>`;
    s += `</g><path d="${d}" fill="none" stroke="${lineC}" stroke-width="2.4" stroke-linejoin="round"/>`;
    return s;
  }

  function browSVG(cx, side, by, b, color) {
    const ix = cx - side * 7, ox = cx + side * 12;
    const iy = by + b[0], oy = by + b[1];
    const mx = (ix + ox) / 2, my = Math.min(iy, oy) - 3;
    return `<path d="M${f1(ix)},${f1(iy)} Q${f1(mx)},${f1(my)} ${f1(ox)},${f1(oy)}" fill="none" stroke="${color}" stroke-width="4.6" stroke-linecap="round"/>`;
  }

  // ch: 캐릭터, expr: 표정 이름 또는 수치 묶음, opts.blink: 눈 감기
  function renderFace(ch, expr, opts) {
    opts = opts || {};
    let p = typeof expr === 'string' ? (EXPRESSIONS[expr] || EXPRESSIONS.poker).p : Object.assign({}, BASE, expr);
    if (opts.blink) p = Object.assign({}, p, { open: 0 });
    const id = 'f' + (++uid) + '_';
    const female = ch.gender === '여성';
    const skin = ch.skin, skinShade = shade(skin, -0.12), lineC = shade(skin, -0.55);
    const lipC = female ? '#b94a55' : lineC;
    const { w, jaw, chin } = headGeom(ch);
    const L = 100 - w, R = 100 + w;
    const eL = 100 - ch.eyeGap, eR = 100 + ch.eyeGap, ey = 98, by = ch.glasses === '선글라스' ? 77 : 80;
    const hair = hairParts(ch, w);
    const out = outfitParts(ch.outfit, id);
    const browColor = ch.hair === '대머리'
      ? (ch.race === '흑인' ? '#1d1410' : '#4a3326')
      : (ch.hair === '노랑' ? '#b98c22' : shade(HAIR_COLOR[ch.hair], -0.2));

    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 222" role="img" aria-label="${ch.no}">`;
    s += hair.back;
    s += out.under;
    s += `<path d="M86,138 L86,178 Q100,186 114,178 L114,138 Z" fill="${skinShade}"/>`;
    s += out.over;
    s += hair.side;
    // 귀
    s += `<ellipse cx="${L + 1}" cy="102" rx="8" ry="12" fill="${skin}" stroke="${lineC}" stroke-width="2"/><ellipse cx="${R - 1}" cy="102" rx="8" ry="12" fill="${skin}" stroke="${lineC}" stroke-width="2"/>`;
    if (ch.earring) s += `<circle cx="${L}" cy="116" r="3.2" fill="#d4af37" stroke="#8a6d1d" stroke-width="1"/><circle cx="${R}" cy="116" r="3.2" fill="#d4af37" stroke="#8a6d1d" stroke-width="1"/>`;
    // 머리(얼굴)
    s += `<path d="${headPath(w, jaw, chin)}" fill="${skin}" stroke="${lineC}" stroke-width="2.2"/>`;
    if (ch.facialHair === 'stubble')
      s += `<path d="M${L + 8},116 C${L + 12},146 ${100 - jaw},${chin - 4} 100,${chin - 1} C${100 + jaw},${chin - 4} ${R - 12},146 ${R - 8},116 C${R - 20},140 118,${chin - 16} 100,${chin - 14} C82,${chin - 16} ${L + 20},140 ${L + 8},116 Z" fill="${lineC}" opacity="0.18"/>`;
    // 볼, 코
    if (p.blush > 0.02) s += `<g opacity="${f1(p.blush * 0.35)}"><ellipse cx="${eL - 3}" cy="116" rx="9" ry="5" fill="#ff6b6b"/><ellipse cx="${eR + 3}" cy="116" rx="9" ry="5" fill="#ff6b6b"/></g>`;
    s += `<path d="M100,104 Q105,114 98,117" fill="none" stroke="${shade(skin, -0.35)}" stroke-width="2.2" stroke-linecap="round"/>`;
    // 눈
    if (ch.glasses !== '선글라스') {
      s += eyeSVG(eL, ey, p, id + 'eL', skin, lineC, female, -1) + eyeSVG(eR, ey, p, id + 'eR', skin, lineC, female, 1);
    }
    // 수염, 입
    if (ch.facialHair === 'mustache')
      s += `<path d="M85,124 C91,116 98,118 100,121 C102,118 109,116 115,124 C109,122 104,125 100,124 C96,125 91,122 85,124 Z" fill="${browColor}"/>`;
    s += mouthSVG(p, id, lineC, lipC);
    // 앞머리, 안경, 눈썹
    s += hair.front;
    if (ch.visor) {
      // 딜러 전용 초록 바이저
      s += `<path d="M${L - 4},62 C${L + 6},40 ${R - 6},40 ${R + 4},62 L${R + 4},68 C${R - 8},56 ${L + 8},56 ${L - 4},68 Z" fill="#1f7a4d" stroke="#0e3d26" stroke-width="2"/>` +
        `<path d="M${L - 8},66 C${L + 10},76 ${R - 10},76 ${R + 8},66 C${R - 4},90 ${L + 4},90 ${L - 8},66 Z" fill="#2fa66a" fill-opacity="0.78" stroke="#0e3d26" stroke-width="2"/>`;
    }
    s += glassesSVG(ch, eL, eR, ey, L, R);
    s += browSVG(eL, -1, by, [p.bLi, p.bLo], browColor) + browSVG(eR, 1, by, [p.bRi, p.bRo], browColor);
    // 효과
    if (p.tear > 0.02) {
      const tx = ch.glasses === '선글라스' ? eL + 2 : eL, ty = ch.glasses === '선글라스' ? 5 : 0;
      s += `<path opacity="${f1(p.tear)}" d="M${tx + 2},${108 + ty} C${tx + 6},${116 + ty} ${tx + 7},${120 + ty} ${tx + 3},${123 + ty} C${tx - 1},${124 + ty} ${tx - 2},${119 + ty} ${tx},${116 + ty} Z" fill="#8fd3ff" stroke="#5aa9d6" stroke-width="1"/>`;
    }
    if (p.sweat > 0.02) s += `<path opacity="${f1(p.sweat)}" d="M${R - 8},62 C${R - 3},71 ${R - 1},76 ${R - 5},80 C${R - 9},82 ${R - 13},78 ${R - 11},73 C${R - 10},69 ${R - 9},66 ${R - 8},62 Z" fill="#8fd3ff" stroke="#5aa9d6" stroke-width="1.2"/>`;
    if (p.vein > 0.02) s += `<path opacity="${f1(p.vein)}" d="M${R - 22},58 l5,-5 l1,6 l5,-4 M${R - 21},50 l3,4" fill="none" stroke="#d63b3b" stroke-width="2.4" stroke-linecap="round"/>`;
    s += `</svg>`;
    return s;
  }

  global.CardLoungeFaces = {
    RACES, GLASSES, GENDERS, HAIRS, EXPRESSIONS, EXPRESSION_KEYS, MICRO, MICRO_KEYS, BASE,
    buildCharacters, renderFace, lerpParams, addDelta, makeCharacter, shade, mulberry32, shuffle,
    OUTFIT_TYPES, OUTFIT_COLORS, ACCENTS, MALE_STYLES, FEMALE_STYLES,
  };
})(typeof window !== 'undefined' ? window : globalThis);
