// SSV Stoparica - API and Network Helpers

const API = '/api';
const _TRANSIENT_MSG = 'Strežnik ni dosegljiv. Poskusite znova.';

function _assertJson(r) {
  const ct = r.headers.get('content-type') || '';
  if (!ct.startsWith('application/json'))
    throw new Error(_TRANSIENT_MSG);
}

async function _safeJson(r) {
  _assertJson(r);
  try { return await r.json(); }
  catch { throw new Error(_TRANSIENT_MSG); }
}

// Retry wrapper: silently retries on transient connectivity errors
// (non-JSON responses from proxy, network failures) before surfacing to user.
async function _withRetry(fn, retries = 2, delayMs = 3000) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const isTransient = e.message === _TRANSIENT_MSG
                       || e.name === 'TypeError'      // network error (fetch threw)
                       || e.message === 'Failed to fetch';
      if (isTransient && attempt < retries) {
        console.warn(`[api] Transient error, retry ${attempt + 1}/${retries} in ${delayMs / 1000}s...`);
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      throw e;
    }
  }
}

async function apiPost(path, body, token = authToken) {
  return _withRetry(async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const r = await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await _safeJson(r);
    if (!r.ok) throw new Error(data.napaka || 'Napaka strežnika.');
    return data;
  }, path === '/runs' && !body.request_id ? 0 : 2);
}

async function apiGet(path, token = authToken) {
  return _withRetry(async () => {
    const r = await fetch(API + path, { headers: { 'Authorization': 'Bearer ' + token } });
    const data = await _safeJson(r);
    if (!r.ok) throw new Error(data.napaka || 'Napaka strežnika.');
    return data;
  });
}

async function apiDelete(path) {
  return _withRetry(async () => {
    const r = await fetch(API + path, { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + authToken } });
    if (r.status === 204) return;
    const data = await _safeJson(r);
    if (!r.ok) throw new Error(data.napaka || 'Napaka strežnika.');
  });
}

async function apiPut(path, body) {
  return _withRetry(async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = 'Bearer ' + authToken;
    const r = await fetch(API + path, { method: 'PUT', headers, body: JSON.stringify(body) });
    const data = await _safeJson(r);
    if (!r.ok) throw new Error(data.napaka || 'Napaka strežnika.');
    return data;
  });
}

// ── OFFLINE QUEUE ──
function createRunRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

let _offlineQueueTimer = null;
function scheduleFlushOfflineQueue(delayMs = 10000) {
  if (_offlineQueueTimer) return;
  _offlineQueueTimer = setTimeout(async () => {
    _offlineQueueTimer = null;
    await flushOfflineQueue();
  }, delayMs);
}

// Legacy unowned entries remain untouched: their owner cannot be established safely.
// The JWT claim is only a local partition key; the server verifies the token.
function offlineOwner(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(part)).id;
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch { return null; }
}
function readOfflineQueue() {
  const raw = typeof safeStorage !== 'undefined' ? safeStorage.local.get('ssv_offline_queue') : localStorage.getItem('ssv_offline_queue');
  if (!raw) return [];
  try { const q = JSON.parse(raw); return Array.isArray(q) ? q : null; }
  catch { return null; } // Preserve malformed data for manual recovery.
}
function writeOfflineQueue(q) {
  const value = JSON.stringify(q);
  if (typeof safeStorage !== 'undefined') safeStorage.local.set('ssv_offline_queue', value);
  else localStorage.setItem('ssv_offline_queue', value);
}
function acknowledgeOfflineRun(owner, requestId) {
  const queue = readOfflineQueue();
  if (queue) writeOfflineQueue(queue.filter(item => item && !(item.ownerId === owner
    && (item.requestId || item.request_id) === requestId)));
}
function enqueueOfflineRun(item) {
  const q = readOfflineQueue();
  if (!q) return false;
  if (!q.some(x => x && x.ownerId === item.ownerId && (x.requestId || x.request_id) === item.requestId)) q.push(item);
  writeOfflineQueue(q);
  return true;
}
let _offlineFlush = null;
function flushOfflineQueue() {
  if (_offlineFlush) return _offlineFlush;
  const token = authToken;
  const ownerId = token && offlineOwner(token);
  if (!ownerId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve();
  _offlineFlush = (async () => {
    const q = readOfflineQueue();
    if (!q) return;
    let failed = false, synced = false;
    for (const item of q) {
      if (authToken !== token) break;
      const requestId = item?.requestId || item?.request_id;
      if (item?.ownerId !== ownerId || typeof requestId !== 'string' || !requestId) continue;
      try {
        const saved = await apiPost('/runs', {
          ekipa: item.ekipa, disciplina: item.disciplina, cas_s: item.cas_s,
          request_id: requestId, recorded_at: item.recorded_at,
        }, token);
        if (typeof cacheSyncedRun === 'function') cacheSyncedRun(ownerId, saved);
        acknowledgeOfflineRun(ownerId, requestId);
        synced = true;
      } catch { failed = true; }
    }
    if (failed && authToken === token) scheduleFlushOfflineQueue(20000);
    if (synced && authToken === token) {
      showToast('Lokalni vnosi sinhronizirani.');
      if (typeof syncRunsFromServer === 'function') syncRunsFromServer();
    }
  })().finally(() => {
    _offlineFlush = null;
    if (authToken && authToken !== token) scheduleFlushOfflineQueue(0);
  });
  return _offlineFlush;
}
