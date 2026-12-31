/**
 * Backend_Auth_AuthenticationAndUserAdminService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Security, Session, Audit Log & Admin User Management Services
 * - CryptoHelper: salted SHA-256 hashing & timing-safe comparison
 * - AuditLogRepository: audit event writer & reader
 * - UserRepository: user persistence composed over BaseSheetRepository (admin + 8 Hibank users)
 * - AuthenticationService: login, session validation, RBAC guards, self-service password change
 * - UserAdminService: Admin-only user registration, assignment×role matrix editing, password reset, status & delete
 */

const USERS_HEADERS = Object.freeze([
  'User_ID', 'Username', 'Email', 'Full_Name', 'Division',
  'Access_Type', 'Assignments_JSON', 'Password_Salt', 'Password_Hash',
  'Status', 'Created_At', 'Password_Updated_At', 'Branch_Scope'
]);

const AUDIT_HEADERS = Object.freeze(['Timestamp', 'Event', 'Actor', 'Scope', 'Detail', 'Akun_Google', 'Perangkat']);
const USERS_CACHE_KEY = 'HIPORTAL_USERS_SHEET_CACHE_V1';
const USERS_CACHE_TTL_SECONDS = 300; // every admin save clears it immediately; 5 min only bounds manual sheet edits
const LOGIN_MAX_PER_MINUTE = 10;     // percobaan login per akun per menit
const SESSION_MAX_PER_USER = 20;     // sesi aktif per akun; yang paling lama dikeluarkan lebih dulu
const AUDIT_READY_CACHE_KEY = 'HIPORTAL_AUDIT_SHEET_READY_V2';
const AUDIT_ARCHIVE_SHEET_NAME = 'Audit_Log_Archive';
const AUDIT_PAGE_DEFAULT = 300;
const AUDIT_PAGE_MAX = 1000;
const AUDIT_DETAIL_MAX_CHARS = 1000;
const AUDIT_PROPS_MAX_ITEMS = 300;
const AUDIT_KEEP_LIVE_ROWS = 20000;
const AUDIT_ACTIVITY_THROTTLE_SECONDS = 1800; // log "opened module" at most once per 30 min per user+module

class CryptoHelper {
  static hashPassword(password, salt) {
    const raw = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      String(salt) + ':' + String(password),
      Utilities.Charset.UTF_8
    );
    return raw.map(function (byte) {
      const val = byte < 0 ? byte + 256 : byte;
      return ('0' + val.toString(16)).slice(-2);
    }).join('');
  }

  static safeEqual(a, b) {
    const strA = String(a || '');
    const strB = String(b || '');
    if (strA.length !== strB.length) return false;
    let diff = 0;
    for (let i = 0; i < strA.length; i++) diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
    return diff === 0;
  }

  static generateSalt() {
    return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  }

  static generateToken() {
    return Utilities.getUuid() + '-' + Utilities.getUuid().slice(0, 12);
  }

  static buildEmail(username) {
    const slug = String(username || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return (slug || 'user') + '@' + (PORTAL_CONFIG.PRIMARY_EMAIL_DOMAIN || 'hibank.co.id');
  }

  static generateNextUserId(users) {
    let maxNum = 0;
    for (let i = 0; i < users.length; i++) {
      const m = /^USR-(\d+)$/i.exec(String(users[i].userId || ''));
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'USR-' + ('000' + (maxNum + 1)).slice(-3);
  }

  static formatAccessAuditSummary(accessType, assignmentsMap) {
    const type = AssignmentCatalog.normalizeAccessType(accessType);
    if (type === ACCESS_TYPES.ADMIN) return 'ADMIN (All Assignments + Executive)';
    if (type === ACCESS_TYPES.EXECUTIVE) return 'EXECUTIVE (Exclusive · All 7 Dashboards)';
    const keys = Object.keys(assignmentsMap || {});
    if (!keys.length) return 'STAFF (Unassigned)';
    return keys.map(function (k) { return k + ':' + (assignmentsMap[k] || []).join('+'); }).join(', ');
  }
}

class AuditLogRepository {
  /**
   * Identitas perangkat dari browser, contoh "7KQ2MX|Chrome · Windows". Nilai dengan bentuk lain diabaikan.
   * Apps Script tidak menyediakan alamat IP pengunjung, jadi ID acak per browser ini yang dipakai.
   */
  static cleanDevice(raw) {
    const m = /^([A-Z0-9]{6})\|([A-Za-z0-9 ·]{1,40})$/.exec(String(raw || ''));
    return m ? m[1] + ' · ' + m[2].trim() : '';
  }

  /** Perangkat untuk semua catatan pada proses yang sedang berjalan. */
  static setDevice(device) {
    AuditLogRepository.device = device || '';
  }

  static getAdminSpreadsheet() {
    try {
      if (PORTAL_CONFIG.ADMIN_SPREADSHEET_ID) {
        return SpreadsheetHandleCache.open(PORTAL_CONFIG.ADMIN_SPREADSHEET_ID);
      }
      return null;
    } catch (err) {
      Logger.log('Admin Spreadsheet unavailable for AuditLog: ' + err.message);
      return null;
    }
  }

  static ensureAuditSheet(ss) {
    if (!ss) return null;
    const res = BaseSheetRepository.getOrCreateSheet(ss, PORTAL_CONFIG.AUDIT_SHEET_NAME);
    const kolomKurang = !res.isNew && String(res.sheet.getRange(1, AUDIT_HEADERS.length).getValue() || '') !== AUDIT_HEADERS[AUDIT_HEADERS.length - 1];
    if (res.isNew || kolomKurang) {
      res.sheet.getRange(1, 1, 1, AUDIT_HEADERS.length).setValues([AUDIT_HEADERS]);
      BaseSheetRepository.styleHeaderRow(res.sheet, AUDIT_HEADERS.length);
    }
    return res.sheet;
  }

  /**
   * Fast path for writers: the header check (getLastRow + styling) only runs once per
   * 6 hours instead of on every single audit event.
   */
  static getWritableSheet(ss) {
    let sheet = ss.getSheetByName(PORTAL_CONFIG.AUDIT_SHEET_NAME);
    let ready = false;
    try { ready = CacheService.getScriptCache().get(AUDIT_READY_CACHE_KEY) === '1'; } catch (e) { ready = false; }
    if (!sheet || !ready) {
      sheet = AuditLogRepository.ensureAuditSheet(ss);
      try { CacheService.getScriptCache().put(AUDIT_READY_CACHE_KEY, '1', 21600); } catch (e) { /* ignore */ }
    }
    return sheet;
  }

  static deviceId() {
    return String(AuditLogRepository.device || '-').slice(0, 6);
  }

  static clip(value, maxLen) {
    const str = String(value == null ? '' : value);
    return str.length > maxLen ? str.slice(0, maxLen - 1) + '…' : str;
  }

  static write(event, actor, scope, detail) {
    const timestamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    const row = [
      timestamp,
      AuditLogRepository.clip(event, 60),
      AuditLogRepository.clip(actor || '-', 120),
      AuditLogRepository.clip(scope || '-', 80),
      AuditLogRepository.clip(detail || '', AUDIT_DETAIL_MAX_CHARS),
      actor === 'system' ? '' : AuthenticationService.getActiveGoogleEmail(),
      actor === 'system' ? '' : (AuditLogRepository.device || '')
    ];
    try {
      const ss = AuditLogRepository.getAdminSpreadsheet();
      if (ss) {
        // appendRow is atomic in Sheets, so simultaneous users never overwrite each other's rows.
        // Username yang diketik saat login ikut tercatat, jadi teks berawalan = atau + tidak boleh menjadi rumus.
        AuditLogRepository.getWritableSheet(ss).appendRow(row.map(function (v) { return /^[=+]/.test(v) ? "'" + v : v; }));
        return;
      }
      const props = PropertiesService.getScriptProperties();
      const existing = JSON.parse(props.getProperty('HIPORTAL_AUDIT_V3') || '[]');
      existing.unshift({ timestamp: row[0], event: row[1], actor: row[2], scope: row[3], detail: row[4], google: row[5], device: row[6] });
      if (existing.length > AUDIT_PROPS_MAX_ITEMS) existing.length = AUDIT_PROPS_MAX_ITEMS;
      props.setProperty('HIPORTAL_AUDIT_V3', JSON.stringify(existing));
    } catch (err) {
      Logger.log('Audit log write warning: ' + err.message);
    }
  }

  /**
   * Writes an event at most once per `windowSeconds` for the same key (e.g. user + module).
   * Used for high-frequency activity such as opening a dashboard, so the log shows who
   * accessed what without flooding the sheet or slowing every request.
   */
  static writeThrottled(throttleKey, windowSeconds, event, actor, scope, detail) {
    const key = 'HIPORTAL_AUDIT_THR_' + String(throttleKey || '').replace(/[^A-Za-z0-9_.@:-]/g, '_').slice(0, 180);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(key)) return false;
      cache.put(key, '1', Math.max(60, Number(windowSeconds) || 1800));
    } catch (e) { /* cache unavailable: still write */ }
    AuditLogRepository.write(event, actor, scope, detail);
    return true;
  }

  static rowToLog(r, rowNumber) {
    const ts = r[0] instanceof Date
      ? Utilities.formatDate(r[0], 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
      : String(r[0] || '');
    return { row: rowNumber, timestamp: ts, event: String(r[1] || ''), actor: String(r[2] || ''), scope: String(r[3] || ''), detail: String(r[4] || ''), google: String(r[5] || ''), device: String(r[6] || '') };
  }

  /**
   * Reads ONE page of the newest events, newest first, touching only the rows needed.
   * The old implementation read the entire Audit_Log sheet (getDataRange) on every
   * User Management load, which grows slower every day as more people use HiPortal.
   *
   * @param {number} limit       rows per page (capped at AUDIT_PAGE_MAX)
   * @param {number} beforeRow   0 = newest page; otherwise return rows strictly above this sheet row
   * @return {{logs:Object[], total:number, nextBeforeRow:number, mode:string}}
   */
  static loadPage(limit, beforeRow) {
    const size = Math.max(1, Math.min(AUDIT_PAGE_MAX, Number(limit) || AUDIT_PAGE_DEFAULT));
    const before = Math.max(0, parseInt(beforeRow, 10) || 0);
    try {
      const ss = AuditLogRepository.getAdminSpreadsheet();
      if (ss) {
        const sheet = ss.getSheetByName(PORTAL_CONFIG.AUDIT_SHEET_NAME);
        const lastRow = sheet ? sheet.getLastRow() : 0;
        if (!sheet || lastRow <= 1) return { logs: [], total: 0, nextBeforeRow: 0, mode: 'GOOGLE_SHEETS' };
        const endRow = before ? Math.min(before - 1, lastRow) : lastRow;
        if (endRow < 2) return { logs: [], total: lastRow - 1, nextBeforeRow: 0, mode: 'GOOGLE_SHEETS' };
        const startRow = Math.max(2, endRow - size + 1);
        const values = sheet.getRange(startRow, 1, endRow - startRow + 1, AUDIT_HEADERS.length).getValues();
        const logs = [];
        for (let i = values.length - 1; i >= 0; i--) {
          if (!values[i][0] && !values[i][1]) continue;
          logs.push(AuditLogRepository.rowToLog(values[i], startRow + i));
        }
        return { logs: logs, total: lastRow - 1, nextBeforeRow: startRow > 2 ? startRow : 0, mode: 'GOOGLE_SHEETS' };
      }
      const existing = JSON.parse(PropertiesService.getScriptProperties().getProperty('HIPORTAL_AUDIT_V3') || '[]');
      // ScriptProperties keeps newest first; emulate row numbers so paging works the same way.
      const total = existing.length;
      const offset = before ? Math.max(0, total - before + 2) : 0;
      const slice = existing.slice(offset, offset + size).map(function (l, i) {
        return Object.assign({ row: total - (offset + i) + 1 }, l);
      });
      const nextOffset = offset + slice.length;
      return { logs: slice, total: total, nextBeforeRow: nextOffset < total ? total - nextOffset + 2 : 0, mode: 'SCRIPT_PROPERTIES' };
    } catch (err) {
      Logger.log('Audit log read warning: ' + err.message);
      return { logs: [], total: 0, nextBeforeRow: 0, mode: 'ERROR' };
    }
  }

  /**
   * Maintenance: keeps the live Audit_Log sheet small (fast appends & reads) by moving the
   * oldest rows into "Audit_Log_Archive". Nothing is deleted from the archive.
   * Safe to run while people are using HiPortal: new events are appended at the bottom,
   * while this only moves rows from the top.
   */
  static archiveOldRows(keepRows) {
    const keep = Math.max(1000, Number(keepRows) || AUDIT_KEEP_LIVE_ROWS);
    const ss = AuditLogRepository.getAdminSpreadsheet();
    if (!ss) return { ok: false, message: 'Admin spreadsheet tidak tersedia.' };
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return { ok: false, message: 'Arsip audit sedang berjalan di proses lain.' };
    try {
      const sheet = ss.getSheetByName(PORTAL_CONFIG.AUDIT_SHEET_NAME);
      if (!sheet) return { ok: true, moved: 0 };
      const dataRows = sheet.getLastRow() - 1;
      const moveCount = dataRows - keep;
      if (moveCount <= 0) return { ok: true, moved: 0, remaining: Math.max(0, dataRows) };
      const values = sheet.getRange(2, 1, moveCount, AUDIT_HEADERS.length).getValues();
      const res = BaseSheetRepository.getOrCreateSheet(ss, AUDIT_ARCHIVE_SHEET_NAME);
      const archive = res.sheet;
      archive.getRange(1, 1, 1, AUDIT_HEADERS.length).setValues([AUDIT_HEADERS]);
      if (res.isNew) BaseSheetRepository.styleHeaderRow(archive, AUDIT_HEADERS.length);
      archive.getRange(archive.getLastRow() + 1, 1, values.length, AUDIT_HEADERS.length).setValues(values);
      SpreadsheetApp.flush();
      sheet.deleteRows(2, moveCount);
      AuditLogRepository.write('AUDIT_ARCHIVED', 'system', 'ADMIN', moveCount + ' event lama dipindah ke ' + AUDIT_ARCHIVE_SHEET_NAME);
      return { ok: true, moved: moveCount, remaining: keep };
    } finally {
      lock.releaseLock();
    }
  }
}

class UserRepository {
  constructor() {
    this.repo = new BaseSheetRepository({
      spreadsheetId: PORTAL_CONFIG.ADMIN_SPREADSHEET_ID,
      sheetName: PORTAL_CONFIG.USERS_SHEET_NAME,
      headers: USERS_HEADERS,
      propKey: 'HIPORTAL_USERS_V3',
      chunked: true,
      autoResize: false,
      seedFactory: function () { return UserRepository.buildDefaultSeedUsers(); },
      onAfterSave: function () { BaseSheetRepository.removeCacheKeys([USERS_CACHE_KEY]); },
      rowToEntity: function (row, i, headerMap) {
        const col = function (name, fallback) {
          const idx = headerMap[name.toLowerCase()];
          return typeof idx === 'number' ? idx : fallback;
        };
        const username = String(row[col('username', 1)] || '').trim();
        if (!username) return null;
        const accessType = AssignmentCatalog.normalizeAccessType(row[col('access_type', 5)]);
        const assignments = AssignmentCatalog.normalizeAssignmentsMap(accessType, row[col('assignments_json', 6)]);
        return {
          userId: String(row[col('user_id', 0)] || '').trim() || ('USR-' + ('000' + i).slice(-3)),
          username: username,
          email: String(row[col('email', 2)] || '').trim() || CryptoHelper.buildEmail(username),
          fullName: String(row[col('full_name', 3)] || '').trim() || username,
          division: String(row[col('division', 4)] || '').trim() || 'PT Bank Hibank Indonesia',
          accessType: accessType,
          assignments: assignments,
          passwordSalt: String(row[col('password_salt', 7)] || '').trim(),
          passwordHash: String(row[col('password_hash', 8)] || '').trim(),
          status: String(row[col('status', 9)] || 'ACTIVE').trim().toUpperCase(),
          createdAt: String(row[col('created_at', 10)] || '').trim(),
          passwordUpdatedAt: String(row[col('password_updated_at', 11)] || '').trim(),
          branchScope: String(row[col('branch_scope', 12)] || '').trim()
        };
      },
      entityToRow: function (u) {
        const accessType = AssignmentCatalog.normalizeAccessType(u.accessType);
        const cleanMap = AssignmentCatalog.normalizeAssignmentsMap(accessType, u.assignments);
        return [
          u.userId, u.username, u.email, u.fullName, u.division,
          accessType, JSON.stringify(cleanMap), u.passwordSalt, u.passwordHash,
          u.status, u.createdAt, u.passwordUpdatedAt || '', u.branchScope || ''
        ];
      }
    });
  }

  static buildDefaultSeedUsers() {
    const nowIso = new Date().toISOString();
    const roster = [
      { userId: 'USR-001', username: 'admin', fullName: 'Administrator', email: 'admin@hibank.co.id', division: 'Portal Administration', accessType: ACCESS_TYPES.ADMIN, plainPassword: PORTAL_CONFIG.DEFAULT_ADMIN_PASSWORD, assignments: {}, branchScope: '' },
      { userId: 'USR-002', username: 'Dewi Evarini' },
      { userId: 'USR-003', username: 'Rindah Gustri' },
      { userId: 'USR-004', username: 'Adi Tarigan' },
      { userId: 'USR-005', username: 'Alecander Hartanto' },
      { userId: 'USR-006', username: 'Ayu Kusumawardhani' },
      { userId: 'USR-007', username: 'Glenn Bonaventura' },
      { userId: 'USR-008', username: 'Rendi' },
      { userId: 'USR-009', username: 'Vinsensius' }
    ];

    (HIBANK_BRANCH_ACCOUNTS || []).forEach(function (bc) {
      roster.push({
        userId: bc.userId,
        username: bc.username,
        email: bc.email,
        fullName: bc.fullName,
        division: 'Kantor Cabang · ' + bc.branch,
        accessType: ACCESS_TYPES.STAFF,
        assignments: { PENGKINIAN_DATA: ['KANTOR_CABANG'] },
        branchScope: bc.branch
      });
    });

    return roster.map(function (entry) {
      const salt = CryptoHelper.generateSalt();
      const pwd = entry.plainPassword || PORTAL_CONFIG.DEFAULT_USER_PASSWORD;
      const accessType = AssignmentCatalog.normalizeAccessType(entry.accessType || ACCESS_TYPES.STAFF);
      return {
        userId: entry.userId,
        username: entry.username,
        email: entry.email || CryptoHelper.buildEmail(entry.username),
        fullName: entry.fullName || entry.username,
        division: entry.division || 'PT Bank Hibank Indonesia',
        accessType: accessType,
        assignments: AssignmentCatalog.normalizeAssignmentsMap(accessType, entry.assignments || {}),
        passwordSalt: salt,
        passwordHash: CryptoHelper.hashPassword(pwd, salt),
        status: 'ACTIVE',
        createdAt: nowIso,
        passwordUpdatedAt: '',
        branchScope: entry.branchScope || ''
      };
    });
  }

  static sanitize(user) {
    const displayName = String(user.fullName || user.username).trim();
    const parts = displayName.split(/\s+/);
    const initials = parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : displayName.slice(0, 2).toUpperCase();
    const accessType = AssignmentCatalog.normalizeAccessType(user.accessType);
    const assignments = AssignmentCatalog.normalizeAssignmentsMap(accessType, user.assignments);
    const assignmentCount = accessType === ACCESS_TYPES.STAFF ? Object.keys(assignments).length : ASSIGNMENTS_CATALOG.length;
    return {
      userId: user.userId, username: user.username, email: user.email,
      fullName: displayName, initials: initials, division: user.division,
      accessType: accessType, assignments: assignments, assignmentCount: assignmentCount,
      branchScope: String(user.branchScope || '').trim(),
      isAdmin: accessType === ACCESS_TYPES.ADMIN,
      isExecutive: accessType === ACCESS_TYPES.EXECUTIVE,
      isUnassigned: accessType === ACCESS_TYPES.STAFF && assignmentCount === 0,
      isPrimaryAdmin: String(user.username || '').trim().toLowerCase() === 'admin',
      status: user.status, createdAt: user.createdAt, passwordUpdatedAt: user.passwordUpdatedAt || ''
    };
  }

  ensureDefaultBranchAccounts(usersList, lockedRetry) {
    const users = Array.isArray(usersList) ? usersList : [];
    const existingByUsername = {};
    users.forEach(function (u) { existingByUsername[String(u.username || '').toLowerCase()] = true; });
    const nowIso = new Date().toISOString();
    let added = 0;
    let migrated = 0;
    users.forEach(function (u) {
      const em = String(u.email || '').trim().toLowerCase();
      if (em.endsWith('@hibank.com')) {
        u.email = em.replace(/@hibank\.com$/, '@hibank.co.id');
        migrated++;
      }
    });
    (HIBANK_BRANCH_ACCOUNTS || []).forEach(function (bc) {
      if (!existingByUsername[bc.username.toLowerCase()]) {
        const salt = CryptoHelper.generateSalt();
        users.push({
          userId: bc.userId,
          username: bc.username,
          email: bc.email,
          fullName: bc.fullName,
          division: 'Kantor Cabang · ' + bc.branch,
          accessType: ACCESS_TYPES.STAFF,
          assignments: { PENGKINIAN_DATA: ['KANTOR_CABANG'] },
          passwordSalt: salt,
          passwordHash: CryptoHelper.hashPassword(PORTAL_CONFIG.DEFAULT_USER_PASSWORD, salt),
          status: 'ACTIVE',
          createdAt: nowIso,
          passwordUpdatedAt: '',
          branchScope: bc.branch
        });
        added++;
      }
    });
    if (added > 0 || migrated > 0) {
      const self = this;
      if (!lockedRetry) {
        // Baca ulang di dalam antrean supaya perubahan user lain tidak tertimpa.
        PortalLock.run('USERS', function () {
          const fresh = self.repo.loadAllWithMode().items;
          self.ensureDefaultBranchAccounts(fresh, true);
          users.splice.apply(users, [0, users.length].concat(fresh));
        });
      } else {
        this.saveAll(users);
      }
    }
    return added;
  }

  loadAllWithMode(skipCache) {
    if (!skipCache) {
      const cached = BaseSheetRepository.getCacheJson(USERS_CACHE_KEY);
      if (cached && Array.isArray(cached.users) && cached.users.length) {
        return cached;
      }
    }
    const res = this.repo.loadAllWithMode();
    this.ensureDefaultBranchAccounts(res.items);
    const out = {
      mode: res.mode,
      users: res.items.map(function (u) {
        u.accessType = AssignmentCatalog.normalizeAccessType(u.accessType);
        u.assignments = AssignmentCatalog.normalizeAssignmentsMap(u.accessType, u.assignments);
        u.branchScope = String(u.branchScope || '').trim();
        return u;
      })
    };
    BaseSheetRepository.putCacheJson(USERS_CACHE_KEY, out, USERS_CACHE_TTL_SECONDS);
    return out;
  }

  saveAll(users) {
    return this.repo.saveAll(users);
  }
}

class AuthenticationService {
  constructor() {
    this.userRepo = new UserRepository();
  }

  buildSessionPayload(token, issuedAt, storageMode, matchedUser) {
    const safeUser = UserRepository.sanitize(matchedUser);
    return {
      ok: true, token: token, issuedAt: issuedAt, storageMode: storageMode,
      user: safeUser,
      defaultRoute: AssignmentCatalog.getDefaultRouteForUser(safeUser.accessType, safeUser.assignments),
      navigation: AssignmentCatalog.buildNavigationForUser(safeUser.accessType, safeUser.assignments),
      assignmentsCatalog: AssignmentCatalog.getAll()
    };
  }

  static getActiveGoogleEmail() {
    try {
      if (typeof Session !== 'undefined' && Session && typeof Session.getActiveUser === 'function') {
        const em = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
        if (em) return em;
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  static getSsoBootstrapInfo() {
    const email = AuthenticationService.getActiveGoogleEmail();
    const parts = email.split('@');
    const domain = parts.length === 2 ? parts[1].trim().toLowerCase() : '';
    const allowed = PORTAL_CONFIG.SSO_DOMAINS || ['hibank.co.id'];
    const isCorporate = Boolean(parts.length === 2 && parts[0].trim() && domain && allowed.indexOf(domain) !== -1);
    return {
      enabled: true,
      domains: allowed.slice(),
      detectedEmail: isCorporate ? email : '',
      isCorporateDomain: isCorporate
    };
  }

  /**
   * Strictly authenticated Google Workspace SSO login:
   * - Accepts ZERO client parameters (reads ONLY server-verified Session.getActiveUser().getEmail()).
   * - Enforces corporate domain strictly (@hibank.co.id).
   * - Requires STRICT 1-to-1 exact canonical email match against Daftar Pengguna (Users sheet).
   * - Hard-blocks if duplicate email rows exist in Users sheet.
   * - Binds session token to `ssoEmail` and cross-verifies on every subsequent validateSession() call.
   */
  loginWithSso(device) {
    const cleanDevice = AuditLogRepository.cleanDevice(device);
    AuditLogRepository.setDevice(cleanDevice);
    const activeEmail = AuthenticationService.getActiveGoogleEmail();
    if (!activeEmail || activeEmail.indexOf('@') === -1) {
      return {
        ok: false,
        code: 'SSO_EMAIL_UNAVAILABLE',
        message: 'Akun Google Workspace (@hibank.co.id) tidak terdeteksi pada sesi browser ini. Pastikan Anda login Chrome dengan email @hibank.co.id atau gunakan login Username & Password.'
      };
    }

    const parts = activeEmail.split('@');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      AuditLogRepository.write('LOGIN_SSO_BLOCKED', activeEmail, '-', 'Malformed SSO email');
      return { ok: false, code: 'SSO_INVALID_EMAIL', message: 'Format email Google Workspace tidak valid.' };
    }
    const domain = parts[1].trim().toLowerCase();
    const allowedDomains = PORTAL_CONFIG.SSO_DOMAINS || ['hibank.co.id'];

    if (allowedDomains.indexOf(domain) === -1) {
      AuditLogRepository.write('LOGIN_SSO_BLOCKED', activeEmail, '-', 'Unauthorized domain: ' + domain);
      return {
        ok: false,
        code: 'SSO_DOMAIN_REJECTED',
        message: 'SSO hanya mendukung email resmi organisasi @hibank.co.id (terdeteksi: ' + activeEmail + ').'
      };
    }

    if (AuthenticationService.isLoginThrottled(activeEmail)) {
      return { ok: false, code: 'LOGIN_THROTTLED', message: 'Terlalu banyak percobaan login pada akun ini. Silakan tunggu 1 menit, lalu coba lagi.' };
    }

    // Force fresh read from Users sheet to guarantee up-to-date email/status/role mapping
    const store = this.userRepo.loadAllWithMode(true);
    const exactMatches = store.users.filter(function (u) {
      return String(u.email || '').trim().toLowerCase() === activeEmail;
    });

    if (exactMatches.length > 1) {
      AuditLogRepository.write('LOGIN_SSO_CONFLICT', activeEmail, '-', 'Duplicate email records detected (' + exactMatches.length + ')');
      return {
        ok: false,
        code: 'SSO_DUPLICATE_EMAIL',
        message: 'Terdeteksi duplikasi email ' + activeEmail + ' di database pengguna. Login SSO diblokir demi keamanan — hubungi Administrator.'
      };
    }

    const matched = exactMatches.length === 1 ? exactMatches[0] : null;
    if (!matched) {
      AuditLogRepository.write('LOGIN_SSO_FAILED', activeEmail, '-', 'Corporate email not registered in HiPortal');
      return {
        ok: false,
        code: 'SSO_USER_NOT_FOUND',
        message: 'Email ' + activeEmail + ' belum terdaftar di HiPortal. Hubungi Admin untuk registrasi akun & assignment.'
      };
    }
    if (matched.status !== 'ACTIVE') {
      AuditLogRepository.write('LOGIN_SSO_BLOCKED', matched.username, matched.accessType, 'Inactive account');
      return { ok: false, code: 'ACCOUNT_INACTIVE', message: 'Akun Anda sedang nonaktif. Hubungi administrator portal.' };
    }

    const token = CryptoHelper.generateToken();
    const issuedAt = new Date().toISOString();
    CacheService.getScriptCache().put(
      'HIPORTAL_SESS_' + token,
      JSON.stringify({
        token: token,
        userId: matched.userId,
        username: matched.username,
        ssoEmail: activeEmail,
        issuedAt: issuedAt,
        authMethod: 'SSO',
        device: cleanDevice
      }),
      PORTAL_CONFIG.SESSION_TTL_SECONDS
    );
    AuthenticationService.trackSession(matched.userId, token);
    AuditLogRepository.write('LOGIN_SSO_SUCCESS', matched.username, matched.accessType, 'Verified SSO Email: ' + activeEmail);
    return this.buildSessionPayload(token, issuedAt, store.mode, matched);
  }

  /** Menahan login beruntun pada satu akun sebelum membaca Sheet dan menulis audit. */
  static isLoginThrottled(identifier) {
    try {
      const cache = CacheService.getScriptCache();
      const key = 'HIPORTAL_LOGIN_' + Math.floor(Date.now() / 60000) + '_' + String(identifier).slice(0, 120);
      const count = Number(cache.get(key) || 0) + 1;
      cache.put(key, String(count), 120);
      return count > LOGIN_MAX_PER_MINUTE;
    } catch (e) {
      return false;
    }
  }

  /** Membatasi jumlah sesi per akun supaya login beruntun tidak mengeluarkan sesi pengguna lain. */
  static trackSession(userId, token) {
    try {
      const cache = CacheService.getScriptCache();
      const key = 'HIPORTAL_USESS_' + userId;
      const tokens = JSON.parse(cache.get(key) || '[]');
      tokens.push(token);
      while (tokens.length > SESSION_MAX_PER_USER) cache.remove('HIPORTAL_SESS_' + tokens.shift());
      cache.put(key, JSON.stringify(tokens), PORTAL_CONFIG.SESSION_TTL_SECONDS);
    } catch (e) { /* pembatas opsional: login tetap berjalan */ }
  }

  login(identifier, password, device) {
    const cleanDevice = AuditLogRepository.cleanDevice(device);
    AuditLogRepository.setDevice(cleanDevice);
    const cleanId = String(identifier || '').trim().toLowerCase();
    const cleanPwd = String(password || '');
    if (!cleanId || !cleanPwd) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Please enter both your username and password.' };
    }
    if (AuthenticationService.isLoginThrottled(cleanId)) {
      AuditLogRepository.writeThrottled('limit:' + cleanId + ':' + AuditLogRepository.deviceId(), 60, 'LOGIN_BLOCKED', cleanId, '-', 'Lebih dari ' + LOGIN_MAX_PER_MINUTE + ' percobaan login dalam 1 menit');
      return { ok: false, code: 'LOGIN_THROTTLED', message: 'Terlalu banyak percobaan login pada akun ini. Silakan tunggu 1 menit, lalu coba lagi.' };
    }

    const store = this.userRepo.loadAllWithMode(true);
    const matched = store.users.find(function (u) {
      const uEmail = String(u.email || '').trim().toLowerCase();
      return u.username.toLowerCase() === cleanId || uEmail === cleanId;
    });

    if (!matched) {
      AuditLogRepository.write('LOGIN_FAILED', cleanId, '-', 'Account not found');
      return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' };
    }
    if (matched.status !== 'ACTIVE') {
      AuditLogRepository.write('LOGIN_BLOCKED', matched.username, matched.accessType, 'Inactive account');
      return { ok: false, code: 'ACCOUNT_INACTIVE', message: 'This account is inactive. Please contact the portal administrator.' };
    }
    if (!CryptoHelper.safeEqual(CryptoHelper.hashPassword(cleanPwd, matched.passwordSalt), matched.passwordHash)) {
      AuditLogRepository.write('LOGIN_FAILED', matched.username, matched.accessType, 'Incorrect password');
      return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' };
    }

    const token = CryptoHelper.generateToken();
    const issuedAt = new Date().toISOString();
    CacheService.getScriptCache().put(
      'HIPORTAL_SESS_' + token,
      JSON.stringify({ token: token, userId: matched.userId, username: matched.username, issuedAt: issuedAt, authMethod: 'PASSWORD', device: cleanDevice }),
      PORTAL_CONFIG.SESSION_TTL_SECONDS
    );
    AuthenticationService.trackSession(matched.userId, token);
    AuditLogRepository.write('LOGIN_SUCCESS', matched.username, matched.accessType, 'Storage: ' + store.mode);
    return this.buildSessionPayload(token, issuedAt, store.mode, matched);
  }

  validateSession(token) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return { ok: false, code: 'NO_SESSION', message: 'No active session.' };

    const cache = CacheService.getScriptCache();
    const raw = cache.get('HIPORTAL_SESS_' + cleanToken);
    if (!raw) return { ok: false, code: 'SESSION_EXPIRED', message: 'Your session has expired. Please sign in again.' };

    let session;
    try { session = JSON.parse(raw); } catch (e) {
      cache.remove('HIPORTAL_SESS_' + cleanToken);
      return { ok: false, code: 'SESSION_CORRUPT', message: 'Session invalid. Please sign in again.' };
    }

    AuditLogRepository.setDevice(session.device);
    const store = this.userRepo.loadAllWithMode();
    const matched = store.users.find(function (u) { return u.userId === session.userId && u.status === 'ACTIVE'; });
    if (!matched) {
      cache.remove('HIPORTAL_SESS_' + cleanToken);
      return { ok: false, code: 'ACCOUNT_REVOKED', message: 'Account is no longer active.' };
    }

    // Strict SSO Identity Binding Guard: prevent cross-account access if Chrome Google account changed!
    if (session.authMethod === 'SSO') {
      const liveEmail = AuthenticationService.getActiveGoogleEmail();
      const boundEmail = String(session.ssoEmail || '').trim().toLowerCase();
      const userEmail = String(matched.email || '').trim().toLowerCase();
      if (!liveEmail || !boundEmail || liveEmail !== boundEmail || liveEmail !== userEmail) {
        cache.remove('HIPORTAL_SESS_' + cleanToken);
        AuditLogRepository.write('SESSION_SSO_MISMATCH', matched.username, '-', 'Revoked stale SSO token (bound=' + boundEmail + ', live=' + (liveEmail || 'none') + ')');
        return {
          ok: false,
          code: 'SSO_IDENTITY_MISMATCH',
          message: 'Sesi Google Workspace berubah. Silakan login ulang dengan akun Anda.'
        };
      }
    }

    cache.put('HIPORTAL_SESS_' + cleanToken, raw, PORTAL_CONFIG.SESSION_TTL_SECONDS);
    return this.buildSessionPayload(cleanToken, session.issuedAt, store.mode, matched);
  }

  /** Sesi yang dibuat sebelum ada ID perangkat dilengkapi saat portal dibuka kembali. */
  static saveSessionDevice(token, device) {
    try {
      const cache = CacheService.getScriptCache();
      const session = JSON.parse(cache.get('HIPORTAL_SESS_' + token) || 'null');
      if (!session || session.device === device) return;
      session.device = device;
      cache.put('HIPORTAL_SESS_' + token, JSON.stringify(session), PORTAL_CONFIG.SESSION_TTL_SECONDS);
    } catch (e) { /* hanya pelengkap log */ }
  }

  /** Page reload / reopened tab: validates the saved token and records the visit (throttled). */
  resumeSession(token, device) {
    const res = this.validateSession(token);
    if (res && res.ok && res.user) {
      const cleanDevice = AuditLogRepository.cleanDevice(device);
      if (cleanDevice) {
        AuditLogRepository.setDevice(cleanDevice);
        AuthenticationService.saveSessionDevice(res.token, cleanDevice);
      }
      AuditLogRepository.writeThrottled(
        'resume:' + res.user.userId + ':' + AuditLogRepository.deviceId(), AUDIT_ACTIVITY_THROTTLE_SECONDS,
        'SESSION_RESUMED', res.user.username, res.user.accessType, 'Membuka kembali HiPortal dengan sesi aktif'
      );
    }
    return res;
  }

  /**
   * Records which page a user actually opened (dashboard, input, review queue, …).
   * Called fire-and-forget by the browser after navigation, so it never delays the page,
   * and throttled to once per 30 min per user + page so the sheet stays lean.
   */
  logPageView(token, routeId) {
    const check = this.validateSession(token);
    if (!check.ok) return { ok: false };
    const user = check.user;
    const target = String(routeId || '').trim();
    const resolved = AssignmentCatalog.resolveAuthorizedRoute(user.accessType, user.assignments, target);
    if (!resolved) return { ok: true, logged: false };
    const label = (resolved.sectionTitle ? resolved.sectionTitle + ' › ' : '') + (resolved.title || target);
    const scope = (resolved.featureId || '-') + ':' + (resolved.roleContext || '-');
    const logged = AuditLogRepository.writeThrottled(
      'page:' + user.userId + ':' + AuditLogRepository.deviceId() + ':' + target, AUDIT_ACTIVITY_THROTTLE_SECONDS,
      'MODULE_OPENED', user.username, scope,
      'Membuka ' + label + (user.branchScope ? ' [Cabang: ' + user.branchScope + ']' : '')
    );
    return { ok: true, logged: logged };
  }

  logout(token) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return { ok: true };
    const cache = CacheService.getScriptCache();
    const raw = cache.get('HIPORTAL_SESS_' + cleanToken);
    if (raw) {
      try {
        const session = JSON.parse(raw);
        AuditLogRepository.setDevice(session.device);
        AuditLogRepository.write('LOGOUT', session.username, '-', 'Signed out by user');
      } catch (e) { /* ignore */ }
    }
    cache.remove('HIPORTAL_SESS_' + cleanToken);
    return { ok: true };
  }

  getAuthorizedRoute(token, routeId) {
    const sessionCheck = this.validateSession(token);
    if (!sessionCheck.ok) return sessionCheck;
    const user = sessionCheck.user;
    const nowStamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH:mm') + ' WIB';

    if (user.isUnassigned) {
      return {
        ok: true, unassigned: true, pageKind: 'UNASSIGNED', roleContext: 'STAFF',
        sectionTitle: 'Access Pending', title: 'Assignment Pending',
        shortDesc: 'Your account is active, but no assignment or role has been configured yet.',
        accessMode: 'Pending Setup', serverTimestamp: nowStamp
      };
    }

    const targetId = String(routeId || '').trim() || sessionCheck.defaultRoute;
    const resolved = AssignmentCatalog.resolveAuthorizedRoute(user.accessType, user.assignments, targetId);
    if (!resolved) {
      AuditLogRepository.write('ACCESS_DENIED', user.username, user.accessType, 'Unauthorized route: ' + targetId);
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied. Your assigned role/assignment scope does not permit viewing this page.' };
    }

    resolved.ok = true;
    resolved.unassigned = false;
    resolved.serverTimestamp = nowStamp;
    return resolved;
  }

  changeOwnPassword(token, currentPassword, newPassword) {
    const sessionCheck = this.validateSession(token);
    if (!sessionCheck.ok) return sessionCheck;

    const curPwd = String(currentPassword || '');
    const nextPwd = String(newPassword || '');
    if (!curPwd || !nextPwd) return { ok: false, code: 'VALIDATION_ERROR', message: 'Current password and new password are required.' };
    if (nextPwd.length < PORTAL_CONFIG.MIN_PASSWORD_LENGTH) return { ok: false, code: 'VALIDATION_ERROR', message: 'New password must be at least ' + PORTAL_CONFIG.MIN_PASSWORD_LENGTH + ' characters.' };
    if (curPwd === nextPwd) return { ok: false, code: 'VALIDATION_ERROR', message: 'New password must be different from your current password.' };

    const store = this.userRepo.loadAllWithMode(true);
    const target = store.users.find(function (u) { return u.userId === sessionCheck.user.userId; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Account not found.' };

    if (!CryptoHelper.safeEqual(CryptoHelper.hashPassword(curPwd, target.passwordSalt), target.passwordHash)) {
      AuditLogRepository.write('PASSWORD_CHANGE_FAILED', target.username, target.accessType, 'Incorrect current password');
      return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' };
    }

    const newSalt = CryptoHelper.generateSalt();
    target.passwordSalt = newSalt;
    target.passwordHash = CryptoHelper.hashPassword(nextPwd, newSalt);
    target.passwordUpdatedAt = new Date().toISOString();
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('PASSWORD_CHANGED', target.username, target.accessType, 'User changed own password via Settings');
    return { ok: true, message: 'Password updated successfully.', passwordUpdatedAt: target.passwordUpdatedAt };
  }

  requireAdmin(token) {
    const check = this.validateSession(token);
    if (!check.ok) return check;
    if (!check.user.isAdmin) {
      AuditLogRepository.write('ADMIN_ACCESS_DENIED', check.user.username, check.user.accessType, 'Non-admin attempted User Management action');
      return { ok: false, code: 'FORBIDDEN', message: 'Admin privileges are strictly required for this action.' };
    }
    return check;
  }

  requireAssignmentRole(token, assignmentId, requiredRole) {
    const check = this.validateSession(token);
    if (!check.ok) return check;
    const user = check.user;
    if (user.isAdmin) return check;

    const eff = AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments);
    const roles = eff[assignmentId] || [];

    if (requiredRole === 'DASHBOARD_ANY' || requiredRole === 'VIEW_ANY') {
      if (user.isExecutive || roles.length > 0) return check;
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied to ' + assignmentId + '.' };
    }
    if (user.accessType === ACCESS_TYPES.EXECUTIVE) {
      return { ok: false, code: 'FORBIDDEN', message: 'Executive accounts are read-only Dashboard accounts.' };
    }
    const allowedList = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    const hasMatch = allowedList.some(function (req) { return roles.indexOf(req) !== -1; });
    if (!hasMatch) {
      AuditLogRepository.write('ACCESS_DENIED', user.username, user.accessType, assignmentId + ' requires ' + allowedList.join('|'));
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied. Role ' + allowedList.join(' / ') + ' on ' + assignmentId + ' is required.' };
    }
    return check;
  }
}

class UserAdminService {
  constructor() {
    this.auth = new AuthenticationService();
    this.userRepo = this.auth.userRepo;
  }

  listUsers(token) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const store = this.userRepo.loadAllWithMode(true);
    const auditPage = AuditLogRepository.loadPage(AUDIT_PAGE_DEFAULT, 0);
    return {
      ok: true, storageMode: store.mode,
      defaultPasswordHint: PORTAL_CONFIG.DEFAULT_USER_PASSWORD,
      assignmentsCatalog: AssignmentCatalog.getAll(),
      branchesList: (typeof PENGKINIAN_CONFIG !== 'undefined' && PENGKINIAN_CONFIG.BRANCHES)
        ? PENGKINIAN_CONFIG.BRANCHES.slice()
        : HIBANK_BRANCH_ACCOUNTS.map(function (b) { return b.branch; }),
      users: store.users.map(UserRepository.sanitize),
      auditLogs: auditPage.logs,
      auditMeta: { total: auditPage.total, nextBeforeRow: auditPage.nextBeforeRow, pageSize: AUDIT_PAGE_DEFAULT, mode: auditPage.mode }
    };
  }

  /** Paged audit reader for the "Recent Access & User Audit Log" panel (refresh + load older). */
  listAuditLogs(token, beforeRow, limit) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const page = AuditLogRepository.loadPage(limit || AUDIT_PAGE_DEFAULT, beforeRow || 0);
    return {
      ok: true,
      auditLogs: page.logs,
      auditMeta: { total: page.total, nextBeforeRow: page.nextBeforeRow, pageSize: AUDIT_PAGE_DEFAULT, mode: page.mode },
      serverTime: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
    };
  }

  registerUser(token, payload) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const d = payload || {};
    const username = String(d.username || '').trim();
    const fullName = String(d.fullName || '').trim() || username;
    const email = String(d.email || '').trim().toLowerCase() || CryptoHelper.buildEmail(username);
    const division = String(d.division || '').trim() || 'PT Bank Hibank Indonesia';
    const rawPwd = String(d.password || '').trim() || PORTAL_CONFIG.DEFAULT_USER_PASSWORD;
    const accessType = AssignmentCatalog.normalizeAccessType(d.accessType);
    const assignments = AssignmentCatalog.normalizeAssignmentsMap(accessType, d.assignments);
    const branchScope = String(d.branchScope || '').trim();

    if (!username) return { ok: false, code: 'VALIDATION_ERROR', message: 'Username is required.' };
    if (rawPwd.length < PORTAL_CONFIG.MIN_PASSWORD_LENGTH) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Password must be at least ' + PORTAL_CONFIG.MIN_PASSWORD_LENGTH + ' characters.' };
    }

    const store = this.userRepo.loadAllWithMode(true);
    const lower = username.toLowerCase();
    for (let i = 0; i < store.users.length; i++) {
      if (store.users[i].username.toLowerCase() === lower) return { ok: false, code: 'DUPLICATE', message: 'Username "' + username + '" is already registered.' };
      if (email && store.users[i].email.toLowerCase() === email) return { ok: false, code: 'DUPLICATE', message: 'Email "' + email + '" is already used.' };
    }

    const salt = CryptoHelper.generateSalt();
    const newUser = {
      userId: CryptoHelper.generateNextUserId(store.users),
      username: username, email: email, fullName: fullName, division: division,
      accessType: accessType, assignments: assignments,
      passwordSalt: salt, passwordHash: CryptoHelper.hashPassword(rawPwd, salt),
      status: 'ACTIVE', createdAt: new Date().toISOString(), passwordUpdatedAt: '',
      branchScope: branchScope
    };
    store.users.push(newUser);
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('USER_CREATED', check.user.username, 'ADMIN', 'Registered "' + newUser.username + '" -> ' + CryptoHelper.formatAccessAuditSummary(accessType, assignments) + (branchScope ? ' [Cabang: ' + branchScope + ']' : ''));
    return { ok: true, message: 'User "' + newUser.username + '" registered successfully.', user: UserRepository.sanitize(newUser) };
  }

  updateUserAccess(token, targetUserId, accessTypeInput, assignmentsInput, branchScopeInput, emailInput) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const store = this.userRepo.loadAllWithMode(true);
    const target = store.users.find(function (u) { return u.userId === targetUserId; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'User not found.' };

    const nextAccess = AssignmentCatalog.normalizeAccessType(accessTypeInput);
    const nextAssignments = AssignmentCatalog.normalizeAssignmentsMap(nextAccess, assignmentsInput);
    if (target.username.toLowerCase() === 'admin' && nextAccess !== ACCESS_TYPES.ADMIN) {
      return { ok: false, code: 'PROTECTED_ACCOUNT', message: 'The primary admin account must remain Admin.' };
    }

    let emailChangedDetail = '';
    if (typeof emailInput === 'string' && emailInput.trim()) {
      const nextEmail = emailInput.trim().toLowerCase();
      if (nextEmail.indexOf('@') === -1) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Format email tidak valid.' };
      }
      const dup = store.users.find(function (u) {
        return u.userId !== targetUserId && String(u.email || '').trim().toLowerCase() === nextEmail;
      });
      if (dup) {
        return { ok: false, code: 'DUPLICATE', message: 'Email "' + nextEmail + '" sudah dipakai oleh user lain (' + dup.username + ').' };
      }
      if (nextEmail !== String(target.email || '').trim().toLowerCase()) {
        emailChangedDetail = ' [Email: ' + target.email + ' -> ' + nextEmail + ']';
        target.email = nextEmail;
      }
    }

    const prevSum = CryptoHelper.formatAccessAuditSummary(target.accessType, target.assignments);
    const nextSum = CryptoHelper.formatAccessAuditSummary(nextAccess, nextAssignments);
    target.accessType = nextAccess;
    target.assignments = nextAssignments;
    if (typeof branchScopeInput === 'string') {
      target.branchScope = branchScopeInput.trim();
    }
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('ACCESS_UPDATED', check.user.username, 'ADMIN', target.username + ': ' + prevSum + ' -> ' + nextSum + (target.branchScope ? ' [Cabang: ' + target.branchScope + ']' : '') + emailChangedDetail);
    return { ok: true, message: 'Access & Email SSO updated for "' + target.username + '".', user: UserRepository.sanitize(target) };
  }

  updateUserPassword(token, targetUserId, mode, customPassword) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const store = this.userRepo.loadAllWithMode(true);
    const target = store.users.find(function (u) { return u.userId === targetUserId; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'User not found.' };

    let nextPwd = '';
    if (mode === 'DEFAULT') {
      nextPwd = target.username.toLowerCase() === 'admin' ? PORTAL_CONFIG.DEFAULT_ADMIN_PASSWORD : PORTAL_CONFIG.DEFAULT_USER_PASSWORD;
    } else {
      nextPwd = String(customPassword || '');
      if (nextPwd.length < PORTAL_CONFIG.MIN_PASSWORD_LENGTH) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Custom password must be at least ' + PORTAL_CONFIG.MIN_PASSWORD_LENGTH + ' characters.' };
      }
    }

    const salt = CryptoHelper.generateSalt();
    target.passwordSalt = salt;
    target.passwordHash = CryptoHelper.hashPassword(nextPwd, salt);
    target.passwordUpdatedAt = new Date().toISOString();
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('PASSWORD_RESET', check.user.username, 'ADMIN', (mode === 'DEFAULT' ? 'Reset to default' : 'Set custom password') + ' for "' + target.username + '"');
    return {
      ok: true,
      message: mode === 'DEFAULT' ? 'Password for "' + target.username + '" reset to default (' + nextPwd + ').' : 'Custom password updated for "' + target.username + '".',
      user: UserRepository.sanitize(target)
    };
  }

  toggleUserStatus(token, targetUserId, nextStatus) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const normalized = String(nextStatus || '').trim().toUpperCase();
    if (normalized !== 'ACTIVE' && normalized !== 'INACTIVE') return { ok: false, code: 'VALIDATION_ERROR', message: 'Status must be ACTIVE or INACTIVE.' };

    const store = this.userRepo.loadAllWithMode(true);
    const target = store.users.find(function (u) { return u.userId === targetUserId; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'User not found.' };
    if (target.username.toLowerCase() === 'admin' || target.userId === check.user.userId) {
      return { ok: false, code: 'PROTECTED_ACCOUNT', message: 'You cannot deactivate the primary admin or your own active account.' };
    }

    target.status = normalized;
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('STATUS_UPDATED', check.user.username, 'ADMIN', target.username + ' set to ' + normalized);
    return { ok: true, message: 'User "' + target.username + '" is now ' + normalized + '.', user: UserRepository.sanitize(target) };
  }

  deleteUser(token, targetUserId) {
    const check = this.auth.requireAdmin(token);
    if (!check.ok) return check;
    const store = this.userRepo.loadAllWithMode(true);
    const idx = store.users.findIndex(function (u) { return u.userId === targetUserId; });
    if (idx === -1) return { ok: false, code: 'NOT_FOUND', message: 'User not found.' };

    const target = store.users[idx];
    if (target.username.toLowerCase() === 'admin' || target.userId === check.user.userId) {
      return { ok: false, code: 'PROTECTED_ACCOUNT', message: 'The primary admin account and your active account cannot be deleted.' };
    }

    store.users.splice(idx, 1);
    this.userRepo.saveAll(store.users);
    AuditLogRepository.write('USER_DELETED', check.user.username, 'ADMIN', 'Deleted user "' + target.username + '" (' + target.userId + ')');
    return { ok: true, message: 'User "' + target.username + '" has been deleted.' };
  }
}

/* --- Apps Script Editor Toolbar Utilities --- */
function setupPortalDatabase() {
  BaseSheetRepository.removeCacheKeys([USERS_CACHE_KEY]);
  const userRepo = new UserRepository();
  const res = userRepo.loadAllWithMode(true);
  const adminSS = AuditLogRepository.getAdminSpreadsheet();
  if (adminSS) AuditLogRepository.ensureAuditSheet(adminSS);

  const logRepo = typeof KorespondensiLogbookRepository === 'function' ? new KorespondensiLogbookRepository() : null;
  const masterRepo = typeof KorespondensiMasterKantorRepository === 'function' ? new KorespondensiMasterKantorRepository() : null;
  const memoInit = typeof MemoRegisterService === 'function' ? MemoRegisterService.ensureEmptySheetStructure() : null;
  const pengkinianRepo = typeof PengkinianDataRepository === 'function' ? new PengkinianDataRepository() : null;
  const tundaRepo = typeof TundaDataRepository === 'function' ? new TundaDataRepository() : null;

  const logbookList = logRepo ? logRepo.loadAll() : [];
  const masterList = masterRepo ? masterRepo.loadAll() : [];
  const pengkinianInit = pengkinianRepo ? pengkinianRepo.ensureMasterAndBranchSheets() : { totalRecords: 0, createdBranchTabs: 0 };
  const tundaInit = tundaRepo ? tundaRepo.ensureEmptySheetStructure() : { tabsReady: 0, sheetUrl: '' };
  const regBundle = typeof RegReportsRepository === 'function' ? RegReportsRepository.loadBundle(true) : null;
  const advBundle = typeof AdvisoryRepository === 'function' ? AdvisoryRepository.loadBundle(true) : null;
  const koresSS = logRepo ? logRepo.repo.getSpreadsheet() : null;
  const pengkinianSS = pengkinianRepo ? pengkinianRepo.repo.getSpreadsheet() : null;

  Logger.log('=== HIPORTAL PRODUCTION SYSTEM READY (ZERO DUMMY DATA) ===');
  if (adminSS) {
    Logger.log('1. Sheet Users & Log        : ' + adminSS.getName() + ' (' + adminSS.getUrl() + ')');
    Logger.log('   - Tab Users              : ' + res.users.length + ' akun @hibank.co.id');
    Logger.log('   - Tab Audit_Log          : siap');
  }
  if (koresSS) {
    Logger.log('2. Sheet Korespondensi      : ' + koresSS.getName() + ' (' + koresSS.getUrl() + ')');
    Logger.log('   - Input & Buat Surat     : ' + logbookList.length + ' baris');
    Logger.log('   - Data Master Kantor     : ' + masterList.length + ' kantor');
  }
  if (memoInit && memoInit.url) {
    Logger.log('3. Sheet Register Memo      : ' + memoInit.url + ' [siap]');
  }
  if (pengkinianSS) {
    Logger.log('4. Sheet Pengkinian Data    : ' + pengkinianSS.getName() + ' (' + pengkinianSS.getUrl() + ')');
    Logger.log('   - Data_Pengkinian_AML + 14 Tab Cabang: ' + pengkinianInit.totalRecords + ' nasabah (' + pengkinianInit.createdBranchTabs + ' tab cabang baru dibuat)');
  }
  if (tundaInit) {
    Logger.log('5. Sheet Tunda (hiTunda)    : ' + (tundaInit.sheetUrl || '-') + ' [' + tundaInit.tabsReady + ' tab siap]');
  }
  if (regBundle) {
    Logger.log('6. Sheet hiPRISM (CTR/IFTI/Risk_Rating): ' + (regBundle.spreadsheetUrl || '-') + ' [' + regBundle.storageMode + ']');
    Logger.log('   - CTR: ' + regBundle.ctr.records.length + ' baris | IFTI: ' + regBundle.ifti.records.length + ' baris | Risk_Rating: ' + regBundle.riskRating.channels.length + ' segmen');
  }
  if (advBundle) {
    Logger.log('7. Sheet Advisory           : ' + (advBundle.spreadsheetUrl || '-') + ' [' + advBundle.storageMode + ']');
    Logger.log('   - Log Kajian: ' + advBundle.kajian.length + ' baris | Log Due Diligence: ' + advBundle.dueDiligence.length + ' baris');
  }
  return {
    ok: true,
    userStorage: res.mode,
    userCount: res.users.length,
    logbookCount: logbookList.length,
    masterKantorCount: masterList.length,
    pengkinianCount: pengkinianInit.totalRecords,
    pengkinianBranchTabsCreated: pengkinianInit.createdBranchTabs,
    tundaTabsReady: tundaInit.tabsReady || 0,
    regReportsStorage: regBundle ? regBundle.storageMode : '',
    advisoryStorage: advBundle ? advBundle.storageMode : '',
    adminSheetUrl: adminSS ? adminSS.getUrl() : '',
    korespondensiSheetUrl: koresSS ? koresSS.getUrl() : '',
    memoRegisterSheetUrl: memoInit ? (memoInit.url || '') : '',
    pengkinianSheetUrl: pengkinianSS ? pengkinianSS.getUrl() : '',
    tundaSheetUrl: tundaInit ? (tundaInit.sheetUrl || '') : '',
    regReportsSheetUrl: regBundle ? regBundle.spreadsheetUrl : '',
    advisorySheetUrl: advBundle ? advBundle.spreadsheetUrl : ''
  };
}

function resetPortalDatabase() {
  const userRepo = new UserRepository();
  const seeded = UserRepository.buildDefaultSeedUsers();
  const mode = userRepo.saveAll(seeded);
  AuditLogRepository.write('DB_RESET', 'system', 'ADMIN', 'User roster re-initialized (' + seeded.length + ' accounts)');
  Logger.log('HiPortal user roster reset complete (' + mode + ', ' + seeded.length + ' users).');
  return { ok: true, mode: mode, userCount: seeded.length };
}
