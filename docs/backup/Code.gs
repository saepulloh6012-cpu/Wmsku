/* Backup SO Rak WMS ke Google Sheet.
   Pasang: buka Google Sheet kosong > Extensions (Ekstensi) > Apps Script > tempel kode ini > ganti TOKEN di bawah (rahasia, bebas) >
   Deploy > New deployment > Web app: Execute as = Me, Who has access = Anyone > Deploy > salin URL "/exec".
   Di aplikasi: Data > Backup ke Google Sheet: tempel URL dan TOKEN yang sama. Data tidak pernah dihapus atau ditimpa: baris baru ditambahkan
   (kolom A = ID unik; ID yang sudah ada dilewati, jadi backup berulang aman). */
var TOKEN = 'GANTI-DENGAN-TOKEN-RAHASIA';

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var b = JSON.parse(e.postData.contents);
    if (!TOKEN || TOKEN === 'GANTI-DENGAN-TOKEN-RAHASIA' || b.token !== TOKEN) return out_({ ok: false, err: 'Token salah atau belum diganti di script.' });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (b.action === 'ping') return out_({ ok: true, name: ss.getName(), url: ss.getUrl() });
    if (b.action !== 'append') return out_({ ok: false, err: 'Aksi tidak dikenal.' });
    lock.waitLock(30000);
    var sh = ss.getSheetByName(b.sheet) || ss.insertSheet(b.sheet), head = b.head, n = head.length, text = b.text || [];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, n).setValues([head]).setFontWeight('bold').setBackground('#1d4ed8').setFontColor('#ffffff');
      sh.setFrozenRows(1);
      for (var i = 0; i < n; i++) if (text.indexOf(i) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
      (b.widths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    }
    var have = {}, last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) { have[String(r[0])] = 1; });
    var add = [];
    b.rows.forEach(function (r) { var k = String(r[0]); if (!have[k]) { have[k] = 1; add.push(r); } });
    if (add.length) {
      if (sh.getMaxRows() < last + add.length) sh.insertRowsAfter(sh.getMaxRows(), last + add.length - sh.getMaxRows());
      sh.getRange(last + 1, 1, add.length, n).setValues(add);
    }
    return out_({ ok: true, added: add.length, skipped: b.rows.length - add.length, total: sh.getLastRow() - 1 });
  } catch (err) {
    return out_({ ok: false, err: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) { /* tidak memegang kunci */ }
  }
}

function doGet() { return out_({ ok: true, info: 'Backup SO Rak WMS aktif. Gunakan dari aplikasi (POST).' }); }
