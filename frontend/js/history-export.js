// SSV Stoparica - History CSV Export and Column Resizing

function downloadRunsCSV(blob) {
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob), download: 'ssv-rezultati.csv',
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function exportCSV() {
  const owner = accountId(authToken);
  if (owner && navigator.onLine !== false) {
    try {
      const response = await fetch('/api/runs/export', { headers: { Authorization: 'Bearer ' + authToken } });
      if (!response.ok) throw new Error();
      downloadRunsCSV(await response.blob());
      return;
    } catch { showToast('Izvažam lokalno shranjene rezultate.'); }
  }

  const list = owner ? readAccountRuns(owner) : readGuestRuns();
  const cell = value => {
    const text = String(value ?? '');
    const safe = /^[=+@|\-\t\r\n]/.test(text) ? '\t' + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const lines = ['id,ekipa,disciplina,cas_s,cas_format,datum'];
  for (const run of list) {
    lines.push([run.id, cell(run.ekipa), cell(run.disc), (run.ms / 1000).toFixed(3),
      cell(run.time || fmtFull(run.ms)), cell(run.datum)].join(','));
  }
  downloadRunsCSV(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
}

function initResizers() {
  const body = document.querySelector('.hv-body');
  if (!body) return;
  setupResizer(document.getElementById('hvRes1'), body, 'left');
  setupResizer(document.getElementById('hvRes2'), body, 'right');
}

function setupResizer(el, body, side) {
  if (!el) return;
  let startX = 0, startFW = 200, startSW = 280;
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    startX = e.clientX;
    const cols = getComputedStyle(body).gridTemplateColumns.split(' ').map(v => parseFloat(v));
    startFW = cols[0] || 200;
    startSW = cols[4] || 280;
  });
  el.addEventListener('pointermove', e => {
    if (!el.classList.contains('dragging')) return;
    const dx = e.clientX - startX;
    let fw = startFW, sw = startSW;
    if (side === 'left') fw = Math.max(100, startFW + dx);
    if (side === 'right') sw = Math.max(160, startSW - dx);
    body.style.setProperty('--hv-cols', `${fw}px 4px 1fr 4px ${sw}px`);
  });
  el.addEventListener('lostpointercapture', () => el.classList.remove('dragging'));
}

function historyBack() {
  if (window.parent && window.parent !== window && typeof window.parent.closeHistoryPanel === 'function') {
    window.parent.closeHistoryPanel();
  } else {
    history.back();
  }
}
window.historyBack = historyBack;
