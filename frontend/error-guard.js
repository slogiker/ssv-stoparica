(function () {
  // --- Log Capture Buffer ---
  let storedLogs = [];
  try {
    const raw = sessionStorage.getItem('ssv_console_logs');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) storedLogs = parsed;
    }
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
  async function _tryRefresh(token) {
    if (safeStorage.local.get('ssv_token') !== token) return {};
    try {
      const r = await _fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token }
      });
      if (!r.ok) return { expired: r.status === 401 };
      const data = await r.json();
      if (typeof data.token !== 'string') return {};
      if (safeStorage.local.get('ssv_token') === token) safeStorage.local.set('ssv_token', data.token);
      return { nextToken: data.token };
    } catch {
      return {};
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
    const requestHeaders = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const token = requestHeaders.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (res.status === 401 && token && !url.includes('/api/auth/')) {
      const { nextToken, expired } = await _tryRefresh(token);
      if (nextToken && safeStorage.local.get('ssv_token') === nextToken) {
        requestHeaders.set('Authorization', 'Bearer ' + nextToken);
        const newInit = {
          ...(init || {}),
          headers: requestHeaders
        };
        try {
          res = await doRequest(newInit);
        } catch (e) {
          if (typeof showToast === 'function') showToast('Ni internetne povezave.');
          throw e;
        }
      } else if (expired && safeStorage.local.get('ssv_token') === token) {
        safeStorage.local.remove('ssv_token');
        window.dispatchEvent(new CustomEvent('ssv:logout', { detail: token }));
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
  function makeStorage(store) {
    const fallback = new Map();
    return {
      get(key) {
        if (fallback.has(key)) return fallback.get(key);
        try { return store?.getItem(key) ?? null; } catch { return null; }
      },
      set(key, val) {
        try {
          store.setItem(key, val);
          fallback.delete(key);
        } catch { fallback.set(key, String(val)); }
      },
      remove(key) {
        try {
          store.removeItem(key);
          fallback.delete(key);
        } catch { fallback.set(key, null); }
      }
    };
  }
  let _ls, _ss;
  try { localStorage.getItem('__test__'); _ls = localStorage; } catch { _ls = null; }
  try { sessionStorage.getItem('__test__'); _ss = sessionStorage; } catch { _ss = null; }

  window.safeStorage = {
    local: makeStorage(_ls),
    session: makeStorage(_ss),
  };
  // --- iOS viewport fix ---
  function setVh() {
    document.documentElement.style.setProperty('--real-vh', (window.innerHeight * 0.01) + 'px');
  }
  setVh();
  window.addEventListener('resize', setVh);
})();
