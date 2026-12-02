(function () {
  // --- Log Capture Buffer ---
  let storedLogs = [];
  try {
    const raw = sessionStorage.getItem('ssv_console_logs');
    if (raw) storedLogs = JSON.parse(raw);
  } catch (_) {}
  window.consoleLogs = storedLogs;
  const maxLogs = 1000;
  
  function capture(level, args) {
    const time = new Date().toISOString();
    const message = args.map(arg => {
      if (arg instanceof Error) return arg.stack || arg.message;
      if (typeof arg === 'object') {
        try { return JSON.stringify(arg); } catch { return String(arg); }
      }
      return String(arg);
    }).join(' ');
    window.consoleLogs.push({ time, level, message });
    if (window.consoleLogs.length > maxLogs) {
      window.consoleLogs.shift();
    }
    try {
      sessionStorage.setItem('ssv_console_logs', JSON.stringify(window.consoleLogs));
    } catch (_) {}
  }

  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const originalInfo = console.info;

  console.log = function(...args) {
    capture('LOG', args);
    originalLog.apply(console, args);
  };
  console.info = function(...args) {
    capture('INFO', args);
    originalInfo.apply(console, args);
  };
  console.warn = function(...args) {
    capture('WARN', args);
    originalWarn.apply(console, args);
  };
  console.error = function(...args) {
    capture('ERROR', args);
    originalError.apply(console, args);
  };

  // --- Banner ---
  const bannerStyle = document.createElement('style');
  bannerStyle.textContent = '#serverBanner{display:none;width:100%;background:#e03030;color:#fff;text-align:center;font-size:13px;padding:8px 16px;font-family:monospace;letter-spacing:0.05em;flex-shrink:0;}';
  document.head.appendChild(bannerStyle);

  const banner = document.createElement('div');
  banner.id = 'serverBanner';
  banner.textContent = '⚠ Strežnik nedosegljiv';
  document.addEventListener('DOMContentLoaded', () => document.body.prepend(banner));

  function showBanner()  { banner.style.display = 'block'; }
  function hideBanner()  { banner.style.display = 'none';  }

  // --- Global error handlers ---
  window.onerror = function (msg, src, line, col, err) {
    console.error('[error-guard] JS error:', msg, src, line, col, err);
    if (typeof showToast === 'function') showToast('Prišlo je do napake. Prosimo, osvežite stran.');
    return true;
  };

  window.onunhandledrejection = function (event) {
    console.error('[error-guard] Unhandled rejection:', event.reason);
    if (typeof showToast === 'function') showToast('Napaka pri operaciji. Poskusite znova.');
  };

  // --- Fetch wrapper ---
  const _fetch = window.fetch.bind(window);

  // Attempt silent token refresh. Returns new token string on success, null on failure.
  async function _tryRefresh(stored) {
    if (!stored || localStorage.getItem('ssv_token') !== stored) return null;
    try {
      const r = await _fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + stored }
      });
      if (!r.ok) return null;
      const { token } = await r.json();
      if (localStorage.getItem('ssv_token') !== stored) return null;
      localStorage.setItem('ssv_token', token);
      return token;
    } catch {
      return null;
    }
  }

  window.fetch = async function (input, init) {
    const doRequest = (overrideInit) => _fetch(input, overrideInit ?? init);
    let res;
    try {
      res = await doRequest();
    } catch (e) {
      if (typeof showToast === 'function') showToast('Ni internetne povezave.');
      throw e;
    }

    // Retry once on server errors (gateway/upstream restart race)
    if ([502, 503, 504].includes(res.status)) {
      await new Promise(r => setTimeout(r, 4000)); // 4s gives backend more time to restart
      try {
        res = await doRequest();
      } catch (e) {
        if (typeof showToast === 'function') showToast('Ni internetne povezave.');
        throw e;
      }
    }

    // On 401, try a silent token refresh and retry the original request once.
    // Skip this for auth routes themselves to avoid infinite loops.
    const url = typeof input === 'string' ? input : (input.url || '');
    if (res.status === 401 && !url.includes('/api/auth/')) {
      const stored = localStorage.getItem('ssv_token');
      const headers = new Headers(init?.headers ?? (typeof input === 'string' ? undefined : input.headers));
      // Never replay an old account's write with a different login's token.
      if (!stored || headers.get('Authorization') !== 'Bearer ' + stored) return res;
      const newToken = await _tryRefresh(stored);
      if (newToken) {
        headers.set('Authorization', 'Bearer ' + newToken);
        const newInit = { ...(init || {}), headers };
        try {
          res = await doRequest(newInit);
        } catch (e) {
          if (typeof showToast === 'function') showToast('Ni internetne povezave.');
          throw e;
        }
      } else if (localStorage.getItem('ssv_token') === stored) {
        // Refresh failed for the current session; signal app to log out
        localStorage.removeItem('ssv_token');
        window.dispatchEvent(new Event('ssv:logout'));
      }
    }

    if (res && res.ok && missedChecks > 0) {
      missedChecks = 0;
      hideBanner();
    }

    return res;
  };

  // --- Watchdog ---
  let missedChecks = 0;
  let _tabWasHidden = false; // true if tab went hidden between two watchdog ticks

  async function _healthCheck(fromInterval) {
    if (document.hidden) { _tabWasHidden = true; return; } // skip while hidden
    if (navigator.onLine === false) { _tabWasHidden = true; return; } // skip if browser is offline
    
    const tryCheck = async () => {
      try {
        const r = await _fetch('/api/health', { cache: 'no-store' });
        return r.ok;
      } catch {
        return false;
      }
    };

    const ok = await tryCheck();
    if (ok) {
      missedChecks = 0;
      _tabWasHidden = false;
      hideBanner();
      return;
    }

    // If first check failed, wait 3 seconds and try one more time quietly (filters out network reattach drops)
    setTimeout(async () => {
      if (document.hidden || navigator.onLine === false) return;
      const retryOk = await tryCheck();
      if (retryOk) {
        missedChecks = 0;
        _tabWasHidden = false;
        hideBanner();
      } else {
        if (!_tabWasHidden) missedChecks++;
        _tabWasHidden = false;
        if (missedChecks >= 3) showBanner();
      }
    }, 3000);
  }

  window.startWatchdog = function () {
    // Check once on startup
    _healthCheck(false);

    // When tab becomes visible: reset hidden flag and recheck
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) { _tabWasHidden = true; return; }
      _tabWasHidden = false;
      try {
        const r = await _fetch('/api/health', { cache: 'no-store' });
        if (r.ok) { missedChecks = 0; hideBanner(); }
      } catch {}
    });

    // Check immediately when coming back online
    window.addEventListener('online', () => {
      _healthCheck(false);
    });
  };

  // --- Safe storage ---
  const memStore = new Map();
  function makeStorage(store) {
    return {
      get(key) {
        try { return store.getItem(key); } catch { return memStore.get(key) ?? null; }
      },
      set(key, val) {
        try { store.setItem(key, val); } catch { memStore.set(key, val); }
      },
      remove(key) {
        try { store.removeItem(key); } catch { memStore.delete(key); }
      }
    };
  }
  let _ls, _ss;
  try { localStorage.getItem('__test__'); _ls = localStorage; } catch { _ls = null; }
  try { sessionStorage.getItem('__test__'); _ss = sessionStorage; } catch { _ss = null; }

  window.safeStorage = {
    local: _ls ? makeStorage(_ls) : { get: k => memStore.get('l:'+k) ?? null, set: (k,v) => memStore.set('l:'+k,v), remove: k => memStore.delete('l:'+k) },
    session: _ss ? makeStorage(_ss) : { get: k => memStore.get('s:'+k) ?? null, set: (k,v) => memStore.set('s:'+k,v), remove: k => memStore.delete('s:'+k) }
  };

  // --- iOS viewport fix ---
  function setVh() {
    document.documentElement.style.setProperty('--real-vh', (window.innerHeight * 0.01) + 'px');
  }
  setVh();
  window.addEventListener('resize', setVh);
})();
