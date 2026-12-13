"""Real Chromium gate for BAG-SIDE-01 personal Alpha. SYNTHETIC test data only.
Local execution serves BAG_APP_ROOT or the source fixtures. Optional Preview requires exact SHA.
Article links are verified on the same local build or exact preview as the BAG.
"""
from __future__ import annotations
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
import json, os, time
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT=Path(os.environ.get('BAG_APP_ROOT', Path(__file__).resolve().parent.parent/'web'/'public'))
REPORT=Path(__file__).resolve().parent.parent/'reports'/'bag-side-alpha'
class QuietHTTP(SimpleHTTPRequestHandler):
    def log_message(self, *_args): pass

from check_bag_picker import check_picker

def address(base):
    suffix='?ntl-drawer-state=hidden' if 'netlify.app' in base else ''
    return base.rstrip('/')+'/bag-lab/alpha.html'+suffix

def ready(page,url):
    page.goto(url,wait_until='networkidle',timeout=30000)
    expect(page.locator('[data-command="add"]').first).to_be_enabled()

def stored(page):
    return page.evaluate("async()=> (await import('./storage.mjs')).readBag()")

def confirm_save(page):
    page.locator('#submit').click()
    try:
        expect(page.locator('#editor')).not_to_be_visible()
    except AssertionError:
        print('SAVE_DIAGNOSTIC',page.locator('#editor').inner_text(),flush=True)
        print('INVALID_FIELDS',page.locator('#editor :invalid').evaluate_all('(els)=>els.map(el=>({name:el.name,message:el.validationMessage}))'),flush=True)
        page.screenshot(path=str(REPORT/'save-failure.png'),full_page=True)
        raise
    close_detail(page)

def undo_previous(page):
    settings_page(page,"backup")
    page.locator('#undo').click()
    # IndexedDB read is async. A checked checkbox left inside the CLOSED dialog
    # can satisfy Playwright.check() before the new unchecked form is rendered.
    expect(page.locator('#editor')).to_be_visible()
    expect(page.locator('#editor-title')).to_have_text('이전 저장 복원')
    page.locator('#editor [name="confirm"]').check()
    confirm_save(page)

def fill_batch(row,quantity,date=None,inspection=None):
    row.locator('[name="quantity"]').fill(str(quantity))
    if date:
        row.locator('[name="dateType"]').select_option('consumption')
        row.locator('[name="markedUntil"]').fill(date)
    if inspection: row.locator('[name="nextInspection"]').fill(inspection)

def register(page,name,target,category,batches):
    page.locator('#tab-inventory').click()
    if not page.locator('#inventory-categories').is_visible():page.locator('[data-command="choose-item"]').click()
    page.locator('#inventory-categories [data-command="add"]').click()
    form=page.locator('#editor-form')
    form.locator('[name="name"]').fill(name)
    form.locator('#quick-details summary').click()
    form.locator('[name="category"]').select_option(category)
    form.locator('[name="target"]').fill(str(target))
    for index,values in enumerate(batches):
        if index: more_action(card(page,name),'add-batch')
        fill_batch(form.locator('[data-batch]'),*values)
        confirm_save(page)

def card(page,name='간편식'):
    return page.locator('.personal-item').filter(has=page.get_by_role('heading',name=name,exact=True))

def close_detail(page):
    dialog=page.locator('#item-detail')
    if dialog.is_visible(): dialog.locator('[data-close-dialog]').click()

def open_detail(item):
    page=item.page
    dialog=page.locator('#item-detail')
    if not dialog.is_visible(): item.locator('[data-detail]').click()
    return dialog

def more_action(item,mode):
    mode='pack' if mode=='refill' else mode
    open_detail(item).locator(f'[data-mode="{mode}"]').click()

def settings_page(page,key):
    close_detail(page)
    page.locator('#tab-settings').click()
    page.locator(f'[data-setting="{key}"]').click()

def backup(page):
    settings_page(page,"backup")
    expect(page.locator('#panel-settings')).to_be_visible()
    page.locator('#backup-panel').evaluate('(el)=>el.open=true')
    page.evaluate('()=>{window.bagTestObjectURL=URL.createObjectURL;URL.createObjectURL=function(blob){window.bagTestExportType=blob.type;return window.bagTestObjectURL.call(this,blob)}}')
    try:
        with page.expect_download() as download_info: page.locator('#export').click()
        assert page.evaluate('window.bagTestExportType')=='application/json;charset=utf-8'
    finally:
        page.evaluate('()=>{URL.createObjectURL=window.bagTestObjectURL;delete window.bagTestObjectURL}')
    download=download_info.value
    assert download.suggested_filename.endswith('.json')
    assert download.failure() is None
    raw=Path(download.path()).read_text(encoding='utf-8')
    page.locator('[data-nav="inventory"]').click()
    return raw

def select_backup(page,text):
    settings_page(page,"backup")
    page.locator('#backup-panel').evaluate('(el)=>el.open=true')
    page.locator('#import').set_input_files({'name':'test-backup.json','mimeType':'application/json','buffer':text.encode('utf-8')})

def apply_restore(page,text):
    select_backup(page,text)
    expect(page.locator('#editor')).to_be_visible()
    page.locator('#editor [name="confirm"]').check()
    confirm_save(page)

def no_overflow(page):
    dimensions=page.evaluate("""()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
      elements:[...document.querySelectorAll('*')].map(el=>({tag:el.tagName,id:el.id,cls:el.className,
      right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width}))
      .filter(el=>el.right>innerWidth+2)})""")
    dialog_ok=not page.locator('#editor').is_visible() or page.locator('#editor').evaluate('(el)=>el.scrollWidth<=el.clientWidth+2')
    if dimensions['scroll']>dimensions['width']+2 or not dialog_ok:
        page.screenshot(path=str(REPORT/f"overflow-{dimensions['width']}.png"),full_page=True)
        print('OVERFLOW_DIAGNOSTIC',json.dumps(dimensions,ensure_ascii=False),flush=True)
    assert dimensions['scroll']<=dimensions['width']+2,'page horizontal overflow'
    assert dialog_ok,'dialog horizontal overflow'

def check_more_screen(page,width):
    """Consolidated More tab retains backup, guidance, brand and changelog without rewriting stored data."""
    before=stored(page)
    assert page.locator('.bag-tabs [data-nav]').count()==3,'main navigation must remain three tabs'
    assert page.locator('.bag-tabs .ui-icon').count()==3,'all three tabs need useful icons'
    page.locator('#tab-settings').click()
    expect(page.locator('#settings-list button')).to_have_count(6)
    no_overflow(page)
    if width==390: page.screenshot(path=str(REPORT/'alpha-settings-more-390.png'))
    settings_page(page,'backup')
    expect(page.locator('#export')).to_be_visible()
    expect(page.locator('#import')).to_have_attribute('accept','.json,application/json')
    settings_page(page,'info')
    expect(page.locator('[data-setting-page=info]')).to_contain_text('2026.12')
    settings_page(page,'guide')
    for index,href in enumerate(['/knowledge/emergency-supplies-inventory/','/knowledge/']):
        link=page.locator('a.settings-link').nth(index)
        expect(link).to_have_attribute('href',href)
        assert link.get_attribute('target') in (None,'_self')
        link.click()
        assert urlsplit(page.url).path==href
        assert urlsplit(page.locator('link[rel=canonical]').get_attribute('href')).path==href
        if index==0:
            expect(page.locator('main article a[download]')).to_have_count(0)
            expect(page.get_by_role('link',name='생존가방에 기록하기')).to_have_attribute('href','/bag-lab/alpha.html')
        else: expect(page.locator('main h1')).to_have_text('재난 대처')
        page.go_back()
        settings_page(page,'guide')
    details=page.locator('[data-setting-page=guide] details').first
    details.locator('summary').click()
    expect(details).to_contain_text('실제 보유량')
    settings_page(page,'schedule')
    expect(page.locator('#lead-note')).to_contain_text('교체 검토일')
    page.locator('[data-command=settings]').click()
    expect(page.locator('#editor-title')).to_have_text('생존가방 설정')
    page.locator('#cancel').click()
    page.locator('#tab-bag').click()
    page.locator('.footer-settings').click()
    expect(page.locator('#settings-list')).to_be_visible()
    assert stored(page)==before
    page.locator('#tab-bag').click()

def check_guided_catalog(page,width):
    """Guidance can prefill a draft but cannot create actual inventory or change backups."""
    original=stored(page)
    expect(page.locator('#catalog-ready-count')).to_contain_text('0/')
    page.locator('#home-categories [data-guide-group="food"]').click()
    expect(page.locator('#catalog-panel')).to_be_visible()
    expect(page.locator('#catalog-items button')).to_have_count(7)
    food=page.locator('[data-guide-add="guide-26"]')
    food.click()
    expect(page.locator('#editor [name="name"]')).to_have_value('간편식')
    expect(page.locator('#editor [name="category"]')).to_have_value('food')
    expect(page.locator('#editor [name="target"]')).to_have_value('3')
    expect(page.locator('#editor [name="quantity"]')).to_have_value('3')
    expect(page.locator('[name="markedUntil"]')).to_be_focused()
    expect(page.locator('[name="noExpiry"]')).not_to_be_checked()
    assert stored(page)==original,'previewing a guide should never write stock'
    page.locator('#cancel').click()
    page.locator('#family-more').click()
    expect(page.locator('#family-count')).to_have_text('2명')
    food=page.locator('[data-guide-add="guide-26"]')
    food.click()
    expect(page.locator('#editor [name="target"]')).to_have_value('6')
    assert stored(page)==original,'family suggestions should not persist'
    page.locator('#cancel').click()
    page.locator('#family-less').click()
    page.locator('#sheet-close').click()
    page.locator('#home-categories [data-guide-group="documents"]').click()
    expect(page.locator('#sheet-title')).to_have_text('서류·연락')
    expect(page.locator('#catalog-items button')).to_have_count(6)
    page.locator('#sheet-close').click()
    page.locator('#home-categories [data-guide-group="food"]').click()
    no_overflow(page)
    if width==390: page.screenshot(path=str(REPORT/'alpha-guided-catalog-390.png'))
    page.keyboard.press('Escape')
    page.locator('[data-nav="bag"]').click()
    assert stored(page)==original

def check_batch_management(page):
    """Actual browser test: matching restock merges, deliberate separate restock stays,
    single-batch deletion requires confirmation and never removes the parent item."""
    original=stored(page)['bag']
    backup_before=backup(page)
    more_action(card(page),'refill')
    page.locator('#editor [name="quantity"]').fill('1')
    page.locator('#editor [name="markedUntil"]').fill('2028-03-31')
    confirm_save(page)
    food=stored(page)['bag']['items'][0]
    assert len(food['batches'])==3 and food['batches'][-1]['quantity']==3,'matching dates did not merge'
    undo_previous(page)
    assert stored(page)['bag']['items'][0]['orderedQuantity']==0
    apply_restore(page,backup_before)
    assert stored(page)['bag']==original,'recovery did not return original bag'

    more_action(card(page),'add-batch')
    fill_batch(page.locator('#editor [data-batch]'),1,'2028-03-31')
    confirm_save(page)
    separated=stored(page)['bag']
    assert len(separated['items'][0]['batches'])==4,'explicitly separated date created no new batch'
    item_card=card(page)
    buttons=open_detail(item_card).locator('[data-mode=edit-batch]')
    expect(buttons).to_have_count(4)
    buttons.last.click()
    page.locator('[data-remove-current]').click()
    expect(page.locator('#editor-title')).to_contain_text('묶음 4 삭제')
    page.locator('#cancel').click()
    assert stored(page)['bag']==separated,'canceled per-batch delete mutated data'
    buttons.last.click()
    page.locator('[data-remove-current]').click()
    page.locator('#editor [name="confirm"]').check()
    confirm_save(page)
    current=stored(page)['bag']
    assert len(current['items'])==5 and len(current['items'][0]['batches'])==3
    assert current['items'][0]['batches']==original['items'][0]['batches'],'single-batch delete changed other batches'
    apply_restore(page,backup_before)
    assert stored(page)['bag']==original,'test restore failed to preserve original bag'
    print('PASS per-batch merge/split/confirmed deletion and original JSON recovery')

def check_preset_visibility(browser,width,base):
    context=browser.new_context(viewport={'width':width,'height':844},locale='ko-KR',accept_downloads=True)
    try:
        page=context.new_page();ready(page,address(base))
        expect(page.locator('#preset-panel')).to_be_hidden();expect(page.locator('#first-card')).to_be_visible();no_overflow(page)
        empty=backup(page);assert json.loads(empty)['formatVersion']==1
        register(page,'가상 빈 재고 UI 시험품',1,'equipment',[(0,None,'2030-01-01')])
        registered=stored(page)
        page.locator('[data-nav="bag"]').click();expect(page.locator('#preset-panel')).to_be_hidden()
        page.reload(wait_until='networkidle');expect(page.locator('#preset-panel')).to_be_hidden()
        page.locator('[data-nav="inventory"]').click();page.locator('[data-command="presets"]:visible').click()
        expect(page.locator('#preset-panel')).to_be_visible();assert stored(page)==registered
        no_overflow(page)
        page.locator('#preset-panel [data-close-dialog]').click()
        page.locator('[data-nav="bag"]').click();expect(page.locator('#preset-panel')).to_be_hidden()
        apply_restore(page,empty);page.locator('[data-nav="bag"]').click();expect(page.locator('#first-card')).to_be_visible();expect(page.locator('#preset-panel')).to_be_hidden()
        undo_previous(page);assert stored(page)['bag']==registered['bag']
        page.locator('[data-nav="bag"]').click();expect(page.locator('#preset-panel')).to_be_hidden()
        page.locator('[data-nav="inventory"]').click()
        more_action(card(page,'가상 빈 재고 UI 시험품'),'delete')
        confirm_save(page)
        page.locator('[data-nav="bag"]').click();expect(page.locator('#first-card')).to_be_visible();expect(page.locator('#preset-panel')).to_be_hidden()
        assert stored(page)['bag']['items']==[]
        print(f'PASS {width}px empty/registered-zero-stock/re-entry/reload/restore/undo/last deletion preset visibility; JSON v1/download MIME preserved',flush=True)
    finally: context.close()

def run(browser,width,base):
    if width in (390,1280):check_picker(browser,base,width,REPORT)
    context=browser.new_context(viewport={'width':width,'height':844},locale='ko-KR',timezone_id='Asia/Seoul',accept_downloads=True)
    page=context.new_page();page.set_default_timeout(10000)
    errors=[];page.on('pageerror',lambda error: errors.append(str(error)))
    url=address(base);ready(page,url)
    expect(page.locator('#picker-heading')).to_have_text('무엇을 담을까요?')
    assert stored(page)['revision']==0 and stored(page)['bag']['items']==[]
    assert page.locator('#panel-inventory').is_hidden()
    no_overflow(page)
    check_more_screen(page,width)
    check_guided_catalog(page,width)
    register(page,'간편식',6,'food',[(4,'2027-04-30'),(2,'2027-12-31')])
    register(page,'생수',2,'water',[(2,'2027-05-31')])
    register(page,'손전등',1,'equipment',[(1,None,'2026-11-01')])
    register(page,'보조배터리',1,'equipment',[(1,None,'2026-11-15')])
    register(page,'위생티슈',2,'hygiene',[(2,'2027-07-01')])
    before=stored(page);assert len(before['bag']['items'])==5
    page.reload(wait_until='networkidle')
    expect(page.locator('.personal-item')).to_have_count(5)
    assert stored(page)==before,'refresh lost actual records'
    page.locator('[data-nav="inventory"]').click()
    more_action(card(page),'take')
    page.locator('#editor [name="quantity"]').fill('2')
    # Two synchronous submissions reproduce fast repeated taps, not two intended actions.
    page.locator('#editor-form').evaluate("form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));}")
    expect(page.locator('#editor')).not_to_be_visible()
    after=stored(page);food=after['bag']['items'][0]
    assert [b['quantity'] for b in food['batches']]==[2,2]
    assert after['revision']==before['revision']+1,'double submission wrote twice'
    expect(page.locator('#needs-count')).to_have_text('1')
    short_backup=backup(page)
    more_action(card(page),'refill')
    page.locator('#editor [name="quantity"]').fill('2')
    page.locator('#editor [name="markedUntil"]').fill('2028-03-31');no_overflow(page)
    if width==390: page.screenshot(path=str(REPORT/'alpha-mobile-refill.png'))
    confirm_save(page)
    check_batch_management(page)
    full=stored(page);food=full['bag']['items'][0]
    assert [(b['quantity'],b['markedUntil']) for b in food['batches']]==[(2,'2027-04-30'),(2,'2027-12-31'),(2,'2028-03-31')]
    expect(page.locator('#needs-count')).to_have_text('0')
    full_backup=backup(page)
    assert json.loads(full_backup)['bag']==full['bag']
    select_backup(page,short_backup)
    expect(page.locator('#editor')).to_be_visible()
    assert stored(page)==full,'import selection must not mutate before confirmation'
    page.locator('#cancel').click();assert stored(page)==full
    apply_restore(page,short_backup)
    expect(page.locator('#needs-count')).to_have_text('1')
    restored=stored(page);assert restored['bag']==json.loads(short_backup)['bag']
    apply_restore(page,short_backup)
    assert stored(page)==restored,'re-importing identical backup must not duplicate or rewrite'
    undo_previous(page)
    assert stored(page)['bag']==full['bag'],'previous snapshot did not restore exact pre-import state'
    stable=stored(page)
    malformed=['{',full_backup.replace('BAG-SIDE-01','OTHER'),full_backup.replace('2027-04-30','2027-02-30'),'x'*(1024*1024+1)]
    duplicate=json.loads(full_backup);duplicate['bag']['items'][0]['batches'][1]['id']=duplicate['bag']['items'][0]['batches'][0]['id']
    malformed.append(json.dumps(duplicate,ensure_ascii=False))
    for text in malformed:
        select_backup(page,text)
        expect(page.locator('#save-status')).to_contain_text('복원하지 않았습니다')
        assert stored(page)==stable,'invalid import changed the original'
    # Injection-shaped names are plain text, never HTML or script.
    hostile=json.loads(full_backup);hostile['bag']['items'][0]['name']='<img src=x onerror=alert(1)>'
    apply_restore(page,json.dumps(hostile,ensure_ascii=False))
    assert page.locator('.personal-item img').count()==0
    expect(page.get_by_role('heading',name='<img src=x onerror=alert(1)>',exact=True)).to_be_visible()
    apply_restore(page,full_backup)
    page.locator('[data-nav="bag"]').click()
    page.locator('.task-name').first.click()
    assert page.locator('#panel-inventory').is_visible()
    assert page.locator('.personal-item').evaluate_all('(els)=>els.some(el=>el===document.activeElement)')
    no_overflow(page)
    page.screenshot(path=str(REPORT/f'alpha-inventory-{width}.png'))
    page.locator('[data-nav="bag"]').click();no_overflow(page)
    page.screenshot(path=str(REPORT/f'alpha-home-{width}.png'))
    page.locator('[data-nav="bag"]').focus();page.keyboard.press('ArrowRight')
    expect(page.locator('[data-nav="inventory"]')).to_have_attribute('aria-selected','true')
    page.locator('[data-nav="settings"]').click();expect(page.locator('#panel-settings')).to_be_visible()
    # Browser storage remains functional with the already loaded page offline.
    context.set_offline(True)
    settings_page(page,'schedule')
    page.locator('[data-command="settings"]').click()
    page.locator('#editor [name="bagName"]').fill('오프라인 시험 가방')
    page.locator('#editor [name="rotationLeadDays"]').fill('30');confirm_save(page)
    assert stored(page)['bag']['bagName']=='오프라인 시험 가방'
    context.set_offline(False)
    # Deletes require confirmation; recovery copy makes the confirmed delete reversible.
    prior_delete=stored(page)['bag']
    more_action(card(page),'delete');page.locator('#cancel').click()
    assert stored(page)['bag']==prior_delete
    more_action(card(page),'delete');confirm_save(page)
    assert len(stored(page)['bag']['items'])==4
    undo_previous(page)
    assert stored(page)['bag']==prior_delete
    if width==390:
        faults(page,context,url)
    assert not errors,'browser JS errors: '+str(errors)
    context.close()
    print(f'PASS Alpha width={width}: register/refresh/6->4->6/double-tap/backup/restore/undo/invalid import/XSS/tabs/offline/delete')

def faults(page,context,url):
    # True multi-tab stale edit: old screen is not allowed to replace newer data.
    page2=context.new_page();ready(page2,url);page2.locator('[data-nav="inventory"]').click()
    more_action(card(page),'edit')
    more_action(card(page2),'edit')
    page.locator('#editor [name="target"]').fill('7');confirm_save(page)
    page2.locator('#editor [name="target"]').fill('8');page2.locator('#submit').click()
    expect(page2.locator('#editor-error')).to_contain_text('다른 탭')
    assert stored(page)['bag']['items'][0]['target']==7
    assert page2.locator('#editor [name="target"]').input_value()=='8','stale error discarded typed input'
    page2.close()
    # Throw after recovery-copy PUT, before current PUT; both writes must roll back.
    old=stored(page)
    previous=page.evaluate("async()=>(await import('./storage.mjs')).readRawRecord('previous')")
    page.evaluate("()=>{window.originalPut=IDBObjectStore.prototype.put; IDBObjectStore.prototype.put=function(v,k){if(k==='current')throw new DOMException('test quota failure','QuotaExceededError');return window.originalPut.call(this,v,k);};}")
    more_action(card(page),'edit');page.locator('#editor [name="target"]').fill('9');page.locator('#submit').click()
    expect(page.locator('#editor-error')).to_contain_text('quota')
    assert stored(page)==old,'quota failure changed current'
    assert page.evaluate("async()=>(await import('./storage.mjs')).readRawRecord('previous')")==previous,'quota failure changed recovery copy'
    page.evaluate('()=>{IDBObjectStore.prototype.put=window.originalPut;delete window.originalPut;}');page.locator('#cancel').click()
    # Two concurrent writes at same revision: transactional winner + explicit conflict.
    result=page.evaluate("""async()=>{const m=await import('./storage.mjs'),r=await m.readBag();const a={...r.bag,bagName:'transaction A'},b={...r.bag,bagName:'transaction B'};return (await Promise.allSettled([m.saveBag(a,r.revision),m.saveBag(b,r.revision)])).map(x=>x.status==='fulfilled'?'OK':x.reason.code);} """)
    assert sorted(result)==['OK','STALE']
    # Future stored schema is preserved byte-for-byte, never replaced with samples.
    raw=stored(page);raw['bag']['schemaVersion']=999
    page.evaluate("""raw=>new Promise((resolve,reject)=>{const r=indexedDB.open('bag-side-01-alpha',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction('records','readwrite');tx.objectStore('records').put(raw,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};r.onerror=()=>reject(r.error);})""",raw)
    page.reload(wait_until='networkidle')
    expect(page.locator('#load-error')).to_be_visible()
    expect(page.locator('[data-command="add"]').first).to_be_disabled()
    expect(page.locator('#needs-count')).to_have_text('—')
    assert page.evaluate("async()=>(await import('./storage.mjs')).readRawRecord()")==raw
    with page.expect_download() as download_info: page.locator('#raw-export').click()
    assert json.loads(Path(download_info.value.path()).read_text(encoding='utf-8'))==raw
    print('PASS fault boundaries: stale tab / aborted quota transaction / concurrent write / future schema preserved / raw recovery export')

def persistent_reopen(p,base,executable):
    with TemporaryDirectory(prefix='bag-alpha-profile-') as profile:
        args={'headless':True,'args':['--no-sandbox'],'viewport':{'width':390,'height':844},'locale':'ko-KR'}
        if executable: args['executable_path']=executable
        ctx=p.chromium.launch_persistent_context(profile,**args)
        page=ctx.pages[0];ready(page,address(base));register(page,'재실행 확인품',1,'equipment',[(1,None,'2027-01-01')]);original=stored(page);ctx.close()
        ctx=p.chromium.launch_persistent_context(profile,**args)
        page=ctx.pages[0];ready(page,address(base));assert stored(page)==original;ctx.close()
    print('PASS browser process close/reopen retains exact IndexedDB record')

def denied_storage(browser,base):
    context=browser.new_context();page=context.new_page()
    page.add_init_script("Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('test storage denied','SecurityError')}})")
    page.goto(address(base),wait_until='networkidle')
    expect(page.locator('#load-error')).to_be_visible()
    expect(page.locator('#needs-count')).to_have_text('—')
    expect(page.locator('[data-command="add"]').first).to_be_disabled()
    context.close();print('PASS denied storage: no fake empty/saved state')

def verify_preview(base,expected):
    from bag_side_remote import verify_remote
    return verify_remote(base,expected)

def check_refill_flow(browser,base):
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        page=ctx.new_page()
        ready(page,address(base))
        page.locator('#home-categories [data-guide-group="food"]').click()
        page.locator('[data-guide-add="guide-25"]').click()
        expect(page.locator('[name="unitChoice"]').first).to_be_hidden()
        page.get_by_role('button',name='수량 늘리기').click()
        expect(page.locator('[name="quantity"]')).to_have_value('3')
        page.get_by_role('button',name='수량 줄이기').click()
        page.get_by_role('button',name='수량 줄이기').click()
        page.locator('[name="noExpiry"]').check()
        confirm_save(page)
        page.locator('[data-guide-add="guide-25"]').click()
        more_action(card(page,'생수 500mL'),'take')
        expect(page.locator('#needs-count')).to_have_text('1')
        close_detail(page)
        page.locator('#tab-bag').click()
        page.locator('.status-chips [data-filter=short]').click()
        expect(page.locator('.personal-item')).to_have_count(1)
        more_action(card(page,'생수 500mL'),'pack')
        expect(page.locator('#needs-count')).to_have_text('0')
        close_detail(page)
        page.reload()
        expect(page.locator('#needs-count')).to_have_text('0')
        item=stored(page)['bag']['items'][0]
        assert item['target']==1 and sum(b['quantity'] for b in item['batches'])==1
        for nav in ['inventory','settings','bag']:
            page.locator(f'[data-nav="{nav}"]').click()
            expect(page.locator('.site-home')).to_be_visible()

def check_flashlight_flow(browser,base):
    location='현관 신발장 위쪽 칸 <왼쪽>'
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        app=ctx.new_page()
        app.goto(base+'/knowledge/apartment-power-outage-scope-check/')
        app.get_by_role('link',name='평소 손전등 점검 기록하기').click()
        expect(app.locator('#editor')).to_be_visible()
        assert stored(app)['bag']['items']==[]
        no_overflow(app)
        app.screenshot(path=str(REPORT/'flashlight-editor-390.png'))
        app.get_by_label('손전등 보관 위치').fill(location)
        app.get_by_role('button',name='점검 기록 저장').click()
        detail=app.locator('#item-detail')
        expect(detail).to_contain_text(location)
        expect(detail).to_contain_text('점등 미확인')
        expect(detail.get_by_label('현재 수량')).to_have_text('0개')
        app.close()

        app=ctx.new_page()
        app.goto(base+'/knowledge/bag/flashlight/')
        app.get_by_role('link',name='손전등 점검 기록하기').click()
        detail=app.locator('#item-detail')
        expect(detail).to_contain_text(location)
        detail.get_by_role('button',name='점검 기록 수정').click()
        expect(app.get_by_label('손전등 보관 위치')).to_have_value(location)
        app.get_by_label('이번에 직접 켜서 불빛을 확인했어요').check()
        app.get_by_role('button',name='점검 기록 저장').click()
        expect(detail).to_contain_text('직접 켜 봄')
        expect(detail.get_by_label('현재 수량')).to_have_text('0개')
        app.reload()
        expect(detail).to_contain_text('직접 켜 봄')
        expect(detail).to_contain_text(location)
        app.screenshot(path=str(REPORT/'flashlight-saved-390.png'))

    with browser.new_context(viewport={'width':320,'height':740}) as ctx:
        page=ctx.new_page()
        ready(page,address(base))
        register(page,'손전등',1,'equipment',[(1,None,'2027-01-01')])
        original=stored(page)['bag']['items'][0]
        page.goto(address(base)+'?check=flashlight')
        expect(page.locator('#editor')).to_be_visible()
        page.get_by_label('손전등 보관 위치').fill(location)
        page.get_by_label('이번에 직접 켜서 불빛을 확인했어요').check()
        confirm_save(page)
        more_action(card(page,'손전등'),'edit')
        page.get_by_label('내 목표 수량').fill('2')
        confirm_save(page)
        items=stored(page)['bag']['items']
        assert len(items)==1 and items[0]['id']==original['id']
        assert items[0]['batches']==original['batches']
        assert items[0]['flashlightCheck']['location']==location
        assert items[0]['flashlightCheck']['checkedAt']
    print('PASS flashlight from both guides: position and lighting survive reopen; existing stock and dates preserved')

def main():
    base=os.environ.get('BAG_LAB_BASE_URL','http://127.0.0.1:8924')
    expected=os.environ.get('BAG_LAB_EXPECTED_SHA');http=None
    if expected: verify_preview(base,expected)
    elif os.environ.get('BAG_LAB_BASE_URL'): raise RuntimeError('Remote testing requires BAG_LAB_EXPECTED_SHA; Production is not a test target.')
    else:
        http=ThreadingHTTPServer(('127.0.0.1',8924),partial(QuietHTTP,directory=str(ROOT)))
        Thread(target=http.serve_forever,daemon=True).start()
    REPORT.mkdir(parents=True,exist_ok=True)
    executable=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE')
    try:
        with sync_playwright() as p:
            kwargs={'headless':True,'args':['--no-sandbox']}
            if executable: kwargs['executable_path']=executable
            browser=p.chromium.launch(**kwargs)
            try:
                check_refill_flow(browser,base)
                check_flashlight_flow(browser,base)
                for width in (320,390,1280):
                    check_preset_visibility(browser,width,base)
                    run(browser,width,base)
                denied_storage(browser,base)
            finally: browser.close()
            persistent_reopen(p,base,executable)
    finally:
        if http: http.shutdown();http.server_close()
    print('PASS BAG-SIDE-01 local/backup Alpha browser gate')
if __name__=='__main__': main()
