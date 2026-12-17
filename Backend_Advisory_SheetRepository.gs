/**
 * Backend_Advisory_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.4.0 Production Migration Build)
 *
 * OOP Role: Clean Persistence & Resilient Parser Repository for Assignment "Advisory" (ZERO Dummy Data)
 * - Uses PRODUCTION_RESOURCE_IDS.ADVISORY_SHEET_ID
 * - Tab 1: "Log Kajian" (16 columns: No .. File Memo)
 * - Tab 2: "Log Due Dilligence " (11 columns: Jenis .. Detail)
 *
 * Initializes formatted headers ONLY on blank Google Sheets (never overwrites existing rows).
 * Strictly ES6 / Google Apps Script V8 parser-safe (zero static class fields, zero ?. / ??).
 */

const ADVISORY_CONFIG = Object.freeze({
  get SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.ADVISORY_SHEET_ID; },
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
    const list = Array.isArray(records) ? records : [];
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
    const list = Array.isArray(records) ? records : [];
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

  static ensureEmptyTabs(ss) {
    if (!ss) return;
    const sKaj = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_KAJIAN, 'Log Kajian AML', 'Kajian']);
    if (!sKaj || sKaj.getLastRow() === 0) AdvisoryRepository.writeKajianTab(ss, []);
    const sDd = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_DD, 'Log Due Diligence', 'Due Diligence']);
    if (!sDd || sDd.getLastRow() === 0) AdvisoryRepository.writeDdTab(ss, []);
  }

  static getSpreadsheet() {
    const id = String(ADVISORY_CONFIG.SPREADSHEET_ID || '').trim();
    if (!id) return null;
    try { return SpreadsheetHandleCache.open(id); } catch (err) {
      Logger.log('Advisory sheet unavailable: ' + err.message);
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
    let kajian = [];
    let dd = [];
    let mode = 'SCRIPT_PROPERTIES';

    if (ss) {
      mode = 'GOOGLE_SHEETS';
      try { AdvisoryRepository.ensureEmptyTabs(ss); } catch (initErr) {
        Logger.log('Advisory header init warning: ' + initErr.message);
      }
      try {
        const sKaj = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_KAJIAN, 'Log Kajian AML', 'Kajian']);
        if (sKaj) kajian = AdvisoryRepository.parseKajianSheet(sKaj);
      } catch (e) { Logger.log('Parse Log Kajian err: ' + e.message); }
      try {
        const sDd = AdvisoryRepository.findSheet(ss, [ADVISORY_CONFIG.SHEET_DD, 'Log Due Diligence', 'Due Diligence']);
        if (sDd) dd = AdvisoryRepository.parseDdSheet(sDd);
      } catch (e) { Logger.log('Parse Log Due Diligence err: ' + e.message); }
    } else {
      const propKaj = BaseSheetRepository.loadChunkedProperty('HIPORTAL_ADV_KAJIAN');
      const propDd = BaseSheetRepository.loadChunkedProperty('HIPORTAL_ADV_DD');
      kajian = Array.isArray(propKaj) ? propKaj : [];
      dd = Array.isArray(propDd) ? propDd : [];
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
    AdvisoryRepository.ensureEmptyTabs(ss);
    BaseSheetRepository.removeCacheKeys([ADVISORY_CONFIG.CACHE_KEY]);
    const bundle = AdvisoryRepository.loadBundle(true);
    const out = {
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      kajianCount: bundle.kajian.length,
      dueDiligenceCount: bundle.dueDiligence.length
    };
    Logger.log('=== HIPORTAL ADVISORY SPREADSHEET READY (HEADERS ONLY) ===\nID: ' + out.spreadsheetId + '\nURL: ' + out.spreadsheetUrl);
    return out;
  }
}
