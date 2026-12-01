import functools
import http.server
import threading
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "frontend"

class HistoryUX(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.p = sync_playwright().start()
        cls.browser = cls.p.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.p.stop(); cls.server.shutdown(); cls.server.server_close()
    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 390, "height": 700})
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
    def tearDown(self):
        self.context.close()
    def test_stats_initializes_with_saved_filter(self):
        self.page.add_init_script("sessionStorage.setItem('ssv_hv_filters', JSON.stringify({disc:'zimska'})); localStorage.setItem('ssv_h', JSON.stringify([{id:1, datumIso:'2026-01-01T10:00:00Z', ms:12000, disc:'zimska', ekipa:'A'}]));")
        self.page.goto(self.url + '/stats.html')
        self.page.wait_for_timeout(200)
        self.assertEqual(self.errors, [])
        self.assertEqual(self.page.locator('#hvCount').inner_text(), '1')
    def test_failed_delete_keeps_result_and_selection(self):
        self.page.add_init_script("localStorage.setItem('ssv_token','test');")
        self.page.route('**/api/runs', lambda route: route.fulfill(json=[{'id':1,'datum':'2026-01-01T10:00:00Z','cas_s':12,'disciplina':'zimska','ekipa':'A'}]))
        self.page.route('**/api/runs/1', lambda route: route.fulfill(status=500, body='failure'))
        self.page.on('dialog', lambda dialog: dialog.accept())
        self.page.goto(self.url + '/history.html')
        self.page.locator('.hv-run-item').wait_for()
        self.page.locator('.hv-run-hover-del').click(force=True)
        self.page.wait_for_timeout(200)
        self.assertEqual(self.page.locator('.hv-run-item').count(), 1)
        self.assertEqual(self.errors, [])

    def test_batch_partial_failure_and_cancel(self):
        self.page.add_init_script("localStorage.setItem('ssv_token','test');")
        self.page.route('**/api/runs', lambda route: route.fulfill(json=[{'id':i,'datum':'2026-01-01T10:00:00Z','cas_s':12,'disciplina':'zimska','ekipa':'A'} for i in [1,2]]))
        self.page.route('**/api/runs/*', lambda route: route.fulfill(status=204 if route.request.url.endswith('/1') else 500))
        self.page.goto(self.url + '/history.html')
        self.page.locator('.hv-run-item').first.wait_for()
        self.assertEqual(self.page.locator('#hvTbCount').inner_text(), 'Označenih: 0 / 2')
        self.page.locator('#hvSelectAllBtn').click()
        self.page.once('dialog', lambda d: d.dismiss())
        self.page.locator('#hvDeleteSelectedBtn').click()
        self.assertEqual(self.page.locator('.hv-run-item').count(), 2)
        self.page.once('dialog', lambda d: d.accept())
        self.page.locator('#hvDeleteSelectedBtn').click()
        self.page.wait_for_function("document.querySelectorAll('.hv-run-item').length === 1")
        self.assertEqual(self.page.locator('.hv-run-item').first.get_attribute('data-id'), '2')
        self.assertIn('Označenih: 1 / 1', self.page.locator('#hvTbCount').inner_text())
        self.assertEqual(self.errors, [])

    def test_mobile_scroll_and_filter_reset(self):
        self.page.add_init_script("localStorage.setItem('ssv_h',JSON.stringify(Array.from({length:40},(_,i)=>({id:i+1,datumIso:'2026-01-01T10:00:00Z',ms:12000,disc:'zimska',ekipa:'A'}))));")
        self.page.goto(self.url + '/history.html')
        self.page.locator('.hv-run-item').first.wait_for()
        self.page.locator('#hvRuns').evaluate('(el) => el.scrollTop = el.scrollHeight')
        self.assertGreater(self.page.locator('#hvRuns').evaluate('(el) => el.scrollTop'), 0)
        self.page.get_by_role('button', name='Filtri').click()
        self.page.locator('#filterOverlay [data-disc="letna"]').click()
        self.page.locator('#filterOverlay .panel-close').click()
        self.assertEqual(self.page.locator('.hv-run-item').count(), 0)
        self.page.get_by_role('button', name='Ponastavi filtre').click()
        self.assertEqual(self.page.locator('.hv-run-item').count(), 40)
        self.assertEqual(self.errors, [])

if __name__ == '__main__': unittest.main()
