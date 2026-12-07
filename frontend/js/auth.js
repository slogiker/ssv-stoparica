// SSV Stoparica - Authentication, Profile, Migration, and Server Sync

let migrationPrompt = null;

function readMigrationRows(key) {
  const rows = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(rows)) throw new Error('Lokalnih rezultatov ni bilo mogoče prebrati.');
  return rows;
}

function validRecordingTime(run) {
  const date = new Date(run.datumIso || run._ts);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function stageGuestRuns(token) {
  const stored = readMigrationRows('ssv_h');
  if (!stored.length) return;
  const ownerId = offlineOwner(token);
  if (!ownerId) throw new Error('Lokalnih rezultatov ni bilo mogoče pripraviti za prenos.');
  const key = `ssv_pending_import_${ownerId}`;
  // Persist IDs separately from the account cache before any POST or sync.
  const pending = readMigrationRows(key).concat(stored.map(run => ({ run, requestId: crypto.randomUUID() })));
  localStorage.setItem(key, JSON.stringify(pending));
  localStorage.removeItem('ssv_h');
  history = [];
}

function checkMigration() {
  const ownerId = authToken && offlineOwner(authToken);
  if (!ownerId) return;
  const key = `ssv_pending_import_${ownerId}`;
  const pending = readMigrationRows(key);
  if (!pending.length) return;
  if (migrationPrompt) return migrationPrompt.promise;
  const textEl = document.getElementById('migrationText');
  if (textEl) textEl.textContent = `Našli smo ${pending.length} lokalno shranjenih rezultatov. Jih želite prenesti na svoj račun?`;
  const modal = document.getElementById('migrationModal');
  if (modal) modal.classList.add('open');
  let done;
  const promise = new Promise(resolve => { done = resolve; });
  migrationPrompt = { ownerId, key, promise, done };
  return promise;
}

async function resolveMigration(confirm) {
  const prompt = migrationPrompt;
  if (!prompt || prompt.busy) return;
  prompt.busy = true;
  const modal = document.getElementById('migrationModal');
  if (modal) modal.classList.remove('open');
  const token = authToken;
  try {
    if (!confirm || !token || offlineOwner(token) !== prompt.ownerId) return;
    for (const { run, requestId } of readMigrationRows(prompt.key)) {
      if (authToken !== token) break;
      try {
        await apiPost('/runs', {
          ekipa: run.ekipa,
          disciplina: run.disc,
          cas_s: parseFloat((run.ms / 1000).toFixed(3)),
          request_id: requestId,
          recorded_at: validRecordingTime(run),
        }, token);
      } catch { continue; }
      const remaining = readMigrationRows(prompt.key).filter(item => item.requestId !== requestId);
      if (remaining.length) localStorage.setItem(prompt.key, JSON.stringify(remaining));
      else localStorage.removeItem(prompt.key);
    }
    if (authToken === token) {
      const left = readMigrationRows(prompt.key).length;
      showToast(left ? `${left} rezultatov čaka na prenos. Osvežite stran za ponovni poskus.` : 'Rezultati uspešno preneseni.');
      syncRunsFromServer();
    }
  } catch {
    showToast('Prenosa ni bilo mogoče dokončati. Poskusite znova.');
  } finally {
    migrationPrompt = null;
    prompt.done();
  }
}

async function doLogin(login, geslo) {
  try {
    const data = await apiPost('/auth/login', { login, geslo });
    if (!authToken) stageGuestRuns(data.token);
    authToken = data.token;
    currentUser = data.ime;
    localStorage.setItem('ssv_token', authToken);
    localStorage.setItem('ssv_user', currentUser);
    closeAuthModal();
    const migration = checkMigration();
    await migration;
    if (authToken !== data.token) return;
    refreshRunSummary();
    updateAuthUI();
    if (!migration) showToast('Dobrodošel, ' + currentUser + '!');
    syncRunsFromServer();
    flushOfflineQueue();
    await fetchDevices();
    if (!bleChar && !_isConnecting && typeof bleAutoConnect === 'function') {
      bleAutoConnect();
    }
  } catch (e) {
    const errEl = document.getElementById('authError');
    if (errEl) errEl.textContent = e.message;
  }
}

async function doRegister(ime, email, geslo) {
  try {
    const data = await apiPost('/auth/register', { ime, email, geslo });
    if (!authToken) stageGuestRuns(data.token);
    authToken = data.token;
    currentUser = data.ime;
    localStorage.setItem('ssv_token', authToken);
    localStorage.setItem('ssv_user', currentUser);
    closeAuthModal();
    const migration = checkMigration();
    await migration;
    if (authToken !== data.token) return;
    refreshRunSummary();
    updateAuthUI();
    if (!migration) showToast('Registracija uspešna. Dobrodošel, ' + currentUser + '!');
    syncRunsFromServer();
    flushOfflineQueue();
    await fetchDevices();
    if (!bleChar && !_isConnecting && typeof bleAutoConnect === 'function') {
      bleAutoConnect();
    }
  } catch (e) {
    const errEl = document.getElementById('authError');
    if (errEl) errEl.textContent = e.message;
  }
}

function doLogout() {
  resolveMigration(false);
  authToken = null;
  currentUser = null;
  localStorage.removeItem('ssv_token');
  localStorage.removeItem('ssv_user');
  localStorage.removeItem('ssv_friendly_name');
  savedDevices = [];
  if (typeof updateDevicesUI === 'function') updateDevicesUI();
  refreshRunSummary();
  const lastPr = document.getElementById('lastPr');
  if (lastPr) lastPr.classList.remove('show');

  updateAuthUI();
  showToast('Odjavljeni ste.');
}

function getRoleFromToken() {
  if (!authToken) return 'user';
  try {
    const base64Url = authToken.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(window.atob(base64).split('').map(c => {
      return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
    }).join(''));
    return JSON.parse(jsonPayload).role || 'user';
  } catch (e) {
    return 'user';
  }
}

function updateAuthUI() {
  const btn = document.getElementById('authBtn');
  const saveBtn = document.getElementById('btnSaveDevice');
  const adminRow = document.getElementById('adminRow');
  if (!btn) return;

  if (currentUser) {
    btn.textContent = currentUser.slice(0, 2).toUpperCase();
    btn.classList.add('lit');
    btn.title = 'Račun (' + currentUser + ')';
    btn.onclick = openAccountModal;
    if (saveBtn) saveBtn.style.display = '';
    const isAdmin = getRoleFromToken() === 'admin';
    if (adminRow) adminRow.style.display = isAdmin ? 'flex' : 'none';
    if (typeof fetchDevices === 'function') fetchDevices();
  } else {
    btn.innerHTML = '&#128100;';
    btn.classList.remove('lit');
    btn.title = 'Prijava / Registracija';
    btn.onclick = () => openAuthModal('login');
    if (saveBtn) saveBtn.style.display = 'none';
    if (adminRow) adminRow.style.display = 'none';
    savedDevices = [];
  }
}

let _syncRunsRetryTimer = null;
let _syncRunsSequence = 0;
async function syncRunsFromServer() {
  if (!authToken) return;
  const token = authToken;
  const sequence = ++_syncRunsSequence;
  const owner = accountId(token);
  const key = accountRunsKey(owner);
  const previous = safeStorage.local.get(key);
  try {
    const runs = await apiGet('/runs', token);
    if (authToken !== token || sequence !== _syncRunsSequence) return;
    if (previous !== safeStorage.local.get(key)) return syncRunsFromServer();
    if (_syncRunsRetryTimer) { clearTimeout(_syncRunsRetryTimer); _syncRunsRetryTimer = null; }
    saveAccountRuns(owner, runs.map(serverRun));
    refreshRunSummary();
  } catch (e) {
    if (authToken !== token || sequence !== _syncRunsSequence) return;
    console.warn('Runs sync paused/failed:', e.message);
    const isTransient = e.message === _TRANSIENT_MSG ||
                        e instanceof TypeError || 
                        e.message === 'Failed to fetch' || 
                        e.message.includes('NetworkError') || 
                        e.message.includes('Load failed');
    if (!isTransient && (!history || history.length === 0) && navigator.onLine !== false) {
      showToast('Napaka pri sinhronizaciji rezultatov.');
    }
    if (!_syncRunsRetryTimer) {
      _syncRunsRetryTimer = setTimeout(() => {
        _syncRunsRetryTimer = null;
        if (authToken) syncRunsFromServer();
      }, 15000);
    }
  }
}

function updateSidebarHistory() {
  const container = document.getElementById('miniHistory');
  if (!container) return;
  if (!history.length) {
    container.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--muted);font-size:12px">Ni rezultatov</div>';
    return;
  }
  container.innerHTML = '';
  history.slice(0, 20).forEach(r => {
    const el = document.createElement('div');
    el.className = 'hv-run-item';
    el.innerHTML = `
      <div class="hv-run-body">
        <span class="hv-run-time">${r.time}</span>
        <span class="hv-run-meta">${escapeHtml(r.ekipa)} · ${r.disc === 'zimska' ? 'Zimska' : 'Letna'} · ${r.datum.split(',')[0]}</span>
      </div>`;
    container.appendChild(el);
  });
}

// ── ACCOUNT MODAL & SECTIONS ──
function _updateAccPanel() {
  const initials = (currentUser || '').slice(0, 2).toUpperCase();
  const avatar = document.getElementById('accAvatar');
  const name = document.getElementById('accDisplayName');
  const input = document.getElementById('accImeInput');
  if (avatar) avatar.textContent = initials;
  if (name) name.textContent = currentUser || '';
  if (input) input.value = currentUser || '';
}

function toggleAccSection(id) {
  const el = document.getElementById(id);
  if (el) el.classList.toggle('expanded');
}

function openAccountModal() {
  if (!authToken) { openAuthModal(); return; }
  const err = document.getElementById('accError');
  if (err) err.textContent = '';
  document.querySelectorAll('.acc-section').forEach(s => s.classList.remove('expanded'));
  _updateAccPanel();
  const panel = document.getElementById('accountPanel');
  if (panel) panel.classList.add('open');
}

function closeAccountModal() {
  const panel = document.getElementById('accountPanel');
  if (panel) panel.classList.remove('open');
}

async function submitProfileChange(e) {
  e.preventDefault();
  const ime = document.getElementById('accImeInput').value.trim();
  try {
    const data = await apiPut('/auth/profile', { ime });
    authToken = data.token;
    currentUser = data.ime;
    localStorage.setItem('ssv_token', authToken);
    localStorage.setItem('ssv_user', currentUser);
    updateAuthUI();
    _updateAccPanel();
    showToast('Ime posodobljeno.');
  } catch (err) {
    const errEl = document.getElementById('accError');
    if (errEl) errEl.textContent = err.message;
  }
}

async function submitPasswordChange(e) {
  e.preventDefault();
  const trenutno = document.getElementById('accTrenutno').value;
  const novo = document.getElementById('accNovo').value;
  try {
    await apiPut('/auth/password', { trenutno, novo });
    closeAccountModal();
    showToast('Geslo posodobljeno.');
  } catch (err) {
    const errEl = document.getElementById('accError');
    if (errEl) errEl.textContent = err.message;
  }
}

async function submitDeleteAccount() {
  const ownerId = accountId(authToken);
  try {
    await apiDelete('/auth/account');
    if (ownerId) {
      safeStorage.local.remove(accountRunsKey(ownerId));
      const queue = readOfflineQueue();
      if (queue) writeOfflineQueue(queue.filter(item => item?.ownerId !== ownerId));
      safeStorage.local.remove('ssv_pending_import_' + ownerId);
    }
    closeAccountModal();
    doLogout();
    showToast('Račun je bil izbrisan.');
  } catch (err) {
    const errEl = document.getElementById('accError');
    if (errEl) errEl.textContent = err.message;
  }
}

// ── AUTH MODAL ──
function openAuthModal(mode) {
  const modal = document.getElementById('authModal');
  const err = document.getElementById('authError');
  if (modal) modal.classList.add('open');
  if (err) err.textContent = '';
  showAuthTab(mode || 'login');
}

function closeAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) modal.classList.remove('open');
}

function showAuthTab(tab) {
  const isLogin = tab === 'login';
  const tabLogin = document.getElementById('authTabLogin');
  const tabReg = document.getElementById('authTabRegister');
  const formLogin = document.getElementById('authFormLogin');
  const formReg = document.getElementById('authFormRegister');
  const err = document.getElementById('authError');

  if (tabLogin) tabLogin.classList.toggle('active', isLogin);
  if (tabReg) tabReg.classList.toggle('active', !isLogin);
  if (formLogin) formLogin.style.display = isLogin ? '' : 'none';
  if (formReg) formReg.style.display = isLogin ? 'none' : '';
  if (err) err.textContent = '';
}

function submitLogin(e) {
  e.preventDefault();
  doLogin(document.getElementById('loginInput').value.trim(),
    document.getElementById('loginGeslo').value);
}

function submitRegister(e) {
  e.preventDefault();
  doRegister(document.getElementById('regIme').value.trim(),
    document.getElementById('regEmail').value.trim(),
    document.getElementById('regGeslo').value);
}
