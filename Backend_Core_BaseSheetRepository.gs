/**
 * Backend_Core_BaseSheetRepository.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Reusable Persistence Base Class (Repository Pattern)
 * - Dual-mode storage: Google Sheets primary / ScriptProperties fallback (chunk-safe < 9KB)
 * - Unified Hibank-styled header formatting, date normalization, and ScriptCache helper
 * - Reused across Users, Audit_Log, Korespondensi, and all upcoming 6 AML Assignments
 */

/**
 * Per-execution memo for SpreadsheetApp.openById().
 * Opening a spreadsheet costs ~150-600 ms; one RPC (e.g. Tunda syncBundle + audit write)
 * used to open the same file 3-5 times. Apps Script starts every execution with a fresh
 * global scope, so this memo never leaks stale handles across users/requests.
 */
class SpreadsheetHandleCache {
  static open(spreadsheetId) {
    const id = String(spreadsheetId || '').trim();
    if (!id) return null;
    if (!SpreadsheetHandleCache.handles) SpreadsheetHandleCache.handles = {};
    if (Object.prototype.hasOwnProperty.call(SpreadsheetHandleCache.handles, id)) {
      return SpreadsheetHandleCache.handles[id];
    }
    const ss = SpreadsheetApp.openById(id);
    SpreadsheetHandleCache.handles[id] = ss;
    return ss;
  }

  static active() {
    if (!SpreadsheetHandleCache.activeHandle) {
      SpreadsheetHandleCache.activeHandle = SpreadsheetApp.getActiveSpreadsheet();
    }
    return SpreadsheetHandleCache.activeHandle;
  }
}

class BaseSheetRepository {
  /**
   * @param {Object} options
   * @param {string} [options.spreadsheetId='']  Target Google Spreadsheet ID (per-module isolation)
   * @param {string} [options.storageMode='SHEETS']  'SHEETS' | 'SCRIPT_PROPERTIES'
   * @param {string} options.sheetName
   * @param {string[]} options.headers
   * @param {string} options.propKey
   * @param {boolean} [options.chunked=false]
   * @param {boolean} [options.autoResize=false]
   * @param {Function} options.rowToEntity  (rowArray, rowIndex, headerMap) => entity | null
   * @param {Function} options.entityToRow  (entity) => rowArray
   * @param {Function} [options.seedFactory] () => entity[]
   * @param {Function} [options.onAfterSave] () => void
   */
  constructor(options) {
    this.spreadsheetId = String(options.spreadsheetId || '').trim();
    this.storageMode = options.storageMode === 'SCRIPT_PROPERTIES' ? 'SCRIPT_PROPERTIES' : 'SHEETS';
    this.sheetName = options.sheetName || '';
    this.headers = options.headers || [];
    this.propKey = options.propKey;
    this.chunked = Boolean(options.chunked);
    this.autoResize = Boolean(options.autoResize);
    this.rowToEntity = options.rowToEntity;
    this.entityToRow = options.entityToRow;
    this.seedFactory = options.seedFactory || null;
    this.onAfterSave = options.onAfterSave || null;
  }

  getSpreadsheet() {
    if (this.storageMode === 'SCRIPT_PROPERTIES') return null;
    try {
      if (this.spreadsheetId) {
        return SpreadsheetHandleCache.open(this.spreadsheetId);
      }
      return SpreadsheetHandleCache.active();
    } catch (err) {
      Logger.log('Spreadsheet unavailable (' + this.sheetName + '), using ScriptProperties fallback: ' + err.message);
      return null;
    }
  }

  static styleHeaderRow(sheet, colCount) {
    const headerRange = sheet.getRange(1, 1, 1, colCount);
    headerRange
      .setBackground(HIBANK_PALETTE.teal)
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
    sheet.setRowHeight(1, 32);
  }

  static formatDateCell(val) {
    if (!val) return '';
    if (val instanceof Date) {
      return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
    }
    const str = String(val).trim();
    const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
    if (isoMatch) {
      return isoMatch[1] + '-' + ('0' + isoMatch[2]).slice(-2) + '-' + ('0' + isoMatch[3]).slice(-2);
    }
    const idMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
    if (idMatch) {
      return idMatch[3] + '-' + ('0' + idMatch[2]).slice(-2) + '-' + ('0' + idMatch[1]).slice(-2);
    }
    return str;
  }

  static saveChunkedProperty(prefix, obj) {
    const props = PropertiesService.getScriptProperties();
    const str = JSON.stringify(obj);
    const chunkSize = 7000;
    const totalChunks = Math.ceil(str.length / chunkSize) || 1;
    const prevCount = parseInt(props.getProperty(prefix + '_COUNT') || '0', 10);

    for (let i = 0; i < totalChunks; i++) {
      props.setProperty(prefix + '_' + i, str.slice(i * chunkSize, (i + 1) * chunkSize));
    }
    props.setProperty(prefix + '_COUNT', String(totalChunks));

    for (let j = totalChunks; j < prevCount; j++) {
      try { props.deleteProperty(prefix + '_' + j); } catch (e) { /* ignore */ }
    }
  }

  static loadChunkedProperty(prefix) {
    const props = PropertiesService.getScriptProperties();
    const count = parseInt(props.getProperty(prefix + '_COUNT') || '0', 10);
    if (!count || count <= 0) return null;
    let joined = '';
    for (let i = 0; i < count; i++) {
      const part = props.getProperty(prefix + '_' + i);
      if (part == null) return null;
      joined += part;
    }
    try { return JSON.parse(joined); } catch (e) { return null; }
  }

  static getCacheJson(key) {
    try {
      const raw = CacheService.getScriptCache().get(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  static putCacheJson(key, data, ttlSeconds) {
    try {
      const serialized = JSON.stringify(data);
      if (serialized.length < 95000) {
        CacheService.getScriptCache().put(key, serialized, ttlSeconds || 120);
      }
    } catch (e) { /* ignore cache limit */ }
  }

  static removeCacheKeys(keys) {
    try {
      const cache = CacheService.getScriptCache();
      (keys || []).forEach(function (k) { cache.remove(k); });
    } catch (e) { /* ignore */ }
  }

  static getOrCreateSheet(ss, sheetName) {
    let sheet = ss.getSheetByName(sheetName);
    if (sheet) return { sheet: sheet, isNew: false };
    const allSheets = typeof ss.getSheets === 'function' ? ss.getSheets() : [];
    if (allSheets.length === 1 && allSheets[0].getLastRow() === 0 && typeof allSheets[0].setName === 'function') {
      allSheets[0].setName(sheetName);
      return { sheet: allSheets[0], isNew: true };
    }
    return { sheet: ss.insertSheet(sheetName), isNew: true };
  }

  loadAllWithMode() {
    const ss = this.getSpreadsheet();
    if (ss) {
      let sheet = ss.getSheetByName(this.sheetName);
      if (!sheet) {
        sheet = BaseSheetRepository.getOrCreateSheet(ss, this.sheetName).sheet;
        if (this.seedFactory) {
          const seeded = this.seedFactory();
          this.saveAll(seeded);
          return { mode: 'GOOGLE_SHEETS', items: seeded };
        }
        sheet.getRange(1, 1, 1, this.headers.length).setValues([this.headers]);
        BaseSheetRepository.styleHeaderRow(sheet, this.headers.length);
        return { mode: 'GOOGLE_SHEETS', items: [] };
      }

      const values = sheet.getDataRange().getValues();
      if (values.length <= 1) {
        if (this.seedFactory) {
          // Jangan pernah mengisi ulang otomatis: data asli bisa tertimpa akun bawaan.
          throw new Error('Sheet "' + this.sheetName + '" terbaca kosong. Silakan coba lagi. Jika tetap terjadi, pulihkan lewat Google Sheets: File > Version history.');
        }
        return { mode: 'GOOGLE_SHEETS', items: [] };
      }

      const headerMap = {};
      for (let c = 0; c < values[0].length; c++) {
        headerMap[String(values[0][c] || '').trim().toLowerCase()] = c;
      }

      const items = [];
      for (let i = 1; i < values.length; i++) {
        const entity = this.rowToEntity(values[i], i, headerMap);
        if (entity) items.push(entity);
      }
      return { mode: 'GOOGLE_SHEETS', items: items };
    }

    // ScriptProperties storage (or fallback)
    let parsed = this.chunked ? BaseSheetRepository.loadChunkedProperty(this.propKey) : null;
    if (!Array.isArray(parsed)) {
      const raw = PropertiesService.getScriptProperties().getProperty(this.propKey);
      if (raw) {
        try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      }
    }

    if (!Array.isArray(parsed) || !parsed.length) {
      parsed = this.seedFactory ? this.seedFactory() : [];
      if (parsed.length) this.saveAll(parsed);
    }

    return { mode: 'SCRIPT_PROPERTIES', items: parsed };
  }

  loadAll() {
    return this.loadAllWithMode().items;
  }

  saveAll(items) {
    const list = Array.isArray(items) ? items : [];
    const ss = this.getSpreadsheet();
    let mode = 'SCRIPT_PROPERTIES';

    if (ss) {
      let sheet = ss.getSheetByName(this.sheetName);
      const isNewSheet = !sheet;
      if (isNewSheet) sheet = ss.insertSheet(this.sheetName);
      // Tulis judul dan isi sekaligus, lalu bersihkan sisa baris lama. Sheet tidak pernah kosong di tengah proses.
      const oldLastRow = sheet.getLastRow();
      const rows = [this.headers].concat(list.map(this.entityToRow));
      sheet.getRange(1, 1, rows.length, this.headers.length).setValues(rows);
      if (oldLastRow > rows.length) {
        sheet.getRange(rows.length + 1, 1, oldLastRow - rows.length, this.headers.length).clearContent();
      }
      if (isNewSheet) {
        BaseSheetRepository.styleHeaderRow(sheet, this.headers.length);
      }
      SpreadsheetApp.flush(); // tersimpan dulu, baru cache lama dihapus di onAfterSave
      if (this.autoResize) {
        sheet.autoResizeColumns(1, this.headers.length);
      }
      mode = 'GOOGLE_SHEETS';
    } else if (this.chunked) {
      BaseSheetRepository.saveChunkedProperty(this.propKey, list);
    } else {
      PropertiesService.getScriptProperties().setProperty(this.propKey, JSON.stringify(list));
    }

    if (this.onAfterSave) this.onAfterSave();
    return mode;
  }

  /** Appends a single new record strictly at the bottom of the sheet without rewriting existing rows. */
  appendEntity(entity) {
    const ss = this.getSpreadsheet();
    if (ss) {
      let sheet = ss.getSheetByName(this.sheetName);
      if (!sheet) {
        sheet = ss.insertSheet(this.sheetName);
        sheet.getRange(1, 1, 1, this.headers.length).setValues([this.headers]);
        BaseSheetRepository.styleHeaderRow(sheet, this.headers.length);
      } else if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, this.headers.length).setValues([this.headers]);
        BaseSheetRepository.styleHeaderRow(sheet, this.headers.length);
      }
      sheet.appendRow(this.entityToRow(entity));
      if (this.onAfterSave) this.onAfterSave();
      return 'GOOGLE_SHEETS';
    }

    const list = this.loadAll();
    list.push(entity);
    return this.saveAll(list);
  }

  /** Updates a single matching row in-place by key column index (0-based), preserving all other rows. */
  updateByKey(keyColIndex, keyValue, entity) {
    const needle = String(keyValue || '').trim().toLowerCase();
    const ss = this.getSpreadsheet();
    if (ss) {
      const sheet = ss.getSheetByName(this.sheetName);
      if (sheet && sheet.getLastRow() >= 2) {
        const numDataRows = sheet.getLastRow() - 1;
        const keyCells = sheet.getRange(2, keyColIndex + 1, numDataRows, 1).getValues();
        for (let i = 0; i < keyCells.length; i++) {
          if (String(keyCells[i][0] || '').trim().toLowerCase() === needle) {
            sheet.getRange(i + 2, 1, 1, this.headers.length).setValues([this.entityToRow(entity)]);
            if (this.onAfterSave) this.onAfterSave();
            return 'GOOGLE_SHEETS';
          }
        }
      }
      return this.appendEntity(entity);
    }

    const list = this.loadAll();
    const self = this;
    const idx = list.findIndex(function (item) {
      return String(self.entityToRow(item)[keyColIndex] || '').trim().toLowerCase() === needle;
    });
    if (idx !== -1) list[idx] = entity;
    else list.push(entity);
    return this.saveAll(list);
  }

  /** Deletes a single matching row by key column index (0-based) without rewriting the entire sheet. */
  deleteByKey(keyColIndex, keyValue) {
    const needle = String(keyValue || '').trim().toLowerCase();
    const ss = this.getSpreadsheet();
    if (ss) {
      const sheet = ss.getSheetByName(this.sheetName);
      if (sheet && sheet.getLastRow() >= 2) {
        const numDataRows = sheet.getLastRow() - 1;
        const keyCells = sheet.getRange(2, keyColIndex + 1, numDataRows, 1).getValues();
        for (let i = 0; i < keyCells.length; i++) {
          if (String(keyCells[i][0] || '').trim().toLowerCase() === needle) {
            sheet.deleteRow(i + 2);
            if (this.onAfterSave) this.onAfterSave();
            return 'GOOGLE_SHEETS';
          }
        }
      }
      return 'GOOGLE_SHEETS';
    }

    const list = this.loadAll();
    const self = this;
    const filtered = list.filter(function (item) {
      return String(self.entityToRow(item)[keyColIndex] || '').trim().toLowerCase() !== needle;
    });
    return this.saveAll(filtered);
  }
}
