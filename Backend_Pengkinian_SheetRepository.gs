/**
 * Backend_Pengkinian_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v3.1.1 Google Sheets API v4 + Resilient OAuth Fallback)
 *
 * OOP Role: Pengkinian Data Access Layer
 * - Primary Engine: Internal Google Sheets API v4 (`Sheets.Spreadsheets.Values.batchGet` / `update`)
 * - Resilient Fallback: Automatically falls back to `SpreadsheetApp` if OAuth token is not yet refreshed
 * - Default Queue Order: Dalam Proses (Top) -> Pending (Middle) -> Berhasil (Moved to Very End)
 */

const PENGKINIAN_CONFIG = Object.freeze({
  get SUMMARY_SPREADSHEET_ID() {
    return PRODUCTION_RESOURCE_IDS.PENGKINIAN_SUMMARY_SHEET_ID || PRODUCTION_RESOURCE_IDS.PENGKINIAN_SHEET_ID;
  },
  get ROOT_FOLDER_ID() {
    return PRODUCTION_RESOURCE_IDS.PENGKINIAN_ROOT_FOLDER_ID || '';
  },
  SUMMARY_BRANCH_TAB: 'Summary_Cabang',
  SUMMARY_CUBE_TAB: 'Analytics_Cube',
  DEFAULT_PARAMS: Object.freeze({ year: '2027', q1: 25, q2: 25, q3: 25, q4: 25 }),
  CALL_OPTIONS: Object.freeze(['Berhasil', 'Tidak Diangkat', 'No Tidak Aktif' /* , 'Tidak Berhasil' */, 'Nasabah Tidak Aktif']),
  RESET_WINDOW_MS: 24 * 60 * 60 * 1000,
  MAX_STEP_RESETS: 2,
  MAX_CLIENT_RAM_ROWS: 35000,
  MAX_CSV_EXPORT_ROWS: 35000,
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
  })
});

const PENGKINIAN_BRANCH_ALIASES = Object.freeze({
  'kc khusus': 'KC Tomang (KC Khusus)',
  'kc tomang': 'KC Tomang (KC Khusus)',
  'kc tomang (khusus)': 'KC Tomang (KC Khusus)',
  'kc tomang (kc khusus)': 'KC Tomang (KC Khusus)',
  'tomang': 'KC Tomang (KC Khusus)',
  'kc ahmad yani bandung': 'KC A Yani Bandung',
  'kc a yani bandung': 'KC A Yani Bandung',
  'bandung': 'KC A Yani Bandung',
  'kcp surabaya': 'KC BKT Darmo Surabaya',
  'kc surabaya': 'KC BKT Darmo Surabaya',
  'kc bkt darmo surabaya': 'KC BKT Darmo Surabaya',
  'surabaya': 'KC BKT Darmo Surabaya',
  'kc denpasar': 'KC Denpasar',
  'denpasar': 'KC Denpasar',
  'kc bandar lampung': 'KC Malahayati Lampung',
  'kc malahayati lampung': 'KC Malahayati Lampung',
  'bandar lampung': 'KC Malahayati Lampung',
  'lampung': 'KC Malahayati Lampung',
  'kcp medan': 'KC Medan',
  'kc medan': 'KC Medan',
  'medan': 'KC Medan',
  'kcp bsd': 'KCP Bumi Serpong Damai',
  'bsd': 'KCP Bumi Serpong Damai',
  'kcp bumi serpong damai': 'KCP Bumi Serpong Damai',
  'kcp daan mogot': 'KCP Daan Mogot',
  'kcp jatinegara': 'KCP Jatinegara',
  'kcp kelapa gading': 'KCP Kelapa Gading',
  'kcp lippo cikarang': 'KCP Lippo Cikarang',
  'kcp mangga dua': 'KCP Mangga Dua',
  'kcp panglima polim': 'KCP Panglima Polim',
  'kcp surya kencana': 'KCP Surya Kencana'
});

const PENGKINIAN_ID_MONTHS = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
]);

const PENGKINIAN_ID_MONTH_LOOKUP = Object.freeze({
  jan: 0, januari: 0, feb: 1, februari: 1, mar: 2, maret: 2, apr: 3, april: 3,
  mei: 4, may: 4, jun: 5, juni: 5, jul: 6, juli: 6, agu: 7, agt: 7, agustus: 7, aug: 7,
  sep: 8, sept: 8, september: 8, okt: 9, oct: 9, oktober: 9, nov: 10, nop: 10, november: 10,
  des: 11, dec: 11, desember: 11
});

const PD_META_CACHE_PREFIX = 'HIPORTAL_PD_META_V31_';

class PengkinianDataRepository {
  constructor() {
    this._disableAdvSheets = false;
  }

  static hasSheetsAdvancedService() {
    return typeof Sheets !== 'undefined' && Boolean(Sheets && Sheets.Spreadsheets && Sheets.Spreadsheets.Values);
  }

  canUseSheetsApi() {
    return !this._disableAdvSheets && PengkinianDataRepository.hasSheetsAdvancedService();
  }

  static isAuthOrCredentialError(err) {
    const msg = String((err && err.message) || err || '').toLowerCase();
    return msg.indexOf('authentication') !== -1 ||
      msg.indexOf('credential') !== -1 ||
      msg.indexOf('oauth') !== -1 ||
      msg.indexOf('unauthenticated') !== -1 ||
      msg.indexOf('quota') !== -1 ||             // jatah Sheets API per menit habis: pindah ke SpreadsheetApp
      msg.indexOf('too many requests') !== -1 ||
      msg.indexOf('not enabled') !== -1;
  }

  static quoteSheetTitle(title) {
    return "'" + String(title || 'Sheet1').replace(/'/g, "''") + "'";
  }

  static colIdxToLetter(idx) {
    let n = Number(idx) + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s || 'A';
  }

  static normalizeBranchName(rawBranch) {
    const cleaned = String(rawBranch || '').trim().replace(/\s+/g, ' ');
    if (!cleaned) return '';
    const low = cleaned.toLowerCase();
    if (PENGKINIAN_BRANCH_ALIASES[low]) return PENGKINIAN_BRANCH_ALIASES[low];
    for (let i = 0; i < PENGKINIAN_CONFIG.BRANCHES.length; i++) {
      if (PENGKINIAN_CONFIG.BRANCHES[i].toLowerCase() === low) {
        return PENGKINIAN_CONFIG.BRANCHES[i];
      }
    }
    return cleaned;
  }

  static getBranchFilePair(branchName) {
    const norm = PengkinianDataRepository.normalizeBranchName(branchName);
    if (typeof PENGKINIAN_BRANCH_FILES === 'object' && PENGKINIAN_BRANCH_FILES[norm]) {
      return PENGKINIAN_BRANCH_FILES[norm];
    }
    return null;
  }

  static normalizeCallChoice(rawVal) {
    const low = String(rawVal || '').trim().toLowerCase();
    if (!low || low === '-' || low === '0' || low === 'false') return '-';
    if (low === 'berhasil' || low.indexOf('contactable') === 0) return 'Berhasil';
    if (low === 'tidak diangkat') return 'Tidak Diangkat';
    if (low === 'no tidak aktif' || low === 'nomor tidak aktif') return 'No Tidak Aktif';
    if (low === 'tidak berhasil' || low.indexOf('uncontactable') === 0) return 'Tidak Berhasil';
    if (low === 'nasabah tidak aktif') return 'Nasabah Tidak Aktif';
    return '-';
  }

  static isFailChoice(choice) {
    return choice === 'Tidak Diangkat' || choice === 'No Tidak Aktif' || choice === 'Nasabah Tidak Aktif' || choice === 'Tidak Berhasil';
  }

  static countFilledSteps(p1, p2, p3) {
    return (p1 && p1 !== '-' ? 1 : 0) + (p2 && p2 !== '-' ? 1 : 0) + (p3 && p3 !== '-' ? 1 : 0);
  }

  static computeAutoStatus(p1, p2, p3, rawStatusFallback) {
    if (p1 === 'Berhasil' || p2 === 'Berhasil' || p3 === 'Berhasil') {
      return { status: 'Berhasil', nextStep: 0 };
    }
    const f1 = PengkinianDataRepository.isFailChoice(p1);
    const f2 = PengkinianDataRepository.isFailChoice(p2);
    const f3 = PengkinianDataRepository.isFailChoice(p3);

    if (f1 && f2 && f3) return { status: 'Berhasil', nextStep: 0 };
    if (f1 && f2 && p3 === '-') return { status: 'Dalam Proses', nextStep: 3 };
    if (f1 && p2 === '-') return { status: 'Dalam Proses', nextStep: 2 };
    if (f1 || f2 || f3) {
      return { status: 'Dalam Proses', nextStep: p1 === '-' ? 1 : (p2 === '-' ? 2 : 3) };
    }

    const cur = String(rawStatusFallback || '').trim().toLowerCase();
    if (cur === 'berhasil' || cur === 'done' || cur === 'selesai') {
      return { status: 'Berhasil', nextStep: 0 };
    }
    if (cur === 'dalam proses' || cur === 'in progress') {
      return { status: 'Dalam Proses', nextStep: 1 };
    }
    return { status: 'Pending', nextStep: 1 };
  }

  static normalizeRisk(rawRisk) {
    const low = String(rawRisk || '').trim().toLowerCase();
    if (low.indexOf('high') !== -1 || low.indexOf('tinggi') !== -1) return 'High';
    if (low.indexOf('med') !== -1 || low.indexOf('menengah') !== -1) return 'Medium';
    return 'Low';
  }

  static formatWibStepTimestamp(dateObj) {
    const d = dateObj || new Date();
    const hhmm = Utilities.formatDate(d, 'Asia/Jakarta', 'HH:mm');
    const dayNum = parseInt(Utilities.formatDate(d, 'Asia/Jakarta', 'd'), 10);
    const monthIdx = parseInt(Utilities.formatDate(d, 'Asia/Jakarta', 'M'), 10) - 1;
    const yyyy = Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy');
    return hhmm + ' ' + dayNum + '/' + PENGKINIAN_ID_MONTHS[monthIdx] + '/' + yyyy;
  }

  static parseDisplayTsToEpochMs(tsText) {
    const str = String(tsText || '').trim();
    if (!str || str === '-') return 0;
    const m = /(?:(\d{1,2}):(\d{2})\s+)?(\d{1,2})\/([A-Za-z0-9]+)\/(\d{4})/.exec(str);
    if (m) {
      const hh = m[1] ? parseInt(m[1], 10) : 0;
      const mm = m[2] ? parseInt(m[2], 10) : 0;
      const dd = parseInt(m[3], 10);
      const rawMo = m[4].toLowerCase();
      const yyyy = parseInt(m[5], 10);
      let mo = -1;
      if (/^\d+$/.test(rawMo)) mo = parseInt(rawMo, 10) - 1;
      else if (Object.prototype.hasOwnProperty.call(PENGKINIAN_ID_MONTH_LOOKUP, rawMo)) {
        mo = PENGKINIAN_ID_MONTH_LOOKUP[rawMo];
      }
      if (mo >= 0 && mo < 12) return Date.UTC(yyyy, mo, dd, hh - 7, mm, 0);
    }
    return 0;
  }

  static parseMonthIndexFromTs(rawTs) {
    if (!rawTs) return -1;
    if (Object.prototype.toString.call(rawTs) === '[object Date]' && !isNaN(rawTs.getTime())) {
      return rawTs.getMonth();
    }
    const str = String(rawTs).trim();
    if (!str || str === '-') return -1;
    const parts = str.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
    const lastPart = parts.length ? parts[parts.length - 1] : str;

    const slashMatch = /(\d{1,2})\/([A-Za-z0-9]+)\/(\d{4})/.exec(lastPart);
    if (slashMatch) {
      const mid = slashMatch[2].toLowerCase();
      if (/^\d+$/.test(mid)) {
        const mn = parseInt(mid, 10) - 1;
        return (mn >= 0 && mn < 12) ? mn : -1;
      }
      if (Object.prototype.hasOwnProperty.call(PENGKINIAN_ID_MONTH_LOOKUP, mid)) {
        return PENGKINIAN_ID_MONTH_LOOKUP[mid];
      }
    }
    const isoMatch = /(\d{4})-(\d{2})-(\d{2})/.exec(lastPart);
    if (isoMatch) {
      const mo = parseInt(isoMatch[2], 10) - 1;
      return (mo >= 0 && mo < 12) ? mo : -1;
    }
    return -1;
  }

  static parseStepMeta(rawKet, fallbackTsPart, hasChoice, nowMs) {
    const raw = String(rawKet || '').trim();
    let firstAt = 0, count = 0, ts = '';

    if (raw.indexOf('META|') === 0) {
      const sp = raw.split('|');
      firstAt = Number(sp[1] || 0) || 0;
      count = Number(sp[2] || 0) || 0;
      ts = String(sp.slice(3).join('|') || '').trim();
    } else if (fallbackTsPart) {
      ts = String(fallbackTsPart).trim();
      firstAt = PengkinianDataRepository.parseDisplayTsToEpochMs(ts);
    }

    const expiresAt = firstAt > 0 ? (firstAt + PENGKINIAN_CONFIG.RESET_WINDOW_MS) : 0;
    const withinWindow = firstAt > 0 && nowMs <= expiresAt;
    const remainingResets = (hasChoice && withinWindow)
      ? Math.max(0, PENGKINIAN_CONFIG.MAX_STEP_RESETS - count)
      : 0;

    return {
      firstAt: firstAt,
      count: count,
      ts: hasChoice ? ts : '',
      expiresAt: expiresAt,
      canReset: Boolean(hasChoice && withinWindow && count < PENGKINIAN_CONFIG.MAX_STEP_RESETS),
      remainingResets: remainingResets
    };
  }

  static encodeStepMeta(firstAt, count, ts) {
    if (!firstAt && !count && !ts) return '';
    return 'META|' + (Number(firstAt) || 0) + '|' + (Number(count) || 0) + '|' + String(ts || '').trim();
  }

  static buildCombinedTimestamp(p1, p1Ts, p2, p2Ts, p3, p3Ts) {
    const parts = [];
    if (p1 && p1 !== '-' && p1Ts) parts.push(p1Ts);
    if (p2 && p2 !== '-' && p2Ts) parts.push(p2Ts);
    if (p3 && p3 !== '-' && p3Ts) parts.push(p3Ts);
    return parts.join(' | ');
  }

  static buildHeaderMap(headerRow) {
    const hMap = {};
    for (let c = 0; c < headerRow.length; c++) {
      const key = String(headerRow[c] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (key && typeof hMap[key] !== 'number') hMap[key] = c;
    }
    return hMap;
  }

  static resolveCol(hMap, aliases, fallbackIdx) {
    for (let i = 0; i < aliases.length; i++) {
      if (typeof hMap[aliases[i]] === 'number') return hMap[aliases[i]];
    }
    return fallbackIdx;
  }

  static resolveRequiredColumns(hMap) {
    return {
      cId: PengkinianDataRepository.resolveCol(hMap, ['id nasabah', 'cif', 'no cif'], 0),
      cNama: PengkinianDataRepository.resolveCol(hMap, ['nama nasabah', 'nama'], 3),
      cNoId: PengkinianDataRepository.resolveCol(hMap, ['no identitas', 'nomor identitas'], 4),
      cJenisId: PengkinianDataRepository.resolveCol(hMap, ['jenis identitas', 'jenis id'], 5),
      cRisk: PengkinianDataRepository.resolveCol(hMap, ['faktor risiko', 'risiko', 'risk rating'], 12),
      cAlasan: PengkinianDataRepository.resolveCol(hMap, ['alasan pengkinian', 'alasan pengkinan', 'alasan'], 15),
      cP1: PengkinianDataRepository.resolveCol(hMap, ['pengkinian 1', 'p1'], 16),
      cP2: PengkinianDataRepository.resolveCol(hMap, ['pengkinian 2', 'p2'], 17),
      cP3: PengkinianDataRepository.resolveCol(hMap, ['pengkinian 3', 'p3'], 18),
      cStatus: PengkinianDataRepository.resolveCol(hMap, ['status'], 19),
      cTs: PengkinianDataRepository.resolveCol(hMap, ['timestamp', 'waktu pengkinian'], 20),
      cKet1: PengkinianDataRepository.resolveCol(hMap, ['keterangan p1', 'ket p1'], 21),
      cKet2: PengkinianDataRepository.resolveCol(hMap, ['keterangan p2', 'ket p2'], 22),
      cKet3: PengkinianDataRepository.resolveCol(hMap, ['keterangan p3', 'ket p3'], 23)
    };
  }

  static buildColumnBlocks(colsObj) {
    const rawList = [
      colsObj.cId, colsObj.cNama, colsObj.cNoId, colsObj.cJenisId,
      colsObj.cRisk, colsObj.cAlasan, colsObj.cP1, colsObj.cP2, colsObj.cP3,
      colsObj.cStatus, colsObj.cTs, colsObj.cKet1, colsObj.cKet2, colsObj.cKet3
    ];
    rawList.sort(function (a, b) { return a - b; });
    const unique = [];
    for (let i = 0; i < rawList.length; i++) {
      if (i === 0 || rawList[i] !== rawList[i - 1]) unique.push(rawList[i]);
    }

    const blocks = [];
    let cur = { startCol: unique[0], endCol: unique[0] };
    for (let i = 1; i < unique.length; i++) {
      if (unique[i] <= cur.endCol + 1) {
        cur.endCol = unique[i];
      } else {
        blocks.push(cur);
        cur = { startCol: unique[i], endCol: unique[i] };
      }
    }
    blocks.push(cur);

    const locator = {};
    for (let b = 0; b < blocks.length; b++) {
      for (let c = blocks[b].startCol; c <= blocks[b].endCol; c++) {
        locator[c] = { blockIdx: b, offset: c - blocks[b].startCol };
      }
    }
    return { blocks: blocks, locator: locator };
  }

  static buildEntityFromCellGetter(getCell, cols, branchName, fixedTipe, rowNo, nowMs) {
    const rawId = String(getCell(cols.cId) || '').trim();
    const rawNama = String(getCell(cols.cNama) || '').trim();
    const rawIdNum = String(getCell(cols.cNoId) || '').trim();
    if (!rawId && !rawNama && !rawIdNum) return null;

    const jenisId = String(getCell(cols.cJenisId) || (fixedTipe === 'Korporasi' ? 'NPWP' : 'KTP')).trim();
    const p1 = PengkinianDataRepository.normalizeCallChoice(getCell(cols.cP1));
    const p2 = PengkinianDataRepository.normalizeCallChoice(getCell(cols.cP2));
    const p3 = PengkinianDataRepository.normalizeCallChoice(getCell(cols.cP3));
    const auto = PengkinianDataRepository.computeAutoStatus(p1, p2, p3, getCell(cols.cStatus));
    let attemptCount = PengkinianDataRepository.countFilledSteps(p1, p2, p3);
    if (auto.status !== 'Pending' && attemptCount === 0) attemptCount = 1;

    const rawTsVal = getCell(cols.cTs);
    let rawCombinedTs = '';
    if (rawTsVal) {
      if (Object.prototype.toString.call(rawTsVal) === '[object Date]' && !isNaN(rawTsVal.getTime())) {
        rawCombinedTs = PengkinianDataRepository.formatWibStepTimestamp(rawTsVal);
      } else {
        const s = String(rawTsVal).trim();
        rawCombinedTs = s === '-' ? '' : s;
      }
    }

    const tsParts = rawCombinedTs
      ? rawCombinedTs.split('|').map(function (s) { return s.trim(); }).filter(Boolean)
      : [];

    let partIdx = 0;
    const fb1 = (p1 !== '-' && tsParts[partIdx]) ? tsParts[partIdx++] : '';
    const fb2 = (p2 !== '-' && tsParts[partIdx]) ? tsParts[partIdx++] : '';
    const fb3 = (p3 !== '-' && tsParts[partIdx]) ? tsParts[partIdx++] : '';

    const m1 = PengkinianDataRepository.parseStepMeta(getCell(cols.cKet1), fb1, p1 !== '-', nowMs);
    const m2 = PengkinianDataRepository.parseStepMeta(getCell(cols.cKet2), fb2, p2 !== '-', nowMs);
    const m3 = PengkinianDataRepository.parseStepMeta(getCell(cols.cKet3), fb3, p3 !== '-', nowMs);

    const combinedTs = PengkinianDataRepository.buildCombinedTimestamp(p1, m1.ts, p2, m2.ts, p3, m3.ts) || rawCombinedTs;
    const tipePrefix = fixedTipe === 'Korporasi' ? 'K' : 'I';
    const uid = tipePrefix + ':' + rowNo + ':' + (rawId || rowNo);

    return {
      uid: uid,
      rowNo: rowNo,
      id: rawId || ('ROW-' + rowNo),
      cabang: branchName,
      region: PENGKINIAN_CONFIG.BRANCH_REGIONS[branchName] || 'LAINNYA',
      tipe: fixedTipe,
      nama: rawNama || '-',
      rawIdNum: rawIdNum,
      jenisId: jenisId,
      identitas: rawIdNum ? (rawIdNum + ' (' + jenisId + ')') : jenisId,
      risiko: PengkinianDataRepository.normalizeRisk(getCell(cols.cRisk)),
      alasan: String(getCell(cols.cAlasan) || '-').trim() || '-',
      p1: p1,
      p1Ts: m1.ts,
      p1CanReset: m1.canReset,
      p1Rem: m1.remainingResets,
      p1Exp: m1.expiresAt,
      p2: p2,
      p2Ts: m2.ts,
      p2CanReset: m2.canReset,
      p2Rem: m2.remainingResets,
      p2Exp: m2.expiresAt,
      p3: p3,
      p3Ts: m3.ts,
      p3CanReset: m3.canReset,
      p3Rem: m3.remainingResets,
      p3Exp: m3.expiresAt,
      status: auto.status,
      nextStep: auto.nextStep,
      attemptCount: attemptCount,
      timestamp: combinedTs
    };
  }

  static entityToCompactTuple(e) {
    return [
      e.rowNo,
      e.tipe === 'Korporasi' ? 1 : 0,
      e.id,
      e.nama,
      e.rawIdNum,
      e.jenisId,
      e.risiko === 'High' ? 2 : (e.risiko === 'Medium' ? 1 : 0),
      e.alasan,
      e.p1,
      e.p1Ts,
      e.p1CanReset ? 1 : 0,
      e.p1Rem,
      e.p2,
      e.p2Ts,
      e.p2CanReset ? 1 : 0,
      e.p2Rem,
      e.p3,
      e.p3Ts,
      e.p3CanReset ? 1 : 0,
      e.p3Rem,
      e.status === 'Berhasil' ? 2 : (e.status === 'Dalam Proses' ? 1 : 0),
      e.nextStep,
      e.attemptCount,
      e.timestamp
    ];
  }

  /**
   * 1. FAST SHEET METADATA & HEADER CACHE (Sheets API v4 + Auto Fallback)
   */
  getSegmentSheetHeaderMeta(fileId, forceRefresh) {
    const cacheKey = PD_META_CACHE_PREFIX + fileId;
    if (!forceRefresh) {
      try {
        const cached = CacheService.getScriptCache().get(cacheKey);
        if (cached) return JSON.parse(cached);
      } catch (e) {}
    }

    if (this.canUseSheetsApi()) {
      try {
        const meta = Sheets.Spreadsheets.get(fileId, {
          fields: 'sheets.properties(title,index,gridProperties)'
        });
        const firstProps = meta && meta.sheets && meta.sheets[0] && meta.sheets[0].properties;
        const sheetTitle = (firstProps && firstProps.title) || 'Sheet1';
        const rowCount = (firstProps && firstProps.gridProperties && firstProps.gridProperties.rowCount) || 0;
        const quoted = PengkinianDataRepository.quoteSheetTitle(sheetTitle);

        let headerRow = [];
        if (rowCount >= 1) {
          const hdrRes = Sheets.Spreadsheets.Values.get(fileId, quoted + '!1:1', {
            valueRenderOption: 'FORMATTED_VALUE'
          });
          headerRow = (hdrRes && hdrRes.values && hdrRes.values[0]) || [];
        }

        const result = {
          sheetTitle: sheetTitle,
          hMap: PengkinianDataRepository.buildHeaderMap(headerRow)
        };
        try {
          CacheService.getScriptCache().put(cacheKey, JSON.stringify(result), 21600);
        } catch (e) {}
        return result;
      } catch (err) {
        Logger.log('Sheets API v4 fallback triggered on metadata: ' + err.message);
        if (PengkinianDataRepository.isAuthOrCredentialError(err)) {
          this._disableAdvSheets = true;
        } else {
          throw err;
        }
      }
    }

    const ss = SpreadsheetApp.openById(fileId);
    const sh = ss.getSheets()[0];
    const lastCol = Math.max(1, sh.getLastColumn());
    const headerRow = sh.getLastRow() >= 1 ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    const result = {
      sheetTitle: sh.getName(),
      hMap: PengkinianDataRepository.buildHeaderMap(headerRow)
    };
    try {
      CacheService.getScriptCache().put(cacheKey, JSON.stringify(result), 21600);
    } catch (e) {}
    return result;
  }

  /**
   * 2. DASHBOARD LOADER (Sheets API v4 + Auto Fallback)
   */
  loadAnalyticsCubeFromSummary(lockedBranch) {
    const summaryId = PENGKINIAN_CONFIG.SUMMARY_SPREADSHEET_ID;
    const normLocked = lockedBranch ? PengkinianDataRepository.normalizeBranchName(lockedBranch) : '';
    const cube = [];
    let totalRecords = 0;

    if (summaryId) {
      try {
        let values = null;
        if (this.canUseSheetsApi()) {
          try {
            const quotedTab = PengkinianDataRepository.quoteSheetTitle(PENGKINIAN_CONFIG.SUMMARY_CUBE_TAB);
            const res = Sheets.Spreadsheets.Values.get(summaryId, quotedTab + '!A2:R', {
              valueRenderOption: 'UNFORMATTED_VALUE'
            });
            values = (res && res.values) || [];
          } catch (apiErr) {
            if (PengkinianDataRepository.isAuthOrCredentialError(apiErr)) {
              this._disableAdvSheets = true;
            }
            values = null;
          }
        }

        if (values === null) {
          const ss = SpreadsheetApp.openById(summaryId);
          const sh = ss.getSheetByName(PENGKINIAN_CONFIG.SUMMARY_CUBE_TAB);
          values = (sh && sh.getLastRow() >= 2)
            ? sh.getRange(2, 1, sh.getLastRow() - 1, 18).getValues()
            : [];
        }

        for (let i = 0; i < values.length; i++) {
          const r = values[i];
          const cabang = PengkinianDataRepository.normalizeBranchName(r[0]);
          if (!cabang) continue;
          if (normLocked && cabang !== normLocked) continue;

          const n = Number(r[5] || 0);
          if (n <= 0) continue;

          const region = String(r[1] || PENGKINIAN_CONFIG.BRANCH_REGIONS[cabang] || 'LAINNYA').trim().toUpperCase();
          const tipe = String(r[2] || 'Individu').trim() === 'Korporasi' ? 'Korporasi' : 'Individu';
          const risiko = PengkinianDataRepository.normalizeRisk(r[3]);
          const rawSt = String(r[4] || 'Pending').trim().toLowerCase();
          const st = (rawSt === 'berhasil' || rawSt === 'done' || rawSt === 'selesai')
            ? 'Berhasil'
            : (rawSt === 'dalam proses' || rawSt === 'in progress')
            ? 'Dalam Proses'
            : 'Pending';

          const bucket = { c: cabang, rg: region, t: tipe, rk: risiko, st: st, n: n };
          if (st === 'Berhasil') {
            bucket.m = [
              Number(r[6] || 0), Number(r[7] || 0), Number(r[8] || 0), Number(r[9] || 0),
              Number(r[10] || 0), Number(r[11] || 0), Number(r[12] || 0), Number(r[13] || 0),
              Number(r[14] || 0), Number(r[15] || 0), Number(r[16] || 0), Number(r[17] || 0)
            ];
          }
          cube.push(bucket);
          totalRecords += n;
        }
      } catch (err) {
        Logger.log('Warning loadAnalyticsCubeFromSummary: ' + err.message);
      }
    }

    return { cube: cube, totalRecords: totalRecords };
  }

  /**
   * 3. HIGH-SPEED SEGMENT READER (Sheets API v4 `batchGet` + Narrow-Column SpreadsheetApp Fallback)
   */
  readSegmentViaSheetsApi(fileId, branchName, fixedTipe, nowMs, forceRefresh) {
    if (!fileId) return [];

    const meta = this.getSegmentSheetHeaderMeta(fileId, forceRefresh);
    const cols = PengkinianDataRepository.resolveRequiredColumns(meta.hMap);
    const plan = PengkinianDataRepository.buildColumnBlocks(cols);
    const quoted = PengkinianDataRepository.quoteSheetTitle(meta.sheetTitle);

    if (this.canUseSheetsApi()) {
      try {
        const ranges = plan.blocks.map(function (b) {
          return quoted + '!' +
            PengkinianDataRepository.colIdxToLetter(b.startCol) + '2:' +
            PengkinianDataRepository.colIdxToLetter(b.endCol);
        });

        let batchRes;
        try {
          batchRes = Sheets.Spreadsheets.Values.batchGet(fileId, {
            ranges: ranges,
            valueRenderOption: 'FORMATTED_VALUE'
          });
        } catch (err) {
          if (PengkinianDataRepository.isAuthOrCredentialError(err)) throw err;
          if (!forceRefresh) {
            return this.readSegmentViaSheetsApi(fileId, branchName, fixedTipe, nowMs, true);
          }
          throw err;
        }

        const valueRanges = (batchRes && batchRes.valueRanges) || [];
        const blockValues = new Array(plan.blocks.length);
        let maxRows = 0;

        for (let b = 0; b < plan.blocks.length; b++) {
          const vals = (valueRanges[b] && valueRanges[b].values) || [];
          blockValues[b] = vals;
          if (vals.length > maxRows) maxRows = vals.length;
        }

        const entities = [];
        for (let i = 0; i < maxRows; i++) {
          const getCell = function (colIdx) {
            const loc = plan.locator[colIdx];
            if (!loc) return '';
            const r = blockValues[loc.blockIdx][i];
            return (r && loc.offset < r.length) ? r[loc.offset] : '';
          };
          const ent = PengkinianDataRepository.buildEntityFromCellGetter(
            getCell, cols, branchName, fixedTipe, 2 + i, nowMs
          );
          if (ent) entities.push(ent);
        }
        return entities;
      } catch (apiErr) {
        if (PengkinianDataRepository.isAuthOrCredentialError(apiErr)) {
          Logger.log('Sheets API v4 auth fallback on readSegment: ' + apiErr.message);
          this._disableAdvSheets = true;
        } else {
          throw apiErr;
        }
      }
    }

    // Fallback SpreadsheetApp (hanya membaca sampai kolom maksimal yang dibutuhkan)
    const ss = SpreadsheetApp.openById(fileId);
    const sh = ss.getSheets()[0];
    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return [];

    const maxColNeeded = Math.min(
      lastCol,
      Math.max(
        cols.cId, cols.cNama, cols.cNoId, cols.cJenisId, cols.cRisk, cols.cAlasan,
        cols.cP1, cols.cP2, cols.cP3, cols.cStatus, cols.cTs, cols.cKet1, cols.cKet2, cols.cKet3
      ) + 1
    );
    const raw = sh.getRange(2, 1, lastRow - 1, maxColNeeded).getValues();
    const entities = [];
    for (let i = 0; i < raw.length; i++) {
      const rowArr = raw[i];
      const ent = PengkinianDataRepository.buildEntityFromCellGetter(
        function (c) { return c < rowArr.length ? rowArr[c] : ''; },
        cols, branchName, fixedTipe, 2 + i, nowMs
      );
      if (ent) entities.push(ent);
    }
    return entities;
  }

  static sortEntitiesMulti(list, sortByInput) {
    const sortBy = String(sortByInput || 'DEFAULT').trim().toUpperCase();
    const statusTier = function (st) {
      if (st === 'Dalam Proses') return 0;
      if (st === 'Berhasil') return 2;
      return 1;
    };

    return list.sort(function (a, b) {
      const defA = statusTier(a.status);
      const defB = statusTier(b.status);
      const attA = Number(a.attemptCount || 0);
      const attB = Number(b.attemptCount || 0);

      if (sortBy === 'NAME_ASC') {
        const cmp = String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
        if (cmp !== 0) return cmp;
      } else if (sortBy === 'NAME_DESC') {
        const cmp = String(b.nama || '').localeCompare(String(a.nama || ''), 'id');
        if (cmp !== 0) return cmp;
      } else if (sortBy === 'TIPE_INDV') {
        if (a.tipe !== b.tipe) return a.tipe === 'Individu' ? -1 : 1;
      } else if (sortBy === 'TIPE_KORP') {
        if (a.tipe !== b.tipe) return a.tipe === 'Korporasi' ? -1 : 1;
      } else if (sortBy === 'STATUS_PENDING') {
        const pA = defA === 1 ? 0 : (defA === 0 ? 1 : 2);
        const pB = defB === 1 ? 0 : (defB === 0 ? 1 : 2);
        if (pA !== pB) return pA - pB;
      } else if (sortBy === 'STATUS_BERHASIL') {
        const bA = defA === 2 ? 0 : (defA === 0 ? 1 : 2);
        const bB = defB === 2 ? 0 : (defB === 0 ? 1 : 2);
        if (bA !== bB) return bA - bB;
      } else if (sortBy === 'STEP_DESC') {
        const sA = defA === 2 ? (10 - attA) : (3 - attA);
        const sB = defB === 2 ? (10 - attB) : (3 - attB);
        if (sA !== sB) return sA - sB;
      } else if (sortBy === 'ATTEMPT_DESC') {
        if (attA !== attB) return attB - attA;
      } else if (sortBy === 'ATTEMPT_ASC') {
        if (attA !== attB) return attA - attB;
      }

      if (defA !== defB) return defA - defB;
      if (a.tipe !== b.tipe) return a.tipe === 'Individu' ? -1 : 1;
      return (a.rowNo || 0) - (b.rowNo || 0);
    });
  }

  /**
   * 4. HYBRID FAST BRANCH LOADER
   */
  queryBranchFastV4(branchName, opts) {
    const normBranch = PengkinianDataRepository.normalizeBranchName(branchName);
    const pair = PengkinianDataRepository.getBranchFilePair(normBranch);
    if (!pair) {
      return { ok: false, message: 'Konfigurasi ID Sheet untuk cabang ' + normBranch + ' tidak ditemukan.' };
    }

    const d = opts || {};
    const forceRefresh = Boolean(d.forceRefresh);
    const nowMs = Date.now();

    const indvList = pair.indvId ? this.readSegmentViaSheetsApi(pair.indvId, normBranch, 'Individu', nowMs, forceRefresh) : [];
    const korpList = pair.korpId ? this.readSegmentViaSheetsApi(pair.korpId, normBranch, 'Korporasi', nowMs, forceRefresh) : [];
    const allRows = indvList.concat(korpList);

    const stats = {
      total: allRows.length,
      individu: indvList.length,
      korporasi: korpList.length,
      berhasil: 0,
      dalamProses: 0,
      pending: 0
    };

    for (let i = 0; i < allRows.length; i++) {
      const st = allRows[i].status;
      if (st === 'Berhasil') stats.berhasil += 1;
      else if (st === 'Dalam Proses') stats.dalamProses += 1;
      else stats.pending += 1;
    }

    const allowCompactRam = d.mode !== 'PAGE' && d.mode !== 'EXPORT_CSV' && allRows.length <= PENGKINIAN_CONFIG.MAX_CLIENT_RAM_ROWS;
    if (allowCompactRam) {
      PengkinianDataRepository.sortEntitiesMulti(allRows, 'DEFAULT');
      const compactRows = new Array(allRows.length);
      for (let i = 0; i < allRows.length; i++) {
        compactRows[i] = PengkinianDataRepository.entityToCompactTuple(allRows[i]);
      }
      return {
        ok: true,
        branch: normBranch,
        serverPaginated: false,
        compactFormat: 'V31',
        stats: stats,
        totalFiltered: allRows.length,
        page: 1,
        pageSize: allRows.length || 10,
        totalPages: 1,
        compactRows: compactRows
      };
    }

    const tipeFilter = String(d.tipe || 'ALL').trim();
    const statusFilter = String(d.status || 'ALL').trim().toUpperCase();
    const sortBy = String(d.sortBy || 'DEFAULT').trim().toUpperCase();
    const search = String(d.search || '').trim().toLowerCase();
    const isExport = d.mode === 'EXPORT_CSV';
    const page = Math.max(1, Number(d.page || 1));
    const pageSize = isExport
      ? PENGKINIAN_CONFIG.MAX_CSV_EXPORT_ROWS
      : Math.min(100, Math.max(1, Number(d.pageSize || 10)));

    const filtered = [];
    for (let i = 0; i < allRows.length; i++) {
      const r = allRows[i];
      if (tipeFilter !== 'ALL' && r.tipe !== tipeFilter) continue;
      if ((statusFilter === 'BERHASIL' || statusFilter === 'DONE') && r.status !== 'Berhasil') continue;
      if (statusFilter === 'PROSES' && r.status !== 'Dalam Proses') continue;
      if (statusFilter === 'PENDING' && r.status !== 'Pending') continue;
      if (statusFilter === 'ACTIVE' && r.status === 'Berhasil') continue;
      if (search) {
        const hay = (r.id + ' ' + r.nama + ' ' + r.rawIdNum + ' ' + r.alasan + ' ' + r.tipe + ' ' + r.risiko).toLowerCase();
        if (hay.indexOf(search) === -1) continue;
      }
      filtered.push(r);
    }

    PengkinianDataRepository.sortEntitiesMulti(filtered, sortBy);

    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const safePage = isExport ? 1 : Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      ok: true,
      branch: normBranch,
      serverPaginated: true,
      sortBy: sortBy,
      truncatedExport: isExport && totalFiltered > pageSize,
      stats: stats,
      totalFiltered: totalFiltered,
      page: safePage,
      pageSize: pageSize,
      totalPages: totalPages,
      records: filtered.slice(start, start + pageSize)
    };
  }

  /**
   * 5. TARGETED SINGLE-ROW LOCATOR & UPDATER (Sheets API v4 + Auto Fallback)
   */
  _fetchSingleRowCellsMap(fileId, quotedTitle, plan, rowNo) {
    const ranges = plan.blocks.map(function (b) {
      return quotedTitle + '!' +
        PengkinianDataRepository.colIdxToLetter(b.startCol) + rowNo + ':' +
        PengkinianDataRepository.colIdxToLetter(b.endCol) + rowNo;
    });
    const res = Sheets.Spreadsheets.Values.batchGet(fileId, {
      ranges: ranges,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    const vrs = (res && res.valueRanges) || [];
    const cellMap = {};
    for (let b = 0; b < plan.blocks.length; b++) {
      const rowArr = (vrs[b] && vrs[b].values && vrs[b].values[0]) || [];
      for (let c = plan.blocks[b].startCol; c <= plan.blocks[b].endCol; c++) {
        const off = c - plan.blocks[b].startCol;
        cellMap[c] = off < rowArr.length ? rowArr[off] : '';
      }
    }
    return cellMap;
  }

  openTargetCustomerRow(branchName, tipe, rowNoHint, customerId) {
    const normBranch = PengkinianDataRepository.normalizeBranchName(branchName);
    const pair = PengkinianDataRepository.getBranchFilePair(normBranch);
    if (!pair) return { ok: false, message: 'Konfigurasi file Google Sheet cabang ' + normBranch + ' tidak ditemukan.' };

    const normTipe = String(tipe || '').trim() === 'Korporasi' ? 'Korporasi' : 'Individu';
    const fileId = normTipe === 'Korporasi' ? pair.korpId : pair.indvId;
    if (!fileId) return { ok: false, message: 'Cabang ' + normBranch + ' tidak memiliki Sheet ' + normTipe + '.' };

    const meta = this.getSegmentSheetHeaderMeta(fileId, false);
    const cols = PengkinianDataRepository.resolveRequiredColumns(meta.hMap);
    const plan = PengkinianDataRepository.buildColumnBlocks(cols);
    const quoted = PengkinianDataRepository.quoteSheetTitle(meta.sheetTitle);
    const needle = String(customerId || '').trim();
    const hint = Number(rowNoHint || 0);

    if (this.canUseSheetsApi()) {
      try {
        let targetRowNo = 0;
        let cellMap = null;

        if (hint >= 2) {
          try {
            const candidateMap = this._fetchSingleRowCellsMap(fileId, quoted, plan, hint);
            const candidateId = String(candidateMap[cols.cId] || '').trim();
            const hasAny = candidateId || String(candidateMap[cols.cNama] || '').trim() || String(candidateMap[cols.cNoId] || '').trim();
            if (hasAny && (!needle || needle.indexOf('ROW-') === 0 || candidateId === needle)) {
              targetRowNo = hint;
              cellMap = candidateMap;
            }
          } catch (innerErr) {
            if (PengkinianDataRepository.isAuthOrCredentialError(innerErr)) throw innerErr;
          }
        }

        if (!targetRowNo && needle && needle.indexOf('ROW-') !== 0) {
          const idColLetter = PengkinianDataRepository.colIdxToLetter(cols.cId);
          const idRes = Sheets.Spreadsheets.Values.get(fileId, quoted + '!' + idColLetter + '2:' + idColLetter, {
            valueRenderOption: 'FORMATTED_VALUE'
          });
          const idRows = (idRes && idRes.values) || [];
          for (let i = 0; i < idRows.length; i++) {
            if (String((idRows[i] && idRows[i][0]) || '').trim() === needle) {
              targetRowNo = 2 + i;
              break;
            }
          }
          if (targetRowNo >= 2) {
            cellMap = this._fetchSingleRowCellsMap(fileId, quoted, plan, targetRowNo);
          }
        }

        if (!targetRowNo || !cellMap) {
          return { ok: false, message: 'Baris nasabah ' + needle + ' tidak ditemukan di Sheet ' + normTipe + ' ' + normBranch + '.' };
        }

        const entity = PengkinianDataRepository.buildEntityFromCellGetter(
          function (c) { return cellMap[c] || ''; },
          cols, normBranch, normTipe, targetRowNo, Date.now()
        );

        return {
          ok: true,
          useSheetsApi: true,
          fileId: fileId,
          quotedTitle: quoted,
          cols: cols,
          rowNo: targetRowNo,
          cellMap: cellMap,
          entity: entity,
          branchName: normBranch,
          tipe: normTipe
        };
      } catch (apiErr) {
        if (PengkinianDataRepository.isAuthOrCredentialError(apiErr)) {
          this._disableAdvSheets = true;
        } else {
          throw apiErr;
        }
      }
    }

    const ss = SpreadsheetApp.openById(fileId);
    const sheet = ss.getSheets()[0];
    const lastRow = sheet.getLastRow();
    const lastCol = Math.max(sheet.getLastColumn(), 24);
    let targetRowNo = (hint >= 2 && hint <= lastRow) ? hint : 0;
    if (targetRowNo && needle && needle.indexOf('ROW-') !== 0) {
      const checkId = String(sheet.getRange(targetRowNo, cols.cId + 1).getValue() || '').trim();
      if (checkId !== needle) targetRowNo = 0;
    }
    if (!targetRowNo && needle && needle.indexOf('ROW-') !== 0 && lastRow >= 2) {
      const m = sheet.getRange(2, cols.cId + 1, lastRow - 1, 1).createTextFinder(needle).matchEntireCell(true).findNext();
      if (m) targetRowNo = m.getRow();
    }
    if (!targetRowNo) return { ok: false, message: 'Baris nasabah tidak ditemukan.' };

    const rowArr = sheet.getRange(targetRowNo, 1, 1, lastCol).getValues()[0];
    const cellMap = {};
    for (let c = 0; c < rowArr.length; c++) cellMap[c] = rowArr[c];
    const entity = PengkinianDataRepository.buildEntityFromCellGetter(
      function (c) { return cellMap[c] || ''; },
      cols, normBranch, normTipe, targetRowNo, Date.now()
    );
    return {
      ok: true,
      useSheetsApi: false,
      fileId: fileId,
      sheet: sheet,
      cols: cols,
      rowNo: targetRowNo,
      cellMap: cellMap,
      entity: entity,
      branchName: normBranch,
      tipe: normTipe
    };
  }

  writeStepColumnsToRow(ctx, updates) {
    const cols = ctx.cols;
    const rowNo = ctx.rowNo;
    const cellMap = ctx.cellMap;

    cellMap[cols.cP1] = updates.p1;
    cellMap[cols.cP2] = updates.p2;
    cellMap[cols.cP3] = updates.p3;
    cellMap[cols.cStatus] = updates.status;
    cellMap[cols.cTs] = updates.timestamp;
    cellMap[cols.cKet1] = updates.ket1;
    cellMap[cols.cKet2] = updates.ket2;
    cellMap[cols.cKet3] = updates.ket3;

    const minCol = Math.min(cols.cP1, cols.cP2, cols.cP3, cols.cStatus, cols.cTs, cols.cKet1, cols.cKet2, cols.cKet3);
    const maxCol = Math.max(cols.cP1, cols.cP2, cols.cP3, cols.cStatus, cols.cTs, cols.cKet1, cols.cKet2, cols.cKet3);

    let wroteViaApi = false;
    if (ctx.useSheetsApi && this.canUseSheetsApi()) {
      try {
        if (maxCol - minCol === 7) {
          const ordered8 = [];
          for (let c = minCol; c <= maxCol; c++) ordered8.push(cellMap[c]);
          const rangeA1 = ctx.quotedTitle + '!' +
            PengkinianDataRepository.colIdxToLetter(minCol) + rowNo + ':' +
            PengkinianDataRepository.colIdxToLetter(maxCol) + rowNo;
          Sheets.Spreadsheets.Values.update(
            { values: [ordered8] },
            ctx.fileId,
            rangeA1,
            { valueInputOption: 'USER_ENTERED' }
          );
        } else {
          const pairs = [
            { c: cols.cP1, v: updates.p1 },
            { c: cols.cP2, v: updates.p2 },
            { c: cols.cP3, v: updates.p3 },
            { c: cols.cStatus, v: updates.status },
            { c: cols.cTs, v: updates.timestamp },
            { c: cols.cKet1, v: updates.ket1 },
            { c: cols.cKet2, v: updates.ket2 },
            { c: cols.cKet3, v: updates.ket3 }
          ];
          const dataPayload = pairs.map(function (item) {
            const colL = PengkinianDataRepository.colIdxToLetter(item.c);
            return {
              range: ctx.quotedTitle + '!' + colL + rowNo + ':' + colL + rowNo,
              values: [[item.v]]
            };
          });
          Sheets.Spreadsheets.Values.batchUpdate(
            { valueInputOption: 'USER_ENTERED', data: dataPayload },
            ctx.fileId
          );
        }
        wroteViaApi = true;
      } catch (apiErr) {
        if (PengkinianDataRepository.isAuthOrCredentialError(apiErr)) {
          this._disableAdvSheets = true;
        } else {
          throw apiErr;
        }
      }
    }

    if (!wroteViaApi) {
      const sheet = ctx.sheet || SpreadsheetApp.openById(ctx.fileId).getSheets()[0];
      if (maxCol - minCol === 7) {
        const ordered8 = [];
        for (let c = minCol; c <= maxCol; c++) ordered8.push(cellMap[c]);
        sheet.getRange(rowNo, minCol + 1, 1, 8).setValues([ordered8]);
      } else {
        sheet.getRange(rowNo, cols.cP1 + 1).setValue(updates.p1);
        sheet.getRange(rowNo, cols.cP2 + 1).setValue(updates.p2);
        sheet.getRange(rowNo, cols.cP3 + 1).setValue(updates.p3);
        sheet.getRange(rowNo, cols.cStatus + 1).setValue(updates.status);
        sheet.getRange(rowNo, cols.cTs + 1).setValue(updates.timestamp);
        sheet.getRange(rowNo, cols.cKet1 + 1).setValue(updates.ket1);
        sheet.getRange(rowNo, cols.cKet2 + 1).setValue(updates.ket2);
        sheet.getRange(rowNo, cols.cKet3 + 1).setValue(updates.ket3);
      }
    }

    return PengkinianDataRepository.buildEntityFromCellGetter(
      function (c) { return cellMap[c] || ''; },
      cols, ctx.branchName, ctx.tipe, rowNo, Date.now()
    );
  }

  /**
   * 6. FAST SUMMARY DELTA SYNC (Sheets API v4 + Auto Fallback)
   */
  applySummaryDelta(cabang, region, tipe, risiko, oldStatus, oldMonthIdx, newStatus, newMonthIdx) {
    if (oldStatus === newStatus && oldMonthIdx === newMonthIdx) return;
    const summaryId = PENGKINIAN_CONFIG.SUMMARY_SPREADSHEET_ID;
    if (!summaryId) return;

    // Bergantian per cabang sudah dijaga PortalLock di Code.gs; tiap cabang memakai baris Summary sendiri.
    try {
      const syncedAt = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
      let updatedViaApi = false;

      if (this.canUseSheetsApi()) {
        try {
          const qCube = PengkinianDataRepository.quoteSheetTitle(PENGKINIAN_CONFIG.SUMMARY_CUBE_TAB);
          const qSum = PengkinianDataRepository.quoteSheetTitle(PENGKINIAN_CONFIG.SUMMARY_BRANCH_TAB);

          const batchRes = Sheets.Spreadsheets.Values.batchGet(summaryId, {
            ranges: [qCube + '!A2:S', qSum + '!A2:N'],
            valueRenderOption: 'UNFORMATTED_VALUE'
          });
          const vrs = (batchRes && batchRes.valueRanges) || [];
          const cubeRows = (vrs[0] && vrs[0].values) || [];
          const sumRows = (vrs[1] && vrs[1].values) || [];
          const updateData = [];
          let newCubeRow = null;

          let oldIdx = -1, newIdx = -1;
          for (let i = 0; i < cubeRows.length; i++) {
            const r = cubeRows[i];
            if (
              PengkinianDataRepository.normalizeBranchName(r[0]) === cabang &&
              String(r[2] || '').trim() === tipe &&
              PengkinianDataRepository.normalizeRisk(r[3]) === risiko
            ) {
              const st = String(r[4] || '').trim();
              if (st === oldStatus) oldIdx = i;
              if (st === newStatus) newIdx = i;
            }
          }

          const pad19 = function (arr) {
            const copy = arr.slice(0, 19);
            while (copy.length < 19) copy.push(0);
            return copy;
          };

          if (oldIdx >= 0) {
            const rowOld = pad19(cubeRows[oldIdx]);
            rowOld[5] = Math.max(0, Number(rowOld[5] || 0) - 1);
            if (oldStatus === 'Berhasil' && oldMonthIdx >= 0 && oldMonthIdx < 12) {
              rowOld[6 + oldMonthIdx] = Math.max(0, Number(rowOld[6 + oldMonthIdx] || 0) - 1);
            }
            rowOld[18] = syncedAt;
            updateData.push({ range: qCube + '!A' + (oldIdx + 2) + ':S' + (oldIdx + 2), values: [rowOld] });
          }

          if (newIdx >= 0) {
            const rowNew = pad19(cubeRows[newIdx]);
            rowNew[5] = Number(rowNew[5] || 0) + 1;
            if (newStatus === 'Berhasil' && newMonthIdx >= 0 && newMonthIdx < 12) {
              rowNew[6 + newMonthIdx] = Number(rowNew[6 + newMonthIdx] || 0) + 1;
            }
            rowNew[18] = syncedAt;
            updateData.push({ range: qCube + '!A' + (newIdx + 2) + ':S' + (newIdx + 2), values: [rowNew] });
          } else {
            const appendRow = [
              cabang, region, tipe, risiko, newStatus, 1,
              0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
              syncedAt
            ];
            if (newStatus === 'Berhasil' && newMonthIdx >= 0 && newMonthIdx < 12) {
              appendRow[6 + newMonthIdx] = 1;
            }
            newCubeRow = appendRow;
          }

          for (let i = 0; i < sumRows.length; i++) {
            if (PengkinianDataRepository.normalizeBranchName(sumRows[i][1]) === cabang) {
              const sRow = sumRows[i].slice(0, 14);
              while (sRow.length < 14) sRow.push(0);
              const adj = function (st, delta) {
                if (st === 'Berhasil') sRow[6] = Math.max(0, Number(sRow[6] || 0) + delta);
                else if (st === 'Dalam Proses') sRow[7] = Math.max(0, Number(sRow[7] || 0) + delta);
                else sRow[8] = Math.max(0, Number(sRow[8] || 0) + delta);
              };
              adj(oldStatus, -1);
              adj(newStatus, 1);
              const tot = Number(sRow[5] || 0);
              sRow[9] = tot > 0 ? Number(((Number(sRow[6] || 0) / tot) * 100).toFixed(2)) : 0;
              sRow[13] = syncedAt;
              updateData.push({ range: qSum + '!A' + (i + 2) + ':N' + (i + 2), values: [sRow] });
              break;
            }
          }

          if (updateData.length > 0) {
            Sheets.Spreadsheets.Values.batchUpdate(
              { valueInputOption: 'USER_ENTERED', data: updateData },
              summaryId
            );
          }
          updatedViaApi = true;
          // Baris baru ditambahkan terakhir, supaya kegagalan di atas tidak membuat angka terhitung dua kali.
          if (newCubeRow) {
            SpreadsheetApp.openById(summaryId).getSheetByName(PENGKINIAN_CONFIG.SUMMARY_CUBE_TAB).appendRow(newCubeRow);
          }
        } catch (apiErr) {
          if (PengkinianDataRepository.isAuthOrCredentialError(apiErr)) {
            this._disableAdvSheets = true;
          }
        }
      }

      if (!updatedViaApi) {
        const ss = SpreadsheetApp.openById(summaryId);
        const shCube = ss.getSheetByName(PENGKINIAN_CONFIG.SUMMARY_CUBE_TAB);
        if (shCube && shCube.getLastRow() >= 2) {
          const rows = shCube.getRange(2, 1, shCube.getLastRow() - 1, 19).getValues();
          let oldIdx = -1, newIdx = -1;
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            if (
              PengkinianDataRepository.normalizeBranchName(r[0]) === cabang &&
              String(r[2] || '').trim() === tipe &&
              PengkinianDataRepository.normalizeRisk(r[3]) === risiko
            ) {
              const st = String(r[4] || '').trim();
              if (st === oldStatus) oldIdx = i;
              if (st === newStatus) newIdx = i;
            }
          }
          if (oldIdx >= 0) {
            rows[oldIdx][5] = Math.max(0, Number(rows[oldIdx][5] || 0) - 1);
            if (oldStatus === 'Berhasil' && oldMonthIdx >= 0 && oldMonthIdx < 12) {
              rows[oldIdx][6 + oldMonthIdx] = Math.max(0, Number(rows[oldIdx][6 + oldMonthIdx] || 0) - 1);
            }
            rows[oldIdx][18] = syncedAt;
            shCube.getRange(oldIdx + 2, 1, 1, 19).setValues([rows[oldIdx]]);
          }
          if (newIdx >= 0) {
            rows[newIdx][5] = Number(rows[newIdx][5] || 0) + 1;
            if (newStatus === 'Berhasil' && newMonthIdx >= 0 && newMonthIdx < 12) {
              rows[newIdx][6 + newMonthIdx] = Number(rows[newIdx][6 + newMonthIdx] || 0) + 1;
            }
            rows[newIdx][18] = syncedAt;
            shCube.getRange(newIdx + 2, 1, 1, 19).setValues([rows[newIdx]]);
          } else {
            const newRow = [cabang, region, tipe, risiko, newStatus, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, syncedAt];
            if (newStatus === 'Berhasil' && newMonthIdx >= 0 && newMonthIdx < 12) newRow[6 + newMonthIdx] = 1;
            shCube.appendRow(newRow);
          }
        }

        const shSum = ss.getSheetByName(PENGKINIAN_CONFIG.SUMMARY_BRANCH_TAB);
        if (shSum && shSum.getLastRow() >= 2) {
          const sRows = shSum.getRange(2, 1, shSum.getLastRow() - 1, 14).getValues();
          for (let i = 0; i < sRows.length; i++) {
            if (PengkinianDataRepository.normalizeBranchName(sRows[i][1]) === cabang) {
              const adj = function (st, delta) {
                if (st === 'Berhasil') sRows[i][6] = Math.max(0, Number(sRows[i][6] || 0) + delta);
                else if (st === 'Dalam Proses') sRows[i][7] = Math.max(0, Number(sRows[i][7] || 0) + delta);
                else sRows[i][8] = Math.max(0, Number(sRows[i][8] || 0) + delta);
              };
              adj(oldStatus, -1);
              adj(newStatus, 1);
              const tot = Number(sRows[i][5] || 0);
              sRows[i][9] = tot > 0 ? Number(((Number(sRows[i][6] || 0) / tot) * 100).toFixed(2)) : 0;
              sRows[i][13] = syncedAt;
              shSum.getRange(i + 2, 1, 1, 14).setValues([sRows[i]]);
              break;
            }
          }
        }
      }
    } catch (err) {
      Logger.log('Warning applySummaryDelta: ' + err.message);
    }
  }
}

/**
 * Jalankan fungsi ini 1x dari dropdown Editor Apps Script untuk memverifikasi & menyegarkan token OAuth Sheets API v4.
 */
function authorizePengkinianSheetsApi() {
  const token = ScriptApp.getOAuthToken();
  const meta = Sheets.Spreadsheets.get(PENGKINIAN_CONFIG.SUMMARY_SPREADSHEET_ID, {
    fields: 'spreadsheetId,properties.title'
  });
  Logger.log('SUKSES: Token OAuth Google Sheets API v4 sudah aktif (panjang token=' + (token ? token.length : 0) + ').');
  Logger.log('Terhubung ke: ' + (meta && meta.properties ? meta.properties.title : meta.spreadsheetId));
  return { ok: true };
}