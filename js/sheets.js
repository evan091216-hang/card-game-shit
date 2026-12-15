// 3D 표정 시트: assets/chars/NNN.webp (4×4, 16칸). 시트가 있는 캐릭터는 그림으로, 없으면 코드 얼굴로 보인다.
(function () {
  'use strict';
  const CL = window.CL;

  // 칸 번호(0부터): 1줄 포커·깜빡임·내려다봄·옆보기 / 2줄 숨긴 미소·숨긴 걱정·눈썹·입술 꾹 / 3줄 자신만만·신남·우울·놀람 / 4줄 초조·짜증·생각·지침
  const CELL = {
    poker: 0, blink: 1, down: 2, aside: 3,
    smile: 4, worry: 5, brow: 6, press: 7,
    confident: 8, excited: 9, sad: 10, surprised: 11,
    nervous: 12, annoyed: 13, think: 14, tired: 15,
  };
  const MICRO_CELL = { goodHand: 4, badHand: 5, hiddenShock: 6, holdAnger: 7, glance: 2 };

  const pad = n => String(n).padStart(3, '0');
  let have = new Set();
  const loaded = new Map(); // url -> 'ok' | 'fail' | Promise

  function sheetId(ch) {
    if (!ch) return null;
    if (ch.sheet) return ch.sheet;
    if (ch.id) return pad(ch.id);
    return null;
  }
  function url(id) { return `assets/chars/${id}.webp`; }

  // 어떤 시트가 저장소에 있는지 목록 파일로 확인한다(없는 파일을 120번 요청하지 않으려고)
  function init() {
    if (location.protocol === 'file:') return Promise.resolve();
    return fetch('assets/chars/manifest.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : []))
      .then(list => { have = new Set((list || []).map(String)); have.forEach(id => preload(id)); })
      .catch(() => {});
  }
  function preload(id) {
    const u = url(id);
    if (loaded.has(u)) return loaded.get(u);
    const p = new Promise(res => {
      const im = new Image();
      im.onload = () => { loaded.set(u, 'ok'); res(true); };
      im.onerror = () => { loaded.set(u, 'fail'); res(false); };
      im.src = u;
    });
    loaded.set(u, p);
    return p;
  }
  function ready(ch) {
    const id = sheetId(ch);
    return !!id && have.has(id) && loaded.get(url(id)) === 'ok';
  }
  function pos(cell) { return `${(cell % 4) * 100 / 3}% ${Math.floor(cell / 4) * 100 / 3}%`; }
  function layer(id, cell, cls, op) {
    return `<i class="sh ${cls}" style="background-image:url(${url(id)});background-position:${pos(cell)};opacity:${op}"></i>`;
  }

  // 움직이지 않는 얼굴(랭킹, 능력치 화면 등)
  function staticHTML(ch, key) {
    if (!ready(ch)) return null;
    const c = typeof key === 'number' ? key : (CELL[key] != null ? CELL[key] : 0);
    return `<div class="sface">${layer(sheetId(ch), c, 'b', 1)}</div>`;
  }

  // 움직이는 얼굴: 바탕 2장(표정 바뀔 때 겹쳐 바뀜) + 미세 표정 1장 + 깜빡임 1장
  function mount(faceEl, ch) {
    const id = sheetId(ch);
    faceEl.innerHTML = `<div class="sface live">${layer(id, 0, 'b b0', 1)}${layer(id, 0, 'b b1', 0)}${layer(id, 0, 'm', 0)}${layer(id, 1, 'k', 0)}</div>`;
    const q = s => faceEl.querySelector(s);
    return { el: faceEl, b: [q('.b0'), q('.b1')], m: q('.m'), k: q('.k'), front: 0, base: 0, mc: -1 };
  }
  // st: { base: 칸, micro: 칸 또는 -1, microOp: 0~1, blink: 0~1 }
  function update(v, st) {
    if (st.base !== v.base) {
      const next = 1 - v.front;
      v.b[next].style.backgroundPosition = pos(st.base);
      v.b[next].style.opacity = 1;
      v.b[v.front].style.opacity = 0;
      v.front = next; v.base = st.base;
    }
    if (st.micro !== v.mc && st.micro >= 0) { v.m.style.backgroundPosition = pos(st.micro); v.mc = st.micro; }
    const mo = st.micro >= 0 ? st.microOp : 0;
    if (v.mop !== mo) { v.m.style.opacity = mo.toFixed(3); v.mop = mo; }
    if (v.kop !== st.blink) { v.k.style.opacity = st.blink; v.kop = st.blink; }
  }

  CL.sheets = { CELL, MICRO_CELL, init, ready, staticHTML, mount, update, sheetId, have: () => have };
})();
