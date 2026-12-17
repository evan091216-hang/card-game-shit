import asyncio, time
from playwright.async_api import async_playwright
import os, pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=str(ROOT/'tests'/'shots')+'/'
os.makedirs(OUT, exist_ok=True)
async def main():
    import os; os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
        await pg.goto((ROOT/'index.html').as_uri())
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT+'01_title.png')
        await pg.fill('#nick','테스터')
        await pg.select_option('#avHair','빨강')
        await pg.click('#startBtn')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'02_tutorial.png')
        await pg.click('.modal-btns button:has-text("건너뛰기")')
        await pg.wait_for_timeout(300)
        await pg.evaluate("CL.state.settings.speed=0.25")
        await pg.screenshot(path=OUT+'03_lobby.png')
        # 원카드
        await pg.click('.game-card[data-g=onecard]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'04_setup.png')
        await pg.click('#go')
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path=OUT+'05_onecard.png')
        t0=time.time(); shot=0; done=False
        while time.time()-t0 < 150:
            if await pg.query_selector('.modal-back'):
                txt = await pg.inner_text('.modal')
                if '다음 무늬' in txt:
                    await pg.click('.modal-btns button >> nth=0')
                else:
                    await pg.screenshot(path=OUT+'07_onecard_result.png'); done=True; break
            ok = await pg.query_selector('.hcard.ok')
            btns = await pg.query_selector_all('#tActions button')
            labels = [await x.inner_text() for x in btns]
            if any('원카드!' == l for l in labels):
                await pg.evaluate("(()=>{const b=[...document.querySelectorAll('#tActions button')].find(x=>x.textContent==='원카드!'); if(b) b.click();})()")
            elif ok:
                await pg.evaluate("(()=>{const b=document.querySelector('.hcard.ok'); if(b) b.click();})()")
            elif any('먹기' in l for l in labels):
                await pg.evaluate("(()=>{const b=[...document.querySelectorAll('#tActions button')].find(x=>x.textContent.includes('먹기')); if(b) b.click();})()")
            await pg.wait_for_timeout(150)
            if time.time()-t0 > 8 and shot==0:
                await pg.screenshot(path=OUT+'06_onecard_mid.png'); shot=1
        print('onecard done', done, round(time.time()-t0))
        if done:
            await pg.click('.modal-btns button:has-text("로비로")')
        else:
            await pg.evaluate("CL.ui.lobby()")
        await pg.wait_for_timeout(400)
        # 블랙잭
        await pg.click('.game-card[data-g=blackjack]')
        await pg.wait_for_timeout(200)
        await pg.click('#go')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'08_bj_buy.png')
        await pg.click('.modal-btns button >> nth=0')
        await pg.wait_for_timeout(600)
        for r in range(6):
            await pg.click('#tActions button >> nth=0')  # 베팅
            for k in range(12):
                await pg.wait_for_timeout(500)
                btns = await pg.query_selector_all('#tActions button')
                labels = [await x.inner_text() for x in btns]
                if not labels: continue
                if '스탠드' in labels:
                    if r==1 and k==0: await pg.screenshot(path=OUT+'09_bj_decide.png')
                    await pg.click('#tActions button:has-text("스탠드")'); continue
                if any('인슈어런스' in l for l in labels):
                    await pg.click('#tActions button:has-text("안 함")'); continue
                if '일어나기' in labels: break
        await pg.screenshot(path=OUT+'10_bj_after.png')
        await pg.click('#tActions button:has-text("일어나기")')
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT+'11_bj_result.png')
        if await pg.query_selector('.modal-back'): await pg.click('.modal-btns button >> nth=0')
        await pg.wait_for_timeout(300)
        # 슬롯 (일반 모드)
        await pg.click('.game-card[data-g=slot]')
        await pg.wait_for_timeout(300)
        await pg.click('#spin')
        await pg.wait_for_timeout(2000)
        await pg.screenshot(path=OUT+'12_slot.png')
        await pg.click('#back')
        await pg.wait_for_timeout(300)
        await pg.click('.lobby-nav button[data-nav=ranking]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'13_ranking.png')
        await pg.click('#back'); await pg.wait_for_timeout(200)
        await pg.click('.lobby-nav button[data-nav=stats]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'14_stats.png')
        print('\n'.join(errs) or 'no errors')
        await b.close()
asyncio.run(main())
