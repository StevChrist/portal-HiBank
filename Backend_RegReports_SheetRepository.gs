/**
 * Backend_RegReports_SheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.2.0 OOP Architecture)
 *
 * OOP Role: Persistence & Parser Repository for 3 Dashboard-Only Regulatory Assignments
 * - Risk Rating Customer (Sheet: "Risk_Rating" — Category summary, Channel × Category matrix, Special Indicators)
 * - LTKT / CTR           (Sheet: "CTR" — Kas Masuk LTKTM & Kas Keluar LTKTK goAML submissions)
 * - LTKL / IFTI          (Sheet: "IFTI" — Outgoing Bank TKLOB & Incoming Bank TKLIB goAML submissions)
 *
 * Schema matches hiPRISM.xlsx (Cut-Off Date in B1, headers in Row 3, data in Row 4+).
 * Set REG_REPORTS_CONFIG.SPREADSHEET_ID to connect directly to a live Google Sheet,
 * or run setupRegReportsSpreadsheet() once from the Apps Script Editor to generate & seed it.
 */

const REG_REPORTS_CONFIG = Object.freeze({
  SPREADSHEET_ID: '1z32zO9qNJ2qrl3tMpKozg1zDu32ukhWj_1KQjELOb7I',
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

class RegReportsSeedData {
  /**
   * Exact snapshot anchored on Pen's uploaded hiPRISM.xlsx ("Risk_Rating" tab, Cut-Off 30 Nov 2026)
   */
  static buildRiskRating() {
    const channels = [
      { channel: 'Branch',     category: 'Individu',     low: 11475,  medium: 69693,  high: 653  },
      { channel: 'Branch',     category: 'Non-Individu', low: 1358,   medium: 228,    high: 43   },
      { channel: 'Digital',    category: 'Individu',     low: 13128,  medium: 58885,  high: 3327 },
      { channel: 'Channeling', category: 'Individu',     low: 9629,   medium: 201172, high: 150  },
      { channel: 'SPL',        category: 'Individu',     low: 222973, medium: 465285, high: 43   }
    ];
    const specialIndicators = [
      { key: 'PEP',                label: 'PEP (Politically Exposed Person)', count: 388, raw: '388' },
      { key: 'HIGH_RISK_COUNTRY',  label: 'High Risk Country',                count: 0,   raw: '0'   },
      { key: 'SANCTION',           label: 'Sanction List Match',              count: 0,   raw: '0'   },
      { key: 'HIGH_RISK_BUSINESS', label: 'High Risk Business',               count: 0,   raw: '-'   }
    ];
    return {
      cutOffDate: '30 Nov 2026',
      cutOffIso: '2026-11-30',
      channels: channels,
      specialIndicators: specialIndicators
    };
  }

  /**
   * 48 realistic LTKT (CTR) rows led by exact sample rows from hiPRISM.xlsx ("CTR" tab, Cut-Off 1 Nov 2026)
   */
  static buildCtrRecords() {
    const exactSamples = [
      {
        keyLaporan: '234718693-0-0',
        jenisLaporan: 'LTKTM - LTKT - Kas Masuk',
        jenisTkt: 'Incoming',
        namaFile: 'LTKTM-38278-1694-2026.XML',
        cif: '10701067',
        name: 'ERXXXXXX XXXXYA',
        amount: 800000000,
        updatedBy: 'Alecander.Hartanto',
        organisasi: 'PT Bank Hibank Indonesia',
        transaksi: 3,
        entityRef: 'LTKTM/38278/1694/2026',
        trnsDitolak: 0,
        status: 'P - Processed',
        terkirimPada: '2026-10-29'
      },
      {
        keyLaporan: '234712421-0-0',
        jenisLaporan: 'LTKTK - LTKT - Kas Keluar',
        jenisTkt: 'Outgoing',
        namaFile: 'LTKTK-38278-0843-2026.XML',
        cif: '2',
        name: 'TOXXXXXX EXX XXXXXTA',
        amount: 724200000,
        updatedBy: 'Alecander.Hartanto',
        organisasi: 'PT Bank Hibank Indonesia',
        transaksi: 2,
        entityRef: 'LTKTK/38278/0843/2026',
        trnsDitolak: 0,
        status: 'P - Processed',
        terkirimPada: '2026-10-29'
      }
    ];

    const maskedNames = [
      'BUXXXX SXXXXXSO', 'PT SIXXXX MXXXU JXXA', 'HAXXXXX WXXXXYA', 'CV NUXXXXXX LOXXXXIK',
      'SIXX RAXXXXXXTI', 'PT MEXXXX PRXXXXXXTI', 'ANXX PRXXXXXMA', 'DEXX LEXXXXRI',
      'PT KAXXXX TRXXXXXNG', 'GUXXXXX SAXXXXSO', 'IRXXXX KUXXXXXXXAN', 'PT DEXXXX KRXXXXSI',
      'KAXXXXX SXXRI', 'LUXXXX HAXXIM', 'PT MIXXXX DIXXXXAL', 'NUXXXXXX WIXXXXWO',
      'PUXXXX ANXXXXXXNI', 'HEXXXX MUXXXXNA', 'PT BIXXXXX TIXXXUR', 'RIXX KUXXXXMA',
      'AGXX SEXXXXXXAN', 'PT SEXXXXX ABXXDI', 'YOXXXXX PRXXXXXTO', 'PT GRXXXX MAXXXXRI'
    ];
    const pics = [
      'Alecander.Hartanto', 'Alecander.Hartanto', 'Rendi', 'Rendi',
      'Ayu.Kusumawardhani', 'Vinsensius', 'Glenn.Bonaventura', 'Adi.Tarigan'
    ];
    // Monthly volumes Jan..Oct 2026 (46 generated + 2 exact in Oct = 48 total)
    const monthPlan = [
      { m: 1, count: 4 }, { m: 2, count: 3 }, { m: 3, count: 5 }, { m: 4, count: 4 },
      { m: 5, count: 5 }, { m: 6, count: 6 }, { m: 7, count: 5 }, { m: 8, count: 4 },
      { m: 9, count: 6 }, { m: 10, count: 4 }
    ];
    const amounts = [
      515000000, 620500000, 745000000, 890000000, 1125000000, 1480000000,
      560000000, 675250000, 950000000, 1340000000, 2150000000, 585000000,
      780000000, 1620000000, 2850000000, 640000000, 1050000000, 1920000000
    ];

    const list = exactSamples.slice();
    let seq = 1;
    monthPlan.forEach(function (mp) {
      for (let k = 0; k < mp.count; k++) {
        const isIncoming = (seq + k) % 5 !== 0 && (seq % 3 !== 0); // ~58% Incoming, ~42% Outgoing
        const code = isIncoming ? 'LTKTM' : 'LTKTK';
        const jenisLaporan = isIncoming ? 'LTKTM - LTKT - Kas Masuk' : 'LTKTK - LTKT - Kas Keluar';
        const jenisTkt = isIncoming ? 'Incoming' : 'Outgoing';
        const refNum = String(1010 + seq * 17).padStart(4, '0');
        const keyNum = String(234610000 + seq * 2137);
        const day = Math.min(28, 3 + k * 4 + (seq % 3));
        const isoDate = '2026-' + String(mp.m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        const trns = 1 + (seq % 4);
        let status = 'P - Processed';
        let ditolak = 0;
        if (seq === 44 || seq === 46) { status = 'S - Submitted'; }
        else if (seq === 31) { status = 'R - Rejected'; ditolak = 1; }
        else if (seq === 19) { ditolak = 1; }

        list.push({
          keyLaporan: keyNum + '-0-0',
          jenisLaporan: jenisLaporan,
          jenisTkt: jenisTkt,
          namaFile: code + '-38278-' + refNum + '-2026.XML',
          cif: String(10510000 + seq * 4321),
          name: maskedNames[seq % maskedNames.length],
          amount: amounts[seq % amounts.length],
          updatedBy: pics[seq % pics.length],
          organisasi: 'PT Bank Hibank Indonesia',
          transaksi: trns,
          entityRef: code + '/38278/' + refNum + '/2026',
          trnsDitolak: ditolak,
          status: status,
          terkirimPada: isoDate
        });
        seq++;
      }
    });

    return {
      cutOffDate: '1 Nov 2026',
      cutOffIso: '2026-11-01',
      records: list
    };
  }

  /**
   * 48 realistic LTKL (IFTI) rows led by exact sample rows from hiPRISM.xlsx ("IFTI" tab, Cut-Off 1 Nov 2026)
   */
  static buildIftiRecords() {
    const exactSamples = [
      {
        keyLaporan: '234721627-0-0',
        jenisLaporan: 'TKLOB - LTKL - Outgoing Bank',
        jenisTkl: 'Outgoing',
        namaFile: 'TKLOB-38278-2710-2026.XML',
        cif: '30178940',
        nama: 'TAMBAYONG KARNADI KARIM',
        maskedName: 'TAXXXXXXX XXXXXDI XXXIM',
        amount: 181820000,
        updatedBy: 'Alecander.Hartanto',
        organisasi: 'PT Bank Hibank Indonesia',
        transaksi: 1,
        entityRef: 'TKLOB/38278/2710/2026',
        trnsDitolak: 0,
        status: 'P - Processed',
        terkirimPada: '2026-10-29'
      },
      {
        keyLaporan: '234720236-0-0',
        jenisLaporan: 'TKLIB - LTKL - Incoming Bank',
        jenisTkl: 'Incoming',
        namaFile: 'TKLIB-38278-0601-2026.XML',
        cif: '30067736',
        nama: 'TOMYPAK MAKMUR',
        maskedName: 'TOXXXXX XXXXUR',
        amount: 2379074775,
        updatedBy: 'Alecander.Hartanto',
        organisasi: 'PT Bank Hibank Indonesia',
        transaksi: 1,
        entityRef: 'TKLIB/38278/0601/2026',
        trnsDitolak: 0,
        status: 'P - Processed',
        terkirimPada: '2026-10-29'
      }
    ];

    const entities = [
      ['PT SINAR GLOBAL EKSPOR', 'PT SIXXX XXXXAL XXXOR'],
      ['WIJAYA TRADING INTERNATIONAL', 'WIXXXX XXXXXNG XXXXXXXXXAL'],
      ['CV SAMUDRA LOGISTIK ASIA', 'CV SAXXXXX XXXXXXIK XXIA'],
      ['PT HARAPAN TEKSTIL MANDIRI', 'PT HAXXXXX XXXXXIL XXXXRI'],
      ['SANTOSO KUSUMA PRATAMA', 'SAXXXXX XXXXMA XXXXMA'],
      ['PT MEGAH INFRASTRUKTUR JAYA', 'PT MEXXX XXXXXXXXXXXUR XXYA'],
      ['PT CAHAYA PERMATA IND', 'PT CAXXXX XXXXXTA XND'],
      ['HENDRAWAN SUTANTO PUTRA', 'HEXXXXXXX XXXXXTO XXXRA'],
      ['PT PACIFIC MARITIM NUSANTARA', 'PT PAXXXXX XXXXXIM XXXXXXXRA'],
      ['PT BINTANG AGRO KOMODITAS', 'PT BIXXXXX XXRO XXXXXXXAS'],
      ['RATNA DEWI KARTIKASARI', 'RAXXX XXWI XXXXXXXXXRI'],
      ['PT CENTRAL ELEKTRONIK PRIMA', 'PT CEXXXXX XXXXXXXXIK XXXMA'],
      ['DARMAWAN HAKIM SETIADI', 'DAXXXXXX XXXIM XXXXXDI'],
      ['PT KARYA BAJA SEJAHTERA', 'PT KAXXX XXJA XXXXXXXRA'],
      ['PT GARUDA FARMA INTERNASIONAL', 'PT GAXXXX XXXMA XXXXXXXXXXXAL'],
      ['LESTARI ANGGRAINI WIJAYA', 'LEXXXXX XXXXXXXNI XXXXYA']
    ];
    const pics = [
      'Alecander.Hartanto', 'Alecander.Hartanto', 'Ayu.Kusumawardhani', 'Rendi',
      'Vinsensius', 'Glenn.Bonaventura', 'Adi.Tarigan'
    ];
    const monthPlan = [
      { m: 1, count: 3 }, { m: 2, count: 4 }, { m: 3, count: 5 }, { m: 4, count: 5 },
      { m: 5, count: 4 }, { m: 6, count: 6 }, { m: 7, count: 5 }, { m: 8, count: 5 },
      { m: 9, count: 5 }, { m: 10, count: 4 }
    ];
    const amounts = [
      145500000, 328750000, 612400000, 1285000000, 2140500000, 89200000,
      465000000, 915200000, 1790000000, 3125000000, 234800000, 748900000,
      1540000000, 4210000000, 198450000, 534000000
    ];

    const list = exactSamples.slice();
    let seq = 1;
    monthPlan.forEach(function (mp) {
      for (let k = 0; k < mp.count; k++) {
        const isOutgoing = (seq % 2 === 1) || (seq % 5 === 0); // ~60% Outgoing, ~40% Incoming
        const code = isOutgoing ? 'TKLOB' : 'TKLIB';
        const jenisLaporan = isOutgoing ? 'TKLOB - LTKL - Outgoing Bank' : 'TKLIB - LTKL - Incoming Bank';
        const jenisTkl = isOutgoing ? 'Outgoing' : 'Incoming';
        const refNum = String(500 + seq * 47).padStart(4, '0');
        const keyNum = String(234620000 + seq * 2179);
        const day = Math.min(28, 2 + k * 4 + (seq % 4));
        const isoDate = '2026-' + String(mp.m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        const ent = entities[seq % entities.length];
        let status = 'P - Processed';
        let ditolak = 0;
        if (seq === 45 || seq === 43) { status = 'S - Submitted'; }
        else if (seq === 28) { status = 'R - Rejected'; ditolak = 1; }

        list.push({
          keyLaporan: keyNum + '-0-0',
          jenisLaporan: jenisLaporan,
          jenisTkl: jenisTkl,
          namaFile: code + '-38278-' + refNum + '-2026.XML',
          cif: String(30010000 + seq * 3719),
          nama: ent[0],
          maskedName: ent[1],
          amount: amounts[seq % amounts.length],
          updatedBy: pics[seq % pics.length],
          organisasi: 'PT Bank Hibank Indonesia',
          transaksi: 1 + (seq % 3),
          entityRef: code + '/38278/' + refNum + '/2026',
          trnsDitolak: ditolak,
          status: status,
          terkirimPada: isoDate
        });
        seq++;
      }
    });

    return {
      cutOffDate: '1 Nov 2026',
      cutOffIso: '2026-11-01',
      records: list
    };
  }
}

class RegReportsRepository {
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

    if (!channels.length) return null;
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
    const ctr = ctrData || RegReportsSeedData.buildCtrRecords();
    const sCtr = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_CTR).sheet;
    sCtr.clearContents();
    const ctrHead = ['Key Laporan', 'Jenis Laporan', 'Jenis TKT', 'Nama File', 'CIF', 'Name', 'Amount', 'Pembaruan terakhir oleh', 'Nama Organisasi', 'Transaksi', 'Entity Ref', 'Trns. Ditolak', 'Status', 'Terkirim pada'];
    const ctrRows = [
      ['Cut-Off Date', ctr.cutOffDate].concat(new Array(ctrHead.length - 2).fill('')),
      new Array(ctrHead.length).fill(''),
      ctrHead
    ].concat(ctr.records.map(function (r) {
      return [r.keyLaporan, r.jenisLaporan, r.jenisTkt, r.namaFile, r.cif, r.name, r.amount, r.updatedBy, r.organisasi, r.transaksi, r.entityRef, r.trnsDitolak, r.status, r.terkirimPada];
    }));
    sCtr.getRange(1, 1, ctrRows.length, ctrHead.length).setValues(ctrRows);
    sCtr.getRange(3, 1, 1, ctrHead.length).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sCtr.setFrozenRows(3);
    return ctr;
  }

  static writeIftiTab(ss, iftiData) {
    const ifti = iftiData || RegReportsSeedData.buildIftiRecords();
    const sIfti = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_IFTI).sheet;
    sIfti.clearContents();
    const iftiHead = ['Key Laporan', 'Jenis Laporan', 'Jenis TKL', 'Nama File', 'CIF', 'NAMA', '', 'AMOUNT', 'Pembaruan terakhir oleh', 'Nama Organisasi', 'Transaksi', 'Entity Ref', 'Trns. Ditolak', 'Status', 'Terkirim pada'];
    const iftiRows = [
      ['Cut-Off Date', ifti.cutOffDate].concat(new Array(iftiHead.length - 2).fill('')),
      new Array(iftiHead.length).fill(''),
      iftiHead
    ].concat(ifti.records.map(function (r) {
      return [r.keyLaporan, r.jenisLaporan, r.jenisTkl, r.namaFile, r.cif, r.nama, r.maskedName, r.amount, r.updatedBy, r.organisasi, r.transaksi, r.entityRef, r.trnsDitolak, r.status, r.terkirimPada];
    }));
    sIfti.getRange(1, 1, iftiRows.length, iftiHead.length).setValues(iftiRows);
    sIfti.getRange(3, 1, 1, iftiHead.length).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sIfti.setFrozenRows(3);
    return ifti;
  }

  static writeRiskRatingTab(ss, riskData) {
    const rr = riskData || RegReportsSeedData.buildRiskRating();
    const sRisk = BaseSheetRepository.getOrCreateSheet(ss, REG_REPORTS_CONFIG.SHEET_RISK_RATING).sheet;
    sRisk.clearContents();
    const sumByCat = function (cat) {
      let lo = 0, md = 0, hi = 0;
      rr.channels.forEach(function (c) {
        const grp = c.channel === 'SPL' ? 'SPL' : (c.category === 'Non-Individu' ? 'Non Individu' : 'Individu');
        if (grp === cat) { lo += c.low; md += c.medium; hi += c.high; }
      });
      return [cat, lo, md, hi];
    };
    const riskRows = [
      ['Cut-Off Date', rr.cutOffDate, '', '', ''],
      ['', '', '', '', ''],
      ['Category', 'Low', 'Medium', 'High', ''],
      sumByCat('Individu').concat(['']),
      sumByCat('Non Individu').concat(['']),
      sumByCat('SPL').concat(['']),
      ['', '', '', '', ''],
      ['Channel', 'Category', 'Low', 'Medium', 'High']
    ].concat(rr.channels.map(function (c) {
      return [c.channel, c.category, c.low, c.medium, c.high];
    })).concat([
      ['', '', '', '', ''],
      ['PEP', 388, '', '', ''],
      ['High Risk Country', 0, '', '', ''],
      ['Sanction', 0, '', '', ''],
      ['High Risk Business', '-', '', '', '']
    ]);
    sRisk.getRange(1, 1, riskRows.length, 5).setValues(riskRows);
    sRisk.getRange(3, 1, 1, 4).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    sRisk.getRange(8, 1, 1, 5).setBackground(HIBANK_PALETTE.teal).setFontColor('#FFFFFF').setFontWeight('bold');
    return rr;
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
        Logger.log('RegReports sheet unavailable, using hiPRISM seed fallback: ' + err.message);
      }
    }

    let riskRating = null, ctr = null, ifti = null;
    let liveCount = 0;
    if (ss) {
      // 1. Parse existing tabs first (never overwrite tabs that already contain user data)
      try {
        const sCtr = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_CTR, 'LTKT']);
        if (sCtr) { ctr = RegReportsRepository.parseCtrSheet(sCtr); if (ctr && ctr.records.length) liveCount++; }
      } catch (e) { Logger.log('Parse CTR err: ' + e.message); }
      try {
        const sIfti = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_IFTI, 'LTKL']);
        if (sIfti) { ifti = RegReportsRepository.parseIftiSheet(sIfti); if (ifti && ifti.records.length) liveCount++; }
      } catch (e) { Logger.log('Parse IFTI err: ' + e.message); }
      try {
        const sRisk = RegReportsRepository.findSheet(ss, [REG_REPORTS_CONFIG.SHEET_RISK_RATING, 'Risk Rating', 'RiskRating']);
        if (sRisk) { riskRating = RegReportsRepository.parseRiskRatingSheet(sRisk); if (riskRating) liveCount++; }
      } catch (e) { Logger.log('Parse Risk_Rating err: ' + e.message); }

      // 2. Auto-seed any missing or empty tab directly into the connected Google Sheet
      const needCtr = !(ctr && ctr.records && ctr.records.length);
      const needIfti = !(ifti && ifti.records && ifti.records.length);
      const needRisk = !riskRating;
      if (needCtr || needIfti || needRisk) {
        try {
          if (needCtr) { ctr = RegReportsRepository.writeCtrTab(ss); liveCount++; }
          if (needIfti) { ifti = RegReportsRepository.writeIftiTab(ss); liveCount++; }
          if (needRisk) { riskRating = RegReportsRepository.writeRiskRatingTab(ss); liveCount++; }
        } catch (seedErr) {
          Logger.log('RegReports auto-seed warning: ' + seedErr.message);
        }
      }
    }

    const bundle = {
      storageMode: liveCount > 0 ? 'GOOGLE_SHEETS' : 'HIPRISM_SEED',
      spreadsheetId: sheetId,
      spreadsheetUrl: sheetId ? ('https://docs.google.com/spreadsheets/d/' + sheetId + '/edit') : '',
      riskRating: riskRating || RegReportsSeedData.buildRiskRating(),
      ctr: (ctr && ctr.records && ctr.records.length) ? ctr : RegReportsSeedData.buildCtrRecords(),
      ifti: (ifti && ifti.records && ifti.records.length) ? ifti : RegReportsSeedData.buildIftiRecords()
    };

    BaseSheetRepository.putCacheJson(REG_REPORTS_CONFIG.CACHE_KEY, bundle, REG_REPORTS_CONFIG.CACHE_TTL_SEC);
    return bundle;
  }

  /**
   * Explicit helper (run from Apps Script editor):
   * Forces creation & seeding of all 3 hiPRISM tabs (CTR, IFTI, Risk_Rating) in the target Spreadsheet.
   */
  static setupSpreadsheet(targetSpreadsheetId) {
    const id = String(targetSpreadsheetId || REG_REPORTS_CONFIG.SPREADSHEET_ID || '').trim();
    const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('HiPortal hiPRISM — CTR, IFTI & Risk Rating');

    const ctr = RegReportsRepository.writeCtrTab(ss);
    const ifti = RegReportsRepository.writeIftiTab(ss);
    const rr = RegReportsRepository.writeRiskRatingTab(ss);

    BaseSheetRepository.removeCacheKeys([REG_REPORTS_CONFIG.CACHE_KEY]);
    const out = {
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      ctrCount: ctr.records.length,
      iftiCount: ifti.records.length,
      riskSegments: rr.channels.length
    };
    Logger.log('=== HIPORTAL hiPRISM SPREADSHEET READY ===\nID: ' + out.spreadsheetId + '\nURL: ' + out.spreadsheetUrl);
    return out;
  }
}
