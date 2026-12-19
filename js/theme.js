// 아트 테마 3종(클래식 몬테카를로 / 모던 라스베이거스 / 느와르 지하 클럽).
// 게임을 열 때 하나를 무작위로 고르고, 테이블에 앉을 때마다 다시 고른다.
// 화면(CSS)은 <html data-theme>로, 3D 무대는 CL.stage.applyTheme(t)로 바꾼다. 게임 규칙과는 무관하다.
(function () {
  const CL = window.CL = window.CL || {};
  const THEMES = {
    montecarlo: {
      id: 'montecarlo', name: '클래식 몬테카를로',
      felt: ['#0d3a25', '#0c3a35', '#3e1019', '#121215'],   // 방 등급별 펠트(0~3)
      feltLine: 'rgba(214,178,92,0.34)', sheen: '#1c3327',
      rail: '#2a140e', railRough: 0.5, railCoat: 0.35,
      metal: '#caa052', metalRough: 0.28, apron: '#b49a88',
      back: '#0f3a2b', backLine: '#c9a23c', backPat: 'rgba(214,180,95,0.42)',
      hemi: ['#ffe7c4', '#1a0b10', 0.35], key: ['#ffd9a8', 38], rim: ['#ffb070', 1.6], fill: ['#9fb6ff', 0.35],
      fog: ['#07060a', 0.055], exposure: 1.05, led: null,
      chips: ['#f2efe8', '#a3161c', '#1d6b3c', '#1b1a1c', '#5b2a7e', '#d9b23a', '#d2662a'],
    },
    vegas: {
      id: 'vegas', name: '모던 라스베이거스',
      felt: ['#061648', '#06204e', '#360a22', '#0a0a0e'],
      feltLine: 'rgba(240,220,170,0.42)', sheen: '#0e1636',
      rail: '#0b0b0d', railRough: 0.22, railCoat: 1.0,
      metal: '#e8d2a0', metalRough: 0.16, apron: '#2a2a30',
      back: '#101014', backLine: '#e8d2a0', backPat: 'rgba(232,210,160,0.32)',
      hemi: ['#f4f0ff', '#0a0a14', 0.32], key: ['#fff3e6', 40], rim: ['#7fb2ff', 1.8], fill: ['#ffd9b0', 0.45],
      fog: ['#05050a', 0.045], exposure: 1.0, led: '#ffb347',
      chips: ['#f5f5f5', '#d21f2b', '#1f8a4c', '#111114', '#1e6fd9', '#e8c24a', '#ff6a1a'],
    },
    noir: {
      id: 'noir', name: '느와르 지하 클럽',
      felt: ['#2e0708', '#2a0c0a', '#22070e', '#100c0c'],
      feltLine: 'rgba(190,130,90,0.30)', sheen: '#3a1414',
      rail: '#120d0b', railRough: 0.62, railCoat: 0.1,
      metal: '#b07350', metalRough: 0.42, apron: '#5a4436',
      back: '#121010', backLine: '#b07350', backPat: 'rgba(176,115,80,0.30)',
      hemi: ['#ffd9b0', '#080506', 0.12], key: ['#ffc98a', 40], rim: ['#ff9a5a', 0.9], fill: ['#8a9cc0', 0.12],
      fog: ['#0a0706', 0.09], exposure: 0.86, led: null,
      chips: ['#d9cbb0', '#7a1418', '#2e3b2a', '#141414', '#4a2a3a', '#b8893a', '#a8542a'],
    },
  };
  const IDS = Object.keys(THEMES);
  let cur = null;

  function apply(id) {
    const t = THEMES[id] || THEMES.montecarlo;
    cur = t;
    document.documentElement.dataset.theme = t.id;
    if (CL.cards && CL.cards.resetBack) CL.cards.resetBack();
    if (CL.stage && CL.stage.applyTheme) CL.stage.applyTheme(t);
    return t;
  }
  // 직전과 다른 테마가 더 자주 나오게: 같은 것이 연달아 나올 확률을 줄인다(완전히 막지는 않음)
  function pick() {
    const r = (CL.util && CL.util.rand) ? CL.util.rand() : Math.random();
    let id = IDS[Math.floor(r * IDS.length) % IDS.length];
    if (cur && id === cur.id && r < 0.66) id = IDS[(IDS.indexOf(id) + 1 + Math.floor(r * 10) % 2) % IDS.length];
    // 주소에 ?theme=vegas 처럼 주면 고정(확인용)
    const q = /[?&]theme=(\w+)/.exec(location.search);
    if (q && THEMES[q[1]]) id = q[1];
    return apply(id);
  }
  CL.theme = { THEMES, IDS, apply, pick, get cur() { return cur || THEMES.montecarlo; } };
  document.documentElement.dataset.theme = 'montecarlo';
})();
