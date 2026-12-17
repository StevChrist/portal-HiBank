/**
 * Backend_Tunda_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.1.0 OOP Architecture)
 *
 * OOP Role: Tunda (Penundaan Transaksi / IASC) Configuration, Date/Currency Parsers,
 *           Seed Builder & Sheet Repository
 * - Dedicated Google Spreadsheet ID: 17OlP5FYIC8YFZPGZYTGCAEZe7TOuP9kvIIPq68JgENg
 * - Tabs: Penundaan, Cust Onboard, Kertas Kerja Penundaan, Log_Review_Revisi, Log_Unduhan_Email
 * - Live Sheet-first loading with automatic chunk-safe ScriptProperties fallback for preview
 */

const TUNDA_CONFIG = Object.freeze({
  SPREADSHEET_ID: '17OlP5FYIC8YFZPGZYTGCAEZe7TOuP9kvIIPq68JgENg',
  SHEET_PENUNDAAN: 'Penundaan',
  SHEET_ONBOARD: 'Cust Onboard',
  SHEET_KERTAS_KERJA: 'Kertas Kerja Penundaan',
  SHEET_REVISI: 'Log_Review_Revisi',
  SHEET_UNDUHAN: 'Log_Unduhan_Email',
  ROOT_FOLDER_IASC_ID: '1VkLQZdt4krgi46uWI7SwtC-60UrwckR0',
  BERITA_ACARA_FOLDER_ID: '1aYuJZQXZktjCe23Nq1IRTkrE6wUMre__',
  AUTO_BA_DEFAULT_FOLDER_ID: '1aYuJZQXZktjCe23Nq1IRTkrE6wUMre__',
  CABANG_BA_FOLDER_ID: '1YdMSYxCdAa8tndc8NA2VsjvyD28k-bFI',
  DOC_TEMPLATE_ID: '13FMCgr6INSqtfBwBFsG_ndAOaOEM2uWrI8BOdgeOMqA',
  BA_CABANG_TEMPLATE_ID: '1Cop71Y8aM8K5-fIKcSH1pCHPclGB6mPURq6nIEmKGgE',
  REGISTER_BMKPT_SPREADSHEET_ID: '1yqDIkU03iqzqYAwuSjaytAu19aeSrw-kY0Sz5OXha_I',
  LOG_CABANG_SPREADSHEET_ID: '1MD6aSdmKKczseJWu2NC5rhJ7h8SePMGeDZaArPe7c8U',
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
  LIBRARY_LINKS: Object.freeze([
    {
      category: 'Database & Log',
      title: 'Spreadsheet Utama Penundaan (hiTunda)',
      desc: 'Database utama tab Penundaan, Cust Onboard, Kertas Kerja Penundaan, dan Log Review Revisi.',
      url: 'https://docs.google.com/spreadsheets/d/17OlP5FYIC8YFZPGZYTGCAEZe7TOuP9kvIIPq68JgENg/edit?gid=0#gid=0',
      icon: 'database',
      badge: 'Sheet Utama'
    },
    {
      category: 'Database & Log',
      title: 'Sheet Register BMKPT & MIUKK',
      desc: 'Log penomoran surat keluar otomatis BMKPT (/AML/) & MIUKK (/MI-AML/).',
      url: 'https://docs.google.com/spreadsheets/d/1yqDIkU03iqzqYAwuSjaytAu19aeSrw-kY0Sz5OXha_I/edit?gid=0#gid=0',
      icon: 'clipboard-list',
      badge: 'Register Surat'
    },
    {
      category: 'Database & Log',
      title: 'Sheet Log Input Cabang (Log_Cabang)',
      desc: 'Catatan input Berita Acara Penundaan langsung dari 14 Kantor Cabang Hibank.',
      url: 'https://docs.google.com/spreadsheets/d/1MD6aSdmKKczseJWu2NC5rhJ7h8SePMGeDZaArPe7c8U/edit#gid=1778457710',
      icon: 'building',
      badge: 'Log Cabang'
    },
    {
      category: 'Google Drive & Folder',
      title: 'Folder Drive Utama Penundaan (IASC)',
      desc: 'Direktori penyimpanan harian berkas BA, Laporan Docs, Laporan_Tunda.csv, dan XML goAML.',
      url: 'https://drive.google.com/drive/folders/1VkLQZdt4krgi46uWI7SwtC-60UrwckR0',
      icon: 'layers',
      badge: 'Drive Root'
    },
    {
      category: 'Google Drive & Folder',
      title: 'Folder Penyimpanan Berita Acara (PDF)',
      desc: 'Target penyimpanan otomatis lampiran PDF Berita Acara (termasuk hasil ekstrak ZIP) dari shared inbox Gmail.',
      url: 'https://drive.google.com/drive/folders/1aYuJZQXZktjCe23Nq1IRTkrE6wUMre__',
      icon: 'file-text',
      badge: 'Berita Acara'
    },
    {
      category: 'Google Drive & Folder',
      title: 'Folder Hasil Generate BA Cabang',
      desc: 'Arsip file Berita Acara Penundaan (PDF/DOCX) yang diterbitkan oleh KC/KCP.',
      url: 'https://drive.google.com/drive/folders/1YdMSYxCdAa8tndc8NA2VsjvyD28k-bFI',
      icon: 'file-text',
      badge: 'Arsip BA'
    },
    {
      category: 'Template Dokumen',
      title: 'Master Template Surat Laporan Penundaan (Docs)',
      desc: 'Template resmi Google Docs dengan placeholder <<NOMOR_SURAT>>, <<TANGGAL_PENUNDAAN>>, dan <<TABEL_DATA>>.',
      url: 'https://docs.google.com/document/d/13FMCgr6INSqtfBwBFsG_ndAOaOEM2uWrI8BOdgeOMqA/edit',
      icon: 'file-plus',
      badge: 'Template Docs'
    },
    {
      category: 'Template Dokumen',
      title: 'Master Template Berita Acara Penundaan Cabang',
      desc: 'Template standar Berita Acara Penundaan Transaksi untuk petugas CS & Operation Manager cabang.',
      url: 'https://docs.google.com/document/d/1Cop71Y8aM8K5-fIKcSH1pCHPclGB6mPURq6nIEmKGgE/edit',
      icon: 'edit-3',
      badge: 'Template BA'
    }
  ])
});

class TundaFormatter {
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

class TundaDummySeeder {
  static buildSeedBundle() {
    const moduses = [
      'Penipuan Investasi Bodong',
      'Penipuan Transaksi Belanja Online',
      'Penipuan Mengaku Pihak Lain (Fake Call)',
      'Penipuan Kerja Paruh Waktu (Like/Subscribe)',
      'Penipuan APK / Phishing Link',
      'Penipuan Pinjaman Online Ilegal'
    ];
    const cabangList = [
      'KC Tomang (KC Khusus)', 'KC A Yani Bandung', 'KC BKT Darmo Surabaya', 'KC Denpasar',
      'KC Medan', 'KCP Bumi Serpong Damai', 'KCP Kelapa Gading', 'KCP Mangga Dua', 'KCP Jatinegara'
    ];
    const names = [
      'MOCH FAZRI HIDAYAT', 'DIMAS PRASETYO', 'SITI NURHALIZA', 'ARIF BUDIMAN', 'RINA WIJAYANTI',
      'HENDRA SAPUTRA', 'EKO SANTOSO', 'DEWI ANGGRAINI', 'FAJAR NUGROHO', 'PUTRI RAHMAWATI',
      'BAGUS SETIAWAN', 'NANDA PERMATA', 'RIZKY RAMADHAN', 'YUNIARTI LESTARI', 'TEGUH WIBOWO',
      'LESTARI HANDAYANI', 'BAYU KUSUMA', 'INTAN PERMATASARI', 'AGUNG PRABOWO', 'MEILANI PUTRI',
      'WAHYU HIDAYAT', 'FITRIANI AZZAHRA', 'INDRA GUNAWAN', 'Nadia Safitri', 'RAHMAD HIDAYAT',
      'CITRA KIRANA', 'ANDREAS WIJAYA', 'REZA PAHLEVI', 'AMELIA KARTIKA', 'GALIH PRATAMA',
      'NOVITA SARI', 'YOGA PERDANA', 'TIARA ANDINI', 'DENI KURNIAWAN', 'MELISA SUSANTI',
      'ROBI HERMAWAN', 'SILVIA ANANDA', 'ILHAM MAULANA', 'BUNGA CITRA', 'ADITYA NUGRAHA',
      'KARTIKA DEWI', 'FARHAN HAKIM', 'VINA MARLINA', 'HARIS SETIAWAN', 'LISA ANGGRAENI',
      'ZAINAL ABIDIN', 'SEKAR ARUM', 'TOMMY GUNAWAN'
    ];
    // Aging day offsets to produce realistic distribution across all 6 buckets (with heavy <=1 hari & 2-7 hari IASC pattern)
    const agingOffsets = [0, 1, 0, 3, 5, 1, 10, 1, 22, 4, 0, 45, 1, 2, 12, 0, 6, 75, 1, 3, 0, 18, 1, 5, 9, 0, 35, 1, 4, 0, 2, 11, 1, 0, 25, 4, 1, 65, 0, 3, 1, 7, 15, 0, 2, 1, 4, 0];
    const monthSlots = [
      1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5,
      6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8,
      9, 9, 9, 9, 10, 10, 10, 10, 10,
      11, 11, 11, 11, 11, 11, 12, 12, 12, 12, 12, 12
    ];
    const saldos = [
      24500000, 3200000, 15750000, 890000, 42800000, 5600000, 12400000, 1850000,
      67500000, 4100000, 19160000, 750000, 31200000, 2900000, 11350000, 920000
    ];

    const records = [];
    for (let i = 0; i < names.length; i++) {
      const mo = monthSlots[i];
      const day = Math.min(26, 2 + ((i * 5) % 24));
      const tundaDate = new Date(2026, mo - 1, day);
      const laporDate = new Date(2026, mo - 1, Math.min(28, day + (i % 2)));
      const bukaDate = new Date(tundaDate.getTime() - agingOffsets[i] * 86400000);
      const aging = TundaFormatter.computeAgingBucket(bukaDate, tundaDate);
      const cif = '60' + String(380100 + i * 137);
      const norek = '610' + String(1104500 + i * 293);
      const jam = ('0' + (9 + (i % 8))).slice(-2) + ':' + ('0' + ((i * 11) % 60)).slice(-2) + ' WIB';
      records.push({
        no: i + 1,
        nama: names[i].toUpperCase(),
        cif: cif,
        norek: norek,
        cabang: cabangList[i % cabangList.length],
        saldo: saldos[i % saldos.length],
        tglTundaIso: TundaFormatter.formatIso(tundaDate),
        tglTundaDisplay: TundaFormatter.formatDmy(tundaDate),
        jamTunda: jam,
        tglIso: TundaFormatter.formatIso(laporDate),
        tglDisplay: TundaFormatter.formatDmy(laporDate),
        yearKey: '2026',
        monthKey: '2026-' + ('0' + mo).slice(-2),
        bukaIso: TundaFormatter.formatIso(bukaDate),
        bukaDisplay: TundaFormatter.formatDmy(bukaDate),
        bukaMonth: TundaFormatter.formatIso(bukaDate).slice(0, 7),
        aging: aging,
        modus: moduses[i % moduses.length],
        nomorRegister: ('0' + mo).slice(-2) + '.0' + ((i % 4) + 1) + '/AML/' + ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'][mo - 1] + '/2026',
        statusLaporan: i >= names.length - 5 ? 'In Progress' : 'Dilaporkan goAML'
      });
    }

    const onboardDaily = [];
    const monthlyOnboardTotals = [1420, 1510, 1680, 1590, 1740, 1820, 1910, 1860, 2040, 2150, 2290, 2410];
    for (let m = 1; m <= 12; m++) {
      const mKey = '2026-' + ('0' + m).slice(-2);
      const tot = monthlyOnboardTotals[m - 1];
      const part1 = Math.round(tot * 0.36);
      const part2 = Math.round(tot * 0.34);
      const part3 = tot - part1 - part2;
      [
        { day: 5, cnt: part1 },
        { day: 15, cnt: part2 },
        { day: 25, cnt: part3 }
      ].forEach(function (pt) {
        const d = new Date(2026, m - 1, pt.day);
        onboardDaily.push({
          tglIso: TundaFormatter.formatIso(d),
          tglDisplay: TundaFormatter.formatDmy(d),
          monthKey: mKey,
          yearKey: '2026',
          totalOnboard: pt.cnt
        });
      });
    }

    const kertasKerja = records.slice(-8).map(function (r, idx) {
      return {
        no: idx + 1,
        nama: r.nama,
        cif: r.cif,
        norek: r.norek,
        cabang: r.cabang,
        tglTunda: r.tglTundaDisplay,
        tglTundaIso: r.tglTundaIso,
        jamTunda: r.jamTunda,
        saldo: r.saldo,
        nomorRegister: '12.04/AML/XII/2026',
        modus: r.modus
      };
    });

    const revisiList = [
      { id: 'REV-2026-001', waktu: '14/12/2026 14:20 WIB', status: 'Perlu Revisi', nasabah: '1. SEKAR ARUM (6101118000)', kategori: 'Saldo/Nominal Beda', catatan: 'Nominal pada tabel surat berbeda Rp50.000 dengan mutasi DWH terakhir.' },
      { id: 'REV-2026-002', waktu: '13/12/2026 11:05 WIB', status: 'Selesai', nasabah: '2. TOMMY GUNAWAN (6101118293)', kategori: 'Tanggal/Jam Salah', catatan: 'Jam penundaan disesuaikan menjadi 14:30 WIB sesuai BA Cabang.' }
    ];

    return { records: records, onboardDaily: onboardDaily, kertasKerja: kertasKerja, revisiList: revisiList };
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

  loadDashboardDataset() {
    const ss = this.getSpreadsheet();
    if (ss) {
      const shPen = ss.getSheetByName(TUNDA_CONFIG.SHEET_PENUNDAAN) || this.findSheetCaseInsensitive(ss, 'penundaan');
      if (shPen && shPen.getLastRow() >= 2) {
        const records = this.parsePenundaanSheet(shPen);
        const shOnb = ss.getSheetByName(TUNDA_CONFIG.SHEET_ONBOARD) || ss.getSheetByName('Dataset_Tunda');
        const onboardDaily = (shOnb && shOnb.getLastRow() >= 2)
          ? this.parseOnboardSheet(shOnb)
          : TundaDummySeeder.buildSeedBundle().onboardDaily;
        return { mode: 'Google Sheets', records: records, onboardDaily: onboardDaily };
      }
    }

    const propRaw = this.readPropJson('HIPORTAL_TUNDA_RECORDS_V1');
    if (propRaw && Array.isArray(propRaw.records) && propRaw.records.length) {
      return { mode: 'ScriptProperties', records: propRaw.records, onboardDaily: propRaw.onboardDaily || [] };
    }
    const seed = TundaDummySeeder.buildSeedBundle();
    this.writePropJson('HIPORTAL_TUNDA_RECORDS_V1', { records: seed.records, onboardDaily: seed.onboardDaily });
    return { mode: ss ? 'Seed Fallback' : 'ScriptProperties', records: seed.records, onboardDaily: seed.onboardDaily };
  }

  findSheetCaseInsensitive(ss, nameLower) {
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].getName().trim().toLowerCase() === nameLower) return sheets[i];
    }
    return null;
  }

  parsePenundaanSheet(sheet) {
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return [];
    const maxCol = Math.max(sheet.getLastColumn(), 27);
    const data = sheet.getRange(2, 1, lastRow - 1, maxCol).getValues();
    const out = [];
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const nama = String(row[1] || '').trim();
      const cif = String(row[2] || '').replace(/^'/, '').trim();
      const norek = String(row[3] || '').replace(/^'/, '').trim();
      const rawTglTunda = row[5];
      const jamTunda = String(row[6] || '').trim();
      const rawSaldo = row[9];
      const rawTglBuka = row[10];
      const rawTglLapor = row[11];
      const modusRaw = String(row[12] || '').trim();
      const agingSheet = String(row[20] || '').trim();
      const modusClean = String(row[26] || '').trim();
      if (!nama && !cif && !norek && !rawTglLapor) continue;

      const dLapor = TundaFormatter.parseDateStrict(rawTglLapor);
      const dBuka = TundaFormatter.parseDateStrict(rawTglBuka);
      const dTunda = TundaFormatter.parseDateStrict(rawTglTunda);
      const aging = agingSheet || TundaFormatter.computeAgingBucket(dBuka, dTunda || dLapor);
      const isoLapor = TundaFormatter.formatIso(dLapor || dTunda);
      const isoBuka = TundaFormatter.formatIso(dBuka);
      const isoTunda = TundaFormatter.formatIso(dTunda);

      out.push({
        no: Number(row[0]) || (i + 1),
        nama: nama,
        cif: cif,
        norek: norek,
        cabang: String(row[7] || row[8] || 'KC Hibank').trim(),
        saldo: TundaFormatter.parseSaldo(rawSaldo),
        tglTundaIso: isoTunda,
        tglTundaDisplay: TundaFormatter.formatDmy(dTunda),
        jamTunda: jamTunda || '-',
        tglIso: isoLapor,
        tglDisplay: TundaFormatter.formatDmy(dLapor || dTunda),
        yearKey: isoLapor ? isoLapor.slice(0, 4) : '',
        monthKey: isoLapor ? isoLapor.slice(0, 7) : '',
        bukaIso: isoBuka,
        bukaDisplay: TundaFormatter.formatDmy(dBuka),
        bukaMonth: isoBuka ? isoBuka.slice(0, 7) : '',
        aging: aging || 'Belum Terhitung',
        modus: modusClean || modusRaw || 'Penipuan IASC',
        nomorRegister: String(row[13] || '').trim(),
        statusLaporan: isoLapor ? 'Dilaporkan goAML' : 'In Progress'
      });
    }
    return out;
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
            jamTunda: String(r[6] || '').trim(),
            saldo: TundaFormatter.parseSaldo(r[9]),
            nomorRegister: String(r[11] || '').trim(),
            modus: String(r[12] || '').trim()
          });
        }
        return rows;
      }
    }
    const cached = this.readPropJson('HIPORTAL_TUNDA_KK_V1');
    if (Array.isArray(cached) && cached.length) return cached;
    const seed = TundaDummySeeder.buildSeedBundle().kertasKerja;
    this.writePropJson('HIPORTAL_TUNDA_KK_V1', seed);
    return seed;
  }

  appendKertasKerjaRow(item) {
    const ss = this.getSpreadsheet();
    const current = this.loadKertasKerja();
    const nextNo = current.length + 1;
    const rowObj = {
      no: nextNo,
      nama: String(item.nama || '').trim().toUpperCase(),
      cif: String(item.cif || '').trim(),
      norek: String(item.norek || '').trim(),
      cabang: String(item.cabang || 'KC Tomang (KC Khusus)').trim(),
      tglTunda: item.tglTunda || TundaFormatter.formatDmy(TundaFormatter.parseDateStrict(item.tglTundaIso) || new Date()),
      tglTundaIso: item.tglTundaIso || TundaFormatter.formatIso(new Date()),
      jamTunda: String(item.jamTunda || '10:00 WIB').trim(),
      saldo: TundaFormatter.parseSaldo(item.saldo),
      nomorRegister: String(item.nomorRegister || '').trim(),
      modus: String(item.modus || 'Penipuan IASC').trim()
    };

    if (ss) {
      let sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
      if (!sh) {
        sh = ss.insertSheet(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
        sh.appendRow(['No', 'Nama', 'CIF', 'Norek', 'Tanggal Surat', 'Tanggal Tunda', 'Jam Tunda', 'Cabang', 'Keterangan', 'Saldo', 'Tanggal Buka', 'Nomor Register', 'Modus']);
      }
      sh.appendRow([
        rowObj.no, rowObj.nama, "'" + rowObj.cif, "'" + rowObj.norek, '',
        rowObj.tglTunda, rowObj.jamTunda, rowObj.cabang, '', rowObj.saldo, '', rowObj.nomorRegister, rowObj.modus
      ]);
    }
    current.push(rowObj);
    this.writePropJson('HIPORTAL_TUNDA_KK_V1', current);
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
    }
    const cached = this.readPropJson('HIPORTAL_TUNDA_REVISI_V1');
    if (Array.isArray(cached) && cached.length) return cached;
    const seed = TundaDummySeeder.buildSeedBundle().revisiList;
    this.writePropJson('HIPORTAL_TUNDA_REVISI_V1', seed);
    return seed;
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

  buildSeedBeritaAcara() {
    const folderId = TUNDA_CONFIG.BERITA_ACARA_FOLDER_ID;
    const baseUrl = 'https://drive.google.com/drive/folders/' + folderId;
    return [
      {
        dedupKey: 'SEED-BA-01::ba_penundaan_iasc_moch_fazri.pdf',
        namaBeritaAcara: 'BA_Penundaan_IASC_MOCH_FAZRI',
        namaFile: 'BA_Penundaan_IASC_MOCH_FAZRI.pdf',
        subjekEmail: '[IASC] Berita Acara Penundaan Transaksi Rekening 6101104500',
        kategori: 'BA Penundaan IASC',
        ukuranKb: 248,
        waktuEmail: '16/12/2026 09:15 WIB',
        waktuTs: 1797387300000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'PDF Langsung'
      },
      {
        dedupKey: 'SEED-BA-02::ba_penundaan_iasc_siti_nurhaliza.pdf',
        namaBeritaAcara: 'BA_Penundaan_IASC_SITI_NURHALIZA',
        namaFile: 'BA_Penundaan_IASC_SITI_NURHALIZA.pdf',
        subjekEmail: '[IASC] Penundaan Transaksi KC A Yani Bandung — Batch 1',
        kategori: 'BA Penundaan IASC',
        ukuranKb: 312,
        waktuEmail: '16/12/2026 10:40 WIB',
        waktuTs: 1797392400000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'Ekstrak ZIP: Bundel_IASC_Bandung.zip'
      },
      {
        dedupKey: 'SEED-BA-03::ba_penundaan_iasc_pt_karya_logistik.pdf',
        namaBeritaAcara: 'BA_Penundaan_IASC_PT_KARYA_LOGISTIK',
        namaFile: 'BA_Penundaan_IASC_PT_KARYA_LOGISTIK.pdf',
        subjekEmail: 'FW: Berita Acara Penundaan IASC KC BKT Darmo Surabaya',
        kategori: 'BA Penundaan IASC',
        ukuranKb: 425,
        waktuEmail: '15/12/2026 16:22 WIB',
        waktuTs: 1797326520000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'PDF Langsung'
      },
      {
        dedupKey: 'SEED-BA-04::ba_penundaan_eksternal_polda_metro.pdf',
        namaBeritaAcara: 'BA_Penundaan_Eksternal_Polda_Metro',
        namaFile: 'BA_Penundaan_Eksternal_Polda_Metro.pdf',
        subjekEmail: 'Permintaan Penundaan Eksternal Surat APH Polda Metro Jaya',
        kategori: 'BA Penundaan Eksternal',
        ukuranKb: 518,
        waktuEmail: '14/12/2026 14:05 WIB',
        waktuTs: 1797231900000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'PDF Langsung'
      },
      {
        dedupKey: 'SEED-BA-05::ba_pemblokiran_rekening_6101188291.pdf',
        namaBeritaAcara: 'BA_Pemblokiran_Rekening_6101188291',
        namaFile: 'BA_Pemblokiran_Rekening_6101188291.pdf',
        subjekEmail: 'Berita Acara Pemblokiran Rekening Nasabah KC Tomang',
        kategori: 'BA Pemblokiran',
        ukuranKb: 196,
        waktuEmail: '12/12/2026 11:30 WIB',
        waktuTs: 1797049800000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'PDF Langsung'
      },
      {
        dedupKey: 'SEED-BA-06::ba_henti_sementara_ppatk_2026.pdf',
        namaBeritaAcara: 'BA_Henti_Sementara_PPATK_2026',
        namaFile: 'BA_Henti_Sementara_PPATK_2026.pdf',
        subjekEmail: 'Berita Acara Penghentian Sementara Transaksi PPATK',
        kategori: 'BA Henti Sementara',
        ukuranKb: 284,
        waktuEmail: '10/12/2026 15:10 WIB',
        waktuTs: 1796890200000,
        driveFileId: '',
        previewUrl: baseUrl,
        downloadUrl: baseUrl,
        sumberArsip: 'Ekstrak ZIP: Arsip_PPATK_Des2026.zip'
      }
    ];
  }

  ensureBeritaAcaraSheet(ss) {
    let sh = ss.getSheetByName(TUNDA_CONFIG.SHEET_UNDUHAN);
    const headers = TUNDA_CONFIG.BERITA_ACARA_HEADERS;
    if (!sh) {
      sh = ss.insertSheet(TUNDA_CONFIG.SHEET_UNDUHAN);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      BaseSheetRepository.styleHeaderRow(sh, headers.length);
      return sh;
    }
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      BaseSheetRepository.styleHeaderRow(sh, headers.length);
    } else {
      const firstCell = String(sh.getRange(1, 1).getValue() || '').trim().toLowerCase();
      if (firstCell !== 'dedup_key') {
        sh.clearContents();
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        BaseSheetRepository.styleHeaderRow(sh, headers.length);
      }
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
    if (Array.isArray(cached) && cached.length) return cached;
    const seed = this.buildSeedBeritaAcara();
    BaseSheetRepository.saveChunkedProperty(TUNDA_CONFIG.BERITA_ACARA_PROP, seed);
    return seed;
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

  seedSpreadsheetIfEmpty() {
    const ss = this.getSpreadsheet();
    const seed = TundaDummySeeder.buildSeedBundle();
    if (!ss) return { ok: true, mode: 'ScriptProperties', count: seed.records.length, sheetUrl: this.getSpreadsheetUrl() };

    let shPen = ss.getSheetByName(TUNDA_CONFIG.SHEET_PENUNDAAN);
    if (!shPen) shPen = ss.insertSheet(TUNDA_CONFIG.SHEET_PENUNDAAN);
    if (shPen.getLastRow() < 2) {
      shPen.clear();
      const hdr = [
        'No', 'Nama', 'CIF', 'Norek', 'Tgl Surat', 'Tanggal Tunda', 'Jam Tunda', 'Cabang',
        'Keterangan', 'Saldo Akhir', 'Tanggal Buka', 'Tanggal Lapor goAML', 'Modus', 'Nomor Register',
        'Col15', 'Col16', 'Col17', 'Col18', 'Col19', 'Col20', 'Kategori Aging',
        'Col22', 'Col23', 'Col24', 'Col25', 'Col26', 'Modus Clean'
      ];
      shPen.getRange(1, 1, 1, hdr.length).setValues([hdr]).setBackground('#047F8C').setFontColor('#FFFFFF').setFontWeight('bold');
      const rows = seed.records.map(function (r) {
        return [
          r.no, r.nama, "'" + r.cif, "'" + r.norek, r.tglTundaDisplay, r.tglTundaDisplay, r.jamTunda, r.cabang,
          r.statusLaporan, r.saldo, r.bukaDisplay, r.tglDisplay, r.modus, r.nomorRegister,
          '', '', '', '', '', '', r.aging, '', '', '', '', '', r.modus
        ];
      });
      shPen.getRange(2, 1, rows.length, hdr.length).setValues(rows);
      shPen.setFrozenRows(1);
    }

    let shOnb = ss.getSheetByName(TUNDA_CONFIG.SHEET_ONBOARD);
    if (!shOnb) shOnb = ss.insertSheet(TUNDA_CONFIG.SHEET_ONBOARD);
    if (shOnb.getLastRow() < 2) {
      shOnb.clear();
      shOnb.getRange(1, 1, 1, 2).setValues([['Tanggal', 'Total Onboard']]).setBackground('#047F8C').setFontColor('#FFFFFF').setFontWeight('bold');
      const oRows = seed.onboardDaily.map(function (o) { return [o.tglDisplay, o.totalOnboard]; });
      shOnb.getRange(2, 1, oRows.length, 2).setValues(oRows);
      shOnb.setFrozenRows(1);
    }

    let shKk = ss.getSheetByName(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
    if (!shKk) shKk = ss.insertSheet(TUNDA_CONFIG.SHEET_KERTAS_KERJA);
    if (shKk.getLastRow() < 2) {
      shKk.clear();
      const kkHdr = ['No', 'Nama', 'CIF', 'Norek', 'Tgl Surat', 'Tanggal Tunda', 'Jam Tunda', 'Cabang', 'Keterangan', 'Saldo', 'Tanggal Buka', 'Nomor Register', 'Modus'];
      shKk.getRange(1, 1, 1, kkHdr.length).setValues([kkHdr]).setBackground('#047F8C').setFontColor('#FFFFFF').setFontWeight('bold');
      const kkRows = seed.kertasKerja.map(function (k) {
        return [k.no, k.nama, "'" + k.cif, "'" + k.norek, k.tglTunda, k.tglTunda, k.jamTunda, k.cabang, '', k.saldo, '', k.nomorRegister, k.modus];
      });
      shKk.getRange(2, 1, kkRows.length, kkHdr.length).setValues(kkRows);
      shKk.setFrozenRows(1);
    }

    return { ok: true, mode: 'Google Sheets', count: seed.records.length, sheetUrl: this.getSpreadsheetUrl() };
  }
}
