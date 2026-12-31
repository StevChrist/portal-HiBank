/**
 * Backend_Tunda_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.4.0 Production Migration Build)
 *
 * OOP Role: Tunda (Penundaan Transaksi / IASC) Configuration, Date/Currency Parsers,
 *           & Clean Sheet Repository (ZERO Dummy Data)
 * - Uses PRODUCTION_RESOURCE_IDS from Backend_Core_PortalConfig.gs
 * - Tabs: Penundaan, Cust Onboard, Kertas Kerja Penundaan, Log_Review_Revisi, Log_Unduhan_Email
 * - Live Sheet-first loading with clean empty-array defaults when no operational rows exist
 */

const TUNDA_CONFIG = Object.freeze({
  get SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_SHEET_ID; },
  SHEET_PENUNDAAN: 'Penundaan',
  SHEET_ONBOARD: 'Cust Onboard',
  SHEET_KERTAS_KERJA: 'Kertas Kerja Penundaan',
  SHEET_REVISI: 'Log_Review_Revisi',
  SHEET_UNDUHAN: 'Log_Unduhan_Email',
  SHEET_UNDUHAN_CADANGAN: 'Log_Berita_Acara', // dipakai bila Log_Unduhan_Email berisi data hiTunda
  // Dihitung oleh script di Sheet Tunda (script_sheet_tunda/Kode.gs)
  SHEET_REKAP: 'Rekap_Tunda',
  SHEET_REKAP_INFO: 'Rekap_Info',
  get ROOT_FOLDER_IASC_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_ROOT_FOLDER_IASC_ID; },
  get BERITA_ACARA_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BERITA_ACARA_FOLDER_ID; },
  get AUTO_BA_DEFAULT_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BERITA_ACARA_FOLDER_ID; },
  get CABANG_BA_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_CABANG_BA_FOLDER_ID; },
  get DOC_TEMPLATE_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_DOC_TEMPLATE_ID; },
  get BA_CABANG_TEMPLATE_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BA_CABANG_TEMPLATE_ID; },
  get REGISTER_BMKPT_SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_REGISTER_BMKPT_SHEET_ID; },
  get LOG_CABANG_SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_LOG_CABANG_SHEET_ID; },
  KERTAS_KERJA_HEADERS: Object.freeze([
    'No', 'Nama', 'CIF', 'Norek', 'Tanggal Email ke KAOPS', 'Tanggal Tunda', 'Jam Penundaan', 'KAOPS',
    'Batch', 'Saldo Akhir', 'Tanggal Buka', 'Nomor Register'
  ]),
  PENUNDAAN_HEADERS: Object.freeze([
    'No', 'Nama', 'CIF', 'Norek', 'Tanggal Email ke KAOPS', 'Tanggal Tunda', 'Jam Penundaan', 'KAOPS', 'Batch', 'Saldo Akhir',
    'Tanggal Buka', 'Tanggal Lapor goAML', 'Modus Penipuan', 'Kronologi Kejadian', 'Id Lapor', 'Link PDF', 'Nomor Register',
    'Keterangan', 'Kategori Aging', 'Jenis Penipuan Clean', 'Tanggal Email BA dari Cabang ke AML-CFT', 'Justifikasi QA'
  ]),
  BERITA_ACARA_PROP: 'HIPORTAL_TUNDA_BA_LIST_V2',
  BERITA_ACARA_LASTSYNC_PROP: 'HIPORTAL_TUNDA_BA_LASTSYNC_V2',
  REVIEW_SESSION_PROP: 'HIPORTAL_TUNDA_REVSESS_V1',
  BERITA_ACARA_CATEGORIES: Object.freeze([
    'BA Penundaan IASC',
    'BA Penundaan Eksternal',
    'BA Pemblokiran',
    'BA Henti Sementara'
  ]),
  BERITA_ACARA_HEADERS: Object.freeze([
    'Dedup_Key',
    'Nama_Berita_Acara',
    'Nama_File_Lampiran',
    'Subjek_Email',
    'Kategori',
    'Ukuran_KB',
    'Waktu_Email',
    'Drive_File_ID',
    'Preview_URL',
    'Download_URL',
    'Sumber_Arsip'
  ]),
  AGING_BUCKETS: Object.freeze([
    '1. <= 1 hari',
    '2. 2 - 7 hari',
    '3. 1 - 2 Minggu (8-14 hari)',
    '4. 2 - 4 Minggu (>1 Bulan)',
    '5. 1 - 2 Bulan (31-60 hari)',
    '6. > 2 Bulan (> 60 hari)'
  ]),
  get LIBRARY_LINKS() {
    return [
      {
        category: 'Database & Log',
        title: 'Spreadsheet Utama Penundaan (hiTunda)',
        desc: 'Database utama tab Penundaan, Cust Onboard, Kertas Kerja Penundaan, dan Log Review Revisi.',
        url: 'https://docs.google.com/spreadsheets/d/' + PRODUCTION_RESOURCE_IDS.TUNDA_SHEET_ID + '/edit?gid=0#gid=0',
        icon: 'database',
        badge: 'Sheet Utama'
      },
      {
        category: 'Database & Log',
        title: 'Sheet Register BMKPT & MIUKK',
        desc: 'Log penomoran surat keluar otomatis BMKPT (/AML/) & MIUKK (/MI-AML/).',
        url: 'https://docs.google.com/spreadsheets/d/' + PRODUCTION_RESOURCE_IDS.TUNDA_REGISTER_BMKPT_SHEET_ID + '/edit?gid=0#gid=0',
        icon: 'clipboard-list',
        badge: 'Register Surat'
      },
      {
        category: 'Database & Log',
        title: 'Sheet Log Input Cabang (Log_Cabang)',
        desc: 'Catatan input Berita Acara Penundaan langsung dari 14 Kantor Cabang Hibank.',
        url: 'https://docs.google.com/spreadsheets/d/' + PRODUCTION_RESOURCE_IDS.TUNDA_LOG_CABANG_SHEET_ID + '/edit',
        icon: 'building',
        badge: 'Log Cabang'
      },
      {
        category: 'Google Drive & Folder',
        title: 'Folder Drive Utama Penundaan (IASC)',
        desc: 'Direktori penyimpanan harian berkas BA, Laporan Docs, Laporan_Tunda.csv, dan XML goAML.',
        url: 'https://drive.google.com/drive/folders/' + PRODUCTION_RESOURCE_IDS.TUNDA_ROOT_FOLDER_IASC_ID,
        icon: 'layers',
        badge: 'Drive Root'
      },
      {
        category: 'Google Drive & Folder',
        title: 'Folder Penyimpanan Berita Acara (PDF)',
        desc: 'Target penyimpanan otomatis lampiran PDF Berita Acara (termasuk hasil ekstrak ZIP) dari shared inbox Gmail.',
        url: 'https://drive.google.com/drive/folders/' + PRODUCTION_RESOURCE_IDS.TUNDA_BERITA_ACARA_FOLDER_ID,
        icon: 'file-text',
        badge: 'Berita Acara'
      },
      {
        category: 'Google Drive & Folder',
        title: 'Folder Hasil Generate BA Cabang',
        desc: 'Arsip file Berita Acara Penundaan (PDF/DOCX) yang diterbitkan oleh KC/KCP.',
        url: 'https://drive.google.com/drive/folders/' + PRODUCTION_RESOURCE_IDS.TUNDA_CABANG_BA_FOLDER_ID,
        icon: 'file-text',
        badge: 'Arsip BA'
      },
      {
        category: 'Template Dokumen',
        title: 'Master Template Surat Laporan Penundaan (Docs)',
        desc: 'Template resmi Google Docs dengan placeholder <<NOMOR_SURAT>>, <<TANGGAL_PENUNDAAN>>, dan <<TABEL_DATA>>.',
        url: 'https://docs.google.com/document/d/' + PRODUCTION_RESOURCE_IDS.TUNDA_DOC_TEMPLATE_ID + '/edit',
        icon: 'file-plus',
        badge: 'Template Docs'
      },
      {
        category: 'Template Dokumen',
        title: 'Master Template Berita Acara Penundaan Cabang',
        desc: 'Template standar Berita Acara Penundaan Transaksi untuk petugas CS & Operation Manager cabang.',
        url: 'https://docs.google.com/document/d/' + PRODUCTION_RESOURCE_IDS.TUNDA_BA_CABANG_TEMPLATE_ID + '/edit',
        icon: 'edit-3',
        badge: 'Template BA'
      }
    ];
  }
});

/**
 * Kolom tab Penundaan dicari lewat judulnya, bukan nomor kolom, jadi aman bila posisi kolom bergeser.
 * jenis: text | digits | date | dateText | money | time. edit: true = boleh diubah dari Editor Log.
 */
const TUNDA_KOLOM = Object.freeze([
  { key: 'no', judul: ['No'] },
  { key: 'nama', judul: ['Nama', 'Nama Nasabah'], label: 'Nama', jenis: 'text', edit: true },
  { key: 'cif', judul: ['CIF'], label: 'CIF', jenis: 'digits', edit: true },
  { key: 'norek', judul: ['Norek', 'No Rekening'], label: 'Norek', jenis: 'digits', edit: true },
  { key: 'kaopsTgl', judul: ['Tanggal Email ke KAOPS'], label: 'Tgl Email ke KAOPS', jenis: 'date', edit: true },
  { key: 'tunda', judul: ['Tanggal Tunda'], label: 'Tgl Tunda', jenis: 'date', edit: true },
  { key: 'jam', judul: ['Jam Penundaan', 'Jam Tunda'], label: 'Jam Penundaan', jenis: 'time', edit: true },
  { key: 'cabang', judul: ['KAOPS'], label: 'KAOPS', jenis: 'text', edit: true },
  { key: 'batch', judul: ['Batch'], label: 'Batch', jenis: 'text', edit: true },
  { key: 'saldo', judul: ['Saldo Akhir'], label: 'Saldo Akhir', jenis: 'money', edit: true },
  { key: 'buka', judul: ['Tanggal Buka'], label: 'Tgl Buka', jenis: 'date', edit: true },
  { key: 'lapor', judul: ['Tanggal Lapor goAML'], label: 'Tgl Lapor goAML', jenis: 'dateText', edit: true },
  { key: 'modus', judul: ['Modus Penipuan'], label: 'Modus Penipuan', jenis: 'text', edit: true },
  { key: 'kronologi', judul: ['Kronologi Kejadian'], label: 'Kronologi', jenis: 'text', edit: true },
  { key: 'idLapor', judul: ['Id Lapor'], label: 'Id Lapor', jenis: 'text', edit: true },
  { key: 'register', judul: ['Nomor Register'], label: 'Nomor Register', jenis: 'text', edit: true },
  { key: 'keterangan', judul: ['Keterangan'], label: 'Keterangan', jenis: 'text', edit: true },
  { key: 'ba', judul: ['Tanggal Email BA dari Cabang ke AML-CFT'], label: 'Tgl Email BA Cabang', jenis: 'date', edit: true },
  { key: 'umur', judul: ['Kategori Aging'] },
  { key: 'modusClean', judul: ['Jenis Penipuan Clean'] },
  { key: 'qa', judul: ['Justifikasi QA'] }
]);

/** Urutan kolom data yang dikirim ke layar, dan judulnya di tab Rekap_Tunda. */
const TUNDA_REKAP_KOLOM = Object.freeze([
  ['baris', 'Baris'], ['no', 'No'], ['nama', 'Nama'], ['cif', 'CIF'], ['norek', 'Norek'], ['cabang', 'Cabang'], ['batch', 'Batch'], ['saldo', 'Saldo'],
  ['kaopsIso', 'Tgl_KAOPS'], ['tglTundaIso', 'Tgl_Tunda'], ['jamTunda', 'Jam_Tunda'], ['baIso', 'Tgl_Email_BA'], ['bukaIso', 'Tgl_Buka'],
  ['laporIso', 'Tgl_Lapor'], ['catatanLapor', 'Catatan_Lapor'], ['aging', 'Umur_Rekening'], ['modus', 'Modus'], ['nomorRegister', 'No_Register'],
  ['h1', 'Hari_KAOPS_BA'], ['h2', 'Hari_Tunda_BA'], ['h3', 'Hari_KAOPS_Tunda'], ['h4', 'Hari_Tunda_Lapor'],
  ['jumlahNorek', 'Jumlah_Norek'], ['justifikasi', 'Justifikasi_QA'],
  // Dari email IASC yang sudah diverifikasi. Kosong bila script Sheet masih versi lama.
  ['iascIso', 'Tgl_IASC', true], ['iascEmail', 'Waktu_Email_IASC', true], ['noTindakLanjut', 'No_Tindak_Lanjut', true]
]);

class TundaFormatter {
  /** Isi sel sebagai teks bersih; '-', '#N/A', dan sejenisnya dianggap kosong. */
  static text(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return isNaN(v.getTime()) ? '' : TundaFormatter.formatDmy(v);
    const s = String(v).replace(/^'/, '').trim();
    return s === '-' || /^#(N\/A|VALUE!|REF!|NAME\?|DIV\/0!|ERROR!)$/.test(s) ? '' : s;
  }

  /** Teks yang diawali = atau + akan dianggap rumus oleh Google Sheet, jadi diberi tanda petik. */
  static safeCellText(v) {
    const s = String(v == null ? '' : v).trim();
    return /^[=+]/.test(s) ? "'" + s : s;
  }

  static parseDateStrict(rawVal) {
    if (!rawVal) return null;
    if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
      return new Date(rawVal.getFullYear(), rawVal.getMonth(), rawVal.getDate());
    }
    const s = String(rawVal).replace(/^'/, '').replace(/^(minggu|senin|selasa|rabu|kamis|jumat|sabtu)\s*,\s*/i, '').trim();
    if (!s) return null;
    const mIndo = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/.exec(s);
    if (mIndo) {
      const d = parseInt(mIndo[1], 10), m = parseInt(mIndo[2], 10), y = parseInt(mIndo[3], 10);
      if (d >= 1 && d <= 31 && m >= 1 && m <= 12) return new Date(y, m - 1, d);
    }
    const mIso = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(s);
    if (mIso) {
      return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
    }
    const bulanMap = {
      jan: 0, januari: 0, feb: 1, februari: 1, pebruari: 1, mar: 2, maret: 2,
      apr: 3, april: 3, may: 4, mei: 4, jun: 5, juni: 5, jul: 6, juli: 6,
      aug: 7, agu: 7, agustus: 7, sep: 8, september: 8, oct: 9, okt: 9, oktober: 9,
      nov: 10, nop: 10, november: 10, dec: 11, des: 11, desember: 11
    };
    const mTxt = /^(\d{1,2})[\s\-\/]([a-zA-Z]+)[\s\-\/](\d{2,4})/.exec(s);
    if (mTxt && bulanMap.hasOwnProperty(mTxt[2].toLowerCase())) {
      let y3 = parseInt(mTxt[3], 10);
      if (y3 < 100) y3 += 2000;
      return new Date(y3, bulanMap[mTxt[2].toLowerCase()], parseInt(mTxt[1], 10));
    }
    const fb = new Date(s);
    return isNaN(fb.getTime()) ? null : new Date(fb.getFullYear(), fb.getMonth(), fb.getDate());
  }

  static parseSaldo(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === '') return 0;
    if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
    const str = String(rawVal).replace(/^Rp\.?\s*/i, '').trim();
    if (!str) return 0;
    const mDec = /^([\d.,]+)[.,](\d{2})$/.exec(str);
    if (mDec) {
      const intPart = mDec[1].replace(/[^0-9]/g, '');
      return parseFloat((intPart || '0') + '.' + mDec[2]) || 0;
    }
    return parseFloat(str.replace(/[^0-9\-]/g, '')) || 0;
  }

  static formatIso(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return '';
    return dateObj.getFullYear() + '-' + ('0' + (dateObj.getMonth() + 1)).slice(-2) + '-' + ('0' + dateObj.getDate()).slice(-2);
  }

  static formatDmy(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return '';
    return ('0' + dateObj.getDate()).slice(-2) + '/' + ('0' + (dateObj.getMonth() + 1)).slice(-2) + '/' + dateObj.getFullYear();
  }

  static formatTanggalIndo(dateValue) {
    const d = TundaFormatter.parseDateStrict(dateValue);
    if (!d) return String(dateValue || '');
    const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return ('0' + d.getDate()).slice(-2) + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
  }

  static formatTanggalIndoDenganHari(dateValue) {
    const d = TundaFormatter.parseDateStrict(dateValue);
    if (!d) return String(dateValue || '');
    const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    return hari[d.getDay()] + ', ' + TundaFormatter.formatTanggalIndo(d);
  }

  static computeAgingBucket(bukaObj, endObj) {
    if (!bukaObj || !endObj) return 'Belum Terhitung';
    const diffDays = Math.floor((endObj.getTime() - bukaObj.getTime()) / 86400000);
    if (diffDays < 0) return '1. <= 1 hari';
    if (diffDays <= 1) return '1. <= 1 hari';
    if (diffDays <= 7) return '2. 2 - 7 hari';
    if (diffDays <= 14) return '3. 1 - 2 Minggu (8-14 hari)';
    if (diffDays <= 30) return '4. 2 - 4 Minggu (>1 Bulan)';
    if (diffDays <= 60) return '5. 1 - 2 Bulan (31-60 hari)';
    return '6. > 2 Bulan (> 60 hari)';
  }

  static angkaKeHuruf(angka) {
    const n = Math.floor(Number(angka) || 0);
    const huruf = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
    if (n < 12) return huruf[n];
    if (n < 20) return huruf[n - 10] + ' Belas';
    if (n < 100) return huruf[Math.floor(n / 10)] + ' Puluh' + (n % 10 !== 0 ? ' ' + huruf[n % 10] : '');
    return String(n);
  }

  static formatRupiah(val) {
    const num = TundaFormatter.parseSaldo(val);
    const parts = num.toFixed(2).split('.');
    return 'Rp' + parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + parts[1];
  }

  static toTitleCase(str) {
    return String(str || '').replace(/\w\S*/g, function (txt) {
      return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
    });
  }

  static normalizeNameKey(raw) {
    return String(raw || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  static escapeXml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
}

class TundaDataRepository {
  getSpreadsheet() {
    try {
      return SpreadsheetHandleCache.open(TUNDA_CONFIG.SPREADSHEET_ID);
    } catch (e) {
      return null;
    }
  }

  getSpreadsheetUrl() {
    return 'https://docs.google.com/spreadsheets/d/' + TUNDA_CONFIG.SPREADSHEET_ID + '/edit?gid=0#gid=0';
  }

  /** Data layar Tunda: dari tab Rekap_Tunda bila sudah ada, selain itu langsung dari tab Penundaan (tanpa aging proses). */
  loadDashboardDataset() {
    const ss = this.getSpreadsheet();
    if (!ss) return { mode: 'Tidak terhubung', rows: [], onboardDaily: [], rekap: { ada: false, terakhir: '' } };
    const shOnb = ss.getSheetByName(TUNDA_CONFIG.SHEET_ONBOARD) || ss.getSheetByName('Dataset_Tunda');
    const onboardDaily = (shOnb && shOnb.getLastRow() >= 2) ? this.parseOnboardSheet(shOnb) : [];
    const rekapRows = this.readRekap(ss);
    if (rekapRows) {
      return { mode: 'Google Sheets', rows: rekapRows, onboardDaily: onboardDaily, rekap: { ada: true, terakhir: this.readRekapTime(ss) } };
    }
    const shPen = this.getPenundaanSheet(ss);
    const rows = (shPen && shPen.getLastRow() >= 2) ? this.parsePenundaanSheet(shPen) : [];
    return { mode: 'Google Sheets', rows: rows, onboardDaily: onboardDaily, rekap: { ada: false, terakhir: '' } };
  }

  getPenundaanSheet(ss) {
    return ss.getSheetByName(TUNDA_CONFIG.SHEET_PENUNDAAN) || this.findSheetCaseInsensitive(ss, 'penundaan');
  }

  /** @returns {Object} key kolom -> index (mulai 0), -1 bila judulnya tidak ada */
  static mapKolom(judulRow) {
    const norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    const ada = judulRow.map(norm);
    const peta = {};
    TUNDA_KOLOM.forEach(function (k) {
      peta[k.key] = -1;
      k.judul.some(function (j) { peta[k.key] = ada.indexOf(norm(j)); return peta[k.key] !== -1; });
    });
    return peta;
  }

  readRekap(ss) {
    const sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_REKAP);
    if (!sh || sh.getLastRow() < 1) return null;
    const vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
    const idx = TUNDA_REKAP_KOLOM.map(function (k) { return vals[0].indexOf(k[1]); });
    if (idx.some(function (i, n) { return i === -1 && !TUNDA_REKAP_KOLOM[n][2]; })) return null;
    return vals.slice(1).filter(function (r) { return r[idx[0]] !== ''; }).map(function (r) {
      return idx.map(function (i) { return i === -1 ? '' : String(r[i]).replace(/^'/, ''); });
    });
  }

  readRekapTime(ss) {
    const sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_REKAP_INFO);
    return sh ? String(sh.getRange(2, 2).getDisplayValues()[0][0] || '') : '';
  }

  findSheetCaseInsensitive(ss, nameLower) {
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].getName().trim().toLowerCase() === nameLower) return sheets[i];
    }
    return null;
  }

  /** Cadangan bila Rekap_Tunda belum dibuat. Urutan kolom sama dengan TUNDA_REKAP_KOLOM; aging proses dikosongkan. */
  parsePenundaanSheet(sheet) {
    const n = sheet.getLastRow() - 1;
    if (n < 1) return [];
    const all = sheet.getRange(1, 1, n + 1, sheet.getLastColumn()).getValues();
    const kol = TundaDataRepository.mapKolom(all[0]);
    const jam = kol.jam !== -1 ? sheet.getRange(2, kol.jam + 1, n, 1).getDisplayValues() : [];
    const data = all.slice(1);
    const cell = function (r, k) { return kol[k] === -1 ? '' : r[kol[k]]; };
    const text = function (r, k) { return TundaFormatter.text(cell(r, k)); };
    const iso = function (r, k) { return TundaFormatter.formatIso(TundaFormatter.parseDateStrict(cell(r, k))); };
    const keyNorek = function (r) { return text(r, 'norek').replace(/[^0-9A-Za-z]/g, ''); };
    const hitung = {};
    data.forEach(function (r) { const k = keyNorek(r); if (k) hitung[k] = (hitung[k] || 0) + 1; });

    const out = [];
    data.forEach(function (r, i) {
      const nama = text(r, 'nama'), norek = text(r, 'norek');
      const tunda = iso(r, 'tunda'), lapor = iso(r, 'lapor'), buka = iso(r, 'buka');
      if (!nama && !norek && !tunda && !lapor) return;
      const umurSheet = text(r, 'umur');
      out.push([
        i + 2, text(r, 'no') || i + 1, nama, text(r, 'cif'), norek, text(r, 'cabang') || 'Belum diisi', text(r, 'batch'), TundaFormatter.parseSaldo(cell(r, 'saldo')),
        iso(r, 'kaopsTgl'), tunda, jam[i] ? TundaFormatter.text(jam[i][0]) : '', iso(r, 'ba'), buka, lapor, lapor ? '' : text(r, 'lapor'),
        TUNDA_CONFIG.AGING_BUCKETS.indexOf(umurSheet) !== -1 ? umurSheet : TundaFormatter.computeAgingBucket(TundaFormatter.parseDateStrict(buka), TundaFormatter.parseDateStrict(tunda || lapor)),
        text(r, 'modusClean') || text(r, 'modus') || 'Belum diisi', text(r, 'register'),
        '', '', '', '', hitung[keyNorek(r)] || 0, text(r, 'qa'), '', '', ''
      ].map(String));
    });
    return out;
  }

  /* ==================== EDITOR LOG & JUSTIFIKASI QA ==================== */

  /** Membuka tab Penundaan beserta peta kolom dan seluruh isinya. */
  openPenundaan() {
    const ss = this.getSpreadsheet();
    const sheet = ss ? this.getPenundaanSheet(ss) : null;
    if (!sheet) throw new Error('Tab Penundaan tidak dapat dibuka.');
    const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), Math.max(1, sheet.getLastColumn())).getValues();
    const kol = TundaDataRepository.mapKolom(values[0]);
    if (kol.nama === -1 || kol.norek === -1) throw new Error('Judul kolom Nama atau Norek tidak ditemukan di tab Penundaan.');
    const jam = kol.jam !== -1 && values.length > 1 ? sheet.getRange(2, kol.jam + 1, values.length - 1, 1).getDisplayValues() : [];
    return { ss: ss, sheet: sheet, kol: kol, values: values, jam: jam };
  }

  /** Nilai satu sel dalam bentuk yang ditampilkan di Editor Log. */
  static editorValue(pen, rowIdx, k) {
    const c = pen.kol[k.key];
    if (c === -1) return '';
    if (k.jenis === 'time') return TundaFormatter.text((pen.jam[rowIdx - 1] || [''])[0]);
    const v = pen.values[rowIdx][c];
    if (k.jenis === 'date') return TundaFormatter.formatIso(TundaFormatter.parseDateStrict(TundaFormatter.text(v) ? v : ''));
    if (k.jenis === 'money') return TundaFormatter.text(v) === '' ? '' : String(TundaFormatter.parseSaldo(v));
    return TundaFormatter.text(v);
  }

  static isSameCustomer(pen, rowIdx, nama, norek) {
    const row = pen.values[rowIdx];
    return Boolean(row) && TundaFormatter.text(row[pen.kol.nama]) === String(nama || '') && TundaFormatter.text(row[pen.kol.norek]) === String(norek || '');
  }

  queryEditor(params) {
    const p = params || {};
    const pen = this.openPenundaan();
    const fields = TUNDA_KOLOM.filter(function (k) { return k.edit && pen.kol[k.key] !== -1; });
    const pantau = Array.isArray(p.pantau) ? p.pantau : [];
    const cari = String(p.cari || '').toLowerCase().trim();
    const kosongPerKolom = {};
    fields.forEach(function (k) { kosongPerKolom[k.key] = 0; });
    const cocok = [];
    let totalAktif = 0;
    for (let i = pen.values.length - 1; i >= 1; i--) {
      const nilai = {}, kosong = [];
      fields.forEach(function (k) {
        nilai[k.key] = TundaDataRepository.editorValue(pen, i, k);
        if (nilai[k.key] === '') kosong.push(k.key);
      });
      if (!nilai.nama && !nilai.norek && !nilai.cif && !nilai.tunda) continue;
      totalAktif++;
      kosong.forEach(function (k) { kosongPerKolom[k]++; });
      const lolos = p.mode === 'SEMUA' ? true
        : p.mode === 'KOLOM' ? kosong.indexOf(p.kolom) !== -1
        : kosong.some(function (k) { return pantau.indexOf(k) !== -1; });
      if (!lolos) continue;
      if (cari && [nilai.nama, nilai.cif, nilai.norek, nilai.cabang, nilai.register].join(' ').toLowerCase().indexOf(cari) === -1) continue;
      cocok.push({ baris: i + 1, nilai: nilai });
    }
    const perHalaman = 25;
    const totalHalaman = Math.max(1, Math.ceil(cocok.length / perHalaman));
    const halaman = Math.min(totalHalaman, Math.max(1, parseInt(p.halaman, 10) || 1));
    return {
      ok: true,
      kolom: fields.map(function (k) { return { key: k.key, label: k.label, jenis: k.jenis }; }),
      kosongPerKolom: kosongPerKolom, totalAktif: totalAktif, totalCocok: cocok.length,
      halaman: halaman, totalHalaman: totalHalaman, perHalaman: perHalaman,
      baris: cocok.slice((halaman - 1) * perHalaman, halaman * perHalaman)
    };
  }

  /**
   * Menyimpan perubahan per sel. Sel dilewati bila baris sudah berpindah, isinya sudah diubah orang lain,
   * atau berisi rumus, sehingga data nasabah lain tidak pernah tertimpa.
   */
  saveEditorChanges(changes) {
    const pen = this.openPenundaan();
    const tersimpan = [], gagal = [];
    changes.forEach(function (ch) {
      const k = TUNDA_KOLOM.filter(function (x) { return x.edit && x.key === ch.key; })[0];
      const baris = parseInt(ch.baris, 10);
      const tolak = function (alasan) { gagal.push({ baris: baris, key: ch.key, label: k ? k.label : '', nama: ch.nama, alasan: alasan }); };
      if (!k || pen.kol[k.key] === -1 || !(baris >= 2)) return tolak('kolom atau baris tidak dikenal');
      if (!TundaDataRepository.isSameCustomer(pen, baris - 1, ch.nama, ch.norek)) return tolak('baris sudah berpindah, muat ulang dulu');
      if (TundaDataRepository.editorValue(pen, baris - 1, k) !== String(ch.lama == null ? '' : ch.lama)) return tolak('sudah diubah orang lain, muat ulang dulu');
      const baru = String(ch.baru == null ? '' : ch.baru).trim();
      const cell = pen.sheet.getRange(baris, pen.kol[k.key] + 1);
      if (cell.getFormula()) return tolak('sel berisi rumus');
      if (baru === '') { cell.clearContent(); tersimpan.push({ baris: baris, key: k.key }); return; }
      const tgl = k.jenis === 'date' || k.jenis === 'dateText' ? TundaFormatter.parseDateStrict(/\d/.test(baru) ? baru : '') : null;
      if (k.jenis === 'date' && !tgl) return tolak('tanggal tidak valid');
      if (tgl) cell.setNumberFormat('dd/mm/yyyy').setValue(tgl);
      else if (k.jenis === 'money') {
        if (!/^\d+(\.\d+)?$/.test(baru)) return tolak('saldo harus angka');
        cell.setNumberFormat('#,##0.00').setValue(Number(baru));
      } else if (k.jenis === 'digits') cell.setNumberFormat('@').setValue(baru);
      else cell.setValue(TundaFormatter.safeCellText(baru));
      tersimpan.push({ baris: baris, key: k.key });
    });
    return { tersimpan: tersimpan, gagal: gagal };
  }

  saveJustifikasi(baris, nama, norek, teks) {
    const pen = this.openPenundaan();
    const rowIdx = parseInt(baris, 10) - 1;
    if (!(rowIdx >= 1) || !TundaDataRepository.isSameCustomer(pen, rowIdx, nama, norek)) {
      return { ok: false, message: 'Urutan baris di Sheet sudah berubah sejak perhitungan terakhir. Hitung ulang rekap, lalu coba lagi.' };
    }
    let c = pen.kol.qa;
    if (c === -1) {
      c = pen.sheet.getLastColumn();
      if (c + 1 > pen.sheet.getMaxColumns()) pen.sheet.insertColumnAfter(pen.sheet.getMaxColumns());
      pen.sheet.getRange(1, c + 1).setValue('Justifikasi QA').setFontWeight('bold');
    }
    pen.sheet.getRange(rowIdx + 1, c + 1).setValue(TundaFormatter.safeCellText(teks));

    // Rekap ikut diperbarui supaya langsung terlihat tanpa menunggu perhitungan berikutnya.
    const rekap = pen.ss.getSheetByName(TUNDA_CONFIG.SHEET_REKAP);
    if (rekap && rekap.getLastRow() >= 2) {
      const judul = rekap.getRange(1, 1, 1, rekap.getLastColumn()).getValues()[0];
      const cb = judul.indexOf('Baris'), cn = judul.indexOf('Norek'), cq = judul.indexOf('Justifikasi_QA');
      if (cb !== -1 && cn !== -1 && cq !== -1) {
        const isi = rekap.getRange(2, 1, rekap.getLastRow() - 1, judul.length).getValues();
        for (let i = 0; i < isi.length; i++) {
          if (Number(isi[i][cb]) === rowIdx + 1 && String(isi[i][cn]) === norek) { rekap.getRange(i + 2, cq + 1).setValue(TundaFormatter.safeCellText(teks)); break; }
        }
      }
    }
    return { ok: true };
  }

  parseOnboardSheet(sheet) {
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return [];
    const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    const out = [];
    for (let i = 0; i < data.length; i++) {
      const d = TundaFormatter.parseDateStrict(data[i][0]);
      const cnt = Number(TundaFormatter.parseSaldo(data[i][1])) || 0;
      const iso = TundaFormatter.formatIso(d);
      if (iso) {
        out.push({
          tglIso: iso,
          tglDisplay: TundaFormatter.formatDmy(d),
          monthKey: iso.slice(0, 7),
          yearKey: iso.slice(0, 4),
          totalOnboard: cnt
        });
      }
    }
    return out;
  }

  loadKertasKerja() {
    const ss = this.getSpreadsheet();
    if (ss) {
      const sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
      if (sh && sh.getLastRow() >= 2) {
        const vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(12, sh.getLastColumn())).getValues();
        const jam = sh.getRange(2, 7, vals.length, 1).getDisplayValues();
        const rows = [];
        for (let i = 0; i < vals.length; i++) {
          const r = vals[i];
          const nama = String(r[1] || '').trim();
          if (!nama) continue;
          const dTunda = TundaFormatter.parseDateStrict(r[5]);
          rows.push({
            no: Number(r[0]) || (rows.length + 1),
            nama: nama,
            cif: String(r[2] || '').replace(/^'/, '').trim(),
            norek: String(r[3] || '').replace(/^'/, '').trim(),
            cabang: String(r[7] || r[8] || '').trim(),
            tglTunda: TundaFormatter.formatDmy(dTunda) || String(r[5] || ''),
            tglTundaIso: TundaFormatter.formatIso(dTunda),
            jamTunda: TundaFormatter.text(jam[i][0]),
            saldo: TundaFormatter.parseSaldo(r[9]),
            nomorRegister: String(r[11] || '').trim(),
            modus: String(r[12] || '').trim()
          });
        }
        return rows;
      }
      return [];
    }
    const cached = this.readPropJson('HIPORTAL_TUNDA_KK_V1');
    return Array.isArray(cached) ? cached : [];
  }

  appendKertasKerjaRow(item) {
    const ss = this.getSpreadsheet();
    const current = this.loadKertasKerja();
    const nextNo = current.length + 1;
    const tgl = TundaFormatter.parseDateStrict(item.tglTundaIso || item.tglTunda) || new Date();
    const rowObj = {
      no: nextNo,
      nama: String(item.nama || '').trim().toUpperCase(),
      cif: String(item.cif || '').trim(),
      norek: String(item.norek || '').trim(),
      cabang: String(item.cabang || '').trim(),
      tglTunda: TundaFormatter.formatDmy(tgl),
      tglTundaIso: TundaFormatter.formatIso(tgl),
      jamTunda: String(item.jamTunda || '').trim(),
      saldo: TundaFormatter.parseSaldo(item.saldo),
      nomorRegister: String(item.nomorRegister || '').trim(),
      modus: String(item.modus || '').trim()
    };

    if (ss) {
      let sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
      if (!sh) {
        sh = ss.insertSheet(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
        sh.appendRow(TUNDA_CONFIG.KERTAS_KERJA_HEADERS);
      }
      sh.appendRow([
        rowObj.no, TundaFormatter.safeCellText(rowObj.nama), "'" + rowObj.cif, "'" + rowObj.norek, '',
        tgl, TundaFormatter.safeCellText(rowObj.jamTunda), TundaFormatter.safeCellText(rowObj.cabang), '', rowObj.saldo, '', TundaFormatter.safeCellText(rowObj.nomorRegister)
      ]);
    }
    if (!ss) {
      current.push(rowObj);
      this.writePropJson('HIPORTAL_TUNDA_KK_V1', current);
    }
    return rowObj;
  }

  loadRevisiList() {
    const ss = this.getSpreadsheet();
    if (ss) {
      const sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_REVISI);
      if (sh && sh.getLastRow() >= 2) {
        const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
        const out = [];
        for (let i = vals.length - 1; i >= 0; i--) {
          const r = vals[i];
          if (!r[0] && !r[3]) continue;
          const rawSt = String(r[2] || '').replace(/[^\x20-\x7E]/g, '').trim();
          out.push({
            rowIdx: i + 2,
            id: String(r[0] || ''),
            waktu: String(r[1] || ''),
            status: rawSt.toLowerCase().indexOf('selesai') !== -1 ? 'Selesai' : 'Perlu Revisi',
            nasabah: String(r[3] || ''),
            kategori: String(r[4] || ''),
            catatan: String(r[5] || '')
          });
        }
        return out;
      }
      return [];
    }
    const cached = this.readPropJson('HIPORTAL_TUNDA_REVISI_V1');
    return Array.isArray(cached) ? cached : [];
  }

  saveNewRevisi(nasabah, kategori, catatan) {
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss') + ' WIB';
    const item = {
      id: 'REV-' + Date.now(),
      waktu: nowStr,
      status: 'Perlu Revisi',
      nasabah: String(nasabah || '').trim(),
      kategori: String(kategori || '').trim(),
      catatan: String(catatan || '').trim()
    };
    const ss = this.getSpreadsheet();
    if (ss) {
      let sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_REVISI);
      if (!sh) {
        sh = ss.insertSheet(TUNDA_CONFIG.SHEET_REVISI);
        sh.appendRow(['ID', 'Waktu', 'Status', 'Nasabah', 'Kategori', 'Catatan']);
      }
      sh.appendRow([item.id, item.waktu, 'Perlu Revisi', item.nasabah, item.kategori, item.catatan]);
    }
    const list = this.loadRevisiList();
    list.unshift(item);
    this.writePropJson('HIPORTAL_TUNDA_REVISI_V1', list);
    return item;
  }

  markRevisiDone(revisiId) {
    const ss = this.getSpreadsheet();
    if (ss) {
      const sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_REVISI);
      if (sh && sh.getLastRow() >= 2) {
        const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
        for (let i = 0; i < vals.length; i++) {
          if (String(vals[i][0]).trim() === String(revisiId).trim()) {
            sh.getRange(i + 2, 3).setValue('Selesai');
            break;
          }
        }
      }
    }
    const list = this.loadRevisiList();
    list.forEach(function (it) {
      if (String(it.id) === String(revisiId)) it.status = 'Selesai';
    });
    this.writePropJson('HIPORTAL_TUNDA_REVISI_V1', list);
    return true;
  }

  /** Tab daftar Berita Acara. Tab bernama sama milik hiTunda (judul kolom berbeda) tidak pernah diubah. */
  ensureBeritaAcaraSheet(ss) {
    const headers = TUNDA_CONFIG.BERITA_ACARA_HEADERS;
    const cocok = function (sh) { return sh.getLastRow() === 0 || String(sh.getRange(1, 1).getValue()).trim().toLowerCase() === 'dedup_key'; };
    let sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_UNDUHAN);
    if (sh && !cocok(sh)) sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_UNDUHAN_CADANGAN) || ss.insertSheet(TUNDA_CONFIG.SHEET_UNDUHAN_CADANGAN);
    if (!sh) sh = ss.insertSheet(TUNDA_CONFIG.SHEET_UNDUHAN);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      BaseSheetRepository.styleHeaderRow(sh, headers.length);
    }
    return sh;
  }

  loadBeritaAcaraList() {
    const ss = this.getSpreadsheet();
    if (ss) {
      const sh = this.ensureBeritaAcaraSheet(ss);
      const lastRow = sh.getLastRow();
      if (lastRow >= 2) {
        const vals = sh.getRange(2, 1, lastRow - 1, TUNDA_CONFIG.BERITA_ACARA_HEADERS.length).getValues();
        const items = [];
        for (let i = 0; i < vals.length; i++) {
          const r = vals[i];
          const namaFile = String(r[2] || '').trim();
          if (!namaFile) continue;
          const fileId = String(r[7] || '').trim();
          items.push({
            dedupKey: String(r[0] || '').trim(),
            namaBeritaAcara: String(r[1] || namaFile.replace(/\.pdf$/i, '')).trim(),
            namaFile: namaFile,
            subjekEmail: String(r[3] || '').trim(),
            kategori: String(r[4] || 'BA Penundaan IASC').trim(),
            ukuranKb: Number(r[5]) || 0,
            waktuEmail: String(r[6] || '').trim(),
            driveFileId: fileId,
            previewUrl: String(r[8] || (fileId ? ('https://drive.google.com/file/d/' + fileId + '/preview') : '')).trim(),
            downloadUrl: String(r[9] || (fileId ? ('https://drive.google.com/uc?export=download&id=' + fileId) : '')).trim(),
            sumberArsip: String(r[10] || 'PDF Langsung').trim()
          });
        }
        return items.reverse();
      }
      return [];
    }

    const cached = BaseSheetRepository.loadChunkedProperty(TUNDA_CONFIG.BERITA_ACARA_PROP);
    return Array.isArray(cached) ? cached : [];
  }

  appendBeritaAcaraItems(newItems) {
    const list = Array.isArray(newItems) ? newItems : [];
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss') + ' WIB';
    this.writePropJson(TUNDA_CONFIG.BERITA_ACARA_LASTSYNC_PROP, nowStr);
    if (!list.length) return nowStr;

    const ss = this.getSpreadsheet();
    if (ss) {
      const sh = this.ensureBeritaAcaraSheet(ss);
      const rows = list.map(function (it) {
        return [
          it.dedupKey || '',
          it.namaBeritaAcara || '',
          it.namaFile || '',
          it.subjekEmail || '',
          it.kategori || 'BA Penundaan IASC',
          Number(it.ukuranKb) || 0,
          it.waktuEmail || '',
          it.driveFileId || '',
          it.previewUrl || '',
          it.downloadUrl || '',
          it.sumberArsip || 'PDF Langsung'
        ];
      });
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, TUNDA_CONFIG.BERITA_ACARA_HEADERS.length).setValues(rows);
      return nowStr;
    }

    const existing = this.loadBeritaAcaraList();
    const merged = list.concat(existing);
    BaseSheetRepository.saveChunkedProperty(TUNDA_CONFIG.BERITA_ACARA_PROP, merged);
    return nowStr;
  }

  readPropJson(key) {
    try {
      const raw = PropertiesService.getScriptProperties().getProperty(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  writePropJson(key, obj) {
    try {
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(obj));
    } catch (e) { /* ignore quota */ }
  }

  /**
   * Ensures all 5 Tunda tabs exist with Hibank-styled headers ONLY (ZERO dummy rows).
   * Safe to run repeatedly — never overwrites tabs that already contain operational data.
   */
  ensureEmptySheetStructure() {
    const ss = this.getSpreadsheet();
    if (!ss) return { ok: true, mode: 'ScriptProperties', tabsReady: 0, sheetUrl: this.getSpreadsheetUrl() };

    const initTab = function (name, headers) {
      let sh = ss.getSheetByName(name);
      if (!sh) sh = ss.insertSheet(name);
      if (sh.getLastRow() === 0) {
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        BaseSheetRepository.styleHeaderRow(sh, headers.length);
      }
      return sh;
    };

    initTab(TUNDA_CONFIG.SHEET_PENUNDAAN, TUNDA_CONFIG.PENUNDAAN_HEADERS);
    initTab(TUNDA_CONFIG.SHEET_ONBOARD, ['Tanggal', 'Total Onboard']);
    initTab(TUNDA_CONFIG.SHEET_KERTAS_KERJA, TUNDA_CONFIG.KERTAS_KERJA_HEADERS);
    initTab(TUNDA_CONFIG.SHEET_REVISI, ['ID', 'Waktu', 'Status', 'Nasabah', 'Kategori', 'Catatan']);
    this.ensureBeritaAcaraSheet(ss);

    return { ok: true, mode: 'Google Sheets', tabsReady: 5, sheetUrl: this.getSpreadsheetUrl() };
  }
}
