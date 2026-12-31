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
 * Menu tambahan:
 * - Kumpulkan email IASC: mencari email IASC tiap nasabah di Gmail akun ini, hasilnya di tab "Cache_Email_IASC" dan disetujui lewat HiPortal.
 * - Salin data dari hiTunda: menambahkan baris Log_Cabang dan Cache_Email_IASC lama yang belum ada di sini. Sheet lama hanya dibaca.
 *
 * Tab "Penundaan" hanya dibaca. Satu-satunya perubahan di sana adalah judul kolom "Justifikasi QA"
 * di kolom kosong paling kanan bila kolom itu belum ada. Script ini tidak mengirim data ke mana pun.
 */
const TUNDA_TAB = { data: 'Penundaan', rekap: 'Rekap_Tunda', info: 'Rekap_Info', onboard: 'Cust Onboard', libur: 'Days Off', email: 'Cache_Email_IASC', cabang: 'Log_Cabang' };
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
  'Jumlah_Norek', 'Justifikasi_QA', 'Tgl_IASC', 'Waktu_Email_IASC', 'No_Tindak_Lanjut'
];

/** Judul tab Cache_Email_IASC. Dibaca HiPortal, jangan diganti. */
const TUNDA_EMAIL_JUDUL = [
  'Row_Key', 'Tgl_IASC_Masuk', 'Timestamp_Notif_Email', 'Norek', 'Nama_Nasabah', 'No_Tindak_Lanjut_IASC', 'Layer',
  'Tgl_Transaksi_Email', 'Subjek', 'Thread_ID', 'Match_Type', 'Status_Verifikasi', 'Snippet_Email'
];
const TUNDA_EMAIL_BATCH = 150;      // nasabah per putaran
const TUNDA_EMAIL_DETIK = 240;      // berhenti sebelum batas 6 menit Apps Script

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
    .addSeparator()
    .addItem('Kumpulkan email IASC sekarang', 'kumpulkanEmailSekarang')
    .addItem('Aktifkan kumpulkan email otomatis (tiap 1 jam)', 'aktifkanEmailOtomatis')
    .addItem('Matikan kumpulkan email otomatis', 'matikanEmailOtomatis')
    .addSeparator()
    .addItem('Salin data dari hiTunda...', 'salinDariHiTunda')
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
  hapusTrigger_('hitungRekap');
  ScriptApp.newTrigger('hitungRekap').timeBased().everyHours(1).create();
  pesan_('Hitung otomatis aktif setiap 1 jam.');
}

function matikanOtomatis() {
  hapusTrigger_('hitungRekap');
  pesan_('Hitung otomatis dimatikan.');
}

function hapusTrigger_(fungsi) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fungsi) ScriptApp.deleteTrigger(t);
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
    const hasil = susunRekap_(nilai, jam, kol, libur, tz, emailDisetujui_(ss));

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

function susunRekap_(nilai, jam, kol, libur, tz, email) {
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
    const em = email.norek[kunciNorek_(norek)] || email.nama[kunciNama_(nama)] || {};
    out.push([
      i + 2, teks(r, 'no') || String(i + 1), nama, teks(r, 'cif'), norek, teks(r, 'cabang') || 'Belum diisi', teks(r, 'batch'), saldo_(ambil(r, 'saldo')),
      kaops, tunda, jam[i] ? teks_(jam[i][0]) : '', ba, buka, lapor, lapor ? '' : teks(r, 'lapor'),
      umurRekening_(teks(r, 'umur'), buka, tunda || lapor), teks(r, 'modusClean') || teks(r, 'modus') || 'Belum diisi', teks(r, 'register'),
      hariKerja_(kaops, ba, libur), hariKerja_(tunda, ba, libur), hariKerja_(kaops, tunda, libur), hariKerja_(tunda, lapor, libur),
      jumlahNorek[kunciNorek_(norek)] || 0, teks(r, 'qa'),
      em.iasc || '', em.waktu || '', em.ntl || ''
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

/* ==================== EMAIL IASC ==================== */

function kunciNama_(v) {
  return String(v || '').toUpperCase().replace(/\b(BPK|BAPAK|IBU|SDR|SDRI|TN|NY|NN|PT|CV|UD)\b\.?/g, ' ').replace(/[^A-Z0-9]/g, '');
}

function angka_(v) { return String(v || '').replace(/\D/g, ''); }

function tabEmail_(ss) {
  let sh = ss.getSheetByName(TUNDA_TAB.email);
  if (!sh) sh = ss.insertSheet(TUNDA_TAB.email);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, TUNDA_EMAIL_JUDUL.length).setValues([TUNDA_EMAIL_JUDUL]).setFontWeight('bold');
  return sh;
}

/** Email berstatus APPROVED yang paling awal untuk tiap norek. Nama hanya dipakai bila norek pada email kosong. */
function emailDisetujui_(ss) {
  const hasil = { norek: {}, nama: {} };
  const sh = ss.getSheetByName(TUNDA_TAB.email);
  if (!sh || sh.getLastRow() < 2) return hasil;
  sh.getRange(2, 1, sh.getLastRow() - 1, TUNDA_EMAIL_JUDUL.length).getDisplayValues().forEach(function (r) {
    if (r[11] !== 'APPROVED') return;
    const d = { iasc: r[1], waktu: r[2], ntl: r[5] };
    const norek = kunciNorek_(r[3]), peta = norek ? hasil.norek : hasil.nama, k = norek || kunciNama_(r[4]);
    if (k && (!peta[k] || (d.waktu || d.iasc) < (peta[k].waktu || peta[k].iasc))) peta[k] = d;
  });
  return hasil;
}

function kumpulkanEmailSekarang() {
  const r = kumpulkanEmailIasc();
  pesan_(r.baru + ' email baru dari ' + r.diperiksa + ' nasabah.' + (r.sisa ? ' Masih ada ' + r.sisa + ' nasabah, jalankan lagi atau aktifkan otomatis.' : ' Semua nasabah sudah diperiksa.'));
}

function aktifkanEmailOtomatis() {
  hapusTrigger_('kumpulkanEmailIasc');
  ScriptApp.newTrigger('kumpulkanEmailIasc').timeBased().everyHours(1).create();
  pesan_('Pengumpulan email IASC aktif setiap 1 jam.');
}

function matikanEmailOtomatis() {
  hapusTrigger_('kumpulkanEmailIasc');
  pesan_('Pengumpulan email IASC otomatis dimatikan.');
}

/** Bekerja sebagian demi sebagian: putaran berikutnya melanjutkan dari nasabah terakhir. Nasabah yang emailnya sudah ada dilewati. */
function kumpulkanEmailIasc() {
  const kunci = LockService.getScriptLock();
  if (!kunci.tryLock(1000)) return { baru: 0, diperiksa: 0, sisa: 0 };
  try {
    const mulai = Date.now(), ss = SpreadsheetApp.getActiveSpreadsheet(), props = PropertiesService.getDocumentProperties();
    const sh = tabEmail_(ss), punya = {}, ada = {};
    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 5).getDisplayValues().forEach(function (r) {
        ada[r[0]] = true;
        if (r[3]) punya[angka_(r[3])] = true; else punya[kunciNama_(r[4])] = true;
      });
    }
    const target = targetEmail_(ss).filter(function (t) { return !punya[t.norek || kunciNama_(t.nama)]; });
    let posisi = Number(props.getProperty('EMAIL_IASC_POSISI')) || 0;
    if (posisi >= target.length) posisi = 0;

    const baru = [];
    let n = 0;
    while (posisi + n < target.length && n < TUNDA_EMAIL_BATCH && Date.now() - mulai < TUNDA_EMAIL_DETIK * 1000) {
      cariEmail_(target[posisi + n]).forEach(function (r) { if (!ada[r[0]]) { ada[r[0]] = true; baru.push(r); } });
      n++;
    }
    if (baru.length) {
      const awal = sh.getLastRow() + 1;
      if (sh.getMaxRows() < awal + baru.length) sh.insertRowsAfter(sh.getMaxRows(), baru.length + 100);
      sh.getRange(awal, 1, baru.length, TUNDA_EMAIL_JUDUL.length).setNumberFormat('@').setValues(baru);
    }
    // Nasabah yang baru saja ditemukan hilang dari daftar pada putaran berikutnya, jadi posisi dikurangi sebanyak itu.
    const ketemu = {};
    baru.forEach(function (r) { ketemu[angka_(r[3]) || kunciNama_(r[4])] = true; });
    const sisa = target.length - posisi - n;
    props.setProperty('EMAIL_IASC_POSISI', String(sisa > 0 ? Math.max(0, posisi + n - Object.keys(ketemu).length) : 0));
    return { baru: baru.length, diperiksa: n, sisa: Math.max(0, sisa) };
  } finally {
    kunci.releaseLock();
  }
}

function targetEmail_(ss) {
  const sh = tabPenundaan_(ss), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const kol = petaKolom_(sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]), sudah = {};
  return sh.getRange(2, 1, n, sh.getLastColumn()).getDisplayValues().map(function (r) {
    return { nama: kol.nama === -1 ? '' : teks_(r[kol.nama]), norek: kol.norek === -1 ? '' : angka_(teks_(r[kol.norek])) };
  }).filter(function (t) {
    const k = t.norek.length >= 6 ? t.norek : kunciNama_(t.nama);
    if (t.norek.length < 6) t.norek = '';
    if (k.length < 4 || sudah[k]) return false;
    sudah[k] = true;
    return true;
  }).reverse(); // data terbaru lebih dulu
}

function cariEmail_(t) {
  const sejak = Utilities.formatDate(new Date(Date.now() - 400 * 86400000), 'Asia/Jakarta', 'yyyy/MM/dd');
  const ekor = ' ("IASC" OR "Berita Acara" OR "BA") in:anywhere after:' + sejak + ' -in:chats -subject:"Pembatasan Akses" -subject:"Strategi Penyelesaian Backlog" -subject:"Transaction Monitoring"';
  const nama = t.nama.replace(/"/g, ' ').trim();
  let threads = t.norek ? GmailApp.search('"' + t.norek + '"' + ekor, 0, 5) : [];
  if (!threads.length && kunciNama_(nama).length >= 4) threads = GmailApp.search('"' + nama + '"' + ekor, 0, 3);
  const hasil = [];
  threads.forEach(function (th) {
    th.getMessages().forEach(function (msg) {
      const isi = msg.getPlainBody() || '', subjek = msg.getSubject() || '', semua = subjek + ' ' + isi;
      const adaNorek = Boolean(t.norek) && angka_(semua).indexOf(t.norek) !== -1;
      const adaNama = kunciNama_(nama).length >= 4 && kunciNama_(semua).indexOf(kunciNama_(nama)) !== -1;
      if (!adaNorek && !adaNama) return;
      const d = rincianEmail_(msg.getBody() || '', isi, t);
      const ntl = d.ntl || (/(?:IASC_)?(20\d{10,16})/.exec(semua) || [])[1] || '';
      const m = /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/.exec(ntl);
      const waktu = Utilities.formatDate(msg.getDate(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
      const potong = Math.max(0, isi.indexOf(t.norek || nama) - 120);
      hasil.push([
        msg.getId() + '_' + (t.norek || kunciNama_(nama)), m ? m[1] + '-' + m[2] + '-' + m[3] : waktu.slice(0, 10), waktu, t.norek, t.nama, ntl, d.layer || '', d.tglTrx || '',
        subjek, th.getId(), adaNorek && adaNama ? 'EXACT_NOREK_NAMA' : adaNorek ? 'NOREK_ONLY' : 'NAMA_ONLY', 'PENDING', isi.replace(/\s+/g, ' ').substr(potong, 380)
      ].map(function (v) { v = String(v); return /^[=+]/.test(v) ? "'" + v : v; }));
    });
  });
  return hasil;
}

/** Mengambil nomor tindak lanjut, layer, dan tanggal transaksi dari baris tabel email yang memuat nasabah ini. */
function rincianEmail_(html, isi, t) {
  const bersih = function (s) { return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim(); };
  let kol = null;
  const baris = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (let i = 0; i < baris.length; i++) {
    const sel = (baris[i].match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || []).map(bersih);
    const judul = sel.map(function (s) { return s.toUpperCase(); });
    const cari = function (pola) { return judul.findIndex(function (j) { return pola.test(j); }); };
    if (cari(/ACCOUNT/) !== -1 && cari(/TINDAK LANJUT|NAME/) !== -1) {
      kol = { acc: cari(/ACCOUNT/), nama: cari(/NAME/), ntl: cari(/TINDAK LANJUT/), layer: cari(/LAYER/), trx: cari(/TANGGAL TRANSAKSI|TRANSACTION DATE|TRX DATE/) };
      continue;
    }
    if (!kol) continue;
    const cocok = t.norek ? angka_(sel[kol.acc]) === t.norek : kol.nama !== -1 && kunciNama_(sel[kol.nama]) === kunciNama_(t.nama);
    if (cocok) return { ntl: angka_(sel[kol.ntl]), layer: sel[kol.layer] || '', tglTrx: sel[kol.trx] || '' };
  }
  return {};
}

/* ==================== PINDAHAN DARI hiTunda ==================== */

/** Menambahkan baris lama yang belum ada di sini. Aman dijalankan berulang. Sheet hiTunda tidak diubah. */
function salinDariHiTunda() {
  const ui = SpreadsheetApp.getUi();
  const jwb = ui.prompt('Salin data dari hiTunda', 'Tempel link Google Sheet hiTunda yang berisi tab Log_Cabang atau Cache_Email_IASC:', ui.ButtonSet.OK_CANCEL);
  if (jwb.getSelectedButton() !== ui.Button.OK) return;
  const id = (/[-\w]{25,}/.exec(jwb.getResponseText()) || [])[0];
  if (!id) { ui.alert('Link tidak dikenali.'); return; }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (id === ss.getId()) { ui.alert('Itu adalah Sheet ini sendiri, tidak ada yang perlu disalin.'); return; }
  const hasil = salinTabLama_(SpreadsheetApp.openById(id), ss);
  ui.alert(hasil.length ? hasil.join('\n') : 'Tab Log_Cabang dan Cache_Email_IASC tidak ditemukan di Sheet tersebut.');
}

function salinTabLama_(asal, ss) {
  const hasil = [];
  // [tab, jumlah kolom yang disalin, kolom pembeda antarbaris]
  [[TUNDA_TAB.cabang, 22, [0, 9, 15]], [TUNDA_TAB.email, 13, [0]]].forEach(function (c) {
    const dari = asal.getSheetByName(c[0]);
    if (!dari || dari.getLastRow() < 2) return;
    const lebar = Math.min(c[1], dari.getLastColumn());
    const data = dari.getRange(1, 1, dari.getLastRow(), lebar).getDisplayValues();
    let ke = ss.getSheetByName(c[0]);
    if (!ke) ke = ss.insertSheet(c[0]);
    if (ke.getLastRow() === 0) ke.getRange(1, 1, 1, lebar).setValues([data[0]]).setFontWeight('bold');
    const kunci = function (r) { return c[2].map(function (i) { return String(r[i] || '').replace(/^'/, '').trim(); }).join('|'); };
    const ada = {};
    if (ke.getLastRow() > 1) ke.getRange(2, 1, ke.getLastRow() - 1, lebar).getDisplayValues().forEach(function (r) { ada[kunci(r)] = true; });
    const baru = data.slice(1).filter(function (r) { return r.join('') && !ada[kunci(r)]; })
      .map(function (r) { return r.map(function (v) { return /^[=+]/.test(v) ? "'" + v : v; }); });
    if (baru.length) {
      const awal = ke.getLastRow() + 1;
      if (ke.getMaxRows() < awal + baru.length) ke.insertRowsAfter(ke.getMaxRows(), baru.length + 100);
      ke.getRange(awal, 1, baru.length, lebar).setNumberFormat('@').setValues(baru);
    }
    hasil.push(c[0] + ': ' + baru.length + ' baris disalin, ' + (data.length - 1 - baru.length) + ' sudah ada.');
  });
  return hasil;
}
