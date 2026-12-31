/**
 * HiPortal — script pendamping untuk Google Sheet TUNDA (bukan untuk project HiPortal).
 *
 * Tugasnya menghitung aging, umur rekening, dan tanda norek ganda dari tab "Penundaan",
 * lalu menyimpan hasilnya ke tab "Rekap_Tunda". HiPortal cukup membaca tab itu sehingga tetap ringan.
 *
 * Cara pasang (sekali saja):
 * 1. Buka Sheet Tunda > Extensions > Apps Script. Jika sudah ada script lain, tambahkan file baru, jangan ditimpa.
 * 2. Paste semua isi file ini > Save, lalu muat ulang Sheet Tunda. Menu "HiPortal" muncul di atas.
 * 3. Klik menu HiPortal > 1. Siapkan tab, lalu 2. Hitung sekarang, lalu 3. Aktifkan hitung otomatis.
 *
 * Tab "Penundaan" hanya dibaca. Satu-satunya perubahan di sana adalah judul kolom "Justifikasi QA"
 * di kolom kosong paling kanan bila kolom itu belum ada. Script ini tidak mengirim data ke mana pun.
 */
const TUNDA_TAB = { data: 'Penundaan', rekap: 'Rekap_Tunda', info: 'Rekap_Info', onboard: 'Cust Onboard', libur: 'Days Off' };
const TUNDA_KOLOM_QA = 'Justifikasi QA';

/** Kolom dicari lewat judulnya, jadi aman bila posisi kolom bergeser. */
const TUNDA_JUDUL = {
  no: ['No'],
  nama: ['Nama', 'Nama Nasabah'],
  cif: ['CIF'],
  norek: ['Norek', 'No Rekening'],
  kaopsTgl: ['Tanggal Email ke KAOPS'],
  tunda: ['Tanggal Tunda'],
  jam: ['Jam Penundaan', 'Jam Tunda'],
  cabang: ['KAOPS'],
  batch: ['Batch'],
  saldo: ['Saldo Akhir'],
  buka: ['Tanggal Buka'],
  lapor: ['Tanggal Lapor goAML'],
  modus: ['Modus Penipuan'],
  register: ['Nomor Register'],
  umur: ['Kategori Aging'],
  modusClean: ['Jenis Penipuan Clean'],
  ba: ['Tanggal Email BA dari Cabang ke AML-CFT'],
  qa: [TUNDA_KOLOM_QA]
};

/** Urutan kolom Rekap_Tunda. Judulnya dibaca HiPortal, jangan diganti. */
const TUNDA_REKAP_JUDUL = [
  'Baris', 'No', 'Nama', 'CIF', 'Norek', 'Cabang', 'Batch', 'Saldo',
  'Tgl_KAOPS', 'Tgl_Tunda', 'Jam_Tunda', 'Tgl_Email_BA', 'Tgl_Buka', 'Tgl_Lapor', 'Catatan_Lapor',
  'Umur_Rekening', 'Modus', 'No_Register',
  'Hari_KAOPS_BA', 'Hari_Tunda_BA', 'Hari_KAOPS_Tunda', 'Hari_Tunda_Lapor',
  'Jumlah_Norek', 'Justifikasi_QA'
];

const TUNDA_UMUR = [
  { maks: 1, label: '1. <= 1 hari' },
  { maks: 7, label: '2. 2 - 7 hari' },
  { maks: 14, label: '3. 1 - 2 Minggu (8-14 hari)' },
  { maks: 30, label: '4. 2 - 4 Minggu (>1 Bulan)' },
  { maks: 60, label: '5. 1 - 2 Bulan (31-60 hari)' },
  { maks: Infinity, label: '6. > 2 Bulan (> 60 hari)' }
];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('HiPortal')
    .addItem('1. Siapkan tab', 'siapkanTab')
    .addItem('2. Hitung sekarang', 'hitungSekarang')
    .addItem('3. Aktifkan hitung otomatis (tiap 1 jam)', 'aktifkanOtomatis')
    .addSeparator()
    .addItem('Matikan hitung otomatis', 'matikanOtomatis')
    .addToUi();
}

/* ==================== MENU ==================== */

function siapkanTab() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dibuat = [];
  const tab = function (nama, judul) {
    let sh = ss.getSheetByName(nama);
    if (!sh) { sh = ss.insertSheet(nama); dibuat.push(nama); }
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, judul.length).setValues([judul]).setFontWeight('bold');
  };
  tab(TUNDA_TAB.onboard, ['Tanggal', 'Total Onboard']);
  tab(TUNDA_TAB.libur, ['Tanggal Libur', 'Keterangan']);

  const data = tabPenundaan_(ss);
  const kol = petaKolom_(data.getRange(1, 1, 1, data.getLastColumn()).getDisplayValues()[0]);
  if (kol.qa === -1) {
    const c = data.getLastColumn() + 1;
    if (c > data.getMaxColumns()) data.insertColumnAfter(data.getMaxColumns());
    data.getRange(1, c).setValue(TUNDA_KOLOM_QA).setFontWeight('bold');
    dibuat.push('kolom ' + TUNDA_KOLOM_QA);
  }
  pesan_(dibuat.length ? 'Dibuat: ' + dibuat.join(', ') : 'Semua tab sudah tersedia.');
}

function hitungSekarang() {
  const r = hitungRekap();
  pesan_(r.jumlah + ' baris dihitung.' + (r.tidakAda.length ? ' Kolom tidak ditemukan: ' + r.tidakAda.join(', ') : ''));
}

function aktifkanOtomatis() {
  hapusTrigger_();
  ScriptApp.newTrigger('hitungRekap').timeBased().everyHours(1).create();
  pesan_('Hitung otomatis aktif setiap 1 jam.');
}

function matikanOtomatis() {
  hapusTrigger_();
  pesan_('Hitung otomatis dimatikan.');
}

function hapusTrigger_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'hitungRekap') ScriptApp.deleteTrigger(t);
  });
}

function pesan_(teks) {
  SpreadsheetApp.getActiveSpreadsheet().toast(teks, 'HiPortal', 8);
}

/* ==================== PERHITUNGAN ==================== */

/** Dipanggil menu dan jadwal otomatis. Menulis ulang Rekap_Tunda dan Rekap_Info. */
function hitungRekap() {
  const kunci = LockService.getDocumentLock();
  if (!kunci.tryLock(20000)) throw new Error('Perhitungan lain masih berjalan. Coba lagi sebentar.');
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone();
    const sh = tabPenundaan_(ss);
    const nBaris = sh.getLastRow() - 1, nKolom = sh.getLastColumn();
    const kol = petaKolom_(sh.getRange(1, 1, 1, nKolom).getDisplayValues()[0]);
    const nilai = nBaris > 0 ? sh.getRange(2, 1, nBaris, nKolom).getValues() : [];
    // Jam dibaca sebagai teks tampilan karena sel waktu dikembalikan sebagai tanggal tahun 1899.
    const jam = nBaris > 0 && kol.jam !== -1 ? sh.getRange(2, kol.jam + 1, nBaris, 1).getDisplayValues() : [];
    const libur = hariLibur_(ss, tz);
    const hasil = susunRekap_(nilai, jam, kol, libur, tz);

    const rekap = ss.getSheetByName(TUNDA_TAB.rekap) || ss.insertSheet(TUNDA_TAB.rekap);
    const lebar = TUNDA_REKAP_JUDUL.length;
    const isi = [TUNDA_REKAP_JUDUL].concat(hasil);
    if (rekap.getMaxRows() < isi.length) rekap.insertRowsAfter(rekap.getMaxRows(), isi.length - rekap.getMaxRows());
    const lama = rekap.getLastRow();
    // Format teks menjaga nol di depan CIF dan norek. Data baru ditulis sebelum sisa lama dihapus,
    // sehingga HiPortal tidak pernah membaca tab kosong.
    rekap.getRange(1, 1, isi.length, lebar).setNumberFormat('@').setValues(isi);
    if (lama > isi.length) rekap.getRange(isi.length + 1, 1, lama - isi.length, lebar).clearContent();

    const tidakAda = Object.keys(TUNDA_JUDUL).filter(function (k) { return kol[k] === -1; })
      .map(function (k) { return TUNDA_JUDUL[k][0]; });
    const info = ss.getSheetByName(TUNDA_TAB.info) || ss.insertSheet(TUNDA_TAB.info);
    info.getRange(1, 1, 5, 2).setNumberFormat('@').setValues([
      ['Keterangan', 'Nilai'],
      ['Terakhir dihitung', Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm') + ' WIB'],
      ['Jumlah baris', String(hasil.length)],
      ['Jumlah hari libur', String(Object.keys(libur).length)],
      ['Kolom tidak ditemukan', tidakAda.join(', ')]
    ]);
    SpreadsheetApp.flush();
    return { jumlah: hasil.length, tidakAda: tidakAda };
  } finally {
    kunci.releaseLock();
  }
}

function susunRekap_(nilai, jam, kol, libur, tz) {
  const ambil = function (r, k) { return kol[k] === -1 ? '' : r[kol[k]]; };
  const teks = function (r, k) { return teks_(ambil(r, k)); };
  const tgl = function (r, k) { return iso_(ambil(r, k), tz); };

  const jumlahNorek = {};
  nilai.forEach(function (r) {
    const n = kunciNorek_(ambil(r, 'norek'));
    if (n) jumlahNorek[n] = (jumlahNorek[n] || 0) + 1;
  });

  const out = [];
  nilai.forEach(function (r, i) {
    const nama = teks(r, 'nama'), norek = teks(r, 'norek');
    const kaops = tgl(r, 'kaopsTgl'), tunda = tgl(r, 'tunda'), ba = tgl(r, 'ba'), buka = tgl(r, 'buka'), lapor = tgl(r, 'lapor');
    if (!nama && !norek && !kaops && !tunda && !lapor) return;
    out.push([
      i + 2, teks(r, 'no') || String(i + 1), nama, teks(r, 'cif'), norek, teks(r, 'cabang') || 'Belum diisi', teks(r, 'batch'), saldo_(ambil(r, 'saldo')),
      kaops, tunda, jam[i] ? teks_(jam[i][0]) : '', ba, buka, lapor, lapor ? '' : teks(r, 'lapor'),
      umurRekening_(teks(r, 'umur'), buka, tunda || lapor), teks(r, 'modusClean') || teks(r, 'modus') || 'Belum diisi', teks(r, 'register'),
      hariKerja_(kaops, ba, libur), hariKerja_(tunda, ba, libur), hariKerja_(kaops, tunda, libur), hariKerja_(tunda, lapor, libur),
      jumlahNorek[kunciNorek_(norek)] || 0, teks(r, 'qa')
    ].map(function (v) { return /^[=+]/.test(String(v)) ? "'" + v : String(v); })); // teks berawalan = tidak boleh menjadi rumus
  });
  return out;
}

/** Selisih hari kerja (Sabtu, Minggu, dan Days Off tidak dihitung). Kosong bila salah satu tanggal belum ada. */
function hariKerja_(isoAwal, isoAkhir, libur) {
  if (!isoAwal || !isoAkhir) return '';
  const a = Date.parse(isoAwal + 'T00:00:00Z'), b = Date.parse(isoAkhir + 'T00:00:00Z');
  if (a === b) return 0;
  const akhir = Math.max(a, b);
  let n = 0;
  for (let t = Math.min(a, b) + 86400000; t <= akhir; t += 86400000) {
    const d = new Date(t), h = d.getUTCDay();
    if (h !== 0 && h !== 6 && !libur[d.toISOString().slice(0, 10)]) n++;
  }
  return b < a ? -n : n;
}

function umurRekening_(dariSheet, buka, akhir) {
  if (TUNDA_UMUR.some(function (u) { return u.label === dariSheet; })) return dariSheet;
  if (!buka || !akhir) return 'Belum Terhitung';
  const hari = Math.round((Date.parse(akhir) - Date.parse(buka)) / 86400000);
  return TUNDA_UMUR.filter(function (u) { return hari <= u.maks; })[0].label;
}

function hariLibur_(ss, tz) {
  const sh = ss.getSheetByName(TUNDA_TAB.libur);
  const peta = {};
  if (!sh || sh.getLastRow() < 1) return peta;
  sh.getRange(1, 1, sh.getLastRow(), Math.min(6, sh.getLastColumn())).getValues().forEach(function (r) {
    r.forEach(function (v) {
      if (typeof v === 'number') return;
      const d = iso_(v, tz);
      if (d >= '2020-01-01' && d <= '2099-12-31') peta[d] = true;
    });
  });
  return peta;
}

/* ==================== PEMBACA SEL ==================== */

function tabPenundaan_(ss) {
  const sh = ss.getSheets().filter(function (s) { return s.getName().trim().toLowerCase() === TUNDA_TAB.data.toLowerCase(); })[0];
  if (!sh) throw new Error('Tab "' + TUNDA_TAB.data + '" tidak ditemukan.');
  return sh;
}

function normal_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

function petaKolom_(judul) {
  const ada = judul.map(normal_);
  const peta = {};
  Object.keys(TUNDA_JUDUL).forEach(function (k) {
    peta[k] = -1;
    TUNDA_JUDUL[k].some(function (nama) { peta[k] = ada.indexOf(normal_(nama)); return peta[k] !== -1; });
  });
  return peta;
}

function teks_(v) {
  if (v === null || v === undefined || v instanceof Date) return '';
  const s = String(v).replace(/^'/, '').trim();
  return s === '-' || /^#(N\/A|VALUE!|REF!|NAME\?|DIV\/0!|ERROR!)$/.test(s) ? '' : s;
}

function kunciNorek_(v) { return teks_(v).replace(/[^0-9A-Za-z]/g, ''); }

function iso_(v, tz) {
  if (!v) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = String(v).replace(/^'/, '').replace(/^(minggu|senin|selasa|rabu|kamis|jumat|sabtu)\s*,\s*/i, '').trim();
  const susun = function (y, m, d) {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
  };
  let m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(s);
  if (m) return susun(+m[3], +m[2], +m[1]);
  m = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(s);
  if (m) return susun(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[\s\-\/]([a-z]+)[\s\-\/](\d{2,4})/i.exec(s);
  if (m) {
    const b = { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 }[m[2].slice(0, 3).toLowerCase()];
    if (b) return susun(+m[3] < 100 ? 2000 + +m[3] : +m[3], b, +m[1]);
  }
  return '';
}

function saldo_(v) {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const s = String(v || '').replace(/^Rp\.?\s*/i, '').trim();
  const desimal = /^([\d.,]+)[.,](\d{2})$/.exec(s);
  if (desimal) return parseFloat(desimal[1].replace(/\D/g, '') + '.' + desimal[2]) || 0;
  return parseFloat(s.replace(/[^0-9\-]/g, '')) || 0;
}
