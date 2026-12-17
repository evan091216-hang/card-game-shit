// 온라인 계정 E2E: 회원가입 · 로그인 · 관리자 선물(코인·무료 스핀) · 슬롯 이벤트 · 서버 규칙
// Firebase 에뮬레이터(인증 9099, Firestore 8085)를 띄운 상태에서 돌린다. 진짜 서버는 건드리지 않는다.
//   cd tools/firebase && npx firebase-tools@13 emulators:exec --only auth,firestore --project demo-cl "node ../../tests/online.js"
// 필요: npm 패키지 firebase(브라우저용 파일을 로컬에서 대신 준다) — FB_DIR 로 경로 지정 가능
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FB_DIR = process.env.FB_DIR || path.join(ROOT, 'node_modules/firebase');
const THREE_DIR = path.join(__dirname, '.three/package');
const CHROME = process.env.CHROME || undefined;
const CFG = `window.CL_FIREBASE = { apiKey: 'demo-key', authDomain: 'demo-cl.firebaseapp.com', projectId: 'demo-cl', appId: 'demo', adminId: 'admin', emulator: true };`;
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✔ ' : '  ✘ ') + msg); if (!cond) fails++; };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

(async () => {
  if (!fs.existsSync(path.join(FB_DIR, 'firebase-app.js'))) { console.log('firebase 패키지가 없어요: npm i firebase@13.5.1 (또는 FB_DIR 지정)'); process.exit(1); }
  const srv = await serve();
  const URL = `http://localhost:${srv.address().port}/index.html?2d`;
  const b = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
  const errors = [];
  async function newPlayer(tag) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push(`[${tag}] ${e.message}`));
    pg.on('console', m => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
    await pg.route('**/js/firebase-config.js', r => r.fulfill({ body: CFG, contentType: 'application/javascript' }));
    await pg.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ path: path.join(FB_DIR, r.request().url().split('/').pop()), contentType: 'application/javascript' }));
    if (fs.existsSync(THREE_DIR)) await pg.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**', r => r.fulfill({ path: path.join(THREE_DIR, r.request().url().split('three@0.180.0/')[1]), contentType: 'application/javascript' }));
    await pg.goto(URL);
    await pg.waitForSelector('#startBtn');
    return pg;
  }
  async function signup(pg, id, pw, nick) {
    await pg.fill('#acId', id); await pg.fill('#acPw', pw); await pg.fill('#nick', nick);
    await pg.click('#startBtn');
    await pg.waitForSelector('.modal-btns button:has-text("건너뛰기")', { timeout: 15000 });
    await pg.click('.modal-btns button:has-text("건너뛰기")');
    await pg.waitForSelector('.lobby');
  }
  const coins = pg => pg.$eval('.me-coins b', e => +e.textContent.replace(/,/g, ''));

  console.log('회원가입');
  const A = await newPlayer('admin');
  if (process.env.SHOTS) await A.screenshot({ path: process.env.SHOTS + '/o_title.png' });
  await signup(A, 'admin', 'admin-pass-1', '운영자');
  ok(await A.$('.admin-btn') !== null, '관리자 아이디로 가입하면 로비에 관리자 버튼');
  const B = await newPlayer('p1');
  await signup(B, 'player_one', 'pw1234', '하나');
  ok(await B.$('.admin-btn') === null, '일반 회원에게는 관리자 버튼이 없다');
  const c0 = await coins(B);
  ok(c0 === 10000, `새 회원 시드머니 ${c0}`);
  // 같은 아이디로 또 가입 → 거절
  const B2 = await newPlayer('dup');
  await B2.fill('#acId', 'player_one'); await B2.fill('#acPw', 'other12'); await B2.click('#startBtn');
  await B2.waitForFunction(() => /이미 있는 아이디/.test(document.querySelector('#acMsg').textContent), null, { timeout: 10000 });
  ok(true, '같은 아이디 재가입은 "이미 있는 아이디예요"');
  await B2.context().close();

  console.log('관리자 선물 · 이벤트');
  await B.evaluate(() => CL.online.flush());
  await A.click('.admin-btn');
  if (process.env.SHOTS) await A.waitForTimeout(1500), await A.screenshot({ path: process.env.SHOTS + '/o_admin.png', fullPage: true });
  await A.waitForFunction(() => document.querySelectorAll('#adTo option').length >= 3, null, { timeout: 10000 });
  const uid = await A.$eval('#adTo', s => [...s.options].find(o => /player_one/.test(o.textContent)).value);
  await A.selectOption('#adTo', uid);
  await A.fill('#adCoins', '10000'); await A.fill('#adSpins', '3'); await A.fill('#adNote', '테스트 선물');
  await A.click('#adSend'); await A.click('.modal-btns button:has-text("보내기")');
  await A.waitForFunction(() => /보냈어요/.test(document.body.textContent), null, { timeout: 10000 });
  await B.waitForFunction(() => CL.state.player.coins === 20000, null, { timeout: 15000 });
  ok(true, '회원이 접속 중이면 선물 코인이 바로 들어온다 (10,000 → 20,000)');
  ok(await B.evaluate(() => CL.state.player.freeSpins) === 3, '무료 스핀 3회 도착');
  ok(/선물 무료 스핀 3회/.test(await B.$eval('#slotDesc', e => e.textContent)), '로비 슬롯 카드에 선물 스핀 표시');
  await A.selectOption('#evMult', '2'); await A.selectOption('#evHours', '1');
  await A.click('#evStart');
  await B.waitForFunction(() => CL.online.slotMult() === 2, null, { timeout: 10000 });
  ok(true, '슬롯 이벤트(당첨금 2배)가 회원에게 바로 반영');
  // 모두에게 선물
  await A.selectOption('#adTo', 'all'); await A.fill('#adCoins', '500'); await A.fill('#adSpins', '0');
  await A.click('#adSend'); await A.click('.modal-btns button:has-text("보내기")');
  await B.waitForFunction(() => CL.state.player.coins === 20500, null, { timeout: 15000 });
  ok(true, '모든 회원 선물 500코인 도착');

  console.log('슬롯 무료 스핀');
  await B.click('.game-card[data-g=slot]');
  await B.waitForSelector('#free');
  ok(/당첨금 2배/.test(await B.$eval('#evBox', e => e.textContent)), '슬롯 화면에 이벤트 배너');
  const before = await coins_(B);
  await B.click('#free'); await B.waitForFunction(() => !document.querySelector('#free').disabled, null, { timeout: 15000 });
  const after = await coins_(B);
  ok(await B.evaluate(() => CL.state.player.freeSpins) === 2, '무료 스핀 1회 쓰면 2회 남음');
  ok(after >= before, `무료 스핀은 코인이 나가지 않는다 (${before} → ${after})`);
  async function coins_(pg) { return pg.evaluate(() => CL.state.player.coins); }

  console.log('서버 규칙 (회원이 직접 못 하는 것)');
  const denied = await B.evaluate(async () => {
    const F = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js');
    const db = F.getFirestore();
    const r = {};
    const tryIt = async (k, fn) => { try { await fn(); r[k] = 'allowed'; } catch (e) { r[k] = e.code; } };
    await tryIt('grant', () => F.addDoc(F.collection(db, 'grants'), { to: 'all', coins: 999999, spins: 0, note: '', by: 'x', at: Date.now() }));
    await tryIt('event', () => F.setDoc(F.doc(db, 'config', 'event'), { mult: 5, until: Date.now() + 1e9 }));
    const s = await F.getDocs(F.query(F.collection(db, 'grants'), F.where('to', 'in', [CL.online.user.uid, 'all'])));
    await tryIt('reclaim', () => F.setDoc(F.doc(db, 'users', CL.online.user.uid, 'claims', s.docs[0].id), { at: 1 }));
    await tryIt('otherUser', () => F.getDocs(F.collection(db, 'users')));
    return r;
  });
  ok(/permission/.test(denied.grant), `회원은 선물을 만들 수 없다 (${denied.grant})`);
  ok(/permission/.test(denied.event), `회원은 이벤트를 바꿀 수 없다 (${denied.event})`);
  ok(/permission/.test(denied.reclaim), `받은 선물을 다시 받을 수 없다 (${denied.reclaim})`);
  ok(/permission/.test(denied.otherUser), `회원은 다른 회원 기록을 읽을 수 없다 (${denied.otherUser})`);

  console.log('다른 기기에서 로그인');
  await B.evaluate(() => CL.online.flush());
  const want = await B.evaluate(() => CL.state.player.coins);
  const C = await newPlayer('p1-other-device');
  await C.click('#acMode button[data-m=login]');
  await C.fill('#acId', 'player_one'); await C.fill('#acPw', 'pw1234'); await C.click('#startBtn');
  await C.waitForSelector('.lobby', { timeout: 15000 });
  ok(await C.evaluate(() => CL.state.player.coins) === want, `새 기기에서 같은 코인 ${want}`);
  ok(await C.evaluate(() => CL.state.player.freeSpins) === 2, '새 기기에서 남은 무료 스핀 2회');
  await C.waitForTimeout(2500);
  ok(await C.evaluate(() => CL.state.player.coins) === want, '이미 받은 선물을 새 기기에서 또 받지 않는다');
  // 새로고침해도 로그인 유지
  await C.reload(); await C.waitForSelector('.lobby', { timeout: 15000 });
  ok(await C.evaluate(() => CL.online.id) === 'player_one', '새로고침해도 로그인 유지');
  // 로그아웃 → 처음 화면
  await C.click('.lobby-nav button[data-nav=settings]'); await C.click('#acOut');
  await C.waitForSelector('#startBtn', { timeout: 10000 });
  ok(true, '로그아웃하면 처음 화면(이 기기에 손님 기록이 없을 때)');
  const wrong = await newPlayer('wrong');
  await wrong.click('#acMode button[data-m=login]');
  await wrong.fill('#acId', 'player_one'); await wrong.fill('#acPw', 'nope99'); await wrong.click('#startBtn');
  await wrong.waitForFunction(() => /맞지 않아요/.test(document.querySelector('#acMsg').textContent), null, { timeout: 10000 });
  ok(true, '틀린 비밀번호는 "아이디 또는 비밀번호가 맞지 않아요"');

  console.log('손님 기록 그대로 가입 · 실제 플레이어 순위');
  const G = await newPlayer('guest');
  await G.click('#acMode button[data-m=guest]'); await G.fill('#nick', '손님'); await G.click('#startBtn');
  await G.click('.modal-btns button:has-text("건너뛰기")'); await G.waitForSelector('.lobby');
  await G.evaluate(() => { CL.state.player.coins = 12345; CL.save(); });
  await G.click('.lobby-nav button[data-nav=settings]');
  await G.fill('#acId', 'guest_up'); await G.fill('#acPw', 'guest123'); await G.click('#acUp');
  await G.waitForSelector('#acOut', { timeout: 10000 });
  await G.evaluate(() => CL.online.flush());
  ok(await G.evaluate(() => CL.state.player.coins) === 12345, '손님으로 하던 기록(12,345코인)을 그대로 가입');
  await G.click('#back'); await G.click('.lobby-nav button[data-nav=ranking]');
  await G.waitForFunction(() => document.querySelectorAll('#realRank .rk').length >= 3, null, { timeout: 10000 });
  ok(/손님/.test(await G.$eval('#realRank', e => e.textContent)), '랭킹에 실제 플레이어 순위가 나온다');
  await G.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/o_rank.png' : '/dev/null' }).catch(() => {});

  const real = errors.filter(e => !/favicon|Failed to load resource/.test(e));
  ok(real.length === 0, 'JS 오류 0' + (real.length ? '\n    ' + real.join('\n    ') : ''));
  await b.close(); srv.close();
  console.log(fails ? `실패 ${fails}개` : '온라인 검사 모두 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
