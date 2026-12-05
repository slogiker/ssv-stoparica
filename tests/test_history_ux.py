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
    def test_history_defaults_to_all_dates_grouped_by_local_day(self):
        self.page.add_init_script("""localStorage.setItem('ssv_h', JSON.stringify([
          {id: 1, datumIso: new Date(2026, 0, 1, 23, 45).toISOString(), ms: 12000, disc: 'zimska', ekipa: 'A'},
          {id: 2, datumIso: new Date(2026, 0, 2, 0, 15).toISOString(), ms: 13000, disc: 'letna', ekipa: 'B'},
          {id: 3, datumIso: new Date(2026, 0, 2, 9, 0).toISOString(), ms: 14000, disc: 'zimska', ekipa: 'A'}
        ]));""")
        self.page.goto(self.url + '/history.html')
        groups = self.page.locator('#hvRuns .hv-category')
        self.assertEqual(groups.evaluate_all('(els) => els.map(el => el.dataset.key)'), ['2026-01-02', '2026-01-01'])
        self.assertEqual(self.page.locator('.hv-run-item:visible').evaluate_all('(els) => els.map(el => el.dataset.id)'), ['3', '2'])
        self.page.locator('[data-key="2026-01-01"] .hv-cat-header').click()
        self.assertEqual(self.page.locator('.hv-run-item:visible').count(), 3)
        self.page.get_by_role('button', name='Filtri').click()
        self.page.locator('#filterOverlay [data-sort="best"]').click()
        self.page.locator('#filterOverlay .panel-close').click()
        self.assertEqual(groups.count(), 0)
        self.assertEqual(self.page.locator('.hv-run-item:visible').evaluate_all('(els) => els.map(el => el.dataset.id)'), ['1', '2', '3'])
        self.assertEqual(self.errors, [])
    def test_corrupt_guest_history_does_not_break_stats(self):
        self.page.add_init_script("localStorage.setItem('ssv_h', '{broken');")
        self.page.goto(self.url + '/stats.html')
        self.assertEqual(self.page.locator('#hvCount').inner_text(), '0')
        self.assertEqual(self.page.evaluate("localStorage.getItem('ssv_h')"), '{broken')
        self.assertEqual(self.errors, [])

    def test_corrupt_guest_history_does_not_stop_the_stopwatch(self):
        self.page.add_init_script("""localStorage.setItem('ssv_h', '{broken');
          localStorage.setItem('ssv_ble_noshow', '1');
          sessionStorage.setItem('ssv_bwarn', '1');""")
        self.page.goto(self.url + '/')
        self.page.locator('#startBtn').click()
        self.page.wait_for_function("!document.getElementById('stopBtn').disabled", timeout=2000)
        self.assertEqual(self.page.evaluate("localStorage.getItem('ssv_h')"), '{broken')
        self.assertEqual(self.errors, [])

    def test_invalid_cached_row_does_not_hide_valid_history(self):
        self.page.add_init_script("""localStorage.setItem('ssv_h', JSON.stringify([
          null, {id: 2, datumIso: 9000000000000000, ms: 14000, ekipa: 'Bad date'},
          {id: 3, datumIso: '2026-01-02T09:00:00Z', ms: 14000, ekipa: 'Valid team'}
        ]));""")
        self.page.goto(self.url + '/history.html')
        self.page.locator('.hv-run-item[data-id="3"]').wait_for(state='attached', timeout=2000)
        self.assertEqual(self.errors, [])

    def test_stats_displays_results_when_filter_persistence_fails(self):
        self.page.add_init_script("""localStorage.setItem('ssv_h', JSON.stringify([
          {id: 3, datumIso: '2026-01-02T09:00:00Z', ms: 14000, ekipa: 'Valid team'}
        ]));
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'ssv_hv_filters') throw new DOMException('Storage full', 'QuotaExceededError');
          return setItem.call(this, key, value);
        };""")
        self.page.goto(self.url + '/stats.html')
        self.assertEqual(self.page.locator('#hvCount').inner_text(), '1')
        self.assertEqual(self.errors, [])

    def test_stats_initializes_with_saved_filter(self):
        self.page.add_init_script("sessionStorage.setItem('ssv_hv_filters', JSON.stringify({disc:'zimska'})); localStorage.setItem('ssv_h', JSON.stringify([{id:1, datumIso:'2026-01-01T10:00:00Z', ms:12000, disc:'zimska', ekipa:'A'}]));")
        self.page.goto(self.url + '/stats.html')
        self.page.wait_for_timeout(200)
        self.assertEqual(self.errors, [])
        self.assertEqual(self.page.locator('#hvCount').inner_text(), '1')
    def test_stats_sheets_opens_destination_and_exposes_copy_rows(self):
        self.page.add_init_script("localStorage.setItem('ssv_h', JSON.stringify([{id:701, datumIso:'2026-01-02T10:00:00Z', ms:12345, disc:'letna', ekipa:'Preizkus Č'}]));")
        url = 'https://sheets.google.com/create'
        self.context.route(url, lambda route: route.fulfill(body='Sheets test destination'))
        self.page.goto(self.url + '/stats.html')
        self.page.locator('.hv-export-menu summary').click()
        with self.context.expect_page(timeout=2500) as popup:
            self.page.get_by_role('button', name='Google Sheets').click()
        popup.value.wait_for_url(url)
        self.assertIn('Preizkus Č', self.page.locator('#historySheetsRows').input_value())
        self.assertTrue(self.page.locator('#historySheetsFallback').is_visible())
        self.assertEqual(self.errors, [])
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

    def test_guest_import_survives_reload_after_server_saves_but_response_fails(self):
        token = 'header.eyJpZCI6MX0.signature'
        self.page.route('**/api/auth/login', lambda r: r.fulfill(json={'token': token, 'ime': 'Fixture'}))
        self.page.route('**/api/devices', lambda r: r.fulfill(json=[]))
        saved = {}
        attempted = []

        def runs(route):
            if route.request.method != 'POST':
                return route.fulfill(json=list(saved.values()))
            data = route.request.post_data_json
            key = data.get('request_id') or f'unkeyed-{len(attempted)}'
            attempted.append(key)
            row = saved.setdefault(key, {**data, 'id': len(saved) + 1, 'datum': '2026-01-01T10:00:00Z'})
            if len(attempted) == 1:
                return route.fulfill(status=500, json={'napaka': 'Response relay failed after commit'})
            return route.fulfill(json=row)

        self.page.route('**/api/runs', runs)
        self.page.add_init_script("""sessionStorage.setItem('ssv_bwarn', '1');
          if (!sessionStorage.getItem('seeded')) {
            localStorage.setItem('ssv_h', JSON.stringify([{id:1, ms:12000, disc:'zimska', ekipa:'A'}]));
            sessionStorage.setItem('seeded', '1');
          }""")
        self.page.goto(self.url + '/')
        self.page.evaluate("() => { void doLogin('fixture', 'fixture'); }")
        self.page.get_by_role('button', name='Da, prenesi').click()
        self.page.wait_for_function("document.body.textContent.includes('rezultatov čaka na prenos')")
        self.page.reload()
        self.page.get_by_role('button', name='Da, prenesi').click()
        self.page.wait_for_function("!localStorage.getItem('ssv_pending_import_1')")
        self.assertEqual(len(attempted), 2)
        self.assertEqual(len(saved), 1)
        self.assertEqual(self.errors, [])

    def test_stale_unauthorized_request_does_not_refresh_as_current_account(self):
        self.page.route('**/api/runs', lambda r: r.fulfill(status=401, json={}))
        self.page.goto(self.url + '/history.html')
        refresh_requests = []
        self.page.route('**/api/auth/refresh', lambda r: (refresh_requests.append(r.request), r.fulfill(json={'token':'new-token'})))
        status = self.page.evaluate("""async () => {
          localStorage.setItem('ssv_token', 'other-account');
          const r = await fetch('/api/runs', {method:'POST', headers:{Authorization:'Bearer old-account'}});
          return r.status;
        }""")
        self.assertEqual(status, 401)
        self.assertEqual(refresh_requests, [])
        self.assertEqual(self.page.evaluate("localStorage.getItem('ssv_token')"), 'other-account')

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
        toolbar_y = self.page.locator('#hvTbCount').bounding_box()['y']
        self.page.locator('#hvRuns').hover()
        self.page.mouse.wheel(0, 500)
        self.page.wait_for_function("document.getElementById('hvRuns').scrollTop > 0")
        self.assertEqual(self.page.locator('#hvTbCount').bounding_box()['y'], toolbar_y)
        self.page.get_by_role('button', name='Filtri').click()
        self.page.locator('#filterOverlay [data-disc="letna"]').click()
        self.page.locator('#filterOverlay .panel-close').click()
        self.assertEqual(self.page.locator('.hv-run-item').count(), 0)
        self.page.get_by_role('button', name='Ponastavi filtre').click()
        self.assertEqual(self.page.locator('.hv-run-item').count(), 40)
        self.assertEqual(self.errors, [])

if __name__ == '__main__': unittest.main()
