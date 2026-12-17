/**
 * Backend_Pengkinian_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.4.0 Production — Zero Dummy Data)
 *
 * OOP Role: Pengkinian Data Access Layer & 14 Per-Branch Sheet Manager
 * - Tab 1: Data_Pengkinian_AML (Master Konsolidasi, 25 kolom)
 * - Tabs 2..15: 14 Sheet per Cabang (1 cabang = 1 tab, hanya berisi data cabang tersebut)
 * - Clean production build: initializes headers ONLY (zero dummy customer rows).
 */

const PENGKINIAN_CONFIG = Object.freeze({
  get SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.PENGKINIAN_SHEET_ID; },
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

class PengkinianDataRepository {
  constructor() {
    this.repo = new BaseSheetRepository({
      spreadsheetId: PENGKINIAN_CONFIG.SPREADSHEET_ID,
      sheetName: PENGKINIAN_CONFIG.SHEET_NAME,
      headers: PENGKINIAN_HEADERS,
      propKey: 'HIPORTAL_PENGKINIAN_DATA_PROD_V1',
      chunked: true,
      autoResize: false,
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
      const bItems = grouped[branchName] || [];
      if (!overwriteExisting && !isNew && (bSheet.getLastRow() > 1 || (bSheet.getLastRow() >= 1 && bItems.length === 0))) {
        return;
      }
      bSheet.clearContents();
      bSheet.getRange(1, 1, 1, PENGKINIAN_HEADERS.length).setValues([PENGKINIAN_HEADERS]);
      if (isNew || overwriteExisting) {
        BaseSheetRepository.styleHeaderRow(bSheet, PENGKINIAN_HEADERS.length);
      }
      if (bItems.length > 0) {
        const rows = bItems.map(PengkinianDataRepository.entityToRow25);
        bSheet.getRange(2, 1, rows.length, PENGKINIAN_HEADERS.length).setValues(rows);
      }
      writtenTabs += 1;
    });
    return writtenTabs;
  }

  ensureMasterAndBranchSheets() {
    const masterList = this.repo.loadAll();
    const createdCount = this.writeBranchSheets(masterList, false);
    return { totalRecords: this.loadAll().length, createdBranchTabs: createdCount };
  }

  syncMasterFromBranches() {
    const liveRecords = this.loadAll();
    this.repo.saveAll(liveRecords);
    return liveRecords;
  }

  updateCustomerInBranchAndMaster(record) {
    const ss = this.repo.getSpreadsheet();
    const row25 = PengkinianDataRepository.entityToRow25(record);
    const needle = String(record.id || '').trim().toLowerCase();

    if (ss) {
      const bName = record.cabang;
      if (bName) {
        const bSheet = ss.getSheetByName(bName);
        if (bSheet) {
          let updatedBranch = false;
          if (bSheet.getLastRow() >= 2) {
            const keys = bSheet.getRange(2, 1, bSheet.getLastRow() - 1, 1).getValues();
            for (let i = 0; i < keys.length; i++) {
              if (String(keys[i][0] || '').trim().toLowerCase() === needle) {
                bSheet.getRange(i + 2, 1, 1, PENGKINIAN_HEADERS.length).setValues([row25]);
                updatedBranch = true;
                break;
              }
            }
          }
          if (!updatedBranch) bSheet.appendRow(row25);
        }
      }
      this.repo.updateByKey(0, record.id, record);
      return 'GOOGLE_SHEETS';
    }

    return this.repo.updateByKey(0, record.id, record);
  }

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
