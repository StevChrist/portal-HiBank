/**
 * Backend_RegReports_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.4.0 Production Migration Build)
 *
 * OOP Role: Clean Persistence & Parser Repository for 3 Dashboard-Only Regulatory Assignments
 * - Risk Rating Customer (Sheet: "Risk_Rating" — Category summary, Channel × Category matrix, Special Indicators)
 * - LTKT / CTR           (Sheet: "CTR" — Kas Masuk LTKTM & Kas Keluar LTKTK goAML submissions)
 * - LTKL / IFTI          (Sheet: "IFTI" — Outgoing Bank TKLOB & Incoming Bank TKLIB goAML submissions)
 *
 * ZERO dummy data: initializes formatted template headers ONLY on blank Google Sheets
 * (never overwrites populated tabs). Strictly ES6 / GAS V8 parser-safe.
 */

const REG_REPORTS_CONFIG = Object.freeze({
  get SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.HIPRISM_REG_REPORTS_SHEET_ID; },
  SHEET_CTR: 'CTR',
  SHEET_IFTI: 'IFTI',
  SHEET_RISK_RATING: 'Risk_Rating',
  CACHE_KEY: 'HIPORTAL_REG_REPORTS_V1',
  CACHE_TTL_SEC: 120
});

class RegReportsFormatter {
  static parseNumber(val) {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const raw = String(val == null ? '' : val).trim();
    if (!raw || raw === '-' || raw === '—') return 0;
    const cleaned = raw.replace(/[^0-9.,-]/g, '');
    if (!cleaned) return 0;
    // Indonesian thousand dots e.g. "800.000.000" or "724.200.000"
    if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/\./g, '')) || 0;
    }
    // US thousand commas e.g. "800,000,000"
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/,/g, '')) || 0;
    }
    // Mixed dot thousands + comma decimal e.g. "1.250.000,50"
    if (cleaned.indexOf('.') !== -1 && cleaned.indexOf(',') !== -1) {
      if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
        return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
      }
      return Number(cleaned.replace(/,/g, '')) || 0;
    }
    if (cleaned.indexOf(',') !== -1 && cleaned.indexOf('.') === -1) {
      return Number(cleaned.replace(',', '.')) || 0;
    }
    return Number(cleaned) || 0;
  }

  static parseDateToIso(val) {
    if (!val) return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
    }
    // Excel serial date fallback (if numeric > 20000)
    if (typeof val === 'number' && val > 20000 && val < 90000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + Math.round(val) * 86400000);
      return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2);
    }
    const str = String(val).trim();
    if (!str) return '';
    // yyyy-MM-dd
    const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
    if (iso) return iso[1] + '-' + ('0' + iso[2]).slice(-2) + '-' + ('0' + iso[3]).slice(-2);
    // dd/Month/yyyy or dd Month yyyy (e.g. "29/October/2026", "1 Nov 2026", "30 Nov 2026")
    const named = /^(\d{1,2})[\s/-]+([A-Za-z]+)[\s/-]+(\d{4})$/.exec(str);
    if (named) {
      const m = RegReportsFormatter.MONTH_MAP[named[2].toLowerCase()];
      if (m) return named[3] + '-' + ('0' + m).slice(-2) + '-' + ('0' + named[1]).slice(-2);
    }
    // dd/MM/yyyy or dd-MM-yyyy
    const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
    if (dmy) return dmy[3] + '-' + ('0' + dmy[2]).slice(-2) + '-' + ('0' + dmy[1]).slice(-2);
    return str;
  }

  static formatDisplayDate(val) {
    const iso = RegReportsFormatter.parseDateToIso(val);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return String(val || '—');
    const idx = parseInt(m[2], 10) - 1;
    return parseInt(m[3], 10) + ' ' + (RegReportsFormatter.ID_MONTHS[idx] || m[2]) + ' ' + m[1];
  }

  static normalizeCif(val) {
    if (typeof val === 'number') return String(Math.round(val));
    return String(val == null ? '' : val).trim();
  }

  static maskName(name) {
    const str = String(name || '').trim();
    if (!str) return '—';
    if (str.indexOf('XXX') !== -1) return str;
    return str.split(/\s+/).map(function (word, idx, arr) {
      if (word.length <= 2) return word;
      if (idx === 0) return word.slice(0, 2) + 'X'.repeat(Math.max(2, word.length - 2));
      if (idx === arr.length - 1) return 'X'.repeat(Math.max(2, word.length - 2)) + word.slice(-2);
      return 'X'.repeat(Math.max(2, word.length - 2)) + word.slice(-2);
    }).join(' ');
  }
}

RegReportsFormatter.MONTH_MAP = Object.freeze({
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

RegReportsFormatter.ID_MONTHS = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']);

class RegReportsRepository {
  static buildEmptyRiskRating() {
    return {
      cutOffDate: '—',
      cutOffIso: '',
      channels: [],
      specialIndicators: [
        { key: 'PEP',                label: 'PEP (Politically Exposed Person)', count: 0, raw: '-' },
        { key: 'HIGH_RISK_COUNTRY',  label: 'High Risk Country',                count: 0, raw: '-' },
        { key: 'SANCTION',           label: 'Sanction List Match',              count: 0, raw: '-' },
        { key: 'HIGH_RISK_BUSINESS', label: 'High Risk Business',               count: 0, raw: '-' }
      ]
    };
  }

  static buildEmptyCtr() {
    return { cutOffDate: '—', cutOffIso: '', records: [] };
  }

  static buildEmptyIfti() {
    return { cutOffDate: '—', cutOffIso: '', records: [] };
  }
  static findHeaderRowIndex(values, requiredKeyword) {
    const limit = Math.min(values.length, 8);
    const needle = String(requiredKeyword || '').toLowerCase();
    for (let r = 0; r < limit; r++) {
      for (let c = 0; c < values[r].length; c++) {
        if (String(values[r][c] || '').trim().toLowerCase().indexOf(needle) !== -1) {
          return r;
        }
      }
    }
    return -1;
  }

  static extractCutOff(values) {
    const limit = Math.min(values.length, 4);
    for (let r = 0; r < limit; r++) {
      for (let c = 0; c < Math.min(values[r].length, 5); c++) {
        const lbl = String(values[r][c] || '').trim().toLowerCase();
        if (lbl.indexOf('cut-off') !== -1 || lbl.indexOf('cut off') !== -1) {
          const nextVal = values[r][c + 1];
          if (nextVal) {
            return {
              cutOffDate: RegReportsFormatter.formatDisplayDate(nextVal),
              cutOffIso: RegReportsFormatter.parseDateToIso(nextVal)
            };
          }
        }
      }
    }
    return { cutOffDate: '—', cutOffIso: '' };
  }

  static parseCtrSheet(sheet) {
    const values = sheet.getDataRange().getValues();
    if (!values || values.length < 2) return null;
    const hIdx = RegReportsRepository.findHeaderRowIndex(values, 'key laporan');
    if (hIdx === -1) return null;
    const cut = RegReportsRepository.extractCutOff(values);
    const hMap = {};
    values[hIdx].forEach(function (h, idx) {
      const k = String(h || '').trim().toLowerCase();
      if (k) hMap[k] = idx;
    });
    const col = function (names, fallback) {
      for (let i = 0; i < names.length; i++) {
        if (hMap[names[i]] !== undefined) return hMap[names[i]];
      }
      return fallback;
    };
    const cKey = col(['key laporan'], 0);
    const cJenis = col(['jenis laporan'], 1);
    const cTkt = col(['jenis tkt', 'jenis'], 2);
    const cFile = col(['nama file'], 3);
    const cCif = col(['cif'], 4);
    const cName = col(['name', 'nama'], 5);
    const cAmt = col(['amount', 'nominal'], 6);
    const cPic = col(['pembaruan terakhir oleh', 'pic'], 7);
    const cOrg = col(['nama organisasi'], 8);
    const cTrx = col(['transaksi'], 9);
    const cRef = col(['entity ref'], 10);
    const cRej = col(['trns. ditolak', 'ditolak'], 11);
    const cSts = col(['status'], 12);
    const cSent = col(['terkirim pada'], 13);

    const records = [];
    for (let r = hIdx + 1; r < values.length; r++) {
      const row = values[r];
      const key = String(row[cKey] || '').trim();
      const jenis = String(row[cJenis] || '').trim();
      if (!key && !jenis) continue;
      records.push({
        keyLaporan: key || ('CTR-' + r),
        jenisLaporan: jenis,
        jenisTkt: String(row[cTkt] || '').trim() || (jenis.indexOf('Kas Masuk') !== -1 ? 'Incoming' : 'Outgoing'),
        namaFile: String(row[cFile] || '').trim(),
        cif: RegReportsFormatter.normalizeCif(row[cCif]),
        name: String(row[cName] || '').trim(),
        amount: RegReportsFormatter.parseNumber(row[cAmt]),
        updatedBy: String(row[cPic] || '').trim() || '—',
        organisasi: String(row[cOrg] || 'PT Bank Hibank Indonesia').trim(),
        transaksi: Math.max(1, Math.round(RegReportsFormatter.parseNumber(row[cTrx]) || 1)),
        entityRef: String(row[cRef] || '').trim(),
        trnsDitolak: Math.max(0, Math.round(RegReportsFormatter.parseNumber(row[cRej]))),
        status: String(row[cSts] || 'P - Processed').trim(),
        terkirimPada: RegReportsFormatter.parseDateToIso(row[cSent])
      });
    }
    return { cutOffDate: cut.cutOffDate, cutOffIso: cut.cutOffIso, records: records };
  }

  static parseIftiSheet(sheet) {
    const values = sheet.getDataRange().getValues();
    if (!values || values.length < 2) return null;
    const hIdx = RegReportsRepository.findHeaderRowIndex(values, 'key laporan');
    if (hIdx === -1) return null;
    const cut = RegReportsRepository.extractCutOff(values);
    const hMap = {};
    values[hIdx].forEach(function (h, idx) {
      const k = String(h || '').trim().toLowerCase();
      if (k) hMap[k] = idx;
    });
    const col = function (names, fallback) {
      for (let i = 0; i < names.length; i++) {
        if (hMap[names[i]] !== undefined) return hMap[names[i]];
      }
      return fallback;
    };
    const cKey = col(['key laporan'], 0);
    const cJenis = col(['jenis laporan'], 1);
    const cTkl = col(['jenis tkl', 'jenis'], 2);
    const cFile = col(['nama file'], 3);
    const cCif = col(['cif'], 4);
    const cNama = col(['nama', 'name'], 5);
    // Col G in hiPRISM.xlsx IFTI sheet has a blank header holding Masked Name
    const hasBlankMaskedCol = (cNama + 1 < values[hIdx].length) && !String(values[hIdx][cNama + 1] || '').trim();
    const cMasked = hMap['masked name'] !== undefined ? hMap['masked name'] : (hasBlankMaskedCol ? cNama + 1 : -1);
    const cAmt = col(['amount', 'nominal'], cMasked !== -1 ? 7 : 6);
    const cPic = col(['pembaruan terakhir oleh', 'pic'], cAmt + 1);
    const cOrg = col(['nama organisasi'], cAmt + 2);
    const cTrx = col(['transaksi'], cAmt + 3);
    const cRef = col(['entity ref'], cAmt + 4);
    const cRej = col(['trns. ditolak', 'ditolak'], cAmt + 5);
    const cSts = col(['status'], cAmt + 6);
    const cSent = col(['terkirim pada'], cAmt + 7);

    const records = [];
    for (let r = hIdx + 1; r < values.length; r++) {
      const row = values[r];
      const key = String(row[cKey] || '').trim();
      const jenis = String(row[cJenis] || '').trim();
      if (!key && !jenis) continue;
      const rawName = String(row[cNama] || '').trim();
      const rawMasked = cMasked !== -1 ? String(row[cMasked] || '').trim() : '';
      records.push({
        keyLaporan: key || ('IFTI-' + r),
        jenisLaporan: jenis,
        jenisTkl: String(row[cTkl] || '').trim() || (jenis.indexOf('Outgoing') !== -1 ? 'Outgoing' : 'Incoming'),
        namaFile: String(row[cFile] || '').trim(),
        cif: RegReportsFormatter.normalizeCif(row[cCif]),
        nama: rawName,
        maskedName: rawMasked || RegReportsFormatter.maskName(rawName),
        amount: RegReportsFormatter.parseNumber(row[cAmt]),
        updatedBy: String(row[cPic] || '').trim() || '—',
        organisasi: String(row[cOrg] || 'PT Bank Hibank Indonesia').trim(),
        transaksi: Math.max(1, Math.round(RegReportsFormatter.parseNumber(row[cTrx]) || 1)),
        entityRef: String(row[cRef] || '').trim(),
        trnsDitolak: Math.max(0, Math.round(RegReportsFormatter.parseNumber(row[cRej]))),
        status: String(row[cSts] || 'P - Processed').trim(),
        terkirimPada: RegReportsFormatter.parseDateToIso(row[cSent])
      });
    }
    return { cutOffDate: cut.cutOffDate, cutOffIso: cut.cutOffIso, records: records };
  }

  static parseRiskRatingSheet(sheet) {
    const values = sheet.getDataRange().getValues();
    if (!values || values.length < 4) return null;
    const cut = RegReportsRepository.extractCutOff(values);

    // Find "Channel | Category | Low | Medium | High" header row
    let chanHeaderIdx = -1;
    for (let r = 0; r < values.length; r++) {
      const c0 = String(values[r][0] || '').trim().toLowerCase();
      const c1 = String(values[r][1] || '').trim().toLowerCase();
      if (c0 === 'channel' && c1 === 'category') { chanHeaderIdx = r; break; }
    }

    const channels = [];
    if (chanHeaderIdx !== -1) {
      for (let r = chanHeaderIdx + 1; r < values.length; r++) {
        const ch = String(values[r][0] || '').trim();
        const cat = String(values[r][1] || '').trim();
        if (!ch || !cat) break;
        channels.push({
          channel: ch,
          category: cat,
          low: Math.round(RegReportsFormatter.parseNumber(values[r][2])),
          medium: Math.round(RegReportsFormatter.parseNumber(values[r][3])),
          high: Math.round(RegReportsFormatter.parseNumber(values[r][4]))
        });
      }
    }

    const specialDefs = [
      { match: 'pep',                key: 'PEP',                label: 'PEP (Politically Exposed Person)' },
      { match: 'high risk country',  key: 'HIGH_RISK_COUNTRY',  label: 'High Risk Country' },
      { match: 'sanction',           key: 'SANCTION',           label: 'Sanction List Match' },
      { match: 'high risk business', key: 'HIGH_RISK_BUSINESS', label: 'High Risk Business' }
    ];
    const specialMap = {};
    for (let r = 0; r < values.length; r++) {
      const lbl = String(values[r][0] || '').trim().toLowerCase();
      if (!lbl) continue;
      for (let s = 0; s < specialDefs.length; s++) {
        if (lbl === specialDefs[s].match) {
          const rawVal = values[r][1];
          specialMap[specialDefs[s].key] = {
            key: specialDefs[s].key,
            label: specialDefs[s].label,
            count: Math.round(RegReportsFormatter.parseNumber(rawVal)),
            raw: String(rawVal == null || rawVal === '' ? '-' : rawVal).trim()
          };
        }
      }
    }
    const specialIndicators = specialDefs.map(function (d) {
      return specialMap[d.key] || { key: d.key, label: d.label, count: 0, raw: '-' };
    });

    if (chanHeaderIdx === -1 && !channels.length) return null;
    return {
      cutOffDate: cut.cutOffDate,
      cutOffIso: cut.cutOffIso,
      channels: channels,
      specialIndicators: specialIndicators
    };
  }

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

  static writeCtrTab(ss, ctrData) {
    const ctr = ctrData || RegReportsRepository.buildEmptyCtr();
    const sCtr = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_CTR).sheet;
    sCtr.clearContents();
    const ctrHead = ['Key Laporan', 'Jenis Laporan', 'Jenis TKT', 'Nama File', 'CIF', 'Name', 'Amount', 'Pembaruan terakhir oleh', 'Nama Organisasi', 'Transaksi', 'Entity Ref', 'Trns. Ditolak', 'Status', 'Terkirim pada'];
    const ctrRows = [
      ['Cut-Off Date', ctr.cutOffDate === '—' ? '' : ctr.cutOffDate].concat(new Array(ctrHead.length - 2).fill('')),
      new Array(ctrHead.length).fill(''),
      ctrHead
    ].concat((ctr.records || []).map(function (r) {
      return [r.keyLaporan, r.jenisLaporan, r.jenisTkt, r.namaFile, r.cif, r.name, r.amount, r.updatedBy, r.organisasi, r.transaksi, r.entityRef, r.trnsDitolak, r.status, r.terkirimPada];
    }));
    sCtr.getRange(1, 1, ctrRows.length, ctrHead.length).setValues(ctrRows);
    sCtr.getRange(3, 1, 1, ctrHead.length).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sCtr.setFrozenRows(3);
    return ctr;
  }

  static writeIftiTab(ss, iftiData) {
    const ifti = iftiData || RegReportsRepository.buildEmptyIfti();
    const sIfti = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_IFTI).sheet;
    sIfti.clearContents();
    const iftiHead = ['Key Laporan', 'Jenis Laporan', 'Jenis TKL', 'Nama File', 'CIF', 'NAMA', '', 'AMOUNT', 'Pembaruan terakhir oleh', 'Nama Organisasi', 'Transaksi', 'Entity Ref', 'Trns. Ditolak', 'Status', 'Terkirim pada'];
    const iftiRows = [
      ['Cut-Off Date', ifti.cutOffDate === '—' ? '' : ifti.cutOffDate].concat(new Array(iftiHead.length - 2).fill('')),
      new Array(iftiHead.length).fill(''),
      iftiHead
    ].concat((ifti.records || []).map(function (r) {
      return [r.keyLaporan, r.jenisLaporan, r.jenisTkl, r.namaFile, r.cif, r.nama, r.maskedName, r.amount, r.updatedBy, r.organisasi, r.transaksi, r.entityRef, r.trnsDitolak, r.status, r.terkirimPada];
    }));
    sIfti.getRange(1, 1, iftiRows.length, iftiHead.length).setValues(iftiRows);
    sIfti.getRange(3, 1, 1, iftiHead.length).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sIfti.setFrozenRows(3);
    return ifti;
  }

  static writeRiskRatingTab(ss, riskData) {
    const rr = riskData || RegReportsRepository.buildEmptyRiskRating();
    const sRisk = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_RISK_RATING).sheet;
    sRisk.clearContents();
    const hasCh = Array.isArray(rr.channels) && rr.channels.length > 0;
    const sumByCat = function (cat) {
      if (!hasCh) return [cat, '', '', ''];
      let lo = 0, md = 0, hi = 0;
      rr.channels.forEach(function (c) {
        const grp = c.channel === 'SPL' ? 'SPL' : (c.category === 'Non-Individu' ? 'Non Individu' : 'Individu');
        if (grp === cat) { lo += c.low; md += c.medium; hi += c.high; }
      });
      return [cat, lo, md, hi];
    };
    const channelRows = hasCh
      ? rr.channels.map(function (c) { return [c.channel, c.category, c.low, c.medium, c.high]; })
      : [['', '', '', '', '']];
    const indMap = {};
    (rr.specialIndicators || []).forEach(function (si) { indMap[si.key] = si.raw; });
    const riskRows = [
      ['Cut-Off Date', rr.cutOffDate === '—' ? '' : rr.cutOffDate, '', '', ''],
      ['', '', '', '', ''],
      ['Category', 'Low', 'Medium', 'High', ''],
      sumByCat('Individu').concat(['']),
      sumByCat('Non Individu').concat(['']),
      sumByCat('SPL').concat(['']),
      ['', '', '', '', ''],
      ['Channel', 'Category', 'Low', 'Medium', 'High']
    ].concat(channelRows).concat([
      ['', '', '', '', ''],
      ['PEP', indMap.PEP || '-', '', '', ''],
      ['High Risk Country', indMap.HIGH_RISK_COUNTRY || '-', '', '', ''],
      ['Sanction', indMap.SANCTION || '-', '', '', ''],
      ['High Risk Business', indMap.HIGH_RISK_BUSINESS || '-', '', '', '']
    ]);
    sRisk.getRange(1, 1, riskRows.length, 5).setValues(riskRows);
    sRisk.getRange(3, 1, 1, 4).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sRisk.getRange(8, 1, 1, 5).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    return rr;
  }

  static ensureEmptyTabs(ss) {
    if (!ss) return;
    const sCtr = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_CTR, 'LTKT']);
    if (!sCtr || sCtr.getLastRow() === 0) RegReportsRepository.writeCtrTab(ss, RegReportsRepository.buildEmptyCtr());
    const sIfti = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_IFTI, 'LTKL']);
    if (!sIfti || sIfti.getLastRow() === 0) RegReportsRepository.writeIftiTab(ss, RegReportsRepository.buildEmptyIfti());
    const sRisk = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_RISK_RATING, 'Risk Rating', 'RiskRating']);
    if (!sRisk || sRisk.getLastRow() === 0) RegReportsRepository.writeRiskRatingTab(ss, RegReportsRepository.buildEmptyRiskRating());
  }

  static loadBundle(skipCache) {
    if (!skipCache) {
      const cached = BaseSheetRepository.getCacheJson(REG_REPORTS_CONFIG.CACHE_KEY);
      if (cached && cached.riskRating && cached.ctr && cached.ifti) {
        return cached;
      }
    }

    let ss = null;
    const sheetId = String(REG_REPORTS_CONFIG.SPREADSHEET_ID || '').trim();
    if (sheetId) {
      try { ss = SpreadsheetHandleCache.open(sheetId); } catch (err) {
        Logger.log('RegReports sheet unavailable: ' + err.message);
      }
    }

    let riskRating = null, ctr = null, ifti = null;
    if (ss) {
      try { RegReportsRepository.ensureEmptyTabs(ss); } catch (initErr) {
        Logger.log('RegReports header init warning: ' + initErr.message);
      }
      try {
        const sCtr = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_CTR, 'LTKT']);
        if (sCtr) ctr = RegReportsRepository.parseCtrSheet(sCtr);
      } catch (e) { Logger.log('Parse CTR err: ' + e.message); }
      try {
        const sIfti = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_IFTI, 'LTKL']);
        if (sIfti) ifti = RegReportsRepository.parseIftiSheet(sIfti);
      } catch (e) { Logger.log('Parse IFTI err: ' + e.message); }
      try {
        const sRisk = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_RISK_RATING, 'Risk Rating', 'RiskRating']);
        if (sRisk) riskRating = RegReportsRepository.parseRiskRatingSheet(sRisk);
      } catch (e) { Logger.log('Parse Risk_Rating err: ' + e.message); }
    }

    const bundle = {
      storageMode: ss ? 'GOOGLE_SHEETS' : 'EMPTY_STANDBY',
      spreadsheetId: sheetId,
      spreadsheetUrl: sheetId ? ('https://docs.google.com/spreadsheets/d/' + sheetId + '/edit') : '',
      riskRating: riskRating || RegReportsRepository.buildEmptyRiskRating(),
      ctr: ctr || RegReportsRepository.buildEmptyCtr(),
      ifti: ifti || RegReportsRepository.buildEmptyIfti()
    };

    BaseSheetRepository.putCacheJson(REG_REPORTS_CONFIG.CACHE_KEY, bundle, REG_REPORTS_CONFIG.CACHE_TTL_SEC);
    return bundle;
  }

  /**
   * Explicit helper (run from Apps Script editor):
   * Ensures all 3 hiPRISM template tabs (CTR, IFTI, Risk_Rating) exist with headers ONLY (ZERO dummy rows).
   * Never overwrites tabs that already contain live data.
   */
  static setupSpreadsheet(targetSpreadsheetId) {
    const id = String(targetSpreadsheetId || REG_REPORTS_CONFIG.SPREADSHEET_ID || '').trim();
    const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('HiPortal hiPRISM — CTR, IFTI & Risk Rating');
    RegReportsRepository.ensureEmptyTabs(ss);
    BaseSheetRepository.removeCacheKeys([REG_REPORTS_CONFIG.CACHE_KEY]);
    const bundle = RegReportsRepository.loadBundle(true);
    const out = {
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      ctrCount: bundle.ctr.records.length,
      iftiCount: bundle.ifti.records.length,
      riskSegments: bundle.riskRating.channels.length
    };
    Logger.log('=== HIPORTAL hiPRISM SPREADSHEET READY (HEADERS ONLY) ===\nID: ' + out.spreadsheetId + '\nURL: ' + out.spreadsheetUrl);
    return out;
  }
}
