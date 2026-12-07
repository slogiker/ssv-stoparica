// History exports use the same filtered data as the visible History view.
const historyExportHeaders = ['ID', 'Ekipa', 'Disciplina', 'Čas (s)', 'Čas', 'Datum in ura'];

function historyExportRows() {
  return getSortedHv(getHvFiltered()).map(r => [
    r.id, r.ekipa ?? '', r.disc ?? '',
    Number.isFinite(Number(r.ms)) && r.ms != null && r.ms !== '' ? Number(r.ms) / 1000 : '',
    r.time ?? '', r.datumIso && !Number.isNaN(Date.parse(r.datumIso)) ? new Date(r.datumIso).toISOString() : (r.datum ?? '')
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
    if (i > 0 && j === 5 && typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v))) return '<c r="' + ref + '" s="2"><v>' + (Date.parse(v) / 86400000 + 25569) + '</v></c>';
    if (i === 0) return '<c r="' + ref + '" s="1" t="inlineStr"><is><t>' + historyXml(v) + '</t></is></c>';
    return typeof v === 'number' && Number.isFinite(v) ? '<c r="' + ref + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + historyXml(v ?? '') + '</t></is></c>';
  }).join('') + '</row>').join('');
  return historyZip([
    ['[Content_Types].xml', xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', xml + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="History" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', xml + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd.mm.yyyy hh:mm:ss"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', xml + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="3" width="22" customWidth="1"/><col min="4" max="5" width="15" customWidth="1"/><col min="6" max="6" width="24" customWidth="1"/></cols><sheetData>' + sheet + '</sheetData><autoFilter ref="A1:F' + (rows.length + 1) + '"/></worksheet>']
  ]);
}
function historySheetsText(rows) {
  return [historyExportHeaders, ...rows].map(row => row.map(v => {
    let t = String(v ?? '').replace(/[\t\r\n]+/g, ' ');
    if (typeof v !== 'number' && /^[\s]*[=+@-]/.test(t)) t = "'" + t;
    return t;
  }).join('\t')).join('\n');
}
function historySheets(rows) {
  const clientId = document.querySelector('meta[name="google-client-id"]')?.content.trim();
  if (clientId && window.google?.accounts?.oauth2) {
    const popup = window.open('', '_blank');
    if (!popup) { alert('Dovolite pojavna okna za Google Preglednice.'); return; }
    const fail = msg => { popup.close(); alert(msg); };
    try {
      google.accounts.oauth2.initTokenClient({client_id: clientId, scope: 'https://www.googleapis.com/auth/drive.file',
        error_callback: () => fail('Prijava v Google ni uspela.'),
        callback: async token => {
          if (!token.access_token) { fail('Dovoljenje za Google ni bilo odobreno.'); return; }
          let id;
          try {
            const headers = {'Authorization': 'Bearer ' + token.access_token, 'Content-Type': 'application/json'};
            const created = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {method:'POST', headers, body:JSON.stringify({properties:{title:'SSV rezultati'}})});
            if (!created.ok) throw new Error('Ustvarjanje ni uspelo.');
            const candidate = (await created.json()).spreadsheetId;
            if (typeof candidate !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(candidate)) throw new Error('Neveljaven odgovor Googla.');
            id = candidate;
            const updated = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + id + '/values:batchUpdate', {method:'POST', headers, body:JSON.stringify({valueInputOption:'RAW',data:[{range:'A1',values:[historyExportHeaders,...rows]}]})});
            if (!updated.ok) throw new Error('Vpis podatkov ni uspel.');
            popup.location.href = 'https://docs.google.com/spreadsheets/d/' + id + '/edit';
          } catch (e) {
            if (id) { popup.location.href = 'https://docs.google.com/spreadsheets/d/' + id + '/edit'; alert('Preglednica je ustvarjena, vendar podatkov ni bilo mogoče vpisati.'); }
            else fail('Google Preglednic ni bilo mogoče ustvariti.');
          }
        }}).requestAccessToken();
    } catch (e) { fail('Prijava v Google ni uspela.'); }
    return;
  }
  const text = historySheetsText(rows);
  const box = document.getElementById('historySheetsFallback');
  const area = document.getElementById('historySheetsRows');
  area.value = text;
  box.hidden = false;
  area.focus(); area.select();
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(() => {});
  window.open('https://sheets.google.com/create', '_blank', 'noopener');
}
function historyExport(format) {
  const rows = historyExportRows();
  if (format === 'xlsx') historyDownload(historyXlsx(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'ssv-rezultati.xlsx');
  else if (format === 'csv') historyDownload(historyCsv(rows), 'text/csv;charset=utf-8', 'ssv-rezultati.csv');
  else if (format === 'sheets') historySheets(rows);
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
