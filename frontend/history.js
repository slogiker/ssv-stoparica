// SSV Stoparica - History Main Script

const API = '/api';
let authToken = null;

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

// Apply dark/light mode
const darkOn = localStorage.getItem('ssv_dark') !== '0';
if (!darkOn) document.body.classList.add('light');

// ── RUNS STATE ──
let runs = [];   // { id, datum, ekipa, disc, ms, time }
let runsLoadFailed = false;

// ── UTILS ──
function fmt(ms) {
  if (!isFinite(ms) || ms < 0) return '00:00';
  const s = Math.floor(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function fmtDec(ms) {
  if (!isFinite(ms) || ms < 0) return '.00';
  return '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
}

function fmtFull(ms) {
  return fmt(ms) + fmtDec(ms);
}

// ── TOAST ──
let _toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

function parseDateSafe(val) {
  if (!val) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date() : val;
  if (typeof val === 'number') return new Date(val);
  const s = String(val).trim();
  // SQLite timestamps without a timezone are UTC, just like ISO timestamps from the API.
  const normalized = /^\d{4}-\d\d-\d\d[ T]/.test(s) ? s.replace(' ', 'T') : s;
  const zoned = /^\d{4}-\d\d-\d\dT/.test(normalized) && !/[zZ]$|[+-]\d\d:\d\d$/.test(normalized) ? normalized + 'Z' : normalized;
  let d = new Date(zoned);
  if (!isNaN(d.getTime())) return d;
  const m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (m) {
    return new Date(
      parseInt(m[3], 10),
      parseInt(m[2], 10) - 1,
      parseInt(m[1], 10),
      parseInt(m[4] || 0, 10),
      parseInt(m[5] || 0, 10),
      parseInt(m[6] || 0, 10)
    );
  }
  return new Date();
}

// ── LOAD RUNS ──
async function loadRuns() {
  runsLoadFailed = false;
  const token = authToken = safeStorage.local.get('ssv_token');
  const owner = accountId(token);
  if (owner && navigator.onLine !== false) {
    try {
      const r = await fetch(API + '/runs', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error();
      const data = await r.json();
      if (safeStorage.local.get('ssv_token') !== token) return;
      saveAccountRuns(owner, data.map(serverRun));
    } catch {
      if (safeStorage.local.get('ssv_token') !== token) return;
      runsLoadFailed = true;
      showToast('Prikazani so lokalno shranjeni rezultati.');
    }
  }
  runs = owner ? readAccountRuns(owner) : readGuestRuns().map(run => {
    const date = parseDateSafe(run.datumIso || run.datum);
    return { ...run, datum: date.toLocaleString('sl-SI'), datumIso: date.toISOString(), time: fmtFull(run.ms) };
  });
  buildHistoryView();
  buildTeamFilters();
}

// ── BUILD VIEW ──
function buildHistoryView() {
  saveFilterState();
  const filtered = getHvFiltered();
  const container = document.getElementById('hvRuns');
  const visible = new Set(filtered.map(run => run.id));
  hvChecked = container ? new Set([...hvChecked].filter(id => visible.has(id))) : visible;
  if (container) {
    container.innerHTML = '';
    if (!filtered.length) {
      container.innerHTML = runs.length ? `
        <div class="hv-run-empty">
          <p style="margin-bottom:8px">Ni rezultatov za izbrane filtre.</p>
          <button class="hv-tb-btn" onclick="resetHvFilters()">Ponastavi filtre</button>
        </div>` : `<div class="hv-run-empty"><p>${runsLoadFailed ? 'Rezultatov ni bilo mogoče naložiti.' : 'Ni shranjenih rezultatov.'}</p></div>`;
      updateHvStats();
      return;
    }
    if (hvSort === 'index') {
      renderCategorizedList(filtered, container);
    } else {
      renderFlatList(getSortedHv(filtered), container);
    }
  }
  updateHvStats();
}

function renderFlatList(list, container) {
  list.forEach(r => container.appendChild(makeRunItem(r)));
}

let openedInitialHistoryGroup = false;
function renderCategorizedList(list, container) {
  // The date range and grouping are separate: "Vse" includes every day.
  const groups = groupRuns(getSortedHv(list), hvPeriod === 'all' ? 'day' : hvPeriod);
  if (!openedInitialHistoryGroup && groups.length) {
    hvExpanded.add(groups[0][0]);
    openedInitialHistoryGroup = true;
  }
  for (const [key, group] of groups) container.appendChild(makeCategoryEl(key, group));
}

// ── DOM BUILDERS ──
function makeCategoryEl(key, list) {
  const isOpen = hvExpanded.has(key);
  const bestMs = Math.min(...list.map(r => r.ms));
  const allChecked = list.every(r => hvChecked.has(r.id));
  const someChecked = list.some(r => hvChecked.has(r.id));

  const cat = document.createElement('div');
  cat.className = 'hv-category';
  cat.dataset.key = key;

  const hdr = document.createElement('div');
  hdr.className = 'hv-cat-header' + (isOpen ? ' open' : '');

  const chk = document.createElement('div');
  chk.className = 'hv-run-check' + (allChecked ? ' checked' : someChecked ? ' partial' : '');
  chk.onclick = e => { e.stopPropagation(); toggleHvCategory(key, list, cat); };

  const info = document.createElement('div');
  info.className = 'hv-cat-info';
  info.innerHTML = `<div class="hv-cat-name">${getCategoryLabel(key)}</div>
    <div class="hv-cat-meta">${list.length} vaj \u00b7 PR: ${fmtFull(bestMs)}</div>`;

  const arrow = document.createElement('span');
  arrow.className = 'hv-cat-arrow';
  arrow.textContent = '\u25B6';

  hdr.appendChild(chk);
  hdr.appendChild(info);
  hdr.appendChild(arrow);
  hdr.onclick = () => toggleCategory(key, cat);

  const body = document.createElement('div');
  body.className = 'hv-cat-body' + (isOpen ? ' open' : '');
  list.forEach(r => body.appendChild(makeRunItem(r)));

  cat.appendChild(hdr);
  cat.appendChild(body);
  return cat;
}

function makeRunItem(r) {
  const el = document.createElement('div');
  el.className = 'hv-run-item' + (hvChecked.has(r.id) ? ' checked' : '');
  el.dataset.id = r.id;

  const content = document.createElement('div');
  content.className = 'hv-run-content';
  content.innerHTML = `
    <div class="hv-run-check${hvChecked.has(r.id) ? ' checked' : ''}"></div>
    <span class="hv-run-id">#${r.id}</span>
    <div class="hv-run-body">
      <span class="hv-run-time">${escapeHtml(r.time)}</span>
      <span class="hv-run-meta">${escapeHtml(r.ekipa)} \u00b7 ${r.disc === 'zimska' ? 'Zimska' : 'Letna'} \u00b7 ${escapeHtml(r.datum)}${r.pending ? ' · Čaka na sinhronizacijo' : ''}</span>
    </div>
    <button type="button" class="hv-run-hover-del" aria-label="Izbriši rezultat">Izbriši</button>`;

  content.onclick = () => toggleHvRun(r.id);
  const deleteButton = content.querySelector('.hv-run-hover-del');
  deleteButton.onclick = e => { e.stopPropagation(); deleteSingleRun(r.id); };
  el.appendChild(content);

  return el;
}

let deletionInProgress = false;
async function deleteRuns(ids) {
  if (deletionInProgress || !ids.length) return;
  const message = ids.length === 1 ? 'Ali res želiš izbrisati ta rezultat?' : `Ali res želiš izbrisati ${ids.length} izbranih rezultatov?`;
  if (!confirm(message)) return;
  deletionInProgress = true;
  const deleted = [];
  try {
    const owner = accountId(authToken);
    if (safeStorage.local.get('ssv_token') !== authToken) { await loadRuns(); return; }
    if (owner) {
      for (const id of ids) {
        if (id < 0 || safeStorage.local.get('ssv_token') !== authToken) continue;
        try {
          const response = await fetch(API + '/runs/' + encodeURIComponent(id), {
            method: 'DELETE', headers: { Authorization: 'Bearer ' + authToken },
          });
          if (response.ok || response.status === 404) deleted.push(id);
        } catch { /* Leave failed deletions visible. */ }
      }
      const cached = readStoredRuns(accountRunsKey(owner));
      saveAccountRuns(owner, cached.filter(run => !deleted.includes(run.id)));
    } else {
      saveGuestRuns(readGuestRuns().filter(run => !ids.includes(run.id)));
      deleted.push(...ids);
    }
    runs = runs.filter(r => !deleted.includes(r.id));
    deleted.forEach(id => hvChecked.delete(id));
    buildTeamFilters();
    buildHistoryView();
    const failed = ids.length - deleted.length;
    showToast(failed ? `Izbrisanih: ${deleted.length}. Brisanje ni uspelo: ${failed}.` : `Izbrisanih: ${deleted.length}.`);
  } catch (_) {
    showToast('Napaka pri brisanju. Rezultati so ohranjeni.');
  } finally { deletionInProgress = false; }
}
function deleteSingleRun(id) { return deleteRuns([id]); }
function deleteSelected() {
  return deleteRuns(getHvFiltered().filter(r => hvChecked.has(r.id)).map(r => r.id));
}

// ── INTERACTIONS ──
function toggleHvRun(id) {
  if (hvChecked.has(id)) hvChecked.delete(id); else hvChecked.add(id);
  const el = document.querySelector(`#hvRuns .hv-run-item[data-id="${id}"]`);
  if (el) {
    el.classList.toggle('checked', hvChecked.has(id));
    el.querySelector('.hv-run-check').classList.toggle('checked', hvChecked.has(id));
    const cat = el.closest('.hv-category');
    if (cat) updateCatCheckState(cat);
  }
  updateHvStats();
}

function toggleHvCategory(key, list, catEl) {
  const allChecked = list.every(r => hvChecked.has(r.id));
  list.forEach(r => allChecked ? hvChecked.delete(r.id) : hvChecked.add(r.id));
  catEl.querySelectorAll('.hv-run-item').forEach(el => {
    const id = parseInt(el.dataset.id);
    el.classList.toggle('checked', hvChecked.has(id));
    el.querySelector('.hv-run-check').classList.toggle('checked', hvChecked.has(id));
  });
  updateCatCheckState(catEl);
  updateHvStats();
}

function updateCatCheckState(catEl) {
  const items = [...catEl.querySelectorAll('.hv-run-item')];
  const n = items.filter(i => i.classList.contains('checked')).length;
  const chk = catEl.querySelector('.hv-cat-header .hv-run-check');
  if (chk) {
    chk.classList.toggle('checked', n === items.length && items.length > 0);
    chk.classList.toggle('partial', n > 0 && n < items.length);
  }
}

function toggleCategory(key, catEl) {
  const hdr = catEl.querySelector('.hv-cat-header');
  const body = catEl.querySelector('.hv-cat-body');
  const open = body.classList.contains('open');
  if (open) { hvExpanded.delete(key); hdr.classList.remove('open'); body.classList.remove('open'); }
  else { hvExpanded.add(key); hdr.classList.add('open'); body.classList.add('open'); }
}

// ── STATS & TOOLBAR ──
function updateHvStats() {
  const filtered = getHvFiltered();
  const selected = filtered.filter(r => hvChecked.has(r.id));
  const statsItems = selected.length ? selected : filtered;
  const delBtn = document.getElementById('hvDeleteBtn');
  if (delBtn) delBtn.style.display = hvChecked.size > 0 ? '' : 'none';

  // Toolbar elements
  const countEl = document.getElementById('hvTbCount');
  if (countEl) countEl.textContent = `Označenih: ${selected.length} / ${filtered.length}`;

  const tbDelBtn = document.getElementById('hvDeleteSelectedBtn');
  if (tbDelBtn) {
    tbDelBtn.style.display = selected.length > 0 ? '' : 'none';
    tbDelBtn.textContent = `Izbriši izbrane (${selected.length})`;
  }

  const selAllBtn = document.getElementById('hvSelectAllBtn');
  if (selAllBtn) {
    const allSelected = filtered.length > 0 && filtered.every(r => hvChecked.has(r.id));
    selAllBtn.textContent = allSelected ? 'Odznači vse' : 'Izberi vse';
  }

  if (!statsItems.length) {
    document.getElementById('hvPR').textContent = '-';
    document.getElementById('hvAvg').textContent = '-';
    document.getElementById('hvCount').textContent = '0';
    renderChart([]);
    return;
  }
  const best = statsItems.reduce((b, r) => r.ms < b.ms ? r : b);
  const avg = Math.round(statsItems.reduce((s, r) => s + r.ms, 0) / statsItems.length);
  document.getElementById('hvPR').textContent = fmtFull(best.ms);
  document.getElementById('hvAvg').textContent = fmtFull(avg);
  document.getElementById('hvCount').textContent = statsItems.length;
  renderChart([...statsItems].sort((a, b) => parseDateSafe(a.datumIso) - parseDateSafe(b.datumIso)));
}

// ── SELECTION HELPERS ──
function toggleSelectAll() {
  const filtered = getHvFiltered();
  const allSelected = filtered.length > 0 && filtered.every(r => hvChecked.has(r.id));
  if (allSelected) {
    filtered.forEach(r => hvChecked.delete(r.id));
  } else {
    filtered.forEach(r => hvChecked.add(r.id));
  }
  updateAllCheckmarksUI();
  updateHvStats();
}

function deselectAll() {
  hvChecked.clear();
  updateAllCheckmarksUI();
  updateHvStats();
}

function updateAllCheckmarksUI() {
  document.querySelectorAll('#hvRuns .hv-run-item').forEach(el => {
    const id = parseInt(el.dataset.id, 10);
    const isChecked = hvChecked.has(id);
    el.classList.toggle('checked', isChecked);
    const chk = el.querySelector('.hv-run-check');
    if (chk) chk.classList.toggle('checked', isChecked);
  });
  document.querySelectorAll('#hvRuns .hv-category').forEach(cat => updateCatCheckState(cat));
}

// ── INIT ──
window.addEventListener('storage', event => {
  const owner = accountId(authToken);
  if (event.key === 'ssv_token' || event.key === null || (owner && event.key === OFFLINE_QUEUE_KEY)
    || event.key === (owner ? accountRunsKey(owner) : GUEST_RUNS_KEY)) {
    if (!deletionInProgress) {
      const currentToken = safeStorage.local.get('ssv_token');
      if (currentToken !== authToken) loadRuns();
      else {
        runs = owner ? readAccountRuns(owner) : readGuestRuns();
        buildHistoryView();
        buildTeamFilters();
      }
    }
  }
});
restoreFilterState();
loadRuns();
initResizers();
