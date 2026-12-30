/**
 * HiPortal — script pendamping untuk Google Sheet MEMO (bukan untuk project HiPortal).
 * @OnlyCurrentDoc
 *
 * Cara pasang: buka Sheet Memo > Extensions > Apps Script > hapus isi Code.gs > paste semua ini > Save,
 * lalu muat ulang Sheet Memo. Tidak perlu Deploy dan tidak perlu membuat Trigger.
 *
 * - Menu "HiPortal > Isi nomor memo di baris ini" mengambil nomor berikutnya untuk input manual.
 * - Nomor yang diketik manual diperiksa: nomor ganda diberi catatan, format yang salah diberi peringatan.
 * Script ini hanya bisa mengakses Sheet ini dan tidak mengirim data ke mana pun.
 */
const MEMO_DIVISI = 'AML';
const MEMO_JENIS = 'BMKPT';
const MEMO_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MEMO_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MEMO_CATATAN = 'HiPortal: ';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('HiPortal')
    .addItem('Isi nomor memo di baris ini', 'isiNomorMemo')
    .addToUi();
}

function normalJudul_(h) {
  return String(h || '').toLowerCase().replace(/\*.*$/, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function bacaMemo_(sheet) {
  const lastCol = sheet.getLastColumn(), lastRow = sheet.getLastRow();
  if (!lastCol || !lastRow) return null;
  const head = sheet.getRange(1, 1, Math.min(5, lastRow), lastCol).getDisplayValues();
  for (let r = 0; r < head.length; r++) {
    const judul = head[r].map(normalJudul_);
    const nomor = judul.indexOf('nomor surat');
    if (nomor === -1) continue;
    const awal = r + 2;
    const isi = lastRow >= awal ? sheet.getRange(awal, 1, lastRow - awal + 1, lastCol).getDisplayValues() : [];
    return {
      awal: awal, isi: isi,
      kol: { no: judul.indexOf('no'), bulan: judul.indexOf('bulan'), nomor: nomor, jenis: judul.indexOf('jenis surat') },
      nomor: isi.map(function (b) { return String(b[nomor] || '').trim(); })
    };
  }
  return null;
}

function kunci_(nomor) {
  return String(nomor || '').replace(/\s+/g, '').toUpperCase();
}

function uraikan_(nomor) {
  const m = new RegExp('^(\\d{1,2})\\.(\\d{1,3})/' + MEMO_DIVISI + '/([IVX]+)/(\\d{4})$').exec(kunci_(nomor));
  return m && MEMO_ROMAWI.indexOf(m[3]) !== -1 ? { hari: Number(m[1]), urut: Number(m[2]), romawi: m[3], tahun: Number(m[4]) } : null;
}

function nomorBerikutnya_(daftar) {
  const t = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd').split('-').map(Number);
  let maks = 0;
  daftar.forEach(function (n) {
    const u = uraikan_(n);
    if (u && u.tahun === t[0] && u.romawi === MEMO_ROMAWI[t[1] - 1] && u.hari === t[2]) maks = Math.max(maks, u.urut);
  });
  const dua = function (x) { return ('0' + x).slice(-2); };
  return { nomor: dua(t[2]) + '.' + dua(maks + 1) + '/' + MEMO_DIVISI + '/' + MEMO_ROMAWI[t[1] - 1] + '/' + t[0], bulan: MEMO_BULAN[t[1] - 1] };
}

function isiNomorMemo() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = sheet.getActiveRange().getRow();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) { ui.alert('Sheet sedang dipakai. Silakan coba lagi.'); return; }
  try {
    let memo = bacaMemo_(sheet);
    if (!memo) { ui.alert('Kolom "Nomor Surat" tidak ditemukan di tab ini.'); return; }
    if (row < memo.awal) { ui.alert('Klik dulu baris yang ingin diberi nomor.'); return; }
    const idx = row - memo.awal;
    if (memo.nomor[idx]) { ui.alert('Baris ini sudah memiliki nomor ' + memo.nomor[idx] + '.'); return; }

    const barisIni = memo.isi[idx] || [];
    const isiBilaKosong = function (kol, nilai) {
      if (kol !== -1 && !String(barisIni[kol] || '').trim()) sheet.getRange(row, kol + 1).setValue(nilai);
    };
    let baru;
    // Nomor diperiksa lagi setelah ditulis, karena HiPortal bisa menyimpan pada detik yang sama.
    for (let i = 0; i < 4; i++) {
      baru = nomorBerikutnya_(memo.nomor);
      sheet.getRange(row, memo.kol.nomor + 1).setNumberFormat('@').setValue(baru.nomor);
      SpreadsheetApp.flush();
      Utilities.sleep(400 + Math.floor(Math.random() * 500));
      memo = bacaMemo_(sheet);
      if (memo.nomor.filter(function (n) { return kunci_(n) === kunci_(baru.nomor); }).length <= 1) break;
    }
    isiBilaKosong(memo.kol.bulan, baru.bulan);
    isiBilaKosong(memo.kol.jenis, MEMO_JENIS);
    if (memo.kol.no !== -1) {
      const maksNo = memo.isi.reduce(function (m, b, i) { return i === idx ? m : Math.max(m, parseInt(b[memo.kol.no], 10) || 0); }, 0);
      isiBilaKosong(memo.kol.no, maksNo + 1);
    }
    SpreadsheetApp.getActive().toast('Nomor ' + baru.nomor + ' terisi di baris ' + row + '.', 'HiPortal', 5);
  } finally {
    lock.releaseLock();
  }
}

/** Berjalan otomatis setiap ada yang mengetik atau menempel di Sheet. */
function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const memo = bacaMemo_(sheet);
  if (!memo || !memo.isi.length) return;
  const kol = memo.kol.nomor + 1;
  if (e.range.getLastRow() < memo.awal || e.range.getColumn() > kol || e.range.getLastColumn() < kol) return;

  const letak = {};
  memo.nomor.forEach(function (n, i) { if (n) (letak[kunci_(n)] = letak[kunci_(n)] || []).push(memo.awal + i); });
  const catatan = sheet.getRange(memo.awal, kol, memo.nomor.length, 1).getNotes();
  const pesan = [];
  memo.nomor.forEach(function (n, i) {
    const row = memo.awal + i;
    const lain = n ? letak[kunci_(n)].filter(function (r) { return r !== row; }) : [];
    const diedit = row >= e.range.getRow() && row <= e.range.getLastRow();
    const lama = String(catatan[i][0] || '');
    const milikKita = lama.indexOf(MEMO_CATATAN) === 0;
    // Hanya menyentuh baris yang baru diedit dan catatan yang dibuat script ini.
    if (lain.length && (diedit || milikKita)) {
      const teks = MEMO_CATATAN + 'nomor ini juga dipakai di baris ' + lain.join(', ') + '.';
      if ((!lama || milikKita) && lama !== teks) sheet.getRange(row, kol).setNote(teks);
      if (diedit) pesan.push('Baris ' + row + ': ' + n + ' sudah dipakai di baris ' + lain.join(', ') + '.');
    } else if (!lain.length && milikKita) {
      sheet.getRange(row, kol).clearNote();
    }
    if (diedit && n && !uraikan_(n)) pesan.push('Baris ' + row + ': format seharusnya seperti ' + nomorBerikutnya_(memo.nomor).nomor + '.');
  });
  if (pesan.length) SpreadsheetApp.getActive().toast(pesan.slice(0, 3).join(' '), 'Periksa nomor memo', 10);
}
