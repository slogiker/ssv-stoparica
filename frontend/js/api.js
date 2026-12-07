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
  });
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
let _offlineQueueTimer = null;
let _flushingOfflineQueue = false;
function createRunRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function enqueueOfflineRuns(items) {
  const queue = readOfflineQueue();
  safeStorage.local.set(OFFLINE_QUEUE_KEY, JSON.stringify([...queue, ...items]));
  scheduleFlushOfflineQueue(5000);
}

function acknowledgeOfflineRun(ownerId, requestId) {
  const remaining = readOfflineQueue().filter(item => item.ownerId !== ownerId || item.request_id !== requestId);
  safeStorage.local.set(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
}
function scheduleFlushOfflineQueue(delayMs = 10000) {
  if (_offlineQueueTimer) return;
  _offlineQueueTimer = setTimeout(async () => {
    _offlineQueueTimer = null;
    await flushOfflineQueue();
  }, delayMs);
}

async function flushOfflineQueue() {
  const ownerId = accountId(authToken);
  if (!ownerId || _flushingOfflineQueue || navigator.onLine === false) return;
  const pending = item => item.ownerId === ownerId && typeof item.request_id === 'string';
  const batch = readOfflineQueue().filter(pending);
  if (!batch.length) return;
  _flushingOfflineQueue = true;
  let synced = 0;
  try {
    for (const { ownerId: owner, ekipa, disciplina, cas_s, request_id, recorded_at } of batch) {
      if (accountId(authToken) !== owner) break;
      const run = { ekipa, disciplina, cas_s, request_id, recorded_at };
      try { cacheSyncedRun(owner, await apiPost('/runs', run, authToken)); }
      catch { break; }
      acknowledgeOfflineRun(owner, request_id);
      synced++;
    }
    if (synced && accountId(authToken) === ownerId) {
      showToast('Lokalni vnosi sinhronizirani.');
      syncRunsFromServer();
    }
  } finally {
    _flushingOfflineQueue = false;
    const currentId = accountId(authToken);
    if (currentId && readOfflineQueue().some(item => item.ownerId === currentId && item.request_id)) {
      scheduleFlushOfflineQueue(20000);
    }
  }
}
