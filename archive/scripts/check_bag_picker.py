"""Exercise the same catalog, stock and article paths on a disposable bag."""
from playwright.sync_api import expect

def check_picker(browser, base, width, report):
    with browser.new_context(viewport={'width':width,'height':844}, has_touch=width==390, locale='ko-KR') as ctx:
        page=ctx.new_page()
        app=base+'/bag-lab/alpha.html'
        drawer='?ntl-drawer-state=hidden' if 'netlify.app' in base else ''
        page.goto(app+drawer)
        tiles=page.locator('#home-categories button')
        expect(tiles).to_have_count(9)
        expect(tiles.first).to_be_enabled()
        for tile in tiles.all():
            rect=tile.bounding_box()
            assert rect['width']>=96 and rect['height']>=96 and rect['y']+rect['height']<775,rect
        def capture(name):
            page.screenshot(path=str(report/f'picker-{width}-{name}.png'),animations='disabled')
        def group(key):
            page.locator(f'#home-categories [data-guide-group="{key}"]').click()
        def choose(key):
            page.locator(f'[data-guide-add="{key}"]').click()
        def save():
            page.locator('#submit').click()
            expect(page.locator('#editor')).to_be_hidden()
        capture('01-empty')
        group('food')
        capture('03-food')
        choose('guide-25')
        expect(page.locator('[name="quantity"]')).to_have_value('2')
        date=page.locator('#editor [name="markedUntil"]')
        expect(date).to_be_focused()
        expect(page.locator('[name=noExpiry]')).not_to_be_checked()
        save()
        expect(page.locator('[data-guide-add="guide-25"]')).to_contain_text('담음 · 2병')
        listing = ctx.request.get(base+'/knowledge/bag/index.json')
        assert listing.ok
        water = next((article for article in listing.json() if article['id']=='guide-25'), None)
        if water:
            expect(page.locator('#added-article a')).to_have_attribute('href',water['href']+'?from=bag')
        else:
            expect(page.locator('#added-article')).to_be_empty()
        choose('guide-26')
        page.locator('#quick-details summary').click()
        page.locator('[name="name"]').fill('라면')
        page.locator('[name="noExpiry"]').check()
        save()
        expect(page.locator('[data-guide-add="guide-26"]')).to_contain_text('담음')
        page.go_back()
        expect(page.locator('#catalog-panel')).to_be_hidden()
        expect(page.locator('#picker-heading')).to_have_text('더 담기')
        expect(page.locator('#home-categories [data-guide-group="food"]')).to_contain_text('2/3 담음')
        page.evaluate('scrollTo(0,0)')
        capture('02-packed')
        page.locator('#tab-inventory').click()
        row=page.locator('#item-catalog-guide-25')
        expect(row.locator('button')).to_have_count(0)
        expect(row.locator('.expiry-hint')).to_contain_text('표시기한을 적어두면')
        row.locator('[data-edit-date]').click()
        date.fill('2030-12-31')
        save()
        expect(page.locator('#item-detail .expiry-hint')).to_have_count(0)
        page.locator('#item-detail [data-close-dialog]').click()
        expect(row.locator('.expiry-hint')).to_have_count(0)
        page.locator('#tab-bag').click()
        group('power')
        choose('guide-43')
        page.go_back()
        expect(page.locator('#editor')).to_be_hidden()
        expect(page.locator('#catalog-panel')).to_be_visible()
        choose('guide-43')
        page.locator('#quick-details summary').click()
        page.locator('[name="nextInspection"]').fill('2020-01-01')
        save()
        expect(page.locator('#added-article a')).to_have_attribute('href','/knowledge/bag/flashlight/?from=bag')
        capture('04-article')
        page.keyboard.press('Escape')
        expect(page.locator('#catalog-panel')).to_be_hidden()
        expect(page.locator('#upcoming-list a',has_text='교체 전에 읽어보기')).to_be_visible()
        page.locator('#today-card').scroll_into_view_if_needed()
        capture('05-overdue')
        page.goto(app+'?add=guide-43')
        expect(page.locator('#item-catalog-guide-43')).to_be_focused()
        page.goto(app+'?add=guide-07')
        expect(page.locator('#editor [name="name"]')).to_have_value('우의')
        page.locator('#cancel').click()
        bag=page.evaluate("async()=>(await (await import('./storage.mjs')).readBag()).bag")
        assert len(bag['items'])==3 and bag['items'][1]['name']=='라면' and bag['items'][1]['category']=='food'
        print(f'PASS {width}px picker: water 2 bottles + expiry, ramen, Back, editor, article and overdue links',flush=True)
