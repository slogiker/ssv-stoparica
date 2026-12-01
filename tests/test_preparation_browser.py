"""Browser integration: run with a local frontend server on port 28491."""
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.goto('http://127.0.0.1:28491/', wait_until='domcontentloaded')
    page.evaluate("sessionStorage.setItem('ssv_bwarn','1'); localStorage.clear()")
    page.reload(wait_until='domcontentloaded')
    page.evaluate('openSettings()')
    assert page.locator('#pripravaDuration').input_value() == '60'
    page.locator('#pripravaDuration').fill('425')
    page.locator('#pripravaDuration').dispatch_event('change')
    assert page.locator('#pripravaDurationDisplay').inner_text() == '7:05'
    page.evaluate("setDisc('letna')")
    assert page.locator('#pripravaDuration').input_value() == '180'
    page.evaluate("setDisc('zimska')")
    page.reload(wait_until='domcontentloaded')
    assert page.locator('#pripravaDurationDisplay').inner_text() == '7:05'
    page.set_viewport_size({'width': 844, 'height': 390})
    assert page.locator('#lsPripravaDurationDisplay').is_visible()
    assert page.locator('#lsPripravaDurationDisplay').inner_text() == '7:05'
    page.evaluate("pripravaOn = true; showBleConfirm = async () => true; unlockAudio = () => {}; previewPrepCue = () => {}; handleStart()")
    page.wait_for_function("document.getElementById('lsTimer').textContent.startsWith('07:')")
    assert page.locator('#timerMain').inner_text().startswith('07:')
    page.evaluate('cancelAudio(); resetPripravaDuration()')
    assert page.locator('#lsPripravaDurationDisplay').inner_text() == '1:00'
    browser.close()
print('browser preparation integration passed')
