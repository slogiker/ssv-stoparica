// SSV Stoparica - Application Entrypoint and Lifecycle Orchestration

// ── BROWSER & LIFECYCLE LISTENERS ──
window.addEventListener('pagehide', () => {
  if (_startPending) bleConfirmResolve(false);
  if (soundPlaying) cancelAudio();
  else stopCue();
});

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  if (isRunning || soundPlaying) await requestWakeLock();
  else refreshPausePreset();
});

// Force logout when error-guard detects a failed token refresh
window.addEventListener('ssv:logout', event => {
  if (authToken === event.detail) doLogout();
});

// Flush queued offline runs when network is restored
window.addEventListener('online', () => {
  refreshPausePreset();
  if (typeof flushOfflineQueue === 'function') flushOfflineQueue();
});

window.addEventListener('storage', event => {
  if (event.key === 'ssv_token' || event.key === null) {
    const token = safeStorage.local.get('ssv_token');
    if (token !== authToken) {
      if (!token) {
        doLogout();
        return;
      }
      const previousOwner = accountId(authToken);
      authToken = token;
      currentUser = safeStorage.local.get('ssv_user');
      if (previousOwner !== accountId(token)) {
        savedDevices = [];
        updateDevicesUI();
        refreshRunSummary();
        updateAuthUI();
        syncRunsFromServer();
        flushOfflineQueue();
      }
    }
  }
  const owner = accountId(authToken);
  if (event.key === null || event.key === (owner ? accountRunsKey(owner) : GUEST_RUNS_KEY)
    || (owner && event.key === OFFLINE_QUEUE_KEY)) refreshRunSummary();
});

// ── INITIALIZATION ──
function initApp() {
  refreshPausePreset();
  // Show browser warning if Web Bluetooth not available and not dismissed this session
  if (!navigator.bluetooth && sessionStorage.getItem('ssv_bwarn') !== '1') {
    const modal = document.getElementById('browserWarnModal');
    if (modal) modal.classList.add('open');
  }

  // Theme setup
  if (!darkOn) document.body.classList.add('light');
  const darkTog = document.getElementById('darkTog');
  if (darkTog) darkTog.className = 'tog' + (darkOn ? ' on' : '');

  if (typeof updateHapticUI === 'function') updateHapticUI();

  const ttsTog = document.getElementById('ttsTog');
  if (ttsTog) ttsTog.className = 'tog' + (ttsOn ? ' on' : '');

  // Discipline setup (must run before pripravaDesc so description reflects discipline)
  if (typeof setDisc === 'function') setDisc('zimska');

  const pripravaTog = document.getElementById('pripravaTog');
  if (pripravaTog) pripravaTog.className = 'tog' + (pripravaOn ? ' on' : '');

  const pripravaBtn = document.getElementById('pripravaBtn');
  if (pripravaBtn) {
    pripravaBtn.className = 'btn-priprava' + (pripravaOn ? ' on' : '');
    const stateEl = document.getElementById('pripravaBtnState');
    if (stateEl) stateEl.textContent = pripravaOn ? 'ON' : 'OFF';
  }

  if (pripravaOn) {
    const durata = discipline === 'letna' ? '3:00' : '1:00';
    const desc = document.getElementById('pripravaDesc');
    if (desc) desc.textContent = 'Odštevalnik ' + durata + ' (' + discipline + ')';
  }

  if (typeof setDisplay === 'function') setDisplay(0, '');

  claimLegacyRunCache(accountId(authToken));
  refreshRunSummary();

  // Restore ekipa - highlight preset button if it matches, otherwise show in custom input
  const ekipaIsPreset = [...document.querySelectorAll('.ekipa-opt')].some(b => b.dataset.e === ekipa);
  document.querySelectorAll('.ekipa-opt').forEach(b => b.classList.toggle('active', b.dataset.e === ekipa));
  if (!ekipaIsPreset) {
    const custom = document.getElementById('ekipaCustom');
    if (custom) custom.value = ekipa;
  }

  if (typeof checkOrientation === 'function') checkOrientation();
  if (typeof updateAuthUI === 'function') updateAuthUI();

  // Logged-in startup sync & silent token refresh
  if (authToken) {
    try { checkMigration(); }
    catch { showToast('Lokalnih rezultatov ni bilo mogoče prebrati.'); }
    if (typeof syncRunsFromServer === 'function') syncRunsFromServer();
    if (typeof flushOfflineQueue === 'function') flushOfflineQueue();

    try {
      const token = authToken;
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.exp && (payload.exp - Date.now() / 1000) < 2 * 86400) {
        if (typeof apiPost === 'function') {
          apiPost('/auth/refresh', {})
            .then(d => {
              if (d?.token && authToken === token && localStorage.getItem('ssv_token') === token) {
                authToken = d.token;
                localStorage.setItem('ssv_token', authToken);
              }
            })
            .catch(() => {});
        }
      }
    } catch (_) {}
  }

  if (typeof startWatchdog === 'function') startWatchdog();

  // Initial startup BLE connection
  (async () => {
    if (authToken && typeof fetchDevices === 'function') {
      try { await fetchDevices(); } catch (_) {}
    }
    if (typeof bleAutoConnect === 'function') bleAutoConnect();
  })();
}

// Run init when DOM is loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
