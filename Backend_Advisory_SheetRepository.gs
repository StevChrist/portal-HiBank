/**
 * Backend_Advisory_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.3.0 OOP Architecture)
 *
 * OOP Role: Persistence, Resilient Parser & Seeder Repository for Assignment "Advisory"
 * - Spreadsheet ID: 1LqeAqLfmmLcp2pTntAamAUjfPhCOuPddKh7O7h1sock
 * - Tab 1: "Log Kajian" (16 columns: No .. File Memo)
 * - Tab 2: "Log Due Dilligence " (11 columns: Jenis .. Detail)
 *
 * Auto-seeds missing/empty tabs into Google Sheets without overwriting existing user rows.
 * Strictly ES6 / Google Apps Script V8 parser-safe (zero static class fields, zero ?. / ??).
 */

const ADVISORY_CONFIG = Object.freeze({
  SPREADSHEET_ID: '1LqeAqLfmmLcp2pTntAamAUjfPhCOuPddKh7O7h1sock',
  SHEET_KAJIAN: 'Log Kajian',
  SHEET_DD: 'Log Due Dilligence ',
  CACHE_KEY: 'HIPORTAL_ADVISORY_BUNDLE_V1',
  CACHE_TTL_SEC: 120
});

const ADVISORY_KAJIAN_HEADERS = Object.freeze([
  'No',
  'Tanggal Email',
  'Permintaan by',
  'Divisi Permintaaner',
  'PIC',
  'Jenis Dokumen',
  'Progress Balasan',
  'Deadline Permintaan',
  'Link Dokumen Permintaan',
  'Link Dokumen Pendukung',
  'PIC AML',
  'Link Draft Memo',
  'Tanggal Memo',
  'No Memo',
  'Judul Memo',
  'File Memo'
]);

const ADVISORY_DD_HEADERS = Object.freeze([
  'Jenis',
  'Tanggal Permintaan',
  'Tanggal Tindak Lanjut',
  'Jumlah Data',
  'DTTOT',
  'PSPM',
  'PEP',
  'AML News',
  'Link Hasil Pengecekan',
  'Done/Inprogress',
  'Detail'
]);

class AdvisoryFormatter {
  static parseDateToIso(val) {
    if (!val) return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
    }
    if (typeof val === 'number' && val > 20000 && val < 90000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + Math.round(val) * 86400000);
      return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2);
    }
    const str = String(val).trim();
    if (!str) return '';
    const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
    if (iso) return iso[1] + '-' + ('0' + iso[2]).slice(-2) + '-' + ('0' + iso[3]).slice(-2);
    // e.g. "30 Desember 2025", "7-Jan-26", "12-Feb-26", "10-Aug-26"
    const named = /^(\d{1,2})[\s/-]+([A-Za-z]+)[\s/-]+(\d{2,4})$/.exec(str);
    if (named) {
      const m = AdvisoryFormatter.MONTH_MAP[named[2].toLowerCase()];
      if (m) {
        let yr = parseInt(named[3], 10);
        if (yr < 100) yr += 2000;
        return yr + '-' + ('0' + m).slice(-2) + '-' + ('0' + named[1]).slice(-2);
      }
    }
    const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(str);
    if (dmy) {
      let yr2 = parseInt(dmy[3], 10);
      if (yr2 < 100) yr2 += 2000;
      return yr2 + '-' + ('0' + dmy[2]).slice(-2) + '-' + ('0' + dmy[1]).slice(-2);
    }
    return str;
  }

  static parseIntSafe(val) {
    if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val);
    const cleaned = String(val == null ? '' : val).replace(/[^0-9-]/g, '');
    return cleaned ? (parseInt(cleaned, 10) || 0) : 0;
  }

  static normalizeProgress(val) {
    const s = String(val || '').trim().toLowerCase();
    if (s === 'done' || s === 'selesai' || s === 'closed' || s === 'approved') return 'Done';
    return 'Inprogress';
  }

  static normalizeKajianCategory(val) {
    const s = String(val || '').trim();
    const low = s.toLowerCase();
    if (low.indexOf('kebijakan') !== -1 || low.indexOf('prosedur') !== -1) return 'Penilaian Kebijakan & Prosedur Internal';
    if (low.indexOf('produk') !== -1 || low.indexOf('layanan') !== -1 || low.indexOf('aktivitas') !== -1) return 'Penilaian Produk, Layanan & Aktivitas';
    return s || 'Laporan Advisory Lainnya';
  }

  static normalizeDdJenis(val) {
    const s = String(val || '').trim();
    const low = s.toLowerCase();
    if (low.indexOf('vendor') !== -1 || low === 'kyv') return 'Know Your Vendor';
    if (low.indexOf('employee') !== -1 || low.indexOf('pegawai') !== -1 || low === 'kye') return 'Know Your Employee';
    if (low.indexOf('partner') !== -1 || low.indexOf('kyp') !== -1) {
      if (low.indexOf('external') !== -1 || low.indexOf('eksternal') !== -1) return 'Know Your Partner (External)';
      if (low.indexOf('internal') !== -1) return 'Know Your Partner (Internal)';
      return 'Know Your Partner (Internal)';
    }
    return s || 'Know Your Vendor';
  }
}

AdvisoryFormatter.MONTH_MAP = Object.freeze({
  jan: 1, january: 1, januari: 1,
  feb: 2, february: 2, februari: 2,
  mar: 3, march: 3, maret: 3,
  apr: 4, april: 4,
  may: 5, mei: 5,
  jun: 6, june: 6, juni: 6,
  jul: 7, july: 7, juli: 7,
  aug: 8, august: 8, agu: 8, agustus: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, okt: 10, oktober: 10,
  nov: 11, november: 11,
  dec: 12, december: 12, des: 12, desember: 12
});

class AdvisorySeedData {
  /**
   * 53 realistic Kajian rows led by exact 4 sample rows from uploaded workbook:
   * - Penilaian Kebijakan & Prosedur Internal: 28 (25 Done, 3 Inprogress -> 89%)
   * - Penilaian Produk, Layanan & Aktivitas:   12 (10 Done, 2 Inprogress -> 83%)
   * - Laporan Advisory Lainnya:                13 (13 Done, 0 Inprogress -> 100%)
   */
  static buildKajianRecords() {
    const exactSamples = [
      {
        id: 'KAJ-001', no: 1, tanggalEmail: '2025-12-30', permintaanBy: 'Email', divisi: 'DIGITAL',
        pic: 'Adyka Fajar Anugrah', jenisDokumen: 'Penilaian Produk, Layanan & Aktivitas', progress: 'Done',
        deadline: '', linkPermintaan: 'CMP Review - 0.0.0.0 Prosedur Virtual Debit Card.docx',
        linkPendukung: 'Informasi Layanan Pengembangan Product Virtual Card Dengan Principal Mastercard',
        picAml: 'Ayu', linkDraftMemo: '', tanggalMemo: '2026-01-07', noMemo: '07.05/MI-AML/I/2026',
        judulMemo: 'Kajian APU PPT dan PPSPM atas Memo Analisis Produk dan Aktivitas Baru (MAPAB) dan Prosedur Virtual Debit Card',
        fileMemo: '07.05 Kajian APU PPT dan PPSPM atas Memo Analisis Produk dan Aktivitas Baru (MAPAB) dan Prosedur Virtual Debit Card.pdf'
      },
      {
        id: 'KAJ-002', no: 2, tanggalEmail: '2026-02-12', permintaanBy: 'Email', divisi: 'Hibank@work',
        pic: 'Fransiska Lusyana Hanny S', jenisDokumen: 'Penilaian Produk, Layanan & Aktivitas', progress: 'Done',
        deadline: '', linkPermintaan: '', linkPendukung: '', picAml: 'Ayu', linkDraftMemo: '',
        tanggalMemo: '2026-02-20', noMemo: '20.01/MI-AML/II/2026',
        judulMemo: 'Kajian Terhadap Tindak Lanjut Proses KYC Registrasi Nasabah Baru Payroll',
        fileMemo: '20.01. Kajian Terhadap Tindak Lanjut Proses KYC Registrasi Nasabah Baru Payroll.docx.pdf'
      },
      {
        id: 'KAJ-003', no: 3, tanggalEmail: '2026-01-03', permintaanBy: 'Inisiatif AML', divisi: 'AML-CFT',
        pic: 'Ayu Kusumawardhani', jenisDokumen: 'Laporan Advisory Lainnya', progress: 'Done',
        deadline: '', linkPermintaan: '', linkPendukung: '', picAml: 'Ayu', linkDraftMemo: '',
        tanggalMemo: '2026-01-05', noMemo: '05.01/MI-AML/I/2026',
        judulMemo: 'Penyampaian Kewajiban Pengkinian Data Nasabah Periode Tahun 2026',
        fileMemo: '05.01 Penyampaian Kewajiban Pengkinian Data Nasabah Periode Tahun 2026.pdf'
      },
      {
        id: 'KAJ-004', no: 4, tanggalEmail: '2026-08-04', permintaanBy: 'Inisiatif AML', divisi: 'AML-CFT',
        pic: 'Ayu Kusumawardhani', jenisDokumen: 'Penilaian Kebijakan & Prosedur Internal', progress: 'Done',
        deadline: '', linkPermintaan: '', linkPendukung: '', picAml: 'Ayu', linkDraftMemo: '',
        tanggalMemo: '2026-08-10', noMemo: '10.02/MI-AML/VIII/2026',
        judulMemo: 'Parameter dan Service Level Agreement (SLA) Monitoring Transaksi Keuangan Mencurigakan',
        fileMemo: '10.02. Parameter dan Service Level Agreement SLA Monitoring Transaksi.pdf'
      }
    ];

    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const divList = ['DIGITAL', 'Hibank@work', 'OPERATIONS', 'PRODUCT & CHANNEL', 'CORPORATE BANKING', 'RISK & COMPLIANCE', 'RETAIL FUNDING', 'IT SECURITY'];
    const reqPics = ['Adyka Fajar Anugrah', 'Fransiska Lusyana Hanny S', 'Budi Santoso', 'Dimas Prakoso', 'Nadia Kartika', 'Hendra Gunawan', 'Sinta Permata', 'Reza Mahendra'];
    const amlPics = ['Ayu', 'Ayu', 'Rindah', 'Dewi', 'Glenn', 'Rendi'];

    // Monthly targets across Jan..Dec totaling 49 generated + 4 exact = 53
    // Exact rows sit in months: Jan(2), Feb(1), Aug(1)
    const specPlan = [];
    // Remaining Kebijakan & Prosedur Internal: 27 (24 Done, 3 Inprogress)
    const kebTitles = [
      'Review SOP Penerapan Program APU PPT & PPSPM Cabang',
      'Pemutakhiran Kebijakan CDD & EDD Nasabah High Risk',
      'Kajian Prosedur Penanganan Transaksi Keuangan Mencurigakan',
      'Review Pedoman Screening Watchlist DTTOT & PPSPM',
      'Penyesuaian Prosedur Penundaan Transaksi IASC',
      'Kajian Kebijakan Beneficial Owner Nasabah Korporasi',
      'Review SOP Pelaporan LTKT & LTKL goAML v5.0.2',
      'Pemutakhiran Matriks Risk Rating Customer 2026',
      'Kajian Prosedur Pembukaan Rekening Digital e-KYC',
      'Review Kebijakan Pengkinian Data Nasabah Berkala'
    ];
    const kebMonths = [1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9, 10, 10, 11, 12];
    for (let i = 0; i < 27; i++) {
      specPlan.push({
        jenis: 'Penilaian Kebijakan & Prosedur Internal',
        done: i < 24,
        month: kebMonths[i],
        title: kebTitles[i % kebTitles.length] + ' (Batch ' + (Math.floor(i / kebTitles.length) + 1) + ')'
      });
    }

    // Remaining Produk, Layanan & Aktivitas: 10 (8 Done, 2 Inprogress)
    const prodTitles = [
      'Kajian MAPAB Fitur QRIS Cross-Border Hibank Mobile',
      'Penilaian Risiko Produk Tabungan Bisnis UMKM Digital',
      'Kajian Aktivitas Kerja Sama Payment Gateway Merchant',
      'Review Fitur Transfer Valas & Remittance Korporasi',
      'Penilaian Produk Kredit Supply Chain Financing',
      'Kajian Layanan Open API Disbursement Payroll'
    ];
    const prodMonths = [1, 1, 3, 5, 6, 7, 8, 9, 10, 11];
    for (let j = 0; j < 10; j++) {
      specPlan.push({
        jenis: 'Penilaian Produk, Layanan & Aktivitas',
        done: j < 8,
        month: prodMonths[j],
        title: prodTitles[j % prodTitles.length]
      });
    }

    // Remaining Laporan Advisory Lainnya: 12 (all 12 Done)
    const lapTitles = [
      'Advisory Kepatuhan POJK APU PPT Triwulan',
      'Tanggapan Konsultasi Transaksi High-Value Korporasi',
      'Briefing Tipologi TPPU Sektor Digital Banking',
      'Advisory Mitigasi Risiko Akun Dormant & Reaktivasi',
      'Laporan Evaluasi Efektivitas Parameter Alert AML',
      'Rekomendasi Tindak Lanjut Audit Internal APU PPT'
    ];
    const lapMonths = [1, 1, 2, 3, 4, 5, 7, 8, 8, 9, 10, 10];
    for (let k = 0; k < 12; k++) {
      specPlan.push({
        jenis: 'Laporan Advisory Lainnya',
        done: true,
        month: lapMonths[k],
        title: lapTitles[k % lapTitles.length] + ' #' + (k + 1)
      });
    }

    const list = exactSamples.slice();
    specPlan.forEach(function (sp, idx) {
      const num = idx + 5;
      const mStr = String(sp.month).padStart(2, '0');
      const dayEmail = Math.min(24, 3 + ((idx * 5) % 21));
      const dayMemo = Math.min(28, dayEmail + 3 + (idx % 4));
      const emailDate = '2026-' + mStr + '-' + String(dayEmail).padStart(2, '0');
      const memoDate = sp.done ? ('2026-' + mStr + '-' + String(dayMemo).padStart(2, '0')) : '';
      const dlDay = Math.min(28, dayEmail + 7);
      const deadlineDate = '2026-' + mStr + '-' + String(dlDay).padStart(2, '0');
      const noMemo = sp.done ? (String(dayMemo).padStart(2, '0') + '.' + String((idx % 9) + 1).padStart(2, '0') + '/MI-AML/' + roman[sp.month - 1] + '/2026') : '';

      list.push({
        id: 'KAJ-' + String(num).padStart(3, '0'),
        no: num,
        tanggalEmail: emailDate,
        permintaanBy: idx % 4 === 0 ? 'Memo Internal' : 'Email',
        divisi: divList[idx % divList.length],
        pic: reqPics[idx % reqPics.length],
        jenisDokumen: sp.jenis,
        progress: sp.done ? 'Done' : 'Inprogress',
        deadline: deadlineDate,
        linkPermintaan: '',
        linkPendukung: '',
        picAml: amlPics[idx % amlPics.length],
        linkDraftMemo: '',
        tanggalMemo: memoDate,
        noMemo: noMemo,
        judulMemo: sp.title,
        fileMemo: sp.done ? (noMemo.replace(/\//g, '.') + ' ' + sp.title + '.pdf') : ''
      });
    });

    return list;
  }

  /**
   * 69 realistic Due Diligence rows led by exact 3 sample rows from uploaded workbook:
   * - Know Your Vendor (KYV):            27 (27 Done, 0 Inprogress -> 100%)
   * - Know Your Partner (Internal):      14 (13 Done, 1 Inprogress -> 93%)
   * - Know Your Partner (External):      14 (5 Done,  9 Inprogress -> 36%)
   * - Know Your Employee (KYE):          14 (14 Done, 0 Inprogress -> 100%)
   * Total: 69 (59 Done, 10 Inprogress -> 86%)
   */
  static buildDueDiligenceRecords() {
    const exactSamples = [
      {
        id: 'DD-001', jenis: 'Know Your Vendor', tanggalPermintaan: '2025-12-29', tanggalTindakLanjut: '2026-01-05',
        jumlahData: 19, dttot: 0, pspm: 0, pep: 0, amlNews: 0,
        linkHasil: 'https://drive.google.com/file/d/1oZ5PnGWQLOXsSqOg4lKJkZwmhSUje8A1/view?usp=drive_link',
        status: 'Done', detail: 'Pengecekan 19 Pengurus Vendor'
      },
      {
        id: 'DD-002', jenis: 'Know Your Partner (Internal)', tanggalPermintaan: '2026-01-13', tanggalTindakLanjut: '2026-01-14',
        jumlahData: 23, dttot: 0, pspm: 0, pep: 0, amlNews: 0,
        linkHasil: 'https://drive.google.com/file/d/1kBubexk-Vc_ucSoNDBgwXk2QL6NqRPAD/view?usp=drive_link',
        status: 'Done', detail: 'Pengecekan 23 Pengurus Partner Internal'
      },
      {
        id: 'DD-003', jenis: 'Know Your Employee', tanggalPermintaan: '2026-01-13', tanggalTindakLanjut: '2026-01-14',
        jumlahData: 23, dttot: 0, pspm: 0, pep: 0, amlNews: 0,
        linkHasil: 'https://drive.google.com/file/d/1kBubexk-Vc_ucSoNDBgwXk2QL6NqRPAD/view?usp=drive_link',
        status: 'Done', detail: 'Screening 23 Calon Pegawai Hibank'
      }
    ];

    // Remaining 66 records matching monthly curve (peak in Nov: 12) and exact category counts
    const plan = [];
    // 26 more KYV (all Done)
    const kyvMonths = [1, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 10, 10, 11, 11, 11, 11, 12];
    for (let a = 0; a < 26; a++) {
      plan.push({ jenis: 'Know Your Vendor', done: true, month: kyvMonths[a], data: 8 + ((a * 5) % 24), pep: a === 9 ? 1 : 0, news: a === 17 ? 1 : 0, detail: 'Pengecekan Pengurus & BO Vendor #' + (a + 2) });
    }
    // 13 more KYP Internal (12 Done, 1 Inprogress)
    const kypIntMonths = [2, 3, 4, 5, 6, 7, 7, 8, 9, 10, 11, 11, 12];
    for (let b = 0; b < 13; b++) {
      plan.push({ jenis: 'Know Your Partner (Internal)', done: b < 12, month: kypIntMonths[b], data: 10 + ((b * 4) % 18), pep: b === 4 ? 1 : 0, news: 0, detail: 'Due Diligence Partner Internal BNI Group #' + (b + 2) });
    }
    // 14 KYP External (5 Done, 9 Inprogress)
    const kypExtMonths = [3, 5, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 11, 12];
    for (let c = 0; c < 14; c++) {
      plan.push({ jenis: 'Know Your Partner (External)', done: c < 5, month: kypExtMonths[c], data: 12 + ((c * 7) % 26), pep: c === 2 ? 1 : 0, news: c === 6 ? 1 : 0, detail: 'Due Diligence Mitra Fintech / Aggregator Eksternal #' + (c + 1) });
    }
    // 13 more KYE (all Done)
    const kyeMonths = [2, 3, 4, 5, 6, 6, 7, 7, 8, 9, 10, 11, 12];
    for (let d = 0; d < 13; d++) {
      plan.push({ jenis: 'Know Your Employee', done: true, month: kyeMonths[d], data: 14 + ((d * 3) % 20), pep: 0, news: 0, detail: 'Screening Calon Pegawai Batch ' + (d + 2) });
    }

    const list = exactSamples.slice();
    plan.forEach(function (p, idx) {
      const num = idx + 4;
      const mStr = String(p.month).padStart(2, '0');
      const dReq = Math.min(25, 2 + ((idx * 3) % 22));
      const dDone = Math.min(28, dReq + 1 + (idx % 3));
      list.push({
        id: 'DD-' + String(num).padStart(3, '0'),
        jenis: p.jenis,
        tanggalPermintaan: '2026-' + mStr + '-' + String(dReq).padStart(2, '0'),
        tanggalTindakLanjut: p.done ? ('2026-' + mStr + '-' + String(dDone).padStart(2, '0')) : '',
        jumlahData: p.data,
        dttot: 0,
        pspm: 0,
        pep: p.pep || 0,
        amlNews: p.news || 0,
        linkHasil: p.done ? 'https://drive.google.com/drive/folders/1K8gQAxMrOnK2ZGxl7e3JfunJtUxDFXnJ' : '',
        status: p.done ? 'Done' : 'Inprogress',
        detail: p.detail
      });
    });

    return list;
  }
}

class AdvisoryRepository {
  static findSheet(ss, candidates) {
    if (!ss) return null;
    for (let i = 0; i < candidates.length; i++) {
      const exact = ss.getSheetByName(candidates[i]);
      if (exact) return exact;
    }
    if (typeof ss.getSheets === 'function') {
      const all = ss.getSheets();
      const norm = candidates.map(function (c) { return c.toLowerCase().replace(/[\s_-]+/g, ''); });
      for (let j = 0; j < all.length; j++) {
        const nameNorm = String(all[j].getName() || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
        if (norm.indexOf(nameNorm) !== -1) return all[j];
      }
    }
    return null;
  }

  static kajianToRow(item) {
    return [
      item.no || '',
      item.tanggalEmail || '',
      item.permintaanBy || '',
      item.divisi || '',
      item.pic || '',
      item.jenisDokumen || '',
      item.progress || 'Inprogress',
      item.deadline || '',
      item.linkPermintaan || '',
      item.linkPendukung || '',
      item.picAml || '',
      item.linkDraftMemo || '',
      item.tanggalMemo || '',
      item.noMemo || '',
      item.judulMemo || '',
      item.fileMemo || ''
    ];
  }

  static ddToRow(item) {
    return [
      item.jenis || '',
      item.tanggalPermintaan || '',
      item.tanggalTindakLanjut || '',
      Number(item.jumlahData) || 0,
      Number(item.dttot) || 0,
      Number(item.pspm) || 0,
      Number(item.pep) || 0,
      Number(item.amlNews) || 0,
      item.linkHasil || '',
      item.status || 'Inprogress',
      item.detail || ''
    ];
  }

  static parseKajianSheet(sheet) {
    const values = sheet.getDataRange().getValues();
    if (!values || values.length <= 1) return [];
    const hMap = {};
    values[0].forEach(function (h, idx) {
      const k = String(h || '').trim().toLowerCase();
      if (k) hMap[k] = idx;
    });
    const col = function (names, fallback) {
      for (let i = 0; i < names.length; i++) {
        if (hMap[names[i]] !== undefined) return hMap[names[i]];
      }
      return fallback;
    };
    const cNo = col(['no'], 0);
    const cTglEm = col(['tanggal email'], 1);
    const cBy = col(['permintaan by'], 2);
    const cDiv = col(['divisi permintaaner', 'divisi'], 3);
    const cPic = col(['pic'], 4);
    const cJenis = col(['jenis dokumen'], 5);
    const cProg = col(['progress balasan', 'progress'], 6);
    const cDl = col(['deadline permintaan', 'deadline'], 7);
    const cLReq = col(['link dokumen permintaan'], 8);
    const cLSup = col(['link dokumen pendukung'], 9);
    const cPicAml = col(['pic aml'], 10);
    const cLDraft = col(['link draft memo'], 11);
    const cTglM = col(['tanggal memo'], 12);
    const cNoM = col(['no memo'], 13);
    const cJud = col(['judul memo'], 14);
    const cFile = col(['file memo'], 15);

    const list = [];
    for (let r = 1; r < values.length; r++) {
      const row = values[r];
      const judul = String(row[cJud] || '').trim();
      const jenis = String(row[cJenis] || '').trim();
      const noMemo = String(row[cNoM] || '').trim();
      if (!judul && !jenis && !noMemo) continue;
      const num = AdvisoryFormatter.parseIntSafe(row[cNo]) || (list.length + 1);
      list.push({
        id: 'KAJ-' + String(num).padStart(3, '0'),
        rowNumber: r + 1,
        no: num,
        tanggalEmail: AdvisoryFormatter.parseDateToIso(row[cTglEm]),
        permintaanBy: String(row[cBy] || '').trim(),
        divisi: String(row[cDiv] || '').trim(),
        pic: String(row[cPic] || '').trim(),
        jenisDokumen: AdvisoryFormatter.normalizeKajianCategory(jenis),
        progress: AdvisoryFormatter.normalizeProgress(row[cProg]),
        deadline: AdvisoryFormatter.parseDateToIso(row[cDl]),
        linkPermintaan: String(row[cLReq] || '').trim(),
        linkPendukung: String(row[cLSup] || '').trim(),
        picAml: String(row[cPicAml] || '').trim() || '—',
        linkDraftMemo: String(row[cLDraft] || '').trim(),
        tanggalMemo: AdvisoryFormatter.parseDateToIso(row[cTglM]),
        noMemo: noMemo,
        judulMemo: judul || '(Tanpa Judul Memo)',
        fileMemo: String(row[cFile] || '').trim()
      });
    }
    return list;
  }

  static parseDdSheet(sheet) {
    const values = sheet.getDataRange().getValues();
    if (!values || values.length <= 1) return [];
    const hMap = {};
    values[0].forEach(function (h, idx) {
      const k = String(h || '').trim().toLowerCase();
      if (k) hMap[k] = idx;
    });
    const col = function (names, fallback) {
      for (let i = 0; i < names.length; i++) {
        if (hMap[names[i]] !== undefined) return hMap[names[i]];
      }
      return fallback;
    };
    const cJenis = col(['jenis'], 0);
    const cTglReq = col(['tanggal permintaan'], 1);
    const cTglTl = col(['tanggal tindak lanjut'], 2);
    const cJml = col(['jumlah data'], 3);
    const cDttot = col(['dttot'], 4);
    const cPspm = col(['pspm'], 5);
    const cPep = col(['pep'], 6);
    const cNews = col(['aml news'], 7);
    const cLink = col(['link hasil pengecekan'], 8);
    const cSts = col(['done/inprogress', 'status'], 9);
    const cDet = col(['detail'], 10);

    const list = [];
    for (let r = 1; r < values.length; r++) {
      const row = values[r];
      const jenisRaw = String(row[cJenis] || '').trim();
      const det = String(row[cDet] || '').trim();
      if (!jenisRaw && !det) continue;
      list.push({
        id: 'DD-' + String(list.length + 1).padStart(3, '0'),
        rowNumber: r + 1,
        jenis: AdvisoryFormatter.normalizeDdJenis(jenisRaw),
        tanggalPermintaan: AdvisoryFormatter.parseDateToIso(row[cTglReq]),
        tanggalTindakLanjut: AdvisoryFormatter.parseDateToIso(row[cTglTl]),
        jumlahData: AdvisoryFormatter.parseIntSafe(row[cJml]),
        dttot: AdvisoryFormatter.parseIntSafe(row[cDttot]),
        pspm: AdvisoryFormatter.parseIntSafe(row[cPspm]),
        pep: AdvisoryFormatter.parseIntSafe(row[cPep]),
        amlNews: AdvisoryFormatter.parseIntSafe(row[cNews]),
        linkHasil: String(row[cLink] || '').trim(),
        status: AdvisoryFormatter.normalizeProgress(row[cSts]),
        detail: det || '—'
      });
    }
    return list;
  }

  static writeKajianTab(ss, records) {
    const list = records || AdvisorySeedData.buildKajianRecords();
    const sheet = BaseSheetRepository.getOrCreateSheet(ss, ADVISORY_CONFIG.SHEET_KAJIAN).sheet;
    sheet.clearContents();
    sheet.getRange(1, 1, 1, ADVISORY_KAJIAN_HEADERS.length).setValues([ADVISORY_KAJIAN_HEADERS]);
    BaseSheetRepository.styleHeaderRow(sheet, ADVISORY_KAJIAN_HEADERS.length);
    if (list.length) {
      const rows = list.map(AdvisoryRepository.kajianToRow);
      sheet.getRange(2, 1, rows.length, ADVISORY_KAJIAN_HEADERS.length).setValues(rows);
    }
    return list;
  }

  static writeDdTab(ss, records) {
    const list = records || AdvisorySeedData.buildDueDiligenceRecords();
    const sheet = BaseSheetRepository.getOrCreateSheet(ss, ADVISORY_CONFIG.SHEET_DD).sheet;
    sheet.clearContents();
    sheet.getRange(1, 1, 1, ADVISORY_DD_HEADERS.length).setValues([ADVISORY_DD_HEADERS]);
    BaseSheetRepository.styleHeaderRow(sheet, ADVISORY_DD_HEADERS.length);
    if (list.length) {
      const rows = list.map(AdvisoryRepository.ddToRow);
      sheet.getRange(2, 1, rows.length, ADVISORY_DD_HEADERS.length).setValues(rows);
    }
    return list;
  }

  static getSpreadsheet() {
    const id = String(ADVISORY_CONFIG.SPREADSHEET_ID || '').trim();
    if (!id) return null;
    try { return SpreadsheetHandleCache.open(id); } catch (err) {
      Logger.log('Advisory sheet unavailable, using fallback: ' + err.message);
      return null;
    }
  }

  static loadBundle(skipCache) {
    if (!skipCache) {
      const cached = BaseSheetRepository.getCacheJson(ADVISORY_CONFIG.CACHE_KEY);
      if (cached && Array.isArray(cached.kajian) && Array.isArray(cached.dueDiligence)) {
        return cached;
      }
    }

    const ss = AdvisoryRepository.getSpreadsheet();
    let kajian = null, dd = null;
    let mode = 'SCRIPT_PROPERTIES';

    if (ss) {
      mode = 'GOOGLE_SHEETS';
      try {
        const sKaj = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_KAJIAN, 'Log Kajian AML', 'Kajian']);
        if (sKaj) kajian = AdvisoryRepository.parseKajianSheet(sKaj);
      } catch (e) { Logger.log('Parse Log Kajian err: ' + e.message); }
      try {
        const sDd = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_DD, 'Log Due Diligence', 'Due Diligence']);
        if (sDd) dd = AdvisoryRepository.parseDdSheet(sDd);
      } catch (e) { Logger.log('Parse Log Due Diligence err: ' + e.message); }

      // Auto-seed any missing or empty tab directly into Google Sheets
      try {
        if (!kajian || !kajian.length) kajian = AdvisoryRepository.writeKajianTab(ss);
        if (!dd || !dd.length) dd = AdvisoryRepository.writeDdTab(ss);
      } catch (seedErr) {
        Logger.log('Advisory auto-seed warning: ' + seedErr.message);
      }
    } else {
      kajian = BaseSheetRepository.loadChunkedProperty('HIPORTAL_ADV_KAJIAN');
      dd = BaseSheetRepository.loadChunkedProperty('HIPORTAL_ADV_DD');
      if (!Array.isArray(kajian) || !kajian.length) {
        kajian = AdvisorySeedData.buildKajianRecords();
        BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_KAJIAN', kajian);
      }
      if (!Array.isArray(dd) || !dd.length) {
        dd = AdvisorySeedData.buildDueDiligenceRecords();
        BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_DD', dd);
      }
    }

    const bundle = {
      storageMode: mode,
      spreadsheetId: ADVISORY_CONFIG.SPREADSHEET_ID,
      spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + ADVISORY_CONFIG.SPREADSHEET_ID + '/edit',
      kajian: kajian || [],
      dueDiligence: dd || []
    };
    BaseSheetRepository.putCacheJson(ADVISORY_CONFIG.CACHE_KEY, bundle, ADVISORY_CONFIG.CACHE_TTL_SEC);
    return bundle;
  }

  static appendKajian(record) {
    const ss = AdvisoryRepository.getSpreadsheet();
    if (ss) {
      let sheet = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_KAJIAN, 'Log Kajian AML', 'Kajian']);
      if (!sheet) {
        AdvisoryRepository.writeKajianTab(ss, []);
        sheet = ss.getSheetByName(ADVISORY_CONFIG.SHEET_KAJIAN);
      }
      const nextNo = Math.max(1, sheet.getLastRow());
      record.no = record.no || nextNo;
      record.id = 'KAJ-' + String(record.no).padStart(3, '0');
      sheet.appendRow(AdvisoryRepository.kajianToRow(record));
      BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
      return record;
    }
    const bundle = AdvisoryRepository.loadBundle(true);
    record.no = bundle.kajian.length + 1;
    record.id = 'KAJ-' + String(record.no).padStart(3, '0');
    bundle.kajian.push(record);
    BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_KAJIAN', bundle.kajian);
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    return record;
  }

  static appendDueDiligence(record) {
    const ss = AdvisoryRepository.getSpreadsheet();
    if (ss) {
      let sheet = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_DD, 'Log Due Diligence', 'Due Diligence']);
      if (!sheet) {
        AdvisoryRepository.writeDdTab(ss, []);
        sheet = ss.getSheetByName(ADVISORY_CONFIG.SHEET_DD);
      }
      const nextIdx = Math.max(1, sheet.getLastRow());
      record.id = 'DD-' + String(nextIdx).padStart(3, '0');
      sheet.appendRow(AdvisoryRepository.ddToRow(record));
      BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
      return record;
    }
    const bundle = AdvisoryRepository.loadBundle(true);
    record.id = 'DD-' + String(bundle.dueDiligence.length + 1).padStart(3, '0');
    bundle.dueDiligence.push(record);
    BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_DD', bundle.dueDiligence);
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    return record;
  }

  static updateKajianStatus(id, nextProgress, patch) {
    const bundle = AdvisoryRepository.loadBundle(true);
    const idx = bundle.kajian.findIndex(function (x) { return x.id === id; });
    if (idx === -1) return null;
    const item = bundle.kajian[idx];
    item.progress = AdvisoryFormatter.normalizeProgress(nextProgress);
    if (patch && patch.tanggalMemo) item.tanggalMemo = AdvisoryFormatter.parseDateToIso(patch.tanggalMemo);
    if (patch && patch.noMemo) item.noMemo = String(patch.noMemo).trim();
    if (patch && patch.fileMemo) item.fileMemo = String(patch.fileMemo).trim();
    if (item.progress === 'Done' && !item.tanggalMemo) {
      item.tanggalMemo = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    }

    const ss = AdvisoryRepository.getSpreadsheet();
    if (ss) {
      const sheet = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_KAJIAN, 'Log Kajian AML', 'Kajian']);
      if (sheet && item.rowNumber && item.rowNumber >= 2) {
        sheet.getRange(item.rowNumber, 1, 1, ADVISORY_KAJIAN_HEADERS.length).setValues([AdvisoryRepository.kajianToRow(item)]);
      } else if (sheet) {
        AdvisoryRepository.writeKajianTab(ss, bundle.kajian);
      }
    } else {
      BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_KAJIAN', bundle.kajian);
    }
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    return item;
  }

  static updateDdStatus(id, nextStatus, patch) {
    const bundle = AdvisoryRepository.loadBundle(true);
    const idx = bundle.dueDiligence.findIndex(function (x) { return x.id === id; });
    if (idx === -1) return null;
    const item = bundle.dueDiligence[idx];
    item.status = AdvisoryFormatter.normalizeProgress(nextStatus);
    if (patch && patch.tanggalTindakLanjut) item.tanggalTindakLanjut = AdvisoryFormatter.parseDateToIso(patch.tanggalTindakLanjut);
    if (patch && patch.linkHasil) item.linkHasil = String(patch.linkHasil).trim();
    if (item.status === 'Done' && !item.tanggalTindakLanjut) {
      item.tanggalTindakLanjut = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    }

    const ss = AdvisoryRepository.getSpreadsheet();
    if (ss) {
      const sheet = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_DD, 'Log Due Diligence', 'Due Diligence']);
      if (sheet && item.rowNumber && item.rowNumber >= 2) {
        sheet.getRange(item.rowNumber, 1, 1, ADVISORY_DD_HEADERS.length).setValues([AdvisoryRepository.ddToRow(item)]);
      } else if (sheet) {
        AdvisoryRepository.writeDdTab(ss, bundle.dueDiligence);
      }
    } else {
      BaseSheetRepository.saveChunkedProperty('HIPORTAL_ADV_DD', bundle.dueDiligence);
    }
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    return item;
  }

  static setupSpreadsheet() {
    const ss = SpreadsheetApp.openById(ADVISORY_CONFIG.SPREADSHEET_ID);
    const k = AdvisoryRepository.writeKajianTab(ss);
    const d = AdvisoryRepository.writeDdTab(ss);
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    const out = {
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      kajianCount: k.length,
      dueDiligenceCount: d.length
    };
    Logger.log('=== HIPORTAL ADVISORY SPREADSHEET READY ===\nID: ' + out.spreadsheetId + '\nURL: ' + out.spreadsheetUrl);
    return out;
  }
}
