import functools, http.server, threading, unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / 'frontend'
FIXTURES = [
    {'id': 1, 'datum': '2026-01-01 10:00:00', 'cas_s': 12, 'disciplina': 'zimska', 'ekipa': 'A'},
    {'id': 2, 'datum': '2026-01-02T10:00:00.000Z', 'cas_s': 13, 'disciplina': 'letna', 'ekipa': 'B'},
]
class SyncVisibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'
        cls.p = sync_playwright().start(); cls.browser = cls.p.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.p.stop(); cls.server.shutdown(); cls.server.server_close()
    def setUp(self):
        self.context = self.browser.new_context(); self.page = self.context.new_page(); self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.add_init_script("localStorage.setItem('ssv_token','test'); localStorage.setItem('ssv_user','Test'); sessionStorage.setItem('ssv_bwarn','1');")
    def tearDown(self): self.context.close()
    def test_startup_reload_and_history_filters(self):
        self.page.route('**/api/runs', lambda route: route.fulfill(json=FIXTURES))
        self.page.route('**/api/devices', lambda route: route.fulfill(json=[]))
        self.page.goto(self.url + '/index.html')
        self.page.wait_for_function("JSON.parse(localStorage.getItem('ssv_h') || '[]').length === 2")
        self.page.reload(); self.page.wait_for_function("JSON.parse(localStorage.getItem('ssv_h') || '[]').length === 2")
        self.page.evaluate("sessionStorage.setItem('ssv_hv_filters', JSON.stringify({period:'all',disc:'letna',team:'all',sort:'index'}))")
        self.page.goto(self.url + '/history.html')
        self.page.wait_for_function("document.querySelectorAll('.hv-run-item').length === 1")
        self.assertIn('B', self.page.locator('.hv-run-item').inner_text())
        self.page.evaluate('resetHvFilters()')
        self.assertEqual(self.page.locator('.hv-run-item').count(), 2)
        self.assertEqual(self.errors, [])
    def test_history_network_failure_displays_cached_runs(self):
        self.page.add_init_script("localStorage.setItem('ssv_h', JSON.stringify([{id:9,datumIso:'2026-01-01T10:00:00Z',ms:12000,time:'00:12.00',disc:'zimska',ekipa:'Cached'}]));")
        self.page.route('**/api/runs', lambda route: route.fulfill(status=500, body='failure'))
        self.page.goto(self.url + '/history.html')
        self.page.wait_for_timeout(300)
        self.assertEqual(self.page.locator('.hv-run-item').count(), 1)
        self.assertIn('Cached', self.page.locator('.hv-run-item').inner_text())
        self.assertEqual(self.errors, [])
if __name__ == '__main__': unittest.main()
