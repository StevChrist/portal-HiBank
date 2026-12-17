/**
 * Backend_Pengkinian_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Pengkinian Data Access Layer, 14 Per-Branch Sheet Manager & Dummy Seeder
 * - Dedicated Google Spreadsheet ID: 1l5dchkjQRu8lB8XmBIdMvLcIWW9uV4UQcOWsCU5B-_s
 * - Tab 1: Data_Pengkinian_AML (Master Konsolidasi, 25 kolom)
 * - Tabs 2..15: 14 Sheet per Cabang (1 cabang = 1 tab, hanya berisi data cabang tersebut)
 * - Live Read: reads directly from the 14 branch sheets when present so branch edits
 *   reflect immediately on HiPortal Dashboard & Kertas Kerja!
 */

const PENGKINIAN_CONFIG = Object.freeze({
  SPREADSHEET_ID: '1l5dchkjQRu8lB8XmBIdMvLcIWW9uV4UQcOWsCU5B-_s',
  SHEET_NAME: 'Data_Pengkinian_AML',
  DEFAULT_PARAMS: Object.freeze({ year: '2027', q1: 25, q2: 25, q3: 25, q4: 25 }),
  BRANCHES: Object.freeze([
    'KC Tomang (KC Khusus)',
    'KC A Yani Bandung',
    'KC BKT Darmo Surabaya',
    'KC Denpasar',
    'KC Malahayati Lampung',
    'KC Medan',
    'KCP Bumi Serpong Damai',
    'KCP Daan Mogot',
    'KCP Jatinegara',
    'KCP Kelapa Gading',
    'KCP Lippo Cikarang',
    'KCP Mangga Dua',
    'KCP Panglima Polim',
    'KCP Surya Kencana'
  ]),
  BRANCH_REGIONS: Object.freeze({
    'KC Tomang (KC Khusus)': 'JAKARTA',
    'KC A Yani Bandung': 'LUAR KOTA',
    'KC BKT Darmo Surabaya': 'LUAR KOTA',
    'KC Denpasar': 'LUAR KOTA',
    'KC Malahayati Lampung': 'LUAR KOTA',
    'KC Medan': 'LUAR KOTA',
    'KCP Bumi Serpong Damai': 'TANGERANG',
    'KCP Daan Mogot': 'JAKARTA',
    'KCP Jatinegara': 'JAKARTA',
    'KCP Kelapa Gading': 'JAKARTA',
    'KCP Lippo Cikarang': 'BEKASI',
    'KCP Mangga Dua': 'JAKARTA',
    'KCP Panglima Polim': 'JAKARTA',
    'KCP Surya Kencana': 'BOGOR'
  }),
  QUICK_NOTES: Object.freeze([
    'Nomor tidak aktif',
    'Nomor sibuk / dialihkan',
    'Salah sambung / bukan nasabah',
    'Janji temu pengkinian ke kantor',
    'Data berhasil dikonfirmasi & diperbarui'
  ])
});

const PENGKINIAN_HEADERS = Object.freeze([
  'ID Nasabah', 'Cabang', 'Tipe Nasabah', 'Nama Nasabah', 'No Identitas', 'Jenis Identitas',
  'Tgl Lahir / Berdiri', 'Jabatan', 'Nama Ibu Kandung', 'Penghasilan', 'Pekerjaan / Sumber Dana',
  'Bidang Usaha', 'Faktor Risiko', 'Tujuan Dana', 'Beneficial Owner (BO)', 'Alasan Pengkinian',
  'Pengkinian 1', 'Pengkinian 2', 'Pengkinian 3', 'Status', 'Is Adhoc', 'Timestamp',
  'Keterangan P1', 'Keterangan P2', 'Keterangan P3'
]);

class PengkinianDummySeeder {
  static pad2(n) {
    return String(n).padStart(2, '0');
  }

  static buildDummy70() {
    const branches = PENGKINIAN_CONFIG.BRANCHES;
    // Realistic branch volume allocation across all 14 KC/KCP (sum = 70)
    const branchSlots = [
      { branch: branches[0], count: 8 },  // KC Tomang (KC Khusus)
      { branch: branches[1], count: 6 },  // KC A Yani Bandung
      { branch: branches[2], count: 6 },  // KC BKT Darmo Surabaya
      { branch: branches[3], count: 4 },  // KC Denpasar
      { branch: branches[4], count: 4 },  // KC Malahayati Lampung
      { branch: branches[5], count: 5 },  // KC Medan
      { branch: branches[6], count: 6 },  // KCP Bumi Serpong Damai
      { branch: branches[7], count: 4 },  // KCP Daan Mogot
      { branch: branches[8], count: 4 },  // KCP Jatinegara
      { branch: branches[9], count: 6 },  // KCP Kelapa Gading
      { branch: branches[10], count: 5 }, // KCP Lippo Cikarang
      { branch: branches[11], count: 4 }, // KCP Mangga Dua
      { branch: branches[12], count: 4 }, // KCP Panglima Polim
      { branch: branches[13], count: 4 }  // KCP Surya Kencana
    ];

    const expandedBranches = [];
    branchSlots.forEach(function (slot) {
      for (let k = 0; k < slot.count; k++) expandedBranches.push(slot.branch);
    });

    const indivNames = [
      'BUDI SANTOSO', 'SITI AMINAH', 'HENDRA KUSUMA', 'DEWI ANGGRAINI', 'AGUS WIJAYA',
      'RINA MARLINA', 'EKO PRASETYO', 'LESTARI WULANDARI', 'RUDI HARTONO', 'MAYA PUSPITASARI',
      'FAJAR NUGROHO', 'KARTIKA DEWI', 'WAHYU HIDAYAT', 'FITRIANI RAMADHANI', 'IRWAN SETIAWAN',
      'PUTRI AYU NINGSIH', 'GUNAWAN WIBOWO', 'YUNIARTI PERMATA', 'LUKMAN HAKIM', 'NITA KUSUMA',
      'ARIF BUDIMAN', 'ENDANG SULISTYOWATI', 'TAUFIK ISMAIL', 'CITRA KIRANA', 'BAYU PRATAMA',
      'DIAN NOVITASARI', 'DEDI KURNIAWAN', 'MELATI PUSPA', 'REZA PAHLEVI', 'RATNA SARI',
      'YOGI SAPUTRA', 'NOVIANTI PUTRI', 'ANDI FIRMANSYAH', 'SARI DEWI', 'HADI SUSANTO',
      'WINDA LESTARI', 'DONI SAPUTRA', 'AMELIA KARTIKA', 'RIZKY RAMADHAN', 'TINA RAHMAWATI',
      'DIMAS PRADANA', 'NADIA PUTRI', 'BAMBANG HERMANTO', 'SISKA AMELIA', 'TEGUH SANTOSO',
      'LINA MARLINA', 'BAGAS PRASETYA'
    ];

    const corpNames = [
      'PT SINAR LOGISTIK NUSANTARA', 'PT MAJU BERSAMA MANDIRI', 'PT CAHAYA PERDANA TRADING',
      'PT ANUGERAH KARYA SENTOSA', 'CV BINTANG TIMUR EKSPOR', 'PT GLOBAL PRIMA ENERGI',
      'PT NUSANTARA JAYA ABADI', 'PT MEGAH INFRASTRUKTUR PRIMA', 'PT SAMUDRA KARGO INDONESIA',
      'PT BERKAH MULTI KOMODITAS', 'PT DELTA KREASI PROPERTI', 'PT HARAPAN UTAMA TEXTILE',
      'PT SENTRA MINERAL SEJAHTERA', 'PT MITRA DIGITAL FINANSIAL', 'PT PRIMA KONSTRUKSI NASIONAL',
      'CV KARYA MANDIRI SEJATI', 'PT GARUDA MARITIM LOGISTIK', 'PT INDO AGRO KOMODITAS',
      'PT BINTANG SEJAHTERA ABADI', 'PT GRAHA NIAGA UTAMA', 'PT MULIA ENERGI PERSADA',
      'PT CIPTA KARYA TEKNOLOGI', 'PT SURYA MANDIRI DISTRIBUSI'
    ];

    const mothers = ['Siti Rahayu', 'Sri Wahyuni', 'Endang Lestari', 'Sumiati', 'Aminah', 'Mulyani', 'Kartini', 'Suprihatin'];
    const jobs = ['Wiraswasta', 'Direktur', 'Karyawan Swasta', 'Dokter / Profesional', 'Pedagang Besar', 'Manajer Keuangan', 'Konsultan'];
    const sectors = ['Perdagangan Umum', 'Logistik & Ekspedisi', 'Ekspor-Impor', 'Konstruksi', 'Manufaktur Tekstil', 'Properti', 'Energi & Tambang'];
    const incomes = ['Rp 15–30 Juta / Bln', 'Rp 30–75 Juta / Bln', 'Rp 75–150 Juta / Bln', '> Rp 250 Juta / Bln'];
    const purposes = ['Operasional Usaha', 'Tabungan & Investasi', 'Transaksi Perdagangan', 'Pembayaran Supplier'];
    const reasons = [
      'Review EDD Nasabah High Risk Tahunan',
      'Data KTP / NPWP & Alamat Belum Terkini',
      'Perubahan Profil Transaksi Signifikan',
      'Pengkinian Data Beneficial Owner (BO)',
      'Masa Berlaku Dokumen Legalitas Perusahaan Berakhir',
      'Review Periodik CDD Nasabah Prioritas',
      'Ketidaksesuaian Sumber Dana & Penghasilan'
    ];
    const adhocReasons = [
      'Permintaan Ad-hoc Unit AML — Alert Transaksi Mencurigakan',
      'Permintaan Ad-hoc — Eskalasi Screening PEP / High Risk',
      'Permintaan Ad-hoc — Verifikasi Sumber Dana Transfer Masuk Besar',
      'Permintaan Ad-hoc — Klarifikasi Beneficial Owner (BO) Korporasi',
      'Permintaan Ad-hoc — Follow-up Temuan Audit Kepatuhan',
      'Permintaan Ad-hoc — Konfirmasi Aktivitas Rekening Dormant Re-aktif'
    ];
    const uncontactNotes = [
      'Nomor tidak aktif',
      'Nomor sibuk / dialihkan',
      'Salah sambung / bukan nasabah',
      'Tidak diangkat, pesan WhatsApp telah dikirim'
    ];
    const contactNotes = [
      'Data berhasil dikonfirmasi & diperbarui',
      'Janji temu pengkinian ke kantor — dokumen KTP & NPWP telah diterima',
      'Data pekerjaan, penghasilan & BO terverifikasi melalui video call cabang',
      'Dokumen legalitas terbaru dan profil transaksi sudah dikinikan di sistem'
    ];

    // Realistic YTD realization schedule across all 12 months (50 Done / 70 = 71.4%):
    // Q1 (Jan-Mar): 19 Done vs Target 18 -> HIJAU (Melewati garis target!)
    // Q2 (Apr-Jun): +17 -> 36 Cumulative vs Target 35 -> HIJAU (Melewati garis target!)
    // Q3 (Jul-Sep): +9  -> 45 Cumulative vs Target 53 -> MERAH (Belum melewati garis target!)
    // Q4 (Okt-Des): +5  -> 50 Cumulative vs Target 70 -> MERAH (Belum melewati garis target!)
    const doneMonthPool = [
      1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, // 19 in Q1 (Jan:6, Feb:6, Mar:7)
      4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6,       // 17 in Q2 (Apr:5, Mei:6, Jun:6) -> 36
      7, 7, 7, 8, 8, 8, 9, 9, 9,                                // 9 in Q3  (Jul:3, Agu:3, Sep:3) -> 45
      10, 10, 11, 11, 12                                        // 5 in Q4  (Okt:2, Nov:2, Des:1) -> 50
    ];

    const pad2 = PengkinianDummySeeder.pad2;
    const records = [];
    let indivIdx = 0;
    let corpIdx = 0;
    let doneSeq = 0;

    // 6 Ad-hoc Priority slots across branches
    const adhocIndices = { 0: 0, 8: 1, 14: 2, 25: 3, 41: 4, 58: 5 };

    for (let i = 0; i < expandedBranches.length; i++) {
      const seq = i + 1;
      const cabang = expandedBranches[i];
      const isAdhoc = Object.prototype.hasOwnProperty.call(adhocIndices, i);
      const isCorp = (i % 3 === 2);
      const tipe = isCorp ? 'Korporasi' : 'Individu';
      const nama = isCorp ? corpNames[corpIdx++ % corpNames.length] : indivNames[indivIdx++ % indivNames.length];
      const id = isAdhoc
        ? 'HB-ADHOC-' + String(1010 + adhocIndices[i] * 17)
        : 'HB-2027-' + ('0000' + seq).slice(-4);
      const jenisId = isCorp ? 'NPWP' : (i % 9 === 0 ? 'Paspor' : 'KTP');
      const rawIdNum = isCorp
        ? ('0' + ((i % 9) + 1)).slice(-2) + '.' + String(110 + seq) + '.' + String(240 + (i * 7) % 600) + '.' + (i % 9) + '-011.000'
        : (jenisId === 'Paspor'
            ? 'C' + String(4820100 + seq * 37)
            : '3174' + pad2((i % 12) + 1) + pad2((i % 27) + 1) + String(78 + (i % 20)) + ('0000' + seq).slice(-4));
      const risiko = isAdhoc ? 'High' : (i % 5 === 0 ? 'High' : (i % 3 === 0 ? 'Medium' : 'Low'));
      const alasan = isAdhoc ? adhocReasons[adhocIndices[i]] : reasons[i % reasons.length];

      let p1 = '-', p1Note = '', p2 = '-', p2Note = '', p3 = '-', p3Note = '', status = 'Pending';
      let monthSlot = ((i * 2) % 10) + 2;

      if (isAdhoc) {
        monthSlot = 11;
        if (adhocIndices[i] === 5) {
          p1 = 'Uncontactable'; p1Note = 'Nomor sibuk / dialihkan'; status = 'In Progress';
        } else {
          status = 'Pending';
        }
      } else {
        // Distribute Done status evenly across all 14 branches & all 5 regions (including Bogor!)
        // Varying branch completion from ~25%-33% (Perhatian) up to ~100% (Top)
        const branchIdx = PENGKINIAN_CONFIG.BRANCHES.indexOf(cabang);
        const lowBranch = (branchIdx === 2 || branchIdx === 4); // Surabaya & Lampung (<50% attention demo)
        const isDoneSlot = lowBranch ? (i % 3 === 0) : (i % 10 < 8);
        if (isDoneSlot && doneSeq < doneMonthPool.length) {
          monthSlot = doneMonthPool[doneSeq++];
          const bMod = i % 10;
          if (bMod <= 4) {
            p1 = 'Contactable'; p1Note = contactNotes[i % contactNotes.length]; status = 'Done';
          } else if (bMod === 5 || bMod === 6) {
            p1 = 'Uncontactable'; p1Note = uncontactNotes[i % uncontactNotes.length];
            p2 = 'Contactable'; p2Note = contactNotes[(i + 1) % contactNotes.length];
            status = 'Done';
          } else {
            p1 = 'Uncontactable'; p1Note = 'Nomor tidak aktif';
            p2 = 'Uncontactable'; p2Note = 'Nomor sibuk / dialihkan';
            p3 = 'Uncontactable'; p3Note = 'Sudah dikirim surat tercatat ke alamat korespondensi (Best Effort 3x)';
            status = 'Done';
          }
        } else if (i % 2 === 0) {
          monthSlot = 10 + (i % 2);
          p1 = 'Uncontactable'; p1Note = uncontactNotes[i % uncontactNotes.length];
          if (i % 4 === 0) { p2 = 'Uncontactable'; p2Note = 'Nomor tidak aktif'; }
          status = 'In Progress';
        } else {
          monthSlot = 11;
          status = 'Pending';
        }
      }

      const daySlot = Math.max(3, Math.min(26, (i * 5) % 24 + 3));
      const timestamp = '2027-' + pad2(monthSlot) + '-' + pad2(daySlot);
      const derived = PengkinianDataRepository.computeDerivedState(p1, p2, p3, status);

      records.push({
        id: id,
        cabang: cabang,
        tipe: tipe,
        nama: nama,
        rawIdNum: rawIdNum,
        jenisId: jenisId,
        identitas: rawIdNum + ' (' + jenisId + ')',
        tglLahirBerdiri: (isCorp ? (2004 + (i % 16)) : (1972 + (i % 24))) + '-' + pad2((i % 12) + 1) + '-' + pad2((i % 26) + 1),
        jabatan: isCorp ? 'Direktur Utama' : jobs[i % jobs.length],
        namaIbuKandung: isCorp ? '-' : mothers[i % mothers.length],
        penghasilan: incomes[i % incomes.length],
        pekerjaanSumberDana: isCorp ? 'Hasil Usaha Korporasi' : jobs[i % jobs.length],
        bidangUsaha: sectors[i % sectors.length],
        risiko: risiko,
        tujuanDana: purposes[i % purposes.length],
        beneficialOwner: isCorp ? ('Pemilik Manfaat — ' + indivNames[i % indivNames.length]) : 'Diri Sendiri',
        alasan: alasan,
        p1: p1, p1Note: p1Note,
        p2: p2, p2Note: p2Note,
        p3: p3, p3Note: p3Note,
        status: derived.status,
        nextStep: derived.nextStep,
        isAdhoc: isAdhoc,
        timestamp: timestamp,
        region: PENGKINIAN_CONFIG.BRANCH_REGIONS[cabang] || 'LAINNYA'
      });
    }

    return records;
  }
}

class PengkinianDataRepository {
  constructor() {
    this.repo = new BaseSheetRepository({
      spreadsheetId: PENGKINIAN_CONFIG.SPREADSHEET_ID,
      sheetName: PENGKINIAN_CONFIG.SHEET_NAME,
      headers: PENGKINIAN_HEADERS,
      propKey: 'HIPORTAL_PENGKINIAN_DATA_V4',
      chunked: true,
      autoResize: false,
      seedFactory: function () { return PengkinianDummySeeder.buildDummy70(); },
      rowToEntity: function (r, i, hMap) { return PengkinianDataRepository.row25ToEntity(r, hMap); },
      entityToRow: function (e) { return PengkinianDataRepository.entityToRow25(e); }
    });
  }

  static parseCall(pVal, noteVal) {
    const rawP = String(pVal || '').trim();
    let note = String(noteVal || '').trim();
    if (note === '-' || note === '0' || note === 'false') note = '';

    let status = '-';
    const low = rawP.toLowerCase();
    if (low.indexOf('contactable') === 0) {
      status = 'Contactable';
      if (!note && rawP.indexOf(':') !== -1) note = rawP.substring(rawP.indexOf(':') + 1).trim();
    } else if (low.indexOf('uncontactable') === 0) {
      status = 'Uncontactable';
      if (!note && rawP.indexOf(':') !== -1) note = rawP.substring(rawP.indexOf(':') + 1).trim();
    }
    return { status: status, note: note };
  }

  static computeDerivedState(p1Status, p2Status, p3Status, rawStatus) {
    const cur = String(rawStatus || '').trim();
    if (p1Status === 'Contactable' || p2Status === 'Contactable' || p3Status === 'Contactable') {
      return { status: 'Done', nextStep: 0 };
    }
    if (p1Status === 'Uncontactable' && p2Status === 'Uncontactable' && p3Status === 'Uncontactable') {
      return { status: 'Done', nextStep: 0 };
    }
    if (cur === 'Done') {
      return { status: 'Done', nextStep: 0 };
    }
    if (p1Status === '-') {
      return { status: 'Pending', nextStep: 1 };
    }
    if (p1Status === 'Uncontactable' && p2Status === '-') {
      return { status: 'In Progress', nextStep: 2 };
    }
    if (p1Status === 'Uncontactable' && p2Status === 'Uncontactable' && p3Status === '-') {
      return { status: 'In Progress', nextStep: 3 };
    }
    return { status: 'Done', nextStep: 0 };
  }

  static row25ToEntity(r, hMap, fallbackBranch) {
    if (!r || !r[0]) return null;
    const col = function (name, fallback) {
      const idx = hMap ? hMap[name] : undefined;
      return typeof idx === 'number' ? idx : fallback;
    };
    const p1 = PengkinianDataRepository.parseCall(r[col('pengkinian 1', 16)], r[col('keterangan p1', 22)]);
    const p2 = PengkinianDataRepository.parseCall(r[col('pengkinian 2', 17)], r[col('keterangan p2', 23)]);
    const p3 = PengkinianDataRepository.parseCall(r[col('pengkinian 3', 18)], r[col('keterangan p3', 24)]);
    const derived = PengkinianDataRepository.computeDerivedState(p1.status, p2.status, p3.status, r[col('status', 19)]);
    const rawIdNum = String(r[col('no identitas', 4)] || '').trim();
    const jenisId = String(r[col('jenis identitas', 5)] || 'KTP').trim();
    const adhocRaw = r[col('is adhoc', 20)];
    const isAdhoc = adhocRaw === true || String(adhocRaw || '').trim().toLowerCase() === 'true' || String(adhocRaw || '').trim().toLowerCase() === 'ya';
    const cabang = String(r[col('cabang', 1)] || fallbackBranch || '').trim();

    return {
      id: String(r[col('id nasabah', 0)] || '').trim(),
      cabang: cabang,
      tipe: String(r[col('tipe nasabah', 2)] || 'Individu').trim(),
      nama: String(r[col('nama nasabah', 3)] || '').trim(),
      rawIdNum: rawIdNum,
      jenisId: jenisId,
      identitas: rawIdNum + ' (' + jenisId + ')',
      tglLahirBerdiri: BaseSheetRepository.formatDateCell(r[col('tgl lahir / berdiri', 6)]),
      jabatan: String(r[col('jabatan', 7)] || '-').trim(),
      namaIbuKandung: String(r[col('nama ibu kandung', 8)] || '-').trim(),
      penghasilan: String(r[col('penghasilan', 9)] || '-').trim(),
      pekerjaanSumberDana: String(r[col('pekerjaan / sumber dana', 10)] || '-').trim(),
      bidangUsaha: String(r[col('bidang usaha', 11)] || '-').trim(),
      risiko: String(r[col('faktor risiko', 12)] || 'Low').trim(),
      tujuanDana: String(r[col('tujuan dana', 13)] || '-').trim(),
      beneficialOwner: String(r[col('beneficial owner (bo)', 14)] || '-').trim(),
      alasan: String(r[col('alasan pengkinian', 15)] || '-').trim(),
      p1: p1.status,
      p1Note: p1.note,
      p2: p2.status,
      p2Note: p2.note,
      p3: p3.status,
      p3Note: p3.note,
      status: derived.status,
      nextStep: derived.nextStep,
      isAdhoc: isAdhoc,
      timestamp: BaseSheetRepository.formatDateCell(r[col('timestamp', 21)]),
      region: PENGKINIAN_CONFIG.BRANCH_REGIONS[cabang] || 'LAINNYA'
    };
  }

  static entityToRow25(e) {
    return [
      e.id || '',
      e.cabang || '',
      e.tipe || 'Individu',
      e.nama || '',
      e.rawIdNum || '',
      e.jenisId || 'KTP',
      e.tglLahirBerdiri || '-',
      e.jabatan || '-',
      e.namaIbuKandung || '-',
      e.penghasilan || '-',
      e.pekerjaanSumberDana || '-',
      e.bidangUsaha || '-',
      e.risiko || 'High',
      e.tujuanDana || '-',
      e.beneficialOwner || '-',
      e.alasan || '-',
      e.p1 || '-',
      e.p2 || '-',
      e.p3 || '-',
      e.status || 'Pending',
      Boolean(e.isAdhoc),
      e.timestamp || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd'),
      e.p1Note || '-',
      e.p2Note || '-',
      e.p3Note || '-'
    ];
  }

  static parseSheetRows(sheet, fallbackBranch) {
    const values = sheet.getDataRange().getValues();
    if (values.length <= 1) return [];
    const hMap = {};
    for (let c = 0; c < values[0].length; c++) {
      hMap[String(values[0][c] || '').trim().toLowerCase()] = c;
    }
    const items = [];
    for (let i = 1; i < values.length; i++) {
      const entity = PengkinianDataRepository.row25ToEntity(values[i], hMap, fallbackBranch);
      if (entity) items.push(entity);
    }
    return items;
  }

  /**
   * Live Branch-Aware Read:
   * - If the 14 per-branch sheets exist & contain rows, reads LIVE directly from all 14 branch tabs
   *   so any update entered by a branch immediately appears in HiPortal Dashboard & Kertas Kerja!
   * - Otherwise falls back cleanly to Data_Pengkinian_AML (or ScriptProperties in local preview).
   */
  loadAll() {
    const ss = this.repo.getSpreadsheet();
    if (ss) {
      const branchRecords = [];
      let foundBranchSheets = 0;
      PENGKINIAN_CONFIG.BRANCHES.forEach(function (branchName) {
        const bSheet = ss.getSheetByName(branchName);
        if (bSheet) {
          foundBranchSheets += 1;
          const rows = PengkinianDataRepository.parseSheetRows(bSheet, branchName);
          rows.forEach(function (item) { branchRecords.push(item); });
        }
      });
      if (foundBranchSheets > 0 && branchRecords.length > 0) {
        return branchRecords;
      }
    }
    return this.repo.loadAll();
  }

  /**
   * Creates or refreshes all 14 per-branch tabs (1 branch = 1 sheet with ONLY that branch's data).
   * If overwriteExisting is false, only creates missing/empty branch tabs so existing branch edits stay safe!
   */
  writeBranchSheets(records, overwriteExisting) {
    const ss = this.repo.getSpreadsheet();
    if (!ss) return 0;
    const list = Array.isArray(records) ? records : [];
    const grouped = {};
    PENGKINIAN_CONFIG.BRANCHES.forEach(function (b) { grouped[b] = []; });
    list.forEach(function (r) {
      if (grouped[r.cabang]) grouped[r.cabang].push(r);
    });

    let writtenTabs = 0;
    PENGKINIAN_CONFIG.BRANCHES.forEach(function (branchName) {
      let bSheet = ss.getSheetByName(branchName);
      const isNew = !bSheet;
      if (isNew) {
        bSheet = ss.insertSheet(branchName);
      }
      if (!overwriteExisting && !isNew && bSheet.getLastRow() > 1) {
        return; // Preserve existing branch tab data
      }
      bSheet.clearContents();
      bSheet.getRange(1, 1, 1, PENGKINIAN_HEADERS.length).setValues([PENGKINIAN_HEADERS]);
      if (isNew || overwriteExisting) {
        BaseSheetRepository.styleHeaderRow(bSheet, PENGKINIAN_HEADERS.length);
      }
      const bItems = grouped[branchName] || [];
      if (bItems.length > 0) {
        const rows = bItems.map(PengkinianDataRepository.entityToRow25);
        bSheet.getRange(2, 1, rows.length, PENGKINIAN_HEADERS.length).setValues(rows);
      }
      writtenTabs += 1;
    });
    return writtenTabs;
  }

  /** Ensures Master tab + all 14 branch tabs exist without overwriting populated branch data. */
  ensureMasterAndBranchSheets() {
    const masterList = this.repo.loadAll();
    const createdCount = this.writeBranchSheets(masterList, false);
    return { totalRecords: this.loadAll().length, createdBranchTabs: createdCount };
  }

  /** Consolidates live rows from the 14 branch tabs back into Data_Pengkinian_AML master tab. */
  syncMasterFromBranches() {
    const liveRecords = this.loadAll();
    this.repo.saveAll(liveRecords);
    return liveRecords;
  }

  /** Updates a customer row in BOTH its per-branch tab AND Data_Pengkinian_AML master tab. */
  updateCustomerInBranchAndMaster(record) {
    const ss = this.repo.getSpreadsheet();
    const row25 = PengkinianDataRepository.entityToRow25(record);
    const needle = String(record.id || '').trim().toLowerCase();

    if (ss) {
      // 1. Update in specific branch sheet (create if missing)
      const bName = record.cabang;
      if (bName) {
        let bSheet = ss.getSheetByName(bName);
        if (bSheet && bSheet.getLastRow() >= 2) {
          const keys = bSheet.getRange(2, 1, bSheet.getLastRow() - 1, 1).getValues();
          let updatedBranch = false;
          for (let i = 0; i < keys.length; i++) {
            if (String(keys[i][0] || '').trim().toLowerCase() === needle) {
              bSheet.getRange(i + 2, 1, 1, PENGKINIAN_HEADERS.length).setValues([row25]);
              updatedBranch = true;
              break;
            }
          }
          if (!updatedBranch) bSheet.appendRow(row25);
        }
      }
      // 2. Update in Master Data_Pengkinian_AML tab
      this.repo.updateByKey(0, record.id, record);
      return 'GOOGLE_SHEETS';
    }

    return this.repo.updateByKey(0, record.id, record);
  }

  /** Appends a new Ad-hoc customer strictly to the bottom of BOTH its branch tab AND Master tab. */
  appendCustomerToBranchAndMaster(record) {
    const ss = this.repo.getSpreadsheet();
    const row25 = PengkinianDataRepository.entityToRow25(record);
    if (ss) {
      if (record.cabang) {
        let bSheet = ss.getSheetByName(record.cabang);
        if (!bSheet) {
          bSheet = ss.insertSheet(record.cabang);
          bSheet.getRange(1, 1, 1, PENGKINIAN_HEADERS.length).setValues([PENGKINIAN_HEADERS]);
          BaseSheetRepository.styleHeaderRow(bSheet, PENGKINIAN_HEADERS.length);
        }
        bSheet.appendRow(row25);
      }
      this.repo.appendEntity(record);
      return 'GOOGLE_SHEETS';
    }
    return this.repo.appendEntity(record);
  }

  saveAll(items) {
    return this.repo.saveAll(items);
  }
}
