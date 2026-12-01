// History exports use the same filtered data as the visible History view.
const historyExportHeaders = ['id', 'ekipa', 'disciplina', 'cas_s', 'cas_format', 'datum'];

function historyExportRows() {
  return getSortedHv(getHvFiltered()).map(r => [
    r.id, r.ekipa ?? '', r.disc ?? '',
    Number.isFinite(Number(r.ms)) && r.ms != null && r.ms !== '' ? Number(r.ms) / 1000 : '',
    r.time ?? '', r.datum ?? ''
  ]);
}

// CSV has no cell types. Prefix potentially executable text, including leading
// whitespace/control characters, while leaving actual numeric values numeric.
function historyCsvCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function historyCsv(rows) {
  return '\ufeff' + [historyExportHeaders, ...rows].map(row => row.map(historyCsvCell).join(',')).join('\r\n') + '\r\n';
}
function historyDownload(data, type, filename) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCSV() {
  historyDownload(historyCsv(historyExportRows()), 'text/csv;charset=utf-8', 'ssv-rezultati.csv');
}

// A minimal uncompressed ZIP writer for the five OOXML parts needed by XLSX.
// This keeps exports offline and avoids a large runtime library dependency.
function historyZip(files) {
  const encoder = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function header(size, write) { const b = new Uint8Array(size); write(new DataView(b.buffer)); return b; }
  for (const [name, content] of files) {
    const n = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
    const local = header(30, d => { d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(6, 0x800, true); d.setUint32(14, crc, true); d.setUint32(18, data.length, true); d.setUint32(22, data.length, true); d.setUint16(26, n.length, true); });
    const c = header(46, d => { d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint32(16, crc, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, offset, true); });
    chunks.push(local, n, data); central.push(c, n); offset += local.length + n.length + data.length;
  }
  const centralSize = central.reduce((sum, b) => sum + b.length, 0);
  const end = header(22, d => { d.setUint32(0, 0x06054b50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, centralSize, true); d.setUint32(16, offset, true); });
  return new Blob([...chunks, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function historyXml(value) {
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function historyXlsx(rows) {
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheet = [historyExportHeaders, ...rows].map((row, i) => '<row r="' + (i + 1) + '">' + row.map((v, j) => {
    const ref = String.fromCharCode(65 + j) + (i + 1);
    return typeof v === 'number' && Number.isFinite(v) ? '<c r="' + ref + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + historyXml(v ?? '') + '</t></is></c>';
  }).join('') + '</row>').join('');
  return historyZip([
    ['[Content_Types].xml', xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', xml + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="History" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', xml + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheet + '</sheetData></worksheet>']
  ]);
}
function historyExport(format) {
  if (format === 'pdf') { window.print(); return; }
  const rows = historyExportRows();
  if (format === 'xlsx') historyDownload(historyXlsx(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'ssv-rezultati.xlsx');
  else if (format === 'csv' || format === 'sheets') {
    historyDownload(historyCsv(rows), 'text/csv;charset=utf-8', format === 'sheets' ? 'ssv-rezultati-sheets.csv' : 'ssv-rezultati.csv');
    if (format === 'sheets' && typeof showToast === 'function') showToast('CSV uvozite v Google Preglednice prek Datoteka → Uvozi.');
  }
}
function initHistoryExports() {
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-history-export]');
    if (!button) return;
    event.preventDefault();
    historyExport(button.dataset.historyExport);
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHistoryExports);
else initHistoryExports();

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
  el.addEventListener('pointerup', () => el.classList.remove('dragging'));
}

function historyBack() {
  if (window.parent && window.parent !== window && typeof window.parent.closeHistoryPanel === 'function') {
    window.parent.closeHistoryPanel();
  } else {
    history.back();
  }
}
window.historyBack = historyBack;
