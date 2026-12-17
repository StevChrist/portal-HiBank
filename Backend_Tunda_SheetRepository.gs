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
  get ROOT_FOLDER_IASC_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_ROOT_FOLDER_IASC_ID; },
  get BERITA_ACARA_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BERITA_ACARA_FOLDER_ID; },
  get AUTO_BA_DEFAULT_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BERITA_ACARA_FOLDER_ID; },
  get CABANG_BA_FOLDER_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_CABANG_BA_FOLDER_ID; },
  get DOC_TEMPLATE_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_DOC_TEMPLATE_ID; },
  get BA_CABANG_TEMPLATE_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_BA_CABANG_TEMPLATE_ID; },
  get REGISTER_BMKPT_SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_REGISTER_BMKPT_SHEET_ID; },
  get LOG_CABANG_SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.TUNDA_LOG_CABANG_SHEET_ID; },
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
      const shOnb = ss.getSheetByName(TUNDA_CONFIG.SHEET_ONBOARD) || ss.getSheetByName('Dataset_Tunda');
      const records = (shPen && shPen.getLastRow() >= 2) ? this.parsePenundaanSheet(shPen) : [];
      const onboardDaily = (shOnb && shOnb.getLastRow() >= 2) ? this.parseOnboardSheet(shOnb) : [];
      return { mode: 'Google Sheets', records: records, onboardDaily: onboardDaily };
    }

    const propRaw = this.readPropJson('HIPORTAL_TUNDA_RECORDS_V1');
    if (propRaw && Array.isArray(propRaw.records)) {
      return { mode: 'ScriptProperties', records: propRaw.records, onboardDaily: propRaw.onboardDaily || [] };
    }
    return { mode: 'ScriptProperties', records: [], onboardDaily: [] };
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
      return [];
    }
    const cached = this.readPropJson('HIPORTAL_TUNDA_KK_V1');
    return Array.isArray(cached) ? cached : [];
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

    initTab(TUNDA_CONFIG.SHEET_PENUNDAAN, [
      'No', 'Nama', 'CIF', 'Norek', 'Tgl Surat', 'Tanggal Tunda', 'Jam Tunda', 'Cabang',
      'Keterangan', 'Saldo Akhir', 'Tanggal Buka', 'Tanggal Lapor goAML', 'Modus', 'Nomor Register',
      'Col15', 'Col16', 'Col17', 'Col18', 'Col19', 'Col20', 'Kategori Aging',
      'Col22', 'Col23', 'Col24', 'Col25', 'Col26', 'Modus Clean'
    ]);
    initTab(TUNDA_CONFIG.SHEET_ONBOARD, ['Tanggal', 'Total Onboard']);
    initTab(TUNDA_CONFIG.SHEET_KERTAS_KERJA, [
      'No', 'Nama', 'CIF', 'Norek', 'Tgl Surat', 'Tanggal Tunda', 'Jam Tunda', 'Cabang',
      'Keterangan', 'Saldo', 'Tanggal Buka', 'Nomor Register', 'Modus'
    ]);
    initTab(TUNDA_CONFIG.SHEET_REVISI, ['ID', 'Waktu', 'Status', 'Nasabah', 'Kategori', 'Catatan']);
    this.ensureBeritaAcaraSheet(ss);

    return { ok: true, mode: 'Google Sheets', tabsReady: 5, sheetUrl: this.getSpreadsheetUrl() };
  }
}
