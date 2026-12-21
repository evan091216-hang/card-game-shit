// 화면: 타이틀(아바타), 튜토리얼, 로비, 게임 설정, 랭킹, 능력치, 설명서, 설정, 결과
(function () {
  'use strict';
  const CL = window.CL, U = CL.util, F = window.CardLoungeFaces;
  const $ = s => document.querySelector(s);
  const app = () => document.getElementById('app');

  CL.games = CL.games || {};
  const GAME_LIST = [
    { key: 'onecard', name: '원카드', desc: '공격 카드를 숨기고 버티는 심리전', entry: true },
    { key: 'blackjack', name: '블랙잭', desc: '딜러의 표정을 읽는 1대1', entry: false },
    { key: 'holdem', name: '텍사스 홀덤', desc: '블러핑과 베팅의 정석', entry: false },
    { key: 'hula', name: '훌라', desc: '땡큐 한 장으로 뒤집는 판', entry: true },
  ];

  CL.playerChar = function () {
    const a = CL.state.player.avatar;
    return F.makeCharacter(Object.assign({ no: 'ME' }, a));
  };

  // ---------- 공용 ----------
  function toast(msg, ms) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }
  // 모달: buttons = [{label, value, primary}] → Promise<value>
  function modal(html, buttons, opts) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<div class="modal${opts && opts.wide ? ' wide' : ''}" role="dialog" aria-modal="true"><div class="modal-body">${html}</div>` +
        `<div class="modal-btns">${(buttons || [{ label: '확인', value: true, primary: true }]).map((b, i) => `<button class="btn${b.primary ? ' primary' : ''}" data-i="${i}">${b.label}</button>`).join('')}</div></div>`;
      document.body.appendChild(back);
      back.querySelector('.modal-btns').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        CL.sound.click();
        const v = buttons ? buttons[+b.dataset.i].value : true;
        back.remove(); resolve(v);
      });
      if (opts && opts.onMount) opts.onMount(back);
    });
  }
  function faceHTML(ch, expr) {
    const flat = (CL.sheets && CL.sheets.staticHTML(ch, expr || 'poker')) || F.renderFace(ch, expr || 'poker');
    // 3D가 켜져 있으면 실사 얼굴 사진으로 (찍히기 전까지는 그림 얼굴을 두고, 다 찍히면 바꿔 끼운다)
    const P = CL.stage && CL.stage.active && CL.stage.portrait && CL.stage.portrait(ch, expr || 'poker');
    if (!P) return flat;
    if (P.url) return `<img class="pface" src="${P.url}" alt="">`;
    return `<span class="pwrap" data-pk="${P.key.replace(/"/g, '')}">${P.pre ? `<img class="pface" src="${P.pre}" alt="">` : flat}</span>`;
  }
  function stamBar(now, max) {
    const r = now / max;
    return `<div class="stam big"><i style="width:${Math.round(r * 100)}%;background:${r > 0.5 ? '#5fd38d' : r > 0.25 ? '#f0c24a' : '#e5533d'}"></i></div>`;
  }

  // ---------- 타이틀: 이름과 아바타 ----------
  function title() {
    const av = { race: '황인', glasses: '미착용', gender: '남성', hair: '검정', style: 0, face: 0, outfitType: 2, colorIdx: 5, accentIdx: 1 };
    const opt = (id, label, arr, val) => `<label class="field"><span>${label}</span><select id="${id}">${arr.map((v, i) => `<option value="${typeof v === 'string' ? v : i}"${(typeof v === 'string' ? v : i) == val ? ' selected' : ''}>${typeof v === 'string' ? v : v[0]}</option>`).join('')}</select></label>`;
    if (stage()) stage().lobby();
    const O = CL.online, online = !!(O && O.ok);
    let mode = online ? 'signup' : 'guest';
    app().innerHTML = `<section class="title-screen"><div class="title-left">
      <h1>카드 라운지</h1>
      <p class="sub">원카드 · 블랙잭 · 홀덤 · 훌라. 상대의 표정을 읽는 카드 심리전.</p>
      ${online ? `<div class="acct">
        <div class="seg" id="acMode"><button data-m="signup" aria-pressed="true">회원가입</button><button data-m="login" aria-pressed="false">로그인</button><button data-m="guest" aria-pressed="false">계정 없이</button></div>
        <div id="acFields">
          <label class="field"><span>아이디</span><input id="acId" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="영문 소문자·숫자 3~16자"></label>
          <label class="field"><span>비밀번호</span><input id="acPw" type="password" autocomplete="new-password" placeholder="6자 이상"></label>
        </div>
        <p class="fine" id="acMsg">계정을 만들면 기록이 서버에 저장돼서 다른 기기에서도 이어 할 수 있어요.</p>
      </div>` : (O && O.enabled && O.err ? `<p class="fine">온라인 계정을 쓸 수 없어요(${U.esc(O.err)}). 이 기기에만 저장돼요.</p>` : '')}
      <button class="btn primary big" id="startBtn">${online ? '회원가입하고 시작' : `시작하기 (시드머니 ${U.fmt(CL.SEED_MONEY)}코인)`}</button>
      <p class="fine">게임 안의 코인은 가상 화폐예요. 현금으로 충전하거나 바꿀 수 없어요.</p>
      </div>
      <div class="avatar-pick">
        <div class="avatar-preview" id="avPrev"></div>
        <div class="avatar-fields">
          <label class="field"><span>닉네임</span><input id="nick" maxlength="10" placeholder="최대 10자" value=""></label>
          ${opt('avGender', '성별', F.GENDERS, av.gender)}
          ${opt('avRace', '인종', F.RACES, av.race)}
          ${opt('avGlasses', '안경', F.GLASSES, av.glasses)}
          ${opt('avHair', '머리색', F.HAIRS, av.hair)}
          <label class="field"><span>머리 모양</span><select id="avStyle"></select></label>
          ${opt('avOutfit', '착장', F.OUTFIT_TYPES, av.outfitType)}
          ${opt('avColor', '착장 색', F.OUTFIT_COLORS, av.colorIdx)}
        </div>
      </div>
    </section>`;
    const styleSel = $('#avStyle');
    const refreshStyles = () => {
      const male = $('#avGender').value === '남성', bald = $('#avHair').value === '대머리';
      const list = bald ? ['대머리'] : (male ? F.MALE_STYLES : F.FEMALE_STYLES);
      styleSel.innerHTML = list.map((s, i) => `<option value="${i}">${s}</option>`).join('');
      styleSel.disabled = bald;
    };
    const read = () => ({ race: $('#avRace').value, glasses: $('#avGlasses').value, gender: $('#avGender').value, hair: $('#avHair').value, style: +styleSel.value || 0, face: 0, outfitType: +$('#avOutfit').value, colorIdx: +$('#avColor').value, accentIdx: 1, earring: $('#avGender').value === '여성' });
    // 3D가 켜져 있으면 게임 속 실사 얼굴로 미리 보여 준다(찍히기 전에는 그림 얼굴)
    const draw = () => { const ch = F.makeCharacter(Object.assign({ no: 'ME' }, read())); $('#avPrev').innerHTML = faceHTML(ch, 'confident'); };
    ['#avGender', '#avHair'].forEach(s => $(s).addEventListener('change', () => { refreshStyles(); draw(); }));
    ['#avRace', '#avGlasses', '#avOutfit', '#avColor', '#avStyle'].forEach(s => $(s).addEventListener('change', draw));
    refreshStyles(); draw();
    const setMode = m => {
      mode = m;
      app().querySelectorAll('#acMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
      $('#acFields').hidden = m === 'guest';
      app().querySelector('.avatar-pick').hidden = m === 'login';
      $('#acPw').autocomplete = m === 'login' ? 'current-password' : 'new-password';
      $('#acMsg').textContent = m === 'signup' ? '계정을 만들면 기록이 서버에 저장돼서 다른 기기에서도 이어 할 수 있어요.'
        : m === 'login' ? '가입한 아이디로 들어가면 서버에 저장된 기록을 불러와요.' : '계정 없이 하면 기록이 이 기기에만 저장돼요. 나중에 설정에서 가입할 수 있어요.';
      $('#startBtn').textContent = m === 'signup' ? '회원가입하고 시작' : m === 'login' ? '로그인' : `시작하기 (시드머니 ${U.fmt(CL.SEED_MONEY)}코인)`;
    };
    if (online) $('#acMode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
    $('#startBtn').onclick = async () => {
      CL.sound.unlock();
      const btn = $('#startBtn');
      if (mode === 'login') {
        btn.disabled = true;
        try { await O.signIn($('#acId').value, $('#acPw').value); toast(`${O.id}님, 다시 오신 걸 환영해요`); lobby(); }
        catch (e) { $('#acMsg').textContent = e.message; btn.disabled = false; }
        return;
      }
      const nick = ($('#nick').value || '').trim() || (mode === 'signup' && $('#acId').value.trim()) || '플레이어';
      CL.state.player = CL.newPlayer(nick, read());
      if (mode === 'signup') {
        btn.disabled = true;
        try { await O.signUp($('#acId').value, $('#acPw').value); }
        catch (e) { CL.state.player = null; $('#acMsg').textContent = e.message; btn.disabled = false; return; }
      }
      CL.save();
      await tutorial();
      lobby();
    };
  }

  // ---------- 튜토리얼 ----------
  async function tutorial() {
    const pages = [
      ['카드 라운지에 오신 걸 환영해요', `시드머니 ${U.fmt(CL.SEED_MONEY)}코인으로 시작해요. 원카드와 훌라는 입장료를 내고, 블랙잭과 홀덤은 코인으로 칩을 사서 앉아요. 코인이 랭킹 점수예요.`],
      ['상대의 얼굴을 보세요', '상대는 대부분 포커페이스지만, 0.2~0.5초 동안 입꼬리나 눈썹이 살짝 움직일 때가 있어요. 얼굴을 누르면 크게 지켜볼 수 있어요. 높은 등급 AI는 일부러 거짓 표정을 짓기도 해요.'],
      ['내 표정도 보여요', '아래 이모지를 누르면 내 얼굴 표정을 바꿔 상대를 흔들 수 있어요. 다만 포커페이스 능력치가 낮으면 이모지 대신 진짜 속마음이 드러나요.'],
      ['체력과 능력치', '판이 길어질수록 체력이 줄고, 체력이 낮으면 포커페이스·관찰력·판단력이 떨어져요. 승부사 기질이 높으면 후반에도 덜 지쳐요. 능력치는 판을 할수록 아주 조금씩 올라요.'],
      ['코인이 바닥나면', '코인이 100보다 적으면 하루 한 번 무료 슬롯머신으로 구제를 받을 수 있어요.'],
    ];
    for (let i = 0; i < pages.length; i++) {
      const v = await modal(`<h2>${pages[i][0]}</h2><p>${pages[i][1]}</p><p class="fine">${i + 1} / ${pages.length}</p>`,
        i < pages.length - 1 ? [{ label: '건너뛰기', value: 'skip' }, { label: '다음', value: 'next', primary: true }] : [{ label: '시작', value: 'next', primary: true }]);
      if (v === 'skip') break;
    }
  }

  // ---------- 로비 ----------
  const stage = () => (CL.stage && CL.stage.active ? CL.stage : null);
  function lobby() {
    CL.Psych.reset();
    if (stage()) stage().lobby();
    const p = CL.state.player, st = CL.playerStamina();
    const rank = CL.myRank();
    app().innerHTML = `<section class="lobby">
      <header class="lobby-top">
        <div class="me-face">${faceHTML(CL.playerChar(), 'confident')}</div>
        <div class="me-info">
          <div class="me-nick">${U.esc(p.nick)}</div>
          <div class="me-coins"><b>${U.fmt(p.coins)}</b> 코인</div>
          <div class="me-rank">랭킹 ${rank}위 / 121명</div>
          ${stamBar(st.now, st.max)}
        </div>
      </header>
      <div id="lobbyNotice"></div>
      <div class="game-list">
        ${GAME_LIST.map(g => `<button class="game-card${g.soon ? ' soon' : ''}" data-g="${g.key}">
          <span class="g-name">${g.name}</span><span class="g-desc">${g.desc}</span>${g.soon ? '<span class="g-soon">다음 단계에서 열려요</span>' : ''}</button>`).join('')}
        <button class="game-card tour" data-g="tour"><span class="g-name">글로벌 투어</span><span class="g-desc">${CL.state.tourney ? '<b class="gift">진행 중인 대회 이어 하기</b>' : 'WSOP · EPT · WPT · Triton 대회'}</span></button>
        <button class="game-card slot" data-g="slot"><span class="g-name">슬롯머신</span><span class="g-desc" id="slotDesc">${slotDesc()}</span></button>
      </div>
      <nav class="lobby-nav">
        <button class="btn" data-nav="ranking">랭킹</button>
        <button class="btn" data-nav="stats">능력치</button>
        <button class="btn" data-nav="manual">설명서</button>
        <button class="btn" data-nav="settings">설정</button>
        ${CL.online && CL.online.admin ? '<button class="btn admin-btn" data-nav="admin">관리자</button>' : ''}
      </nav>
    </section>`;
    const notice = $('#lobbyNotice');
    const msgs = (CL.state.news || []).slice();
    CL.state.news = []; CL.save();
    if (CL.canDaily()) {
      notice.innerHTML = `<button class="btn primary wide" id="dailyBtn">오늘의 출석 보너스 ${U.fmt(CL.DAILY_BONUS)}코인 받기</button>`;
      $('#dailyBtn').onclick = () => { CL.claimDaily(); CL.sound.chip(); toast(`${U.fmt(CL.DAILY_BONUS)}코인을 받았어요`); lobby(); };
    }
    if (msgs.length) notice.insertAdjacentHTML('beforeend', `<div class="news">${msgs.map(m => `<p>${U.esc(m)}</p>`).join('')}</div>`);
    app().querySelector('.game-list').addEventListener('click', e => {
      const b = e.target.closest('.game-card'); if (!b) return;
      CL.sound.unlock(); CL.sound.click();
      const g = b.dataset.g;
      if (g === 'slot') return CL.games.slot.open();
      if (g === 'tour') return CL.tourney.open();
      const info = GAME_LIST.find(x => x.key === g);
      if (info.soon) return toast('훌라는 다음 단계에서 열려요');
      setup(info);
    });
    app().querySelector('.lobby-nav').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      CL.sound.unlock(); CL.sound.click();
      ({ ranking, stats, manual: () => manual(), settings, admin })[b.dataset.nav]();
    });
    // 관리자 선물·슬롯 이벤트가 들어오면 로비 숫자만 고친다
    if (CL.online) CL.online.onChange = () => {
      const l = document.querySelector('.lobby'); if (!l) return;
      const c = l.querySelector('.me-coins b'); if (c) c.textContent = U.fmt(CL.coins());
      const d = l.querySelector('#slotDesc'); if (d) d.innerHTML = slotDesc();
    };
  }
  function slotDesc() {
    const p = CL.state.player, O = CL.online, bits = [];
    if (p.freeSpins > 0) bits.push(`<b class="gift">선물 무료 스핀 ${p.freeSpins}회</b>`);
    if (O && O.slotMult && O.slotMult() > 1) bits.push(`<b class="gift">이벤트: 당첨금 ${O.slotMult()}배</b>`);
    bits.push(CL.needRelief() ? (CL.canRelief() ? '오늘의 무료 구제 스핀 5번' : '오늘 구제는 이미 받았어요') : '1회 500~2,000코인');
    return bits.join(' · ');
  }

  // ---------- 관리자 ----------
  async function admin() {
    const O = CL.online;
    if (!O || !O.admin) return lobby();
    app().innerHTML = `<section class="page admin">
      <header class="bar"><button class="btn" id="back">로비</button><h2>관리자</h2><span class="fine">${U.esc(O.id)}</span></header>
      <h3>선물 보내기 (코인 · 슬롯 무료 스핀)</h3>
      <label class="field"><span>받는 사람</span><select id="adTo"><option value="all">모든 회원</option></select></label>
      <label class="field"><span>코인</span><input id="adCoins" type="number" inputmode="numeric" min="0" step="1000" value="10000"></label>
      <label class="field"><span>무료 스핀</span><input id="adSpins" type="number" inputmode="numeric" min="0" step="1" value="0"></label>
      <label class="field"><span>메모</span><input id="adNote" maxlength="60" placeholder="예: 오픈 기념 선물"></label>
      <button class="btn primary wide" id="adSend">보내기</button>
      <p class="fine">무료 스핀 1회는 ${U.fmt(O.FREE_SPIN_BET)}코인을 건 것으로 계산돼요. 받는 사람이 접속하면 바로 들어가요. '모든 회원'은 지금 가입해 있는 회원에게만 가요.</p>
      <h3>슬롯 이벤트 (당첨금 배수)</h3>
      <p id="evNow" class="fine"></p>
      <div class="row2">
        <label class="field"><span>배수</span><select id="evMult"><option>2</option><option>3</option><option>5</option></select></label>
        <label class="field"><span>기간</span><select id="evHours"><option value="1">1시간</option><option value="3">3시간</option><option value="6">6시간</option><option value="12">12시간</option><option value="24" selected>24시간</option><option value="72">3일</option></select></label>
      </div>
      <label class="field"><span>메모</span><input id="evNote" maxlength="40" placeholder="예: 주말 이벤트"></label>
      <div class="row2"><button class="btn primary" id="evStart">이벤트 시작</button><button class="btn" id="evEnd">지금 끝내기</button></div>
      <h3>회원 <small id="uCount"></small></h3>
      <ol class="user-list" id="uList"><li class="fine">불러오는 중…</li></ol>
      <h3>최근 선물</h3>
      <ol class="user-list" id="gList"><li class="fine">불러오는 중…</li></ol>
    </section>`;
    $('#back').onclick = lobby;
    const evShow = () => {
      const m = O.slotMult();
      $('#evNow').textContent = m > 1 ? `진행 중: 당첨금 ${m}배 · ${new Date(O.event.until).toLocaleString('ko-KR')}까지${O.event.note ? ` · ${O.event.note}` : ''}` : '진행 중인 이벤트가 없어요.';
    };
    evShow();
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message); } btn.disabled = false; };
    let users = [];
    const loadLists = async () => {
      try {
        users = await O.adminUsers();
        $('#uCount').textContent = `${users.length}명`;
        $('#adTo').innerHTML = '<option value="all">모든 회원</option>' + users.map(u => `<option value="${u.uid}">${U.esc(u.nick)} (${U.esc(u.id)}) · ${U.fmt(u.coins)}</option>`).join('');
        $('#uList').innerHTML = users.map(u => `<li><button class="ulink" data-uid="${u.uid}"><b>${U.esc(u.nick)}</b> <small>${U.esc(u.id)}</small></button><span>${U.fmt(u.coins)}</span><small>${u.updatedAt ? new Date(u.updatedAt).toLocaleDateString('ko-KR') : ''}</small></li>`).join('') || '<li class="fine">아직 회원이 없어요</li>';
        const gs = await O.recentGrants();
        const name = to => to === 'all' ? '모든 회원' : ((users.find(u => u.uid === to) || {}).nick || '회원');
        $('#gList').innerHTML = gs.map(g => `<li><span>${U.esc(name(g.to))}</span><span>${g.coins ? U.fmt(g.coins) + '코인' : ''}${g.coins && g.spins ? ' + ' : ''}${g.spins ? '스핀 ' + g.spins + '회' : ''}</span><small>${new Date(g.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}${g.note ? ' · ' + U.esc(g.note) : ''}</small></li>`).join('') || '<li class="fine">보낸 선물이 없어요</li>';
      } catch (e) { $('#uList').innerHTML = `<li class="fine">${U.esc(e.message)}</li>`; }
    };
    $('#uList').addEventListener('click', e => { const b = e.target.closest('.ulink'); if (b) { $('#adTo').value = b.dataset.uid; $('#adTo').scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    $('#adSend').onclick = () => busy($('#adSend'), async () => {
      const to = $('#adTo').value, who = to === 'all' ? '모든 회원' : $('#adTo').selectedOptions[0].textContent;
      const coins = +$('#adCoins').value || 0, spins = +$('#adSpins').value || 0;
      const ok = await modal(`<h2>선물을 보낼까요?</h2><p>${U.esc(who)}에게 ${coins ? U.fmt(coins) + '코인' : ''}${coins && spins ? ' + ' : ''}${spins ? '무료 스핀 ' + spins + '회' : ''}</p>`, [{ label: '취소', value: false }, { label: '보내기', value: true, primary: true }]);
      if (!ok) return;
      await O.grant({ to, coins, spins, note: $('#adNote').value });
      toast('보냈어요'); loadLists();
    });
    $('#evStart').onclick = () => busy($('#evStart'), async () => { await O.setEvent($('#evMult').value, $('#evHours').value, $('#evNote').value); toast('이벤트를 시작했어요'); setTimeout(evShow, 600); });
    $('#evEnd').onclick = () => busy($('#evEnd'), async () => { await O.endEvent(); toast('이벤트를 끝냈어요'); setTimeout(evShow, 600); });
    loadLists();
  }

  // ---------- 게임 설정 ----------
  const needOf = (info, r) => (info.key === 'blackjack' ? r.bj[0] * 10 : info.key === 'holdem' ? r.holdem.min : r.entry);
  function setup(info) {
    const coins = CL.coins();
    let roomIdx = 0, players = info.key === 'holdem' ? 6 : 4, jokers = true, fourSeven = false;
    const render = () => {
      if (stage()) stage().setup(info.key, CL.ROOMS[roomIdx].tier);
      app().innerHTML = `<section class="setup">
        <header class="bar"><button class="btn" id="back">로비</button><h2>${info.name}</h2><span class="coins">${U.fmt(coins)}</span></header>
        <div class="setup-main">
        <h3>테이블 고르기</h3>
        <p class="fine">높은 테이블일수록 강한 AI가 앉아요. 등급은 AI의 추론 수준이에요.</p>
        <div class="rooms">${CL.ROOMS.map((r, i) => {
          const hd = info.key === 'holdem';
          const price = info.key === 'blackjack' ? `베팅 ${U.fmt(r.bj[0])}~${U.fmt(r.bj[1])}` : hd ? `블라인드 ${U.fmt(r.holdem.sb)}/${U.fmt(r.holdem.bb)} · 바이인 ${U.fmt(r.holdem.min)}~${U.fmt(r.holdem.max)}` : `입장료 ${U.fmt(r.entry)}`;
          const tiers = info.key === 'blackjack' ? `딜러 ${CL.TIER_NAMES[r.tier]}` : r.mix.map(t => CL.TIER_NAMES[t]).filter((v, k, a) => a.indexOf(v) === k).join(' · ');
          const need = needOf(info, r);
          const bonus = r.bonus && info.entry ? ` · 승리 보너스 +${Math.round(r.bonus * 100)}%` : '';
          return `<button class="room${i === roomIdx ? ' on' : ''}${coins < need ? ' locked' : ''}" data-i="${i}"><b>${r.name}</b><span>${price}</span><span class="fine">${tiers}${bonus}</span></button>`;
        }).join('')}</div>
        </div><div class="setup-side">
        ${info.key === 'blackjack' ? '<h3>블랙잭</h3><p class="fine">딜러와 1대1이에요. 입장하면 칩을 사서 앉아요.</p>' : ''}
        ${info.key === 'holdem' ? `<h3>인원</h3><div class="chips" id="pl">${[2, 3, 4, 5, 6].map(n => `<button class="chip" aria-pressed="${n === players}" data-n="${n}">${n}명</button>`).join('')}</div>` : ''}
        ${info.key === 'hula' ? `<h3>인원</h3><div class="chips" id="pl">${[2, 3, 4, 5].map(n => `<button class="chip" aria-pressed="${n === players}" data-n="${n}">${n}명</button>`).join('')}</div>
        <h3>선택 규칙</h3><div class="chips" id="fs"><button class="chip" aria-pressed="${!fourSeven}" data-f="0">기본</button><button class="chip" aria-pressed="${fourSeven}" data-f="1">포세븐 (7 네 장이면 즉시 승리)</button></div>` : ''}
        ${info.key === 'onecard' ? `<h3>인원</h3><div class="chips" id="pl">${[2, 3, 4, 5].map(n => `<button class="chip" aria-pressed="${n === players}" data-n="${n}">${n}명</button>`).join('')}</div>
        <h3>모드</h3><div class="chips" id="jk"><button class="chip" aria-pressed="${jokers}" data-j="1">조커 있음</button><button class="chip" aria-pressed="${!jokers}" data-j="0">조커 없음</button></div>` : ''}
        <div class="setup-actions"><button class="btn" id="howBtn">설명서</button><button class="btn primary big" id="go">입장하기</button></div>
        </div>
      </section>`;
      $('#back').onclick = lobby;
      $('#howBtn').onclick = () => manual(info.key, () => setup(info));
      app().querySelector('.rooms').addEventListener('click', e => { const b = e.target.closest('.room'); if (!b) return; roomIdx = +b.dataset.i; render(); });
      const pl = $('#pl'); if (pl) pl.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; players = +b.dataset.n; render(); });
      const fs = $('#fs'); if (fs) fs.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; fourSeven = b.dataset.f === '1'; render(); });
      const jk = $('#jk'); if (jk) jk.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; jokers = b.dataset.j === '1'; render(); });
      $('#go').onclick = async () => {
        const room = CL.ROOMS[roomIdx];
        const need = needOf(info, room);
        if (CL.coins() < need) { toast(`코인이 부족해요 (${U.fmt(need)} 필요)`); return; }
        CL.sound.unlock();
        CL.games[info.key].start(room, { players, jokers, fourSeven });
      };
    };
    render();
  }

  // ---------- 랭킹 ----------
  function ranking() {
    const list = CL.ranking();
    const me = list.find(x => x.me);
    const row = x => {
      const ch = x.me ? CL.playerChar() : CL.byId(x.id);
      return `<li class="rk${x.me ? ' me' : ''}"><span class="rk-n">${x.rank}</span><span class="rk-face">${faceHTML(ch)}</span>` +
        `<span class="rk-name">${U.esc(x.nick)}<small>${x.me ? '나' : CL.TIER_NAMES[x.tier]}</small></span><span class="rk-c">${U.fmt(x.coins)}</span></li>`;
    };
    app().innerHTML = `<section class="page">
      <header class="bar"><button class="btn" id="back">로비</button><h2>랭킹</h2><span></span></header>
      <p class="fine">보유 코인 순위예요. AI 120명도 사용자와 같은 조건으로 코인을 써요. 나는 ${me.rank}위예요.</p>
      <ol class="rank-list">${list.slice(0, 30).map(row).join('')}${me.rank > 30 ? '<li class="rk gap">…</li>' + row(me) : ''}</ol>
      <button class="btn wide" id="more">전체 보기</button>
    </section>`;
    $('#back').onclick = lobby;
    $('#more').onclick = () => { app().querySelector('.rank-list').innerHTML = list.map(row).join(''); $('#more').remove(); };
    // 실제 플레이어 순위 (로그인했을 때)
    const O = CL.online;
    if (O && O.user) {
      app().querySelector('.page .fine').insertAdjacentHTML('afterend', '<h3>실제 플레이어</h3><ol class="rank-list" id="realRank"><li class="fine">불러오는 중…</li></ol><h3>AI 포함 전체</h3>');
      O.topPlayers().then(ps => {
        const el = $('#realRank'); if (!el) return;
        el.innerHTML = ps.map((x, i) => {
          let av = {}; try { av = JSON.parse(x.avatar || '{}'); } catch (e) { av = {}; }
          const ch = F.makeCharacter(Object.assign({ no: 'U' + i, id: 7 + i }, av));
          const me = x.uid === O.user.uid;
          return `<li class="rk${me ? ' me' : ''}"><span class="rk-n">${i + 1}</span><span class="rk-face">${faceHTML(me ? CL.playerChar() : ch)}</span><span class="rk-name">${U.esc(x.nick)}<small>${me ? '나' : '플레이어'}</small></span><span class="rk-c">${U.fmt(x.coins)}</span></li>`;
        }).join('') || '<li class="fine">아직 없어요</li>';
      }).catch(e => { const el = $('#realRank'); if (el) el.innerHTML = `<li class="fine">${U.esc(e.message)}</li>`; });
    }
  }

  // ---------- 내 능력치 ----------
  function stats() {
    const p = CL.state.player, st = CL.playerStamina();
    const desc = {
      poker: '이모지대로 표정이 바뀔 확률, 속마음이 새어 나오지 않는 정도',
      observe: '상대의 미세 표정이 보이는 정도',
      judge: '읽어 낸 단서를 해석하는 정확도',
      grit: '판 후반으로 갈수록 체력이 덜 깎이는 정도',
      stamina: '한 판 동안 쓰는 체력 게이지의 최대치',
    };
    const recs = Object.entries(p.records || {});
    app().innerHTML = `<section class="page">
      <header class="bar"><button class="btn" id="back">로비</button><h2>내 능력치</h2><span></span></header>
      <div class="stat-face">${faceHTML(CL.playerChar(), 'confident')}</div>
      <p class="fine center">체력 ${Math.round(st.now)} / ${st.max} · 로비에서 쉬면 조금씩 회복돼요</p>
      ${CL.STAT_KEYS.map(k => { const need = 60 + p.stats[k] * 4; return `<div class="stat-row"><div class="stat-h"><b>${CL.STAT_KO[k]}</b><span>${p.stats[k]}</span></div>
        <div class="stat-bar"><i style="width:${p.stats[k]}%"></i></div><div class="fine">${desc[k]} · 다음 상승까지 ${Math.max(0, Math.ceil(need - (p.xp[k] || 0)))} XP</div></div>`; }).join('')}
      <h3>전적</h3>
      ${recs.length ? `<table class="rec"><tr><th>게임</th><th>판</th><th>승</th><th>최고 연승</th></tr>${recs.map(([g, r]) => `<tr><td>${({ onecard: '원카드', blackjack: '블랙잭', holdem: '홀덤', hula: '훌라', slot: '슬롯' })[g] || g}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.bestStreak}</td></tr>`).join('')}</table>` : '<p class="fine">아직 기록이 없어요.</p>'}
    </section>`;
    $('#back').onclick = lobby;
  }

  // ---------- 설명서 ----------
  const MANUALS = {
    onecard: ['원카드', `<p>손패를 가장 먼저 다 내면 이겨요. 맨 위 카드와 <b>무늬나 숫자가 같으면</b> 낼 수 있고, 낼 카드가 없으면 1장을 먹어요.</p>
      <table class="rec"><tr><th>공격</th><th>장수</th><th>받아치기</th></tr>
      <tr><td>2</td><td>2</td><td>2, 같은 무늬 A, 조커, 같은 무늬 3(완전 무마)</td></tr>
      <tr><td>A</td><td>3</td><td>A, 조커</td></tr><tr><td>♠A</td><td>5</td><td>A, 조커</td></tr>
      <tr><td>흑백 조커</td><td>7</td><td>컬러 조커, ♠A(역공격)</td></tr><tr><td>컬러 조커</td><td>10</td><td>없음</td></tr></table>
      <p>J는 다음 사람 건너뛰기, Q는 방향 바꾸기(2명이면 한 번 더), K는 한 번 더 내기, 7은 무늬 바꾸기예요. 조커를 내면 다음 무늬를 정해요.</p>
      <p>특수·공격 카드로는 마지막 1장을 낼 수 없어요. 1장이 남으면 <b>원카드</b> 버튼을 눌러요. 늦으면 다른 사람이 잡아서 1장을 먹어요.</p>
      <p>2명은 덱 1벌, 3~4명은 2벌, 5명은 3벌을 써요. 손패 장수로 탈락하는 규칙은 없고, 더 먹을 카드가 하나도 없으면 그때 손패가 가장 적은 사람이 이겨요.</p>
      <p>상금은 입장료를 모은 풀을 순위대로 나눠요(4명: 60/25/15%). 1등이 나오면 남은 장수가 적은 순으로 순위를 정해요.</p>
      <p><b>심리전</b>: 공격을 받을 때 막을 카드가 있는지가 표정에 스쳐요. 상대를 관찰해 공격할지 말지 정하세요.</p>`],
    blackjack: ['블랙잭', `<p>딜러와 1대1로 21에 가까운 쪽이 이겨요. 21을 넘으면 버스트로 져요. A는 1 또는 11, J·Q·K는 10이에요.</p>
      <p>블랙잭(처음 두 장으로 21)은 1.5배, 일반 승리는 1배를 받아요. 비기면 베팅을 돌려받아요.</p>
      <p>더블은 베팅을 두 배로 하고 1장만 받아요. 스플릿은 같은 숫자 두 장을 두 손으로 나눠요(최대 4손). 딜러 첫 장이 A면 인슈어런스(2:1)를 살 수 있고, 첫 두 장에서 서렌더하면 절반을 돌려받아요.</p>
      <p>딜러는 17 이상이면 멈춰요(소프트 17 포함). 딜러는 매 판 뒷면 카드를 몰래 확인하는데, 그때 <b>딜러의 표정</b>에 단서가 스칠 수 있어요. 높은 테이블일수록 덱이 많아지고, 딜러가 거짓 표정을 섞어요.</p>`],
    holdem: ['텍사스 홀덤', `<p>노리밋 홀덤이에요. 각자 받은 <b>2장</b>과 가운데 깔리는 <b>5장</b> 중 가장 좋은 5장으로 겨뤄요. 베팅이 끝날 때까지 남은 사람끼리 패를 비교하고, 모두 접게 만들면 패를 보여 주지 않고 이겨요.</p>
      <p>순서: 블라인드 → 2장 받기 → 프리플랍 베팅 → 플랍(3장) → 턴(1장) → 리버(1장) → 쇼다운. 매 단계마다 <b>폴드·체크·콜·벳·레이즈·올인</b>을 할 수 있어요. 레이즈는 직전 레이즈 폭 이상이어야 해요.</p>
      <table class="rec"><tr><th>족보 (높은 순)</th><th>예</th></tr>
      <tr><td>스트레이트 플러시</td><td>♠5 6 7 8 9</td></tr><tr><td>포카드</td><td>K K K K</td></tr><tr><td>풀하우스</td><td>7 7 7 + 2 2</td></tr>
      <tr><td>플러시</td><td>같은 무늬 5장</td></tr><tr><td>스트레이트</td><td>연속 5장 (A-2-3-4-5도 됨)</td></tr><tr><td>트리플</td><td>Q Q Q</td></tr>
      <tr><td>투페어</td><td>J J + 4 4</td></tr><tr><td>원페어</td><td>9 9</td></tr><tr><td>하이카드</td><td>아무것도 없음</td></tr></table>
      <p>올인한 사람이 있으면 <b>사이드팟</b>으로 나눠요. 올인한 사람은 자기가 건 만큼까지만 이길 수 있어요. 동점이면 나누고, 남는 칩은 버튼 왼쪽 사람부터 받아요.</p>
      <p><b>심리전</b>: 패를 처음 볼 때, 새 카드가 깔릴 때, 크게 베팅할 때 얼굴에 단서가 스쳐요. AI가 고민하는 시간도 단서예요. 높은 등급일수록 일부러 거짓 표정을 섞고, 마스터는 내 베팅 성향(참여율·레이즈율)을 기억해 대응해요. 쇼다운에서 지면 패를 버려 정보를 숨길 수도 있어요.</p>
      <p>칩을 다 잃으면 다시 사거나 일어나요. 일어나면 남은 칩이 코인으로 돌아와요.</p>`],
    hula: ['훌라', `<p>52장으로 2~5명이 7장씩 받고 시작해요. <b>손패를 먼저 다 털면</b> 이겨요. 스톱은 없어요.</p>
      <p>차례마다 <b>더미에서 1장 뽑기 → 등록·붙이기(선택) → 1장 버리기</b> 순서예요. 마지막 1장은 버리면서 끝낼 수 있어요.</p>
      <table class="rec"><tr><th>등록할 수 있는 조합</th><th>예</th></tr>
      <tr><td>같은 숫자 3~4장</td><td>8 8 8</td></tr><tr><td>같은 무늬 연속 3장 이상</td><td>♥4 ♥5 ♥6 (A-2-3, Q-K-A 됨, K-A-2 안 됨)</td></tr>
      <tr><td>7 한 장</td><td>♣7</td></tr></table>
      <p><b>붙이기</b>: 한 번이라도 등록한 뒤부터 바닥의 모든 조합(남의 것도)에 카드를 붙일 수 있어요. 7 한 장에는 다른 7이나 같은 무늬 6·8을 붙일 수 있어요.</p>
      <p><b>땡큐</b>: 남이 방금 버린 카드로 바로 조합을 등록할 수 있으면, 내 차례가 아니어도 <b>땡큐!</b>를 눌러 가져와요. 그 카드로 등록하고 1장을 버리면 차례가 나에게서 이어져요. 버린 7은 누구나 땡큐할 수 있으니 조심하세요.</p>
      <p><b>훌라</b>: 한 번도 등록하지 않은 상태에서 한 차례에 손패를 전부 등록하고 끝내면 훌라예요. 풀만큼 보너스를 더 받아요. <b>포세븐</b>(선택 규칙)을 켜면 7을 네 장 모으는 순간 이겨요.</p>
      <p>손패 점수: A=1, 2~6·8~10=숫자, J=11, Q=12, K=13, <b>7=14</b>. 한 번도 등록하지 못했으면 2배예요. 더미가 바닥나면 점수가 가장 낮은 사람이 1등이고, 같으면 가장 높은 카드(A>K>…>2, ♠>◆>♥>♣)가 높은 사람이 앞서요.</p>
      <p>정산: 손패를 털어 이기면 입장료 풀 전부를 가져가요(방 승리 보너스 별도). 더미가 바닥나면 '가장 높은 점수 − 내 점수'에 비례해 나눠요.</p>
      <p><b>심리전</b>: 누가 버린 카드가 필요한 사람은 얼굴에 티가 나요. 그 표정을 보고 땡큐를 줄 카드를 피하세요. 높은 등급 AI는 일부러 관심 없는 척도 해요. 내 표정 연기도 AI가 기억해서, 자주 속이면 반대로 읽어요.</p>`],
    slot: ['슬롯머신', `<p>릴 3개의 그림을 맞추면 배당을 받아요. 7 세 개는 200배예요.</p><p>코인이 100보다 적으면 하루 한 번 무료 스핀 5번을 받아요(평균 약 3,000코인, 최소 1,000코인 보장). 평소에는 1회 500~2,000코인을 걸 수 있고, 평균 환수율은 92%예요.</p>`],
  };
  function manual(key, back) {
    const keys = Object.keys(MANUALS);
    let cur = key || 'onecard';
    const render = () => {
      app().innerHTML = `<section class="page">
        <header class="bar"><button class="btn" id="back">${back ? '돌아가기' : '로비'}</button><h2>설명서</h2><span></span></header>
        <div class="chips">${keys.map(k => `<button class="chip" aria-pressed="${k === cur}" data-k="${k}">${MANUALS[k][0]}</button>`).join('')}</div>
        <article class="manual">${MANUALS[cur][1]}</article>
        <button class="btn wide" id="tut">처음 안내 다시 보기</button>
      </section>`;
      $('#back').onclick = back || lobby;
      app().querySelector('.chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; cur = b.dataset.k; render(); });
      $('#tut').onclick = async () => { await tutorial(); render(); };
    };
    render();
  }

  // ---------- 설정 ----------
  function settings() {
    const s = CL.state.settings;
    app().innerHTML = `<section class="page">
      <header class="bar"><button class="btn" id="back">로비</button><h2>설정</h2><span></span></header>
      <label class="switch"><input type="checkbox" id="sSound" ${s.sound ? 'checked' : ''}> 효과음</label>
      <label class="switch"><input type="checkbox" id="sVoice" ${s.voice !== false ? 'checked' : ''}> 캐릭터 목소리</label>
      <label class="switch"><input type="checkbox" id="sBgm" ${s.bgm ? 'checked' : ''}> 배경음악</label>
      <label class="switch"><input type="checkbox" id="sVibe" ${s.vibe ? 'checked' : ''}> 진동</label>
      <label class="field"><span>진행 속도</span><select id="sSpeed"><option value="1.5">느리게</option><option value="1">보통</option><option value="0.6">빠르게</option></select></label>
      <label class="field"><span>그래픽 품질</span><select id="sGfx"><option value="auto">자동(느리면 낮춤)</option><option value="high">높음</option><option value="low">낮음(배터리 절약)</option></select></label>
      <label class="field"><span>움직임</span><select id="sMotion"><option value="full">기본</option><option value="reduced">줄이기(멀미·배터리)</option></select></label>
      ${acctHTML()}
      <h3>글로벌 투어</h3>
      <p class="fine">${CL.tourney ? CL.tourney.FAN : ''}</p>
      <h3>세이브 코드</h3>
      <p class="fine">진행 상황은 이 브라우저에만 저장돼요. 다른 기기에서 이어 하려면 코드를 복사해 두었다가 붙여 넣으세요.</p>
      <button class="btn wide" id="copyCode">세이브 코드 복사</button>
      <textarea id="codeIn" rows="3" placeholder="여기에 세이브 코드를 붙여 넣으세요"></textarea>
      <button class="btn wide" id="loadCode">코드로 불러오기</button>
      <h3>초기화</h3>
      <button class="btn wide danger" id="reset">처음부터 다시 하기</button>
    </section>`;
    $('#sSpeed').value = String(s.speed);
    $('#back').onclick = lobby;
    bindAcct();
    $('#sSound').onchange = e => { s.sound = e.target.checked; CL.save(); };
    $('#sVoice').onchange = e => { s.voice = e.target.checked; CL.save(); };
    $('#sBgm').onchange = e => { s.bgm = e.target.checked; CL.save(); CL.sound.bgm(s.bgm); };
    $('#sVibe').onchange = e => { s.vibe = e.target.checked; CL.save(); };
    $('#sSpeed').onchange = e => { s.speed = +e.target.value; CL.save(); };
    $('#sGfx').value = pref('cl.gfx', 'auto'); $('#sMotion').value = pref('cl.motion', 'full');
    $('#sGfx').onchange = e => { setPref('cl.gfx', e.target.value); if (stage() && stage().setGfx) stage().setGfx(e.target.value); };
    $('#sMotion').onchange = e => { setPref('cl.motion', e.target.value); CL.motion.apply(); };
    $('#copyCode').onclick = async () => {
      const code = CL.exportCode();
      try { await navigator.clipboard.writeText(code); toast('세이브 코드를 복사했어요'); }
      catch (e) { $('#codeIn').value = code; $('#codeIn').select(); toast('복사가 막혀 있어요. 아래 칸의 코드를 직접 복사하세요'); }
    };
    $('#loadCode').onclick = () => {
      try { CL.importCode($('#codeIn').value); toast('불러왔어요'); lobby(); }
      catch (e) { toast(e.message); }
    };
    $('#reset').onclick = async () => {
      const ok = await modal('<h2>처음부터 다시 할까요?</h2><p>코인, 능력치, 전적, AI 코인까지 모두 초기화돼요.</p>', [{ label: '취소', value: false }, { label: '초기화', value: true, primary: true }]);
      if (ok) { CL.resetAll(); title(); }
    };
  }

  // 설정 화면의 계정 칸
  function acctHTML() {
    const O = CL.online;
    if (!O || !O.enabled) return '';
    if (!O.ok) return `<h3>계정</h3><p class="fine">온라인 계정을 쓸 수 없어요${O.err ? `(${U.esc(O.err)})` : ''}. 이 기기에만 저장돼요.</p>`;
    if (O.user) return `<h3>계정</h3><p>아이디 <b>${U.esc(O.id)}</b>로 로그인 중이에요${O.admin ? ' (관리자)' : ''}. 기록이 서버에 저장돼요.</p><button class="btn wide" id="acOut">로그아웃</button>`;
    return `<h3>계정</h3><p class="fine">지금 기록 그대로 회원가입하면 다른 기기에서도 이어 할 수 있어요. 로그인하면 그 계정의 서버 기록을 불러와요(이 기기 기록은 로그아웃하면 돌아와요).</p>
      <label class="field"><span>아이디</span><input id="acId" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="영문 소문자·숫자 3~16자"></label>
      <label class="field"><span>비밀번호</span><input id="acPw" type="password" autocomplete="current-password" placeholder="6자 이상"></label>
      <div class="row2"><button class="btn primary" id="acUp">회원가입</button><button class="btn" id="acIn">로그인</button></div>
      <p class="fine" id="acMsg"></p>`;
  }
  function bindAcct() {
    const O = CL.online; if (!O || !O.ok) return;
    const run = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { const m = $('#acMsg'); if (m) m.textContent = e.message; else toast(e.message); btn.disabled = false; } };
    if ($('#acOut')) $('#acOut').onclick = run($('#acOut'), async () => { await O.signOut(); toast('로그아웃했어요'); if (CL.state.player) lobby(); else title(); });
    if ($('#acUp')) $('#acUp').onclick = run($('#acUp'), async () => { await O.signUp($('#acId').value, $('#acPw').value); toast('가입했어요. 이제 기록이 서버에 저장돼요'); settings(); });
    if ($('#acIn')) $('#acIn').onclick = run($('#acIn'), async () => { await O.signIn($('#acId').value, $('#acPw').value); toast(`${O.id}님의 기록을 불러왔어요`); lobby(); });
  }

  // ---------- 결과 ----------
  async function result(o) {
    // o: {game, title, won, rows:[[name, value]], delta, room, xpFocus}
    const ups = o.room ? CL.grantXP(o.room, o.won, o.xpFocus) : [];
    CL.record(o.game, o.won, o.delta || 0);
    if (o.won) CL.sound.win(); else CL.sound.lose();
    const html = `<h2>${o.title}</h2>
      ${o.rows ? `<table class="rec">${o.rows.map(r => `<tr><td>${r[0]}</td><td class="r">${r[1]}</td></tr>`).join('')}</table>` : ''}
      <p class="delta ${o.delta >= 0 ? 'plus' : 'minus'}">${o.delta >= 0 ? '+' : ''}${U.fmt(o.delta || 0)} 코인</p>
      ${ups.length ? `<p class="fine">능력치 상승: ${ups.map(k => CL.STAT_KO[k] + ' +1').join(', ')}</p>` : ''}`;
    return modal(html, o.buttons || [{ label: '로비로', value: 'lobby' }, { label: '한 판 더', value: 'again', primary: true }]);
  }

  // ---------- 그래픽 초기화 실패 ----------
  // Three.js를 못 불러왔거나 WebGL2를 못 쓰면 이유를 보여 주고, 2D 화면으로 계속할 수 있게 한다
  function bootError(err, cont) {
    const msg = String(err && err.message || err);
    const net = /fetch|import|module|load|불러오지|Failed/i.test(msg);
    document.getElementById('app').innerHTML = `<section class="page boot-error">
      <h1>카드 라운지</h1>
      <h2>3D 그래픽을 시작하지 못했어요</h2>
      <p class="err">${U.esc(msg)}</p>
      <ul class="fine">${net ? '<li>3D 엔진(Three.js)을 인터넷(cdn.jsdelivr.net)에서 불러와요. 인터넷 연결을 확인하고 다시 시도해 주세요.</li>' : ''}
        <li>기기나 브라우저가 WebGL2를 지원해야 해요. 최신 Chrome·Safari·Edge·Firefox를 권해요.</li>
        <li>저전력 모드나 하드웨어 가속 끄기 설정이 켜져 있으면 3D가 막힐 수 있어요.</li></ul>
      <button class="btn primary big wide" id="beRetry">다시 시도</button>
      <button class="btn wide" id="be2d">2D 화면으로 계속하기</button>
    </section>`;
    $('#beRetry').onclick = () => location.reload();
    $('#be2d').onclick = () => cont();
  }

  // ---------- 시작 ----------
  // 휴대폰을 세로로 들면 가로로 돌려달라고 안내한다(가로 화면 전용 배치). 안드로이드는 전체 화면+가로 고정도 가능
  function rotateGuide() {
    if (document.getElementById('rotate')) return;
    if (sessionStorage.getItem('cl.portrait')) document.body.classList.add('allow-portrait');
    const el = document.createElement('div');
    el.id = 'rotate';
    const canLock = !!(document.documentElement.requestFullscreen && screen.orientation && screen.orientation.lock);
    el.innerHTML = `<div class="ph" aria-hidden="true"></div><h2>휴대폰을 가로로 돌려 주세요</h2>
      <p>카드 라운지는 가로 화면에 맞춰져 있어요.<br>테이블과 카드가 더 크게 보여요.</p>
      ${canLock ? '<button class="btn primary" id="rotFull">전체 화면 가로로 하기</button>' : '<p>홈 화면에 추가해서 열면 주소창 없이 더 넓게 볼 수 있어요.</p>'}
      <button class="link" id="rotSkip">세로로 계속하기</button>`;
    document.body.appendChild(el);
    const full = el.querySelector('#rotFull');
    if (full) full.onclick = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation.lock('landscape')).catch(() => {});
    el.querySelector('#rotSkip').onclick = () => { sessionStorage.setItem('cl.portrait', '1'); document.body.classList.add('allow-portrait'); };
  }

  // ---------- 모션 토큰(CSS 변수와 같은 값) · 화면 전환 · 움직임/그래픽 설정 ----------
  const pref = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 */ } };
  CL.motion = {
    reduced: () => pref('cl.motion', 'full') === 'reduced' || /[?&]motion=reduced/.test(location.search) || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
    // ms 단위: fast / base / emph (테마마다 다르다)
    ms(name) { if (this.reduced()) return 1; const v = getComputedStyle(document.documentElement).getPropertyValue({ fast: '--dur-fast', base: '--dur', emph: '--dur-emph' }[name] || '--dur'); return parseFloat(v) || 220; },
    apply() { document.documentElement.classList.toggle('reduced', this.reduced()); },
  };
  // 숫자를 부드럽게 세어 올린다(코인 등)
  CL.countUp = (el, from, to, ms) => {
    if (!el) return; ms = ms == null ? CL.motion.ms('emph') * 1.6 : ms;
    if (ms < 5 || from === to) { el.textContent = U.fmt(to); return; }
    const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = U.fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  // 화면이 바뀔 때만(같은 화면을 다시 그릴 때는 말고) 들어오는 움직임을 준다
  function watchScreens() {
    let last = '';
    new MutationObserver(() => {
      const sec = app().firstElementChild; if (!sec || sec.tagName !== 'SECTION') return;
      const kind = sec.className.split(' ')[0];
      if (kind === last) return;
      last = kind; sec.classList.add('enter');
      sec.querySelectorAll('.game-card, .room, .lobby-nav .btn').forEach((el, i) => el.style.setProperty('--i', i));
    }).observe(app(), { childList: true });
  }

  async function boot() {
    rotateGuide();
    CL.motion.apply(); watchScreens();
    if (CL.theme) CL.theme.pick(); // 아트 테마 3종 중 무작위
    CL.load();
    // 온라인 계정: 로그인돼 있으면 서버 기록을 먼저 불러온다(설정이 없으면 바로 넘어간다)
    if (CL.online && CL.online.enabled) {
      app().innerHTML = '<section class="page center"><p class="fine">불러오는 중…</p></section>';
      await CL.online.start();
    }
    if (CL.state.player) CL.simOffline();
    document.addEventListener('pointerdown', () => CL.sound.unlock(), { once: true });
    if (!CL.state.player) title(); else lobby();
    setInterval(() => CL.save(), 15000);
  }

  CL.ui = { bootError, manualHTML: k => MANUALS[k] ? `<h2>${MANUALS[k][0]}</h2>${MANUALS[k][1]}` : '', toast, modal, lobby, setup, title, ranking, stats, manual, settings, admin, result, faceHTML, stamBar, boot, GAME_LIST };
})();
