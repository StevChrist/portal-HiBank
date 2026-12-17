/**
 * Backend_Korespondensi_SheetRepositories.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Korespondensi Data Access Layer (Repository Pattern)
 * - KORESPONDENSI_CONFIG + Exact 42-column Logbook schema + Exact 7-column Master Kantor schema
 * - KorespondensiLogbookRepository: composed over BaseSheetRepository
 * - KorespondensiMasterKantorRepository: composed over BaseSheetRepository
 */

const KORESPONDENSI_CONFIG = Object.freeze({
  SPREADSHEET_ID: '1C9UdqVLztORQtJvqJQvZlDLtULaBnmU5PXMHN822Lf0', // Spreadsheet khusus modul Korespondensi
  LOGBOOK_SHEET_NAME: 'Input & Buat Surat',
  MASTER_KANTOR_SHEET_NAME: 'Data Master Kantor',
  SLA_DAYS_LIMIT: 14,
  TEMPLATE_PAJAK_DOC_ID: '',
  TEMPLATE_PPATK_DOC_ID: '',
  DRIVE_FOLDERS: Object.freeze([
    { id: 'ROOT_KORESPONDENSI', label: '00 — Folder Utama Korespondensi AML' },
    { id: 'DJP_PAJAK', label: '01 — DJP (Surat Pajak)' },
    { id: 'DJBC_BEACUKAI', label: '02 — DJ Bea dan Cukai' },
    { id: 'PPATK_PITP_PDTP', label: '03 — PPATK (PITP / PDTP / Data Tambahan)' },
    { id: 'PPATK_TUNDA', label: '04 — PPATK (Penghentian Sementara)' },
    { id: 'OJK_SIGAP', label: '05 — OJK (SIGAP / DTTOT)' }
  ]),
  KATEGORI_MODUL_OPTIONS: Object.freeze([
    '(DJP) Surat Pajak',
    '(DJBC) Bea dan Cukai',
    '(PPATK) PITP',
    '(PPATK) PDTP',
    '(PPATK) Permintaan Data Tambahan',
    '(PPATK) Penghentian Sementara',
    '(OJK) SIGAP / DTTOT'
  ]),
  PRESET_KETERANGAN_SUBJEK: Object.freeze([
    'Terdapat sebagai nasabah aktif Bank Hibank — mutasi rekening terlampir',
    'Terdapat sebagai nasabah dengan status rekening tutup (Closed)',
    'Tidak terdapat dalam database nasabah PT Bank Hibank Indonesia',
    'Terdapat keterkaitan sebagai pengurus / Beneficial Owner nasabah korporasi',
    'Terdapat rekening giro/tabungan sesuai periode permintaan data'
  ])
});

const KORES_LOGBOOK_HEADERS = Object.freeze([
  'ID_LOG', 'Kategori Modul', 'Mode Penyelesaian', 'PIC Input', 'CIF',
  'Instansi', 'Instansi Dekripsi', 'No Surat', 'Tanggal Surat', 'Perihal',
  'Tanggal Surat Diterima', 'Korporasi Pada Surat', 'Nama Pada Surat', 'Individu/Korporasi',
  'Jumlah Individu', 'Jumlah Korporasi', 'Pekerjaan / Jabatan', 'Bidang Usaha',
  'Nomor Identitas (NIK, Passport, SIM, NIB)', 'NPWP', 'Tempat Lahir', 'Tanggal Lahir',
  'Alamat', 'Hasil Identifikasi', 'Keterangan', 'Periode Permintaan (Permintaan Informasi)',
  'Tanggal Pemblokiran', 'Tujuan Surat Balasan', 'Alamat Surat Balasan', 'Nomor Surat Balasan',
  'Tanggal Surat Balasan', 'Tanggal Kirim Surat Balasan', 'Keterangan Surat balasan',
  'Link Surat Masuk', 'Path', 'PIC Reviewer', 'Status Review', 'Catatan Reviewer',
  'Doc ID Draft', 'Folder Tujuan', 'Rincian Subjek JSON', 'Link Lampiran Reviewer'
]);

const KORES_MASTER_HEADERS = Object.freeze([
  'Instansi', 'Instansi Dekripsi', 'YTH_1', 'YTH_2', 'YTH_3', 'ALAMAT_1', 'ALAMAT_2'
]);

const KORES_CACHE_KEYS = Object.freeze([
  'HIPORTAL_KORES_DASH_CACHE_V2_ALL', 'HIPORTAL_KORES_DASH_CACHE_V2_ALL_DET',
  'HIPORTAL_KORES_DASH_CACHE_V2_PPATK', 'HIPORTAL_KORES_DASH_CACHE_V2_DJP_DJBC',
  'HIPORTAL_KORES_DASH_CACHE_V2_OJK'
]);

class KorespondensiLogbookRepository {
  constructor() {
    this.repo = new BaseSheetRepository({
      spreadsheetId: KORESPONDENSI_CONFIG.SPREADSHEET_ID,
      sheetName: KORESPONDENSI_CONFIG.LOGBOOK_SHEET_NAME,
      headers: KORES_LOGBOOK_HEADERS,
      propKey: 'HIPORTAL_KORES_LOG42_V2',
      chunked: true,
      autoResize: false,
      rowToEntity: function (r) { return KorespondensiLogbookRepository.row42ToEntry(r); },
      entityToRow: function (e) { return KorespondensiLogbookRepository.entryToRow42(e); },
      onAfterSave: function () { BaseSheetRepository.removeCacheKeys(KORES_CACHE_KEYS); }
    });
  }

  static entryToRow42(e) {
    const modeLabel = e.modePenyelesaian === 'logbook_only'
      ? 'Pencatatan Logbook Tanpa Dokumen'
      : 'Buat Dokumen Surat Balasan';
    return [
      e.logId || '', e.kategoriModul || '', modeLabel, e.picInput || '', e.cif || '',
      e.instansi || '', e.instansiDeskripsi || '', e.noSurat || '', e.tanggalSurat || '', e.perihal || '',
      e.tanggalDiterima || '', e.korporasiPadaSurat || '', e.namaPadaSurat || '', e.individuKorporasi || '',
      Number(e.jumlahIndividu || 0), Number(e.jumlahKorporasi || 0), e.pekerjaanJabatan || '', e.bidangUsaha || '',
      e.nomorIdentitas || '', e.npwp || '', e.tempatLahir || '', e.tanggalLahir || '',
      e.alamat || '', e.hasilIdentifikasi || '', e.keterangan || '', e.periodePermintaan || '',
      e.tanggalPemblokiran || '', e.tujuanBalasan || '', e.alamatSuratBalasan || '', e.noSuratBalasan || '',
      e.tanggalSuratBalasan || '', e.tanggalPengiriman || '', e.statusBalasan || 'In Progress',
      e.linkSuratMasuk || '', e.path || '', e.picReviewer || '', e.statusReview || 'Menunggu Review',
      e.reviewerNotes || '', e.docIdDraft || '', e.targetFolderChoice || '',
      JSON.stringify(e.subjects || []), e.lampiranReviewerUrl || ''
    ];
  }

  static row42ToEntry(r) {
    if (!r || !r[0]) return null;
    let subjects = [];
    try { subjects = JSON.parse(String(r[40] || '[]')); } catch (e) { subjects = []; }
    if (!Array.isArray(subjects) || !subjects.length) {
      subjects = [];
      const corpRaw = String(r[11] || '').trim();
      const indivRaw = String(r[12] || '').trim();
      const fallbackHasil = String(r[23] || '').trim().toLowerCase() === 'terdapat' ? 'Terdapat' : 'Tidak Terdapat';
      const fallbackCif = String(r[4] || '').trim();
      const fallbackId = String(r[18] || '').trim();
      const fallbackKet = String(r[24] || '').trim();
      if (corpRaw) {
        corpRaw.split(',').forEach(function (nm) {
          const clean = nm.trim();
          if (clean) subjects.push({ type: 'Korporasi', nama: clean, identitas: fallbackId, hasil: fallbackHasil, cifRekening: fallbackCif, keterangan: fallbackKet });
        });
      }
      if (indivRaw) {
        indivRaw.split(',').forEach(function (nm) {
          const clean = nm.trim();
          if (clean) subjects.push({ type: 'Individu', nama: clean, identitas: fallbackId, hasil: fallbackHasil, cifRekening: fallbackCif, keterangan: fallbackKet });
        });
      }
    }
    const modeRaw = String(r[2] || '');
    const modeCode = modeRaw.toLowerCase().indexOf('tanpa') !== -1 || modeRaw === 'logbook_only' ? 'logbook_only' : 'generate_doc';
    const docId = String(r[38] || '').trim();
    const periodeStr = String(r[25] || '');
    const pMatch = /(\d{4}-\d{2}-\d{2})\s+s\.d\.\s+(\d{4}-\d{2}-\d{2})/.exec(periodeStr);
    const fmt = BaseSheetRepository.formatDateCell;

    return {
      logId: String(r[0] || ''), kategoriModul: String(r[1] || ''), modePenyelesaian: modeCode,
      picInput: String(r[3] || ''), cif: String(r[4] || ''), instansi: String(r[5] || ''),
      instansiDeskripsi: String(r[6] || ''), noSurat: String(r[7] || ''), tanggalSurat: fmt(r[8]),
      perihal: String(r[9] || ''), tanggalDiterima: fmt(r[10]), korporasiPadaSurat: String(r[11] || ''),
      namaPadaSurat: String(r[12] || ''), individuKorporasi: String(r[13] || ''),
      jumlahIndividu: Number(r[14] || 0), jumlahKorporasi: Number(r[15] || 0),
      pekerjaanJabatan: String(r[16] || ''), bidangUsaha: String(r[17] || ''),
      nomorIdentitas: String(r[18] || ''), npwp: String(r[19] || ''), tempatLahir: String(r[20] || ''),
      tanggalLahir: fmt(r[21]), alamat: String(r[22] || ''), hasilIdentifikasi: String(r[23] || ''),
      keterangan: String(r[24] || ''), periodeMulai: pMatch ? pMatch[1] : '', periodeSelesai: pMatch ? pMatch[2] : '',
      periodePermintaan: periodeStr, tanggalPemblokiran: fmt(r[26]), tujuanBalasan: String(r[27] || ''),
      alamatSuratBalasan: String(r[28] || ''), noSuratBalasan: String(r[29] || ''),
      tanggalSuratBalasan: fmt(r[30]), tanggalPengiriman: fmt(r[31]), statusBalasan: String(r[32] || 'In Progress'),
      linkSuratMasuk: String(r[33] || ''), path: String(r[34] || ''), picReviewer: String(r[35] || ''),
      statusReview: String(r[36] || 'Menunggu Review'), reviewerNotes: String(r[37] || ''),
      docIdDraft: docId,
      docUrl: docId ? 'https://docs.google.com/document/d/' + docId + '/edit' : '',
      pdfUrl: docId ? 'https://docs.google.com/document/d/' + docId + '/export?format=pdf' : '',
      targetFolderChoice: String(r[39] || ''), customFolderName: '', templateMethod: 'Otomatis Sesuai Modul',
      prioritas: String(r[24] || '').toLowerCase().indexOf('urgent') !== -1 ? 'Prioritas Tinggi (Urgent)' : 'Normal',
      subjects: Array.isArray(subjects) ? subjects : [],
      lampiranReviewerUrl: String(r[41] || ''),
      reviewedBy: String(r[36] || '') === 'Menunggu Review' ? '' : String(r[35] || ''),
      reviewedAt: fmt(r[30])
    };
  }

  static generateNextLogId(entries) {
    const year = String(Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy')).slice(0, 4);
    let maxNum = 0;
    for (let i = 0; i < entries.length; i++) {
      const m = /^LOG-\d{4}-(\d+)$/i.exec(String(entries[i].logId || ''));
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'LOG-' + year + '-' + ('0000' + (maxNum + 1)).slice(-4);
  }

  loadAll() { return this.repo.loadAll(); }
  append(entry) { return this.repo.appendEntity(entry); }
  updateByLogId(logId, entry) { return this.repo.updateByKey(0, logId, entry); }
  saveAll(entries) { return this.repo.saveAll(entries); }
}

class KorespondensiMasterKantorRepository {
  constructor() {
    this.repo = new BaseSheetRepository({
      spreadsheetId: KORESPONDENSI_CONFIG.SPREADSHEET_ID,
      sheetName: KORESPONDENSI_CONFIG.MASTER_KANTOR_SHEET_NAME,
      headers: KORES_MASTER_HEADERS,
      propKey: 'HIPORTAL_KORES_MASTER35_V2',
      chunked: true,
      autoResize: false,
      rowToEntity: function (r, i) {
        if (!r || !r[1]) return null;
        return {
          kantorId: 'KTR-' + ('000' + i).slice(-3),
          instansi: String(r[0] || ''), deskripsi: String(r[1] || ''),
          yth1: String(r[2] || ''), yth2: String(r[3] || ''), yth3: String(r[4] || ''),
          alamat1: String(r[5] || ''), alamat2: String(r[6] || '')
        };
      },
      entityToRow: function (k) {
        return [k.instansi || '', k.deskripsi || '', k.yth1 || '', k.yth2 || '', k.yth3 || '', k.alamat1 || '', k.alamat2 || ''];
      }
    });
  }

  loadAll() { return this.repo.loadAll(); }
  append(item) { return this.repo.appendEntity(item); }
  deleteByDeskripsi(deskripsi) { return this.repo.deleteByKey(1, deskripsi); }
  saveAll(list) { return this.repo.saveAll(list); }
}
