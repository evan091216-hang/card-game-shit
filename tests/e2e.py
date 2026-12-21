"""모바일(390x844) 전체 흐름 검사. JS 오류가 0이어야 한다.
1) 2D 모드(?2d): 원카드·훌라·블랙잭·슬롯·랭킹·통계
2) 3D 엔진을 못 불러올 때 오류 화면 → 2D로 계속
3) 3D 모드: 로비, 원카드·홀덤·블랙잭·훌라 테이블, 성능 수치
4) 글로벌 투어(2D·3D, 가로 844×390·1366×768): 지구본 로비·도시·등록·경기장·나가기·이어 하기
Three.js는 CDN 대신 tests/.three(없으면 npm 레지스트리에서 0.180.0을 받아 둠)에서 공급한다.
"""
import asyncio, time, os, pathlib, threading, functools, json, tarfile, io, urllib.request
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = str(ROOT / 'tests' / 'shots') + '/'
os.makedirs(OUT, exist_ok=True)
CDN = 'https://cdn.jsdelivr.net/npm/three@0.180.0/'
THREE = pathlib.Path(os.environ.get('THREE_DIR') or ROOT / 'tests' / '.three' / 'package')
SW = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def get_three():
    if (THREE / 'build' / 'three.module.min.js').exists(): return True
    try:
        data = urllib.request.urlopen('https://registry.npmjs.org/three/-/three-0.180.0.tgz', timeout=60).read()
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            t.extractall(THREE.parent, members=[m for m in t.getmembers() if m.name.startswith('package/build/') or m.name.startswith('package/examples/jsm/')])
        return True
    except Exception as e:
        print('Three.js를 받지 못해 3D 검사를 건너뜀:', e); return False


def serve():
    h = functools.partial(type('Q', (SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(ROOT))
    s = ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d/index.html' % s.server_address[1]


async def route_three(pg):
    async def f(route):
        rel = route.request.url.split('three@0.180.0/')[1]
        await route.fulfill(path=str(THREE / rel), content_type='application/javascript')
    await pg.route(CDN + '**', f)


async def start_player(pg, hair=True):
    await pg.fill('#nick', '테스터')
    if hair: await pg.select_option('#avHair', '빨강')
    await pg.click('#startBtn'); await pg.wait_for_timeout(300)
    await pg.click('.modal-btns button:has-text("건너뛰기")'); await pg.wait_for_timeout(300)


async def play_onecard(pg, limit, mid=None):
    t0 = time.time(); shot = 0
    while time.time() - t0 < limit:
        if await pg.query_selector('.modal-back'):
            txt = await pg.inner_text('.modal')
            if '다음 무늬' in txt: await pg.click('.modal-btns button >> nth=0')
            else: return True
        await pg.evaluate("""(()=>{const bs=[...document.querySelectorAll('#tActions button')];
          const one=bs.find(x=>x.textContent==='원카드!'); if(one) return one.click();
          const ok=document.querySelector('.hcard.ok'); if(ok) return ok.click();
          const d=bs.find(x=>x.textContent.includes('먹기')); if(d) d.click();})()""")
        await pg.wait_for_timeout(150)
        if mid and not shot and time.time() - t0 > 8: await pg.screenshot(path=OUT + mid); shot = 1
    return False


async def play_hula(pg, limit, mid=None):
    t0 = time.time(); shot = 0
    while time.time() - t0 < limit:
        if await pg.query_selector('.modal-back'): return True
        await pg.evaluate("""(()=>{const btn=k=>document.querySelector(`#tActions button[data-k=${k}]`);
          const tb=[...document.querySelectorAll('#tActions button')].find(x=>x.textContent.startsWith('땡큐')); if(tb) return tb.click();
          if(!btn('discard')) return;
          if(btn('hint')&&!btn('hint').disabled&&!window._h){window._h=1;btn('hint').click();return;}
          if(btn('meld')&&!btn('meld').disabled){window._h=0;return btn('meld').click();}
          window._h=0; const cards=[...document.querySelectorAll('.hcard.ok')];
          if(!document.querySelector('.hcard.sel')){const c=cards.find(x=>!x.classList.contains('mk'))||cards[cards.length-1]; c&&c.click(); return;}
          const sel=document.querySelectorAll('.hcard.sel'); if(sel.length>1){sel.forEach((x,i)=>i&&x.click());return;}
          if(!btn('attach').disabled) return btn('attach').click(); btn('discard').click();})()""")
        await pg.wait_for_timeout(120)
        if mid and not shot and time.time() - t0 > 6: await pg.screenshot(path=OUT + mid); shot = 1
    return False


async def to_lobby(pg):
    if await pg.query_selector('.modal-back'):
        b = await pg.query_selector('.modal-btns button:has-text("로비")')
        if b: await b.click()
        else: await pg.evaluate('CL.ui.lobby()')
    else: await pg.evaluate('CL.ui.lobby()')
    await pg.wait_for_timeout(500)


async def offline(pg):
    # 실제 Firebase 서버는 건드리지 않는다(온라인 흐름은 tests/online.js가 에뮬레이터로 검사)
    await pg.route('**/js/firebase-config.js', lambda r: r.fulfill(body='window.CL_FIREBASE = null;', content_type='application/javascript'))
    # 웹폰트(외부)는 빈 CSS로: 오프라인에서도 콘솔 오류가 나지 않게
    for pat in ('https://fonts.googleapis.com/**', 'https://fonts.gstatic.com/**', 'https://cdn.jsdelivr.net/gh/**'):
        await pg.route(pat, lambda r: r.fulfill(body='', content_type='text/css'))


def watch(pg, errs, tag):
    pg.on('pageerror', lambda e: errs.append(tag + ' PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(tag + ' CONSOLE ' + m.text) if m.type == 'error' else None)
    pg.on('response', lambda r: errs.append(tag + ' HTTP %d %s' % (r.status, r.url[:120])) if r.status >= 400 else None)


async def flow_2d(b, url, errs):
    pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    watch(pg, errs, '[2D]')
    await offline(pg)
    await pg.goto(url + '?2d'); await pg.wait_for_timeout(500)
    await pg.screenshot(path=OUT + '01_title.png')
    await start_player(pg)
    await pg.evaluate('CL.state.settings.speed=0.25')
    await pg.screenshot(path=OUT + '03_lobby.png')
    # 원카드 (표정 버튼 3개 중 하나도 눌러 본다)
    await pg.click('.game-card[data-g=onecard]'); await pg.wait_for_timeout(300)
    await pg.screenshot(path=OUT + '04_setup.png')
    await pg.click('#go'); await pg.wait_for_timeout(1200)
    n = len(await pg.query_selector_all('.emo'))
    assert n == 3, '표정 버튼은 3개여야 함: %d' % n
    await pg.click('.emo[data-k=confident]')
    await pg.screenshot(path=OUT + '05_onecard.png')
    print('2D 원카드 끝까지:', await play_onecard(pg, 150, '06_onecard_mid.png'))
    await pg.screenshot(path=OUT + '07_onecard_result.png')
    await to_lobby(pg)
    # 훌라
    await pg.evaluate('CL.state.settings.speed=0.2')
    await pg.click('.game-card[data-g=hula]'); await pg.wait_for_timeout(300)
    await pg.click('#go'); await pg.wait_for_timeout(1200)
    print('2D 훌라 끝까지:', await play_hula(pg, 150, '08_hula_mid.png'))
    await pg.screenshot(path=OUT + '09_hula_result.png')
    await to_lobby(pg)
    # 블랙잭
    await pg.click('.game-card[data-g=blackjack]'); await pg.wait_for_timeout(200)
    await pg.click('#go'); await pg.wait_for_timeout(300)
    await pg.click('.modal-btns button >> nth=0'); await pg.wait_for_timeout(600)
    for r in range(5):
        await pg.click('#tActions button >> nth=0')
        for k in range(12):
            await pg.wait_for_timeout(500)
            labels = [await x.inner_text() for x in await pg.query_selector_all('#tActions button')]
            if not labels: continue
            if '스탠드' in labels:
                if r == 1 and k == 0: await pg.screenshot(path=OUT + '10_bj_decide.png')
                await pg.click('#tActions button:has-text("스탠드")'); continue
            if any('인슈어런스' in l for l in labels): await pg.click('#tActions button:has-text("안 함")'); continue
            if '일어나기' in labels: break
    await pg.click('#tActions button:has-text("일어나기")'); await pg.wait_for_timeout(500)
    if await pg.query_selector('.modal-back'): await pg.click('.modal-btns button >> nth=0')
    await pg.wait_for_timeout(300)
    # 슬롯, 랭킹, 통계, 설정
    await pg.click('.game-card[data-g=slot]'); await pg.wait_for_timeout(300)
    await pg.click('#spin'); await pg.wait_for_timeout(2000)
    await pg.screenshot(path=OUT + '11_slot.png')
    await pg.click('#back'); await pg.wait_for_timeout(300)
    for nav, shot in (('ranking', '12_ranking.png'), ('stats', '13_stats.png'), ('settings', '14_settings.png')):
        await pg.click('.lobby-nav button[data-nav=%s]' % nav); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT + shot)
        await pg.click('#back'); await pg.wait_for_timeout(200)
    await pg.close()


async def flow_boot_error(b, url, errs):
    pg = await b.new_page(viewport={'width': 390, 'height': 844})
    watch(pg, [], '')  # 일부러 실패시키므로 콘솔 오류는 세지 않는다
    await offline(pg)
    pg.on('pageerror', lambda e: errs.append('[오류화면] PAGEERROR ' + str(e)))
    await pg.route(CDN + '**', lambda r: r.abort())
    await pg.goto(url); await pg.wait_for_selector('.boot-error', timeout=20000)
    await pg.screenshot(path=OUT + '20_boot_error.png')
    await pg.click('#be2d'); await pg.wait_for_selector('#nick', timeout=5000)
    print('오류 화면 → 2D 계속: 통과')
    await pg.close()


async def flow_3d(b, url, errs):
    pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    watch(pg, errs, '[3D]')
    await offline(pg)
    await route_three(pg)
    t0 = time.time()
    await pg.goto(url)
    await pg.wait_for_function('window.CL && CL.stage && CL.stage.active', timeout=60000)
    print('3D 첫 화면까지 %.1fs (소프트웨어 GL)' % (time.time() - t0))
    await start_player(pg)
    await pg.evaluate('CL.state.settings.speed=0.3')
    await pg.wait_for_timeout(1500); await pg.screenshot(path=OUT + '30_3d_lobby.png')
    await pg.click('.game-card[data-g=onecard]'); await pg.wait_for_timeout(1500)
    await pg.screenshot(path=OUT + '31_3d_setup.png')
    await pg.click('#go'); await pg.wait_for_timeout(3000)
    await pg.click('.emo[data-k=nervous]'); await pg.wait_for_timeout(800)
    await pg.screenshot(path=OUT + '32_3d_onecard.png')
    await play_onecard(pg, 25)
    await to_lobby(pg)
    for g, shot in (('holdem', '33_3d_holdem.png'), ('hula', '34_3d_hula.png'), ('blackjack', '35_3d_blackjack.png')):
        await pg.click('.game-card[data-g=%s]' % g); await pg.wait_for_timeout(800)
        await pg.click('#go'); await pg.wait_for_timeout(1000)
        if g in ('holdem', 'blackjack'): await pg.click('.modal-btns button >> nth=0'); await pg.wait_for_timeout(1500)
        if g == 'blackjack': await pg.click('#tActions button >> nth=0')
        if g == 'hula': await play_hula(pg, 12)
        await pg.wait_for_timeout(4000); await pg.screenshot(path=OUT + shot)
        await to_lobby(pg)
    print('3D 성능(소프트웨어 GL이라 참고용):', json.dumps(await pg.evaluate('CL.stage.perf()'), ensure_ascii=False))
    await pg.close()


async def flow_tour(b, url, errs, size, tag, three=True):
    """글로벌 투어: 지구본 로비 → 투어 → 도시(도착 연출) → 이벤트 → 등록·대기실 → 경기장 몇 판 → 나가기(저장) → 이어 하기"""
    pg = await b.new_page(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
    watch(pg, errs, tag)
    await offline(pg)
    if three: await route_three(pg)
    await pg.goto(url + ('' if three else '?2d'))
    if three: await pg.wait_for_function('window.CL && CL.stage && CL.stage.active', timeout=60000)
    else: await pg.wait_for_selector('#startBtn')
    await start_player(pg)
    await pg.evaluate('CL.state.settings.speed=0.2; CL.state.player.coins=500000; CL.save()')
    await pg.click('.game-card[data-g=tour]'); await pg.wait_for_timeout(3500)
    await pg.screenshot(path=OUT + '40_tour_lobby_%s.png' % tag.strip('[]'))
    live = await pg.evaluate('(()=>{const s=CL.tourData.seasonOf(); const st=CL.tourData.STOPS.find(x=>CL.tourData.stopState(x,s)==="live"); return st && st.id})()')
    tour = await pg.evaluate('(id=>id ? CL.tourData.STOPS.find(x=>x.id===id).tour : "wsop")', live)
    await pg.click('.tour-card[data-t=%s]' % tour); await pg.wait_for_timeout(1500)
    await pg.screenshot(path=OUT + '41_tour_page_%s.png' % tag.strip('[]'))
    if not live: await pg.close(); return
    await pg.click('.stop-row[data-s=%s]' % live); await pg.wait_for_timeout(2500)
    await pg.screenshot(path=OUT + '42_tour_arrival_%s.png' % tag.strip('[]'))
    await pg.click('.tfx.arrival'); await pg.wait_for_timeout(2500)
    await pg.screenshot(path=OUT + '43_tour_city_%s.png' % tag.strip('[]'))
    await pg.click('.ev-row.open >> nth=0'); await pg.wait_for_timeout(800)
    await pg.click('#reg'); await pg.wait_for_timeout(500)
    await pg.click('.modal-btns .primary'); await pg.wait_for_timeout(1500)
    await pg.screenshot(path=OUT + '44_tour_wait_%s.png' % tag.strip('[]'))
    await pg.click('#wrGo'); await pg.wait_for_timeout(2500)
    await pg.screenshot(path=OUT + '45_tour_hall_%s.png' % tag.strip('[]'))
    for i in range(40):
        await pg.wait_for_timeout(500)
        if await pg.query_selector('.modal-back'): await pg.click('.modal-btns button.primary >> nth=0')
        bt = await pg.query_selector('#tActions button')
        if bt: await pg.click('#tActions button >> nth=0')
    await pg.screenshot(path=OUT + '46_tour_arena_%s.png' % tag.strip('[]'))
    await pg.click('#tLeave'); await pg.wait_for_timeout(400)
    await pg.click('.modal-btns button:has-text("나가기")'); await pg.wait_for_timeout(2500)
    await pg.click('#tlResume'); await pg.wait_for_timeout(6000)
    ok = await pg.evaluate('!!document.querySelector(".table-screen.tourney")')
    if not ok: errs.append(tag + ' 이어 하기 실패')
    await pg.evaluate('CL.tourney._dbg.hallOfFame("rank")'); await pg.wait_for_timeout(600)
    await pg.screenshot(path=OUT + '47_tour_rank_%s.png' % tag.strip('[]'))
    await pg.close()


async def main():
    url = serve()
    async with async_playwright() as p:
        kw = {'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}
        b = await p.chromium.launch(args=SW, **kw)
        errs = []
        await flow_2d(b, url, errs)
        await flow_boot_error(b, url, errs)
        await flow_tour(b, url, errs, (844, 390), '[TOUR2D]', three=False)
        if get_three():
            await flow_3d(b, url, errs)
            await flow_tour(b, url, errs, (844, 390), '[TOUR844]')
            await flow_tour(b, url, errs, (1366, 768), '[TOUR1366]')
        await b.close()
    print('\n'.join(errs) or 'no errors')
    if errs: raise SystemExit(1)

if __name__ == "__main__":
    asyncio.run(main())
