// 온라인 계정 (Firebase 인증 + Firestore): 회원가입·로그인, 기록 서버 저장, 관리자 선물(코인·무료 스핀), 슬롯 이벤트
// 설정(js/firebase-config.js)이 비어 있으면 아무것도 하지 않는다: 지금처럼 이 기기에만 저장하는 게임으로 동작한다.
// 서버 쪽 규칙은 tools/firebase/firestore.rules, 만드는 방법은 docs/FIREBASE.md.
(function () {
  'use strict';
  const CL = window.CL;
  const CFG = window.CL_FIREBASE || null;
  const V = '13.5.1', BASE = `https://www.gstatic.com/firebasejs/${V}/`;
  const DOMAIN = '@players.cardlounge.local'; // 아이디 → 로그인용 이메일 모양 (메일은 보내지 않는다)
  const ADMIN_ID = (CFG && CFG.adminId) || 'admin';
  const FREE_SPIN_BET = 1000; // 선물받은 무료 스핀 1회 = 1,000코인을 건 것으로 계산

  const O = CL.online = {
    enabled: !!(CFG && CFG.apiKey), ok: false, err: '', user: null, id: '', admin: false, event: null,
    FREE_SPIN_BET, ADMIN_ID,
  };
  let fb = null, unsub = [], pushT = 0, created = 0;

  O.validId = id => /^[a-z0-9_]{3,16}$/.test(id);
  const emailOf = id => String(id).trim().toLowerCase() + DOMAIN;
  const idOf = email => String(email || '').replace(DOMAIN, '');
  O.slotMult = () => (O.event && O.event.until > Date.now() && O.event.mult > 1 ? O.event.mult : 1);

  function korean(e) {
    const c = (e && e.code) || '';
    if (/email-already-in-use/.test(c)) return '이미 있는 아이디예요.';
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return '아이디 또는 비밀번호가 맞지 않아요.';
    if (/weak-password/.test(c)) return '비밀번호는 6자 이상이어야 해요.';
    if (/too-many-requests/.test(c)) return '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.';
    if (/network|unavailable/.test(c)) return '인터넷 연결을 확인해 주세요.';
    if (/permission-denied/.test(c)) return '권한이 없어요.';
    return (e && e.message) || String(e);
  }

  // ---------- 시작 ----------
  async function init() {
    const [App, A, F] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(BASE + f)));
    const app = App.initializeApp(CFG);
    const auth = A.getAuth(app), db = F.getFirestore(app);
    if (CFG.emulator || /[?&]emu\b/.test(location.search)) {
      A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      F.connectFirestoreEmulator(db, '127.0.0.1', 8085);
    }
    fb = { auth, db, A, F };
    await new Promise(res => { const off = A.onAuthStateChanged(auth, () => { off(); res(); }); });
    O.ok = true;
    if (auth.currentUser) await signedIn(auth.currentUser, 'restore');
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('온라인 서버에 연결하지 못했어요.')), ms))]);
  // boot()가 저장을 읽은 뒤에 부른다
  O.start = () => O.ready || (O.ready = O.enabled
    ? withTimeout(init(), 12000).catch(e => { O.err = korean(e); console.warn('온라인 계정 사용 불가:', e); })
    : Promise.resolve());

  // ---------- 기록 저장: 이 기기(localStorage) + 서버 ----------
  const GUEST = 'cardLounge.guest';
  const baseSave = CL.save;
  CL.save = function () {
    baseSave();
    if (O.user && CL.state && CL.state.player) { clearTimeout(pushT); pushT = setTimeout(push, 1500); }
  };
  async function push() {
    if (!O.user || !CL.state || !CL.state.player) return;
    const { F, db } = fb, p = CL.state.player, uid = O.user.uid;
    try {
      await F.setDoc(F.doc(db, 'users', uid), { id: O.id, nick: p.nick, coins: Math.round(p.coins), state: JSON.stringify(CL.state), updatedAt: Date.now(), created });
      await F.setDoc(F.doc(db, 'ranks', uid), { nick: p.nick, coins: Math.round(p.coins), avatar: JSON.stringify(p.avatar || {}), updatedAt: Date.now() });
    } catch (e) { console.warn('서버 저장 실패(다음에 다시 시도):', e && e.code); }
  }
  O.flush = () => { clearTimeout(pushT); return push(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && O.user) O.flush(); });

  // 로그인 직후: 서버 기록을 불러오거나(있으면), 지금 기록을 올린다(새 계정)
  async function signedIn(u, how) {
    const { F, db } = fb;
    O.user = u; O.id = idOf(u.email); O.admin = O.id === ADMIN_ID;
    const snap = await F.getDoc(F.doc(db, 'users', u.uid));
    const d = snap.exists() ? snap.data() : null;
    created = (d && d.created) || Date.now();
    if (d && d.state) {
      let s = null; try { s = JSON.parse(d.state); } catch (e) { s = null; }
      if (s && s.v === 1 && s.player) {
        if (how !== 'restore' && CL.state && CL.state.player) localStorage.setItem(GUEST, JSON.stringify(CL.state)); // 손님 기록은 따로 보관
        localStorage.setItem('cardLounge.v1', JSON.stringify(s)); CL.load(); // load()가 빠진 설정값을 채운다
      }
    } else if (CL.state && CL.state.player) {
      await push();
    }
    listen();
  }
  function stopListening() { unsub.forEach(f => f()); unsub = []; }
  function listen() {
    stopListening();
    const { F, db } = fb, uid = O.user.uid;
    // 슬롯 이벤트
    unsub.push(F.onSnapshot(F.doc(db, 'config', 'event'), s => { O.event = s.exists() ? s.data() : null; if (O.onChange) O.onChange('event'); }, () => {}));
    // 선물함: 나에게 온 것 + 모두에게 보낸 것(가입 이후 것만)
    const q = F.query(F.collection(db, 'grants'), F.where('to', 'in', [uid, 'all']));
    unsub.push(F.onSnapshot(q, s => { s.docs.forEach(d => claim(d.id, d.data())); }, e => console.warn('선물함을 읽지 못했어요:', e && e.code)));
  }
  const claiming = new Set();
  async function claim(gid, g) {
    const p = CL.state && CL.state.player; if (!p) return;
    p.claimed = p.claimed || [];
    if (p.claimed.includes(gid) || claiming.has(gid)) return;
    if (g.to === 'all' && (g.at || 0) < created) { p.claimed.push(gid); return; }
    claiming.add(gid);
    const { F, db } = fb;
    try {
      // 받은 표시를 서버에 먼저 남긴다: 이미 있으면(다른 기기에서 받음) 규칙이 막아서 두 번 받지 않는다
      await F.setDoc(F.doc(db, 'users', O.user.uid, 'claims', gid), { at: Date.now() });
      const coins = Math.max(0, Math.round(g.coins || 0)), spins = Math.max(0, Math.round(g.spins || 0));
      p.freeSpins = (p.freeSpins || 0) + spins;
      p.claimed.push(gid); if (p.claimed.length > 300) p.claimed.splice(0, p.claimed.length - 300);
      CL.addCoins(coins);
      const what = [coins ? `${CL.util.fmt(coins)}코인` : '', spins ? `슬롯 무료 스핀 ${spins}회` : ''].filter(Boolean).join(' + ');
      const msg = `관리자 선물: ${what}${g.note ? ` (${g.note})` : ''}`;
      CL.state.news = (CL.state.news || []).concat(msg); CL.save();
      if (CL.ui && CL.ui.toast) CL.ui.toast(msg);
      if (O.onChange) O.onChange('gift');
    } catch (e) {
      if (/permission-denied/.test(e && e.code)) { p.claimed.push(gid); CL.save(); } // 이미 받은 선물
      else console.warn('선물 받기 실패:', e && e.code);
    } finally { claiming.delete(gid); }
  }

  // ---------- 회원가입 · 로그인 · 로그아웃 ----------
  // 회원가입: 지금 이 기기의 기록(없으면 newPlayer로 만든 기록)을 그대로 새 계정에 올린다
  O.signUp = async function (id, pw) {
    id = String(id || '').trim().toLowerCase();
    if (!O.validId(id)) throw new Error('아이디는 영문 소문자·숫자·밑줄로 3~16자예요.');
    if (String(pw || '').length < 6) throw new Error('비밀번호는 6자 이상이어야 해요.');
    try {
      const { A, auth } = fb;
      const cred = await A.createUserWithEmailAndPassword(auth, emailOf(id), pw);
      await signedIn(cred.user, 'signup');
      return cred.user;
    } catch (e) { throw new Error(korean(e)); }
  };
  O.signIn = async function (id, pw) {
    id = String(id || '').trim().toLowerCase();
    try {
      const { A, auth } = fb;
      const cred = await A.signInWithEmailAndPassword(auth, emailOf(id), pw);
      await signedIn(cred.user, 'login');
      if (!CL.state.player) throw new Error('이 계정에는 아직 기록이 없어요.');
      return cred.user;
    } catch (e) { throw new Error(e.code ? korean(e) : e.message); }
  };
  O.signOut = async function () {
    await O.flush();
    stopListening();
    await fb.A.signOut(fb.auth);
    O.user = null; O.id = ''; O.admin = false; O.event = null;
    // 로그인 전의 손님 기록으로 돌아간다(없으면 처음 화면)
    const g = localStorage.getItem(GUEST);
    localStorage.removeItem(GUEST);
    if (g) localStorage.setItem('cardLounge.v1', g); else localStorage.removeItem('cardLounge.v1');
    CL.load();
  };

  // ---------- 관리자 ----------
  const needAdmin = () => { if (!O.admin) throw new Error('관리자만 할 수 있어요.'); };
  O.adminUsers = async function () {
    needAdmin();
    const { F, db } = fb;
    const s = await F.getDocs(F.query(F.collection(db, 'users'), F.limit(500)));
    return s.docs.map(d => { const x = d.data(); return { uid: d.id, id: x.id, nick: x.nick, coins: x.coins || 0, updatedAt: x.updatedAt || 0 }; })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  };
  // to: 회원 uid 또는 'all'
  O.grant = async function ({ to, coins, spins, note }) {
    needAdmin();
    coins = Math.round(+coins || 0); spins = Math.round(+spins || 0);
    if (coins < 0 || spins < 0 || coins > 10000000 || spins > 1000) throw new Error('수량을 확인해 주세요 (코인 0~1천만, 스핀 0~1000).');
    if (!coins && !spins) throw new Error('코인이나 무료 스핀 중 하나는 넣어 주세요.');
    const { F, db } = fb;
    try { await F.addDoc(F.collection(db, 'grants'), { to, coins, spins, note: String(note || '').slice(0, 60), by: O.user.uid, at: Date.now() }); }
    catch (e) { throw new Error(korean(e)); }
  };
  O.recentGrants = async function () {
    needAdmin();
    const { F, db } = fb;
    const s = await F.getDocs(F.query(F.collection(db, 'grants'), F.limit(200)));
    return s.docs.map(d => Object.assign({ gid: d.id }, d.data())).sort((a, b) => b.at - a.at).slice(0, 30);
  };
  O.setEvent = async function (mult, hours, note) {
    needAdmin();
    mult = +mult; hours = +hours;
    if (![2, 3, 5].includes(mult) || !(hours > 0 && hours <= 72)) throw new Error('배수(2·3·5배)와 기간(최대 72시간)을 확인해 주세요.');
    const { F, db } = fb;
    try { await F.setDoc(F.doc(db, 'config', 'event'), { mult, until: Date.now() + hours * 3600e3, note: String(note || '').slice(0, 40), by: O.user.uid, at: Date.now() }); }
    catch (e) { throw new Error(korean(e)); }
  };
  O.endEvent = async function () {
    needAdmin();
    const { F, db } = fb;
    try { await F.setDoc(F.doc(db, 'config', 'event'), { mult: 1, until: 0, note: '', by: O.user.uid, at: Date.now() }); }
    catch (e) { throw new Error(korean(e)); }
  };
  // 실제 플레이어 순위 (코인 순 상위 50명)
  O.topPlayers = async function () {
    if (!O.user) return [];
    const { F, db } = fb;
    const s = await F.getDocs(F.query(F.collection(db, 'ranks'), F.orderBy('coins', 'desc'), F.limit(50)));
    return s.docs.map(d => Object.assign({ uid: d.id }, d.data()));
  };
})();
