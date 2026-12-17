/**
 * Backend_Korespondensi_MemoRegister.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * OOP Role: Memo / Surat Balasan Number Register (Sheet "Memo")
 * - Generates the next outgoing memo number  DD.NN/AML/<ROMAWI>/YYYY
 *     DD  = tanggal (2 digit) hari surat dibuat
 *     NN  = nomor urut pada tanggal tersebut, mulai 01 (SEQUENCE_SCOPE 'DAY')
 *     AML = kode divisi, ROMAWI = bulan, YYYY = tahun
 * - Appends the register row (No, Bulan, Nomor Surat, CIF, File Original, Owner, Jenis Surat, ...)
 * - Columns are located by HEADER NAME (not position), so re-ordering columns in the sheet is safe.
 * - LockService guarantees two Makers saving at the same moment never get the same number.
 * - Local preview (no SpreadsheetApp) falls back to an in-memory register.
 */

const MEMO_REGISTER_CONFIG = Object.freeze({
  get SPREADSHEET_ID() { return PRODUCTION_RESOURCE_IDS.KORESPONDENSI_MEMO_SHEET_ID; },
  SHEET_NAME: '',              // kosong = tab yang memiliki header "Nomor Surat" (default tab pertama / gid=0)
  DIVISION_CODE: 'AML',
  DEFAULT_JENIS_SURAT: 'BMKPT', // Bank Mayora Kepatuhan
  SEQUENCE_SCOPE: 'DAY',       // 'DAY' = urut kembali ke 01 tiap tanggal baru, 'MONTH' = urut per bulan
  LOCK_WAIT_MS: 20000,
  HEADERS: Object.freeze({
    no: 'no',
    bulan: 'bulan',
    nomor: 'nomor surat',
    cif: 'cif',
    fileOriginal: 'file original',
    owner: 'owner',
    jenis: 'jenis surat',
    nominal: 'nominal str',
    tindakPidana: 'tindak pidana',
    filePdf: 'file pdf'
  })
});

class MemoRegisterService {
  static romanMonth(monthIndex0) {
    return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][monthIndex0];
  }

  static monthNameId(monthIndex0) {
    return ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][monthIndex0];
  }

  /** Date parts in Asia/Jakarta (the script time zone), independent of server locale. */
  static todayParts() {
    const iso = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const p = iso.split('-');
    return { year: Number(p[0]), month0: Number(p[1]) - 1, day: Number(p[2]) };
  }

  static pad2(n) { return ('0' + n).slice(-2); }

  static formatNumber(parts, seq) {
    return MemoRegisterService.pad2(parts.day) + '.' + MemoRegisterService.pad2(seq) + '/' + MEMO_REGISTER_CONFIG.DIVISION_CODE + '/' +
      MemoRegisterService.romanMonth(parts.month0) + '/' + parts.year;
  }

  /** Highest NN already used in scope (same day or same month) among existing numbers. */
  static nextSequence(existingNumbers, parts) {
    const div = MEMO_REGISTER_CONFIG.DIVISION_CODE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('^\\s*(\\d{1,2})\\.(\\d{1,3})\\s*/\\s*' + div + '\\s*/\\s*([IVX]+)\\s*/\\s*(\\d{4})\\s*$', 'i');
    const roman = MemoRegisterService.romanMonth(parts.month0);
    let max = 0;
    existingNumbers.forEach(function (raw) {
      const m = re.exec(String(raw || ''));
      if (!m) return;
      if (Number(m[4]) !== parts.year || m[3].toUpperCase() !== roman) return;
      if (MEMO_REGISTER_CONFIG.SEQUENCE_SCOPE === 'DAY' && Number(m[1]) !== parts.day) return;
      max = Math.max(max, Number(m[2]));
    });
    return max + 1;
  }

  static normalizeHeader(h) {
    return String(h || '').toLowerCase().replace(/\*.*$/, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  static defaultHeaders() {
    return ['No', 'Bulan', 'Nomor Surat', 'CIF', 'File Original', 'Owner', 'Jenis Surat', 'Nominal STR', 'Tindak Pidana', 'File PDF'];
  }

  /**
   * Ensures a brand-new blank Memo Register sheet receives the official header row (0 dummy rows).
   * Safe to run on an already-populated sheet: does nothing if "Nomor Surat" header already exists.
   */
  static ensureEmptySheetStructure() {
    let ss = null;
    try { ss = SpreadsheetHandleCache.open(MEMO_REGISTER_CONFIG.SPREADSHEET_ID); } catch (e) { return { ok: false, mode: 'unavailable' }; }
    if (!ss) return { ok: true, mode: 'memory' };
    const sheet = MEMO_REGISTER_CONFIG.SHEET_NAME
      ? BaseSheetRepository.getOrCreateSheet(ss, MEMO_REGISTER_CONFIG.SHEET_NAME).sheet
      : ss.getSheets()[0];
    if (sheet && sheet.getLastRow() === 0) {
      const hdr = MemoRegisterService.defaultHeaders();
      sheet.getRange(1, 1, 1, hdr.length).setValues([hdr]);
      BaseSheetRepository.styleHeaderRow(sheet, hdr.length);
    }
    return { ok: true, mode: 'sheet', url: ss.getUrl() };
  }

  /**
   * Opens the Memo sheet and maps columns by header name.
   * @returns {{mode:'sheet', sheet, headerRow:number, cols:Object, lastDataRow:number, numbers:string[], maxNo:number}
   *          | {mode:'memory'} }  throws a readable Error when the spreadsheet exists but cannot be used.
   */
  static openRegister() {
    let ss = null;
    try {
      ss = SpreadsheetHandleCache.open(MEMO_REGISTER_CONFIG.SPREADSHEET_ID);
    } catch (e) {
      throw new Error('Sheet Memo tidak dapat dibuka (' + (e && e.message ? e.message : 'akses ditolak') + '). Pastikan akun deploy Apps Script memiliki akses edit ke spreadsheet Memo.');
    }
    if (!ss) return { mode: 'memory' }; // local preview harness

    const H = MEMO_REGISTER_CONFIG.HEADERS;
    const candidates = MEMO_REGISTER_CONFIG.SHEET_NAME ? [ss.getSheetByName(MEMO_REGISTER_CONFIG.SHEET_NAME)] : ss.getSheets();
    // Auto-initialize headers if the target sheet is brand-new and completely empty (0 rows)
    if (candidates.length && candidates[0] && candidates[0].getLastRow() === 0) {
      const hdr = MemoRegisterService.defaultHeaders();
      candidates[0].getRange(1, 1, 1, hdr.length).setValues([hdr]);
      BaseSheetRepository.styleHeaderRow(candidates[0], hdr.length);
    }
    for (let s = 0; s < candidates.length; s++) {
      const sheet = candidates[s];
      if (!sheet) continue;
      const lastCol = Math.max(1, sheet.getLastColumn());
      const scanRows = Math.min(5, Math.max(1, sheet.getLastRow()));
      const head = sheet.getRange(1, 1, scanRows, lastCol).getDisplayValues();
      for (let r = 0; r < head.length; r++) {
        const norm = head[r].map(MemoRegisterService.normalizeHeader);
        const nomorIdx = norm.indexOf(H.nomor);
        if (nomorIdx === -1) continue;
        const cols = {};
        Object.keys(H).forEach(function (key) {
          let idx = norm.indexOf(H[key]);
          if (idx === -1 && H[key].length > 3) idx = norm.findIndex(function (n) { return n.indexOf(H[key]) === 0; });
          if (idx !== -1) cols[key] = idx + 1;
        });
        cols.nomor = nomorIdx + 1;
        const headerRow = r + 1;
        const lastRow = sheet.getLastRow();
        const numbers = [];
        let lastDataRow = headerRow, maxNo = 0;
        if (lastRow > headerRow) {
          const body = sheet.getRange(headerRow + 1, 1, lastRow - headerRow, lastCol).getDisplayValues();
          body.forEach(function (row, i) {
            const nomor = String(row[cols.nomor - 1] || '').trim();
            if (!nomor) return;
            numbers.push(nomor);
            lastDataRow = headerRow + 1 + i;
            if (cols.no) { const n = parseInt(row[cols.no - 1], 10); if (!isNaN(n)) maxNo = Math.max(maxNo, n); }
          });
        }
        return { mode: 'sheet', sheet: sheet, headerRow: headerRow, cols: cols, lastDataRow: lastDataRow, numbers: numbers, maxNo: maxNo };
      }
    }
    throw new Error('Header "Nomor Surat" tidak ditemukan di spreadsheet Memo. Periksa baris judul kolom (No | Bulan | Nomor Surat | CIF | ...).');
  }

  static memoryRows() {
    if (!MemoRegisterService._memory) MemoRegisterService._memory = [];
    return MemoRegisterService._memory;
  }

  /** Preview of the next number (no lock, nothing written). */
  static peekNext() {
    const parts = MemoRegisterService.todayParts();
    try {
      const reg = MemoRegisterService.openRegister();
      const numbers = reg.mode === 'sheet' ? reg.numbers : MemoRegisterService.memoryRows().map(function (r) { return r.nomor; });
      return { ok: true, nomor: MemoRegisterService.formatNumber(parts, MemoRegisterService.nextSequence(numbers, parts)), source: reg.mode };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  }

  /**
   * Reserves the next number under a script lock and appends the register row.
   * Nomor yang tampil di form (meta.expected) dicek ulang di dalam lock: bila sudah dipakai orang lain
   * (atau tanggal sudah berganti), otomatis diganti ke nomor kosong berikutnya dan dilaporkan via `changed`.
   * @param {{cif:string, fileOriginal:string, owner:string, jenis?:string, expected?:string}} meta
   * @returns {{ok:boolean, nomor?:string, requested?:string, changed?:boolean, row?:number, source?:string, message?:string}}
   */
  static reserve(meta) {
    const m = meta || {};
    const lock = (typeof LockService !== 'undefined') ? LockService.getScriptLock() : null;
    if (lock) {
      try { lock.waitLock(MEMO_REGISTER_CONFIG.LOCK_WAIT_MS); }
      catch (e) { return { ok: false, message: 'Sheet Memo sedang dipakai pengguna lain. Silakan coba simpan lagi beberapa detik lagi.' }; }
    }
    try {
      const parts = MemoRegisterService.todayParts();
      const reg = MemoRegisterService.openRegister();
      const values = {
        bulan: MemoRegisterService.monthNameId(parts.month0),
        cif: String(m.cif || '').trim(),
        fileOriginal: String(m.fileOriginal || '').trim(),
        owner: String(m.owner || '').trim(),
        jenis: String(m.jenis || MEMO_REGISTER_CONFIG.DEFAULT_JENIS_SURAT).trim()
      };

      if (reg.mode === 'memory') {
        const rows = MemoRegisterService.memoryRows();
        const nomor = MemoRegisterService.formatNumber(parts, MemoRegisterService.nextSequence(rows.map(function (r) { return r.nomor; }), parts));
        rows.push(Object.assign({ no: rows.length + 1, nomor: nomor }, values));
        return MemoRegisterService.withChange({ ok: true, nomor: nomor, row: rows.length, source: 'memory' }, m.expected);
      }

      const nomor = MemoRegisterService.formatNumber(parts, MemoRegisterService.nextSequence(reg.numbers, parts));
      const row = reg.lastDataRow + 1;
      const c = reg.cols, sh = reg.sheet;
      const put = function (col, val, asText) {
        if (!col || val === '' || val === null || val === undefined) return;
        const cell = sh.getRange(row, col);
        if (asText) cell.setNumberFormat('@');
        cell.setValue(val);
      };
      put(c.no, reg.maxNo + 1, false);
      put(c.bulan, values.bulan, false);
      put(c.nomor, nomor, true);
      put(c.cif, values.cif, true);
      put(c.fileOriginal, values.fileOriginal, false);
      put(c.owner, values.owner, false);
      put(c.jenis, values.jenis, false);
      SpreadsheetApp.flush();
      return MemoRegisterService.withChange({ ok: true, nomor: nomor, row: row, source: 'sheet' }, m.expected);
    } catch (e) {
      return { ok: false, message: e.message };
    } finally {
      if (lock) { try { lock.releaseLock(); } catch (e2) { /* ignore */ } }
    }
  }

  static withChange(res, expected) {
    const req = String(expected || '').trim();
    res.requested = req;
    res.changed = Boolean(req) && req !== res.nomor;
    return res;
  }

  /** Writes the generated surat-balasan PDF link into "File PDF" of a reserved row (best effort). */
  static attachPdf(row, url) {
    if (!row || !url) return;
    try {
      const reg = MemoRegisterService.openRegister();
      if (reg.mode === 'memory') {
        const r = MemoRegisterService.memoryRows()[row - 1];
        if (r) r.filePdf = url;
        return;
      }
      if (reg.cols.filePdf) reg.sheet.getRange(row, reg.cols.filePdf).setValue(url);
    } catch (e) { /* non-fatal: number & logbook are already saved */ }
  }
}
