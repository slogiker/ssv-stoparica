const GUEST_RUNS_KEY = 'ssv_h';
const OFFLINE_QUEUE_KEY = 'ssv_offline_queue';

function accountId(token) {
  try {
    const { id } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch { return null; }
}

function readStoredRuns(key) {
  try {
    const items = JSON.parse(safeStorage.local.get(key) || '[]');
    return Array.isArray(items) ? items.filter(run => run && Number.isFinite(run.ms) && run.ms >= 0
      && Number.isSafeInteger(run.id) && typeof run.datum === 'string') : [];
  } catch { return []; }
}

function readGuestRuns() {
  const cutoff = Date.now() - 7 * 86400000;
  const stored = readStoredRuns(GUEST_RUNS_KEY);
  const recent = stored.filter(run => !run._ts || run._ts >= cutoff);
  if (recent.length !== stored.length) saveGuestRuns(recent);
  return recent;
}

function saveGuestRuns(runs) {
  safeStorage.local.set(GUEST_RUNS_KEY, JSON.stringify(runs));
}

function accountRunsKey(owner) { return 'ssv_h_user_' + owner; }

function claimLegacyRunCache(owner) {
  if (!owner || safeStorage.local.get(accountRunsKey(owner)) !== null) return;
  const legacy = readGuestRuns();
  const cached = legacy.filter(run => !run._ts);
  // Older clients put server snapshots in the same slot as timestamped guest runs.
  if (cached.length) {
    saveAccountRuns(owner, cached);
    saveGuestRuns(legacy.filter(run => run._ts));
  }
}

function saveAccountRuns(owner, runs) {
  safeStorage.local.set(accountRunsKey(owner), JSON.stringify(runs));
}

function serverRun(row) {
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(row.datum) ? row.datum.replace(' ', 'T') + 'Z' : row.datum);
  const ms = Math.round(row.cas_s * 1000);
  return {
    id: row.id,
    datum: Number.isFinite(date.getTime()) ? date.toLocaleString('sl-SI') : '',
    datumIso: Number.isFinite(date.getTime()) ? date.toISOString() : '',
    ekipa: row.ekipa || '-',
    disc: row.disciplina,
    ms,
    time: fmtFull(ms),
    requestId: row.request_id,
  };
}

function cacheSyncedRun(owner, row) {
  const run = serverRun(row);
  const existing = readStoredRuns(accountRunsKey(owner));
  saveAccountRuns(owner, [run, ...existing.filter(item => item.id !== run.id)]);
}

function readOfflineQueue() {
  try {
    const queue = JSON.parse(safeStorage.local.get(OFFLINE_QUEUE_KEY) || '[]');
    if (!Array.isArray(queue)) return [];
    return queue.filter(item => item && typeof item === 'object').map(item =>
      item.ownerId && item.requestId && !item.request_id ? { ...item, request_id: item.requestId } : item);
  } catch { return []; }
}

function readAccountRuns(owner) {
  const saved = readStoredRuns(accountRunsKey(owner));
  const synced = new Set(saved.map(run => run.requestId));
  const queued = readOfflineQueue().filter(item => item.ownerId === owner && item.request_id
    && Number.isFinite(item.cas_s) && !synced.has(item.request_id));
  const pending = queued.map((item, index) => {
    const date = new Date(Number.isFinite(item.recordedAt) ? item.recordedAt : Date.now());
    const ms = Math.round(item.cas_s * 1000);
    return {
      id: item.localId ?? -(index + 1),
      datum: date.toLocaleString('sl-SI'),
      datumIso: date.toISOString(),
      ekipa: item.ekipa || '-',
      disc: item.disciplina,
      ms,
      time: fmtFull(ms),
      requestId: item.request_id,
      pending: true,
    };
  });
  return [...pending, ...saved].sort((a, b) => (b.datumIso || '').localeCompare(a.datumIso || ''));
}
