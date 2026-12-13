"""Published item knowledge browser acceptance, independent of fictional Wiki and the personal BAG store.
Public articles are searchable independently. App CTAs never create inventory.
"""
import importlib,os,re,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from bag_side_remote import verify_remote
landing=importlib.import_module('check-bag-landing')

def main():
    base=os.environ.get('BAG_LANDING_BASE_URL');server=None
    if base:verify_remote(base,os.environ.get('BAG_LANDING_EXPECTED_SHA'))
    else:server,base=landing.serve(Path(os.environ.get('BAG_LANDING_ROOT',landing.ROOT/'web'/'dist')))
    report=landing.ROOT/'reports'/'bag-knowledge';report.mkdir(parents=True,exist_ok=True)
    preview=bool(os.environ.get('BAG_LANDING_BASE_URL'))
    def url(path):return base+path
    try:
      with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
        for width in (320,390,1280):
          ctx=browser.new_context(viewport={'width':width,'height':844},locale='ko-KR');page=ctx.new_page()
          errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
          listing=ctx.request.get(base+'/knowledge/bag/index.json')
          assert listing.status==200,listing.status
          articles=listing.json()
          assert len(articles)>=8
          assert len({item['href'] for item in articles})==len(articles)
          response=page.goto(url('/knowledge/'),wait_until='networkidle');assert response.status==200
          section=page.locator('#knowledge-bag-items')
          expect(section.locator('h2')).to_have_text('비상 준비물')
          hrefs=set(section.locator('a[href^="/knowledge/bag/"]:not([href="/knowledge/bag/"])').evaluate_all('(els)=>els.map(el=>el.getAttribute("href"))'))
          assert {item['href'] for item in articles}==hrefs
          listing=page.goto(url('/knowledge/bag/'),wait_until='networkidle')
          assert listing.status==200
          expect(page.locator('h1')).to_have_text('비상 준비물')
          for item in articles:
            response=page.goto(url(item['href']),wait_until='networkidle')
            assert response.status==200,item
            expect(page.locator('h1')).to_have_text(item['title'])
            expect(page.locator('#checklist')).to_be_visible()
            expect(page.get_by_role('heading',name='이 물품을 직접 준비하고 관리하려면?')).to_have_count(0)
            assert page.locator('link[rel="canonical"]').get_attribute('href')=='https://barodaebi.pages.dev'+item['href']
            robots={directive.strip() for directive in page.locator('meta[name="robots"]').get_attribute('content').split(',')}
            if preview:assert 'noindex' in response.headers.get('x-robots-tag','')
            body=page.locator('body').inner_text()
            assert not re.search(r'DRAFT|reviewedAt|guide-\d|게시 후 연결|Automation C|앱 연결|변경 이력|자료·링크 확인|발행 승인 대기',body),item
            assert page.locator('section').filter(has=page.get_by_text('출처와 확인일',exact=True)).count()>=1
            dates=page.locator('#sources time[data-date]')
            metadata=[json.loads(raw) for raw in page.locator('script[type="application/ld+json"]').all_text_contents()]
            article=next(node for node in metadata if node['@type']=='Article')
            assert article['image']==page.locator('meta[property="og:image"]').get_attribute('content')
            assert article['publisher']['name']=='바로대비'
            assert article['publisher']['logo']['url']=='https://barodaebi.pages.dev/barodaebi/brand/mark-site.svg'
            expect(page.locator('[data-editorial-credit]')).to_contain_text('공식 출처 대조')
            if '승인 대기 중인 원고예요.' in body:
                assert {'noindex','follow','max-image-preview:large'} <= robots and 'index' not in robots
                queue = ctx.request.get(base+'/drafts/')
                assert queue.ok and item['href'] in queue.text()
                assert dates.count()==1 and dates.get_attribute('data-date')=='source-checked',item['id']
                assert 'datePublished' not in article and 'dateModified' not in article,item['id']
            else:
                assert {'index','follow','max-image-preview:large'} <= robots and 'noindex' not in robots
                assert dates.count()==2,item['id']
                assert article['dateModified']==page.locator('time[data-date="modified"]').get_attribute('datetime'),item['id']
                assert article['datePublished']<=article['dateModified'],item['id']
            if item['href'].endswith('/flashlight/'):
                page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
                page.get_by_role('link',name='맨 위로 이동').click()
                page.wait_for_function('window.scrollY === 0')
                assert page.locator('.site-header nav').bounding_box()['y'] >= 0
                if width >= 760:
                    assert page.locator('.glance-facts').evaluate("el => getComputedStyle(el).gridTemplateColumns.split(' ').length") == 2
            from urllib.parse import urlsplit,parse_qs
            link=page.locator('main a.glance-record')
            assert link.count()==1,item
            destination=urlsplit(link.get_attribute('href') or '')
            assert destination.path in ('/bag-lab/alpha.html','/bag-lab/alpha'),destination
            expected={'check':['flashlight']} if item['id']=='guide-43' else {'add':[item['id']]}
            assert parse_qs(destination.query)==expected,destination
            assert page.locator('a[href^="/knowledge/"]').count()>=2
            landing.overflow(page)
            if width==390:page.screenshot(path=str(report/(item['id']+'.png')),full_page=True)
          assert {item['id'] for item in articles}.issuperset({'guide-01','guide-02','guide-03','guide-04','guide-05','guide-06','guide-07','guide-43'})
          # The article is discoverable without the app. Opening its CTA does not register stock.
          first=next(item for item in articles if item['id']=='guide-01')
          page.goto(url(first['href']),wait_until='networkidle')
          page=landing.open_app(page,page.locator('.glance-record').click,width)
          expect(page.locator('[data-command="add"]').first).to_be_enabled()
          expect(page.locator('#editor')).to_be_visible()
          page.locator('#cancel').click()
          assert (landing.await_bag(page))['revision']==0
          # Use real V1 IDs and an arbitrary local item: only matching inventory gets the link.
          page.evaluate("""async()=>{
            const p=await import('/bag-lab/personal.mjs'),s=await import('/bag-lab/storage.mjs');
            const bag=p.emptyBag();
            bag.items=[
              {id:'catalog-guide-01',name:'방수 서류 파우치',category:'documents',unit:'개',target:1,orderedQuantity:0,batches:[p.newBatch(1)]},
              {id:'custom-light',name:'손전등',category:'equipment',unit:'개',target:1,orderedQuantity:0,batches:[p.newBatch(1)]},
              {id:'misc-item',name:'맞춤품',category:'equipment',unit:'개',target:1,orderedQuantity:0,batches:[p.newBatch(1)]}
            ];
            await s.saveBag(bag,0);
          }""")
          page.goto(url('/bag-lab/alpha.html'),wait_until='networkidle')
          before=landing.await_bag(page)
          page.locator('[data-nav="inventory"]').click()
          for item,href in [('catalog-guide-01','/knowledge/bag/waterproof-document-pouch/?from=bag'),('misc-item',None),('custom-light','/knowledge/bag/flashlight/?from=bag')]:
            page.locator(f'[data-detail="{item}"]').click()
            link=page.locator('#item-detail [data-owned-knowledge]')
            if href: expect(link).to_have_attribute('href',href)
            else: expect(link).to_have_count(0)
            if item=='custom-light': link.click()
            else: page.locator('#item-detail [data-close-dialog]').click()
          expect(page.locator('h1')).to_contain_text('손전등')
          page.locator('[data-bag-return]').click()
          expect(page.locator('#tab-inventory')).to_be_visible()
          assert landing.await_bag(page)==before
          if width==390:
            # A checked article row alone never writes a physical stock count.
            # The record link reopens a matching item, including old custom IDs.
            torch=url('/knowledge/bag/flashlight/')
            page.goto(torch,wait_until='networkidle')
            box=page.locator('.glance-checks input').first
            box.focus();page.keyboard.press('Space')
            expect(box).to_be_checked()
            page.locator('.glance-record').click()
            expect(page.locator('#editor-title')).to_have_text('우리 집 손전등, 어디에 두었나요?')
            expect(page.get_by_label('손전등 보관 위치')).to_be_visible()
            page.locator('#cancel').click()
            expect(page.locator('#item-detail')).to_contain_text('손전등')
            assert landing.await_bag(page)==before
            with browser.new_context(locale='ko-KR',viewport={'width':width,'height':844}) as fresh:
              article=fresh.new_page()
              article.goto(torch,wait_until='networkidle')
              article.locator('.glance-record').click()
              expect(article.locator('#editor-title')).to_have_text('우리 집 손전등, 어디에 두었나요?')
              article.get_by_label('손전등 보관 위치').fill('현관 신발장')
              assert (landing.await_bag(article))['revision']==0
              article.locator('#submit').click()
              expect(article.locator('#editor')).not_to_be_visible()
              saved=landing.await_bag(article)
              assert len(saved['bag']['items'])==1
              article.goto(torch,wait_until='networkidle')
              article.locator('.glance-record').click()
              expect(article.locator('#item-detail')).to_contain_text('현관 신발장')
              assert saved['bag']['items'][0]['id']=='catalog-guide-43'
              assert saved['bag']['items'][0]['batches']==[]
              assert landing.await_bag(article)==saved
          assert not errors,errors
          print('PASS Knowledge '+str(width)+'px: '+str(len(articles))+' standalone public articles, search/catalog/owned links, no inventory writes',flush=True)
          ctx.close()
        browser.close()
    finally:
      if server:server.shutdown()
if __name__=='__main__':main()
