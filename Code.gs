/**
 * Code.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Thin Web App Entrypoint & Public RPC Controller
 * - Serves Index.html and evaluates HTML partial includes
 * - Delegates every google.script.run API endpoint cleanly to Backend OOP Service classes
 */

function doGet() {
  const template = HtmlService.createTemplateFromFile('Index');
  template.appName = PORTAL_CONFIG.APP_NAME;
  template.companyName = PORTAL_CONFIG.COMPANY_NAME;
  template.portalTagline = PORTAL_CONFIG.PORTAL_TAGLINE;
  template.appVersion = PORTAL_CONFIG.APP_VERSION;
  template.logoUrl = PORTAL_CONFIG.LOGO_URL;
  template.palette = HIBANK_PALETTE;
  template.bootstrapJson = buildInlineBootstrapJson();

  return template
    .evaluate()
    .setTitle(PORTAL_CONFIG.APP_NAME + ' — ' + PORTAL_CONFIG.COMPANY_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Bootstrap data is rendered straight into the page, so the browser no longer waits for a
 * separate apiGetBootstrap round-trip (~0.5-1.5 s) before it can restore the session.
 * Escaped so the JSON can never close the surrounding <script> tag.
 */
function buildInlineBootstrapJson() {
  try {
    return JSON.stringify(apiGetBootstrap())
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
      .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
  } catch (err) {
    return 'null';
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/* ============================================================================
   1. PORTAL BOOTSTRAP & AUTHENTICATION ENDPOINTS
   ============================================================================ */

function apiGetBootstrap() {
  return {
    ok: true,
    appName: PORTAL_CONFIG.APP_NAME,
    companyName: PORTAL_CONFIG.COMPANY_NAME,
    portalTagline: PORTAL_CONFIG.PORTAL_TAGLINE,
    appVersion: PORTAL_CONFIG.APP_VERSION,
    logoUrl: PORTAL_CONFIG.LOGO_URL,
    palette: HIBANK_PALETTE,
    ssoInfo: AuthenticationService.getSsoBootstrapInfo()
  };
}

function apiLogin(payload) {
  const d = payload || {};
  return new AuthenticationService().login(d.identifier, d.password);
}

function apiLoginSso() {
  return new AuthenticationService().loginWithSso();
}

function apiValidateSession(token) {
  return new AuthenticationService().resumeSession(token);
}

function apiLogout(token) {
  return new AuthenticationService().logout(token);
}

function apiGetRouteShell(token, routeId) {
  return new AuthenticationService().getAuthorizedRoute(token, routeId);
}

function apiLogPageView(token, routeId) {
  return new AuthenticationService().logPageView(token, routeId);
}

function apiChangeOwnPassword(token, payload) {
  const d = payload || {};
  return new AuthenticationService().changeOwnPassword(token, d.currentPassword, d.newPassword);
}

/* ============================================================================
   2. ADMIN USER MANAGEMENT ENDPOINTS
   ============================================================================ */

function apiAdminListUsers(token) {
  return new UserAdminService().listUsers(token);
}

function apiAdminListAuditLogs(token, beforeRow, limit) {
  return new UserAdminService().listAuditLogs(token, beforeRow, limit);
}

function apiAdminRegisterUser(token, payload) {
  return new UserAdminService().registerUser(token, payload);
}

function apiAdminUpdateUserAccess(token, targetUserId, accessType, assignments, branchScope, email) {
  return new UserAdminService().updateUserAccess(token, targetUserId, accessType, assignments, branchScope, email);
}

function apiAdminUpdateUserPassword(token, targetUserId, mode, customPassword) {
  return new UserAdminService().updateUserPassword(token, targetUserId, mode, customPassword);
}

function apiAdminToggleUserStatus(token, targetUserId, nextStatus) {
  return new UserAdminService().toggleUserStatus(token, targetUserId, nextStatus);
}

function apiAdminDeleteUser(token, targetUserId) {
  return new UserAdminService().deleteUser(token, targetUserId);
}

/* ============================================================================
   3. KORESPONDENSI MODULE ENDPOINTS (Zero-Latency SyncBundle + Maker/Reviewer CRUD)
   ============================================================================ */

function apiKoresSyncBundle(token) {
  return new KorespondensiBusinessService().syncBundle(token);
}

function apiKoresSaveEntry(token, payload) {
  return new KorespondensiBusinessService().saveEntry(token, payload);
}

function apiKoresPeekMemoNumber(token) {
  return new KorespondensiBusinessService().peekMemoNumber(token);
}

function apiKoresGetPdfLibrary(token) {
  return new KorespondensiBusinessService().getPdfLibrary(token);
}

function apiKoresSaveMasterKantor(token, payload) {
  return new KorespondensiBusinessService().saveMasterKantor(token, payload);
}

function apiKoresDeleteMasterKantor(token, kantorId) {
  return new KorespondensiBusinessService().deleteMasterKantor(token, kantorId);
}

function apiKoresSubmitFinalDelivery(token, logId, tanggalPengiriman) {
  return new KorespondensiBusinessService().submitFinalDelivery(token, logId, tanggalPengiriman);
}

function apiKoresSubmitReviewDecision(token, payload) {
  return new KorespondensiBusinessService().submitReviewDecision(token, payload);
}

/* ============================================================================
   4. PENGKINIAN DATA MODULE ENDPOINTS (Zero-Latency SyncBundle + Kantor Cabang Maker)
   ============================================================================ */

function apiPengkinianSyncBundle(token) {
  return new PengkinianBusinessService().syncBundle(token);
}

function apiPengkinianLogResult(token, payload) {
  return new PengkinianBusinessService().logCallResult(token, payload);
}

function apiPengkinianEditStatus(token, payload) {
  return new PengkinianBusinessService().editCustomerStatus(token, payload);
}

function apiPengkinianAddAdhoc(token, payload) {
  return new PengkinianBusinessService().addAdhocTarget(token, payload);
}

/* ============================================================================
   5. TUNDA MODULE ENDPOINTS (hiTunda / IASC — 10 Menus OOP Service)
   ============================================================================ */

function apiTundaSyncBundle(token) {
  return new TundaBusinessService().syncBundle(token);
}

function apiTundaSyncBeritaAcara(token) {
  return new TundaBusinessService().syncBeritaAcara(token);
}

function apiTundaDownloadBaPdf(token, fileId) {
  return new TundaBusinessService().downloadBeritaAcaraPdf(token, fileId);
}

function apiTundaLookupSourceCsv(token, csvContent) {
  return new TundaBusinessService().lookupSourceDataCsv(token, csvContent);
}

function apiTundaAddKertasKerja(token, payload) {
  return new TundaBusinessService().addKertasKerjaEntry(token, payload);
}

function apiTundaSyncRegisterBmkpt(token, payload) {
  return new TundaBusinessService().syncRegisterBmkpt(token, payload);
}

function apiTundaBuatLaporan(token, payload) {
  return new TundaBusinessService().buatLaporanDanCsv(token, payload);
}

function apiTundaScanRenameBa(token, folderInput) {
  return new TundaBusinessService().scanDanCocokkanBa(token, folderInput);
}

function apiTundaApplyRenameBa(token, payload) {
  return new TundaBusinessService().eksekusiRenameBa(token, payload);
}

function apiTundaListMergeFiles(token, folderInput) {
  return new TundaBusinessService().listDriveFilesForMerge(token, folderInput);
}

function apiTundaSaveMergedPdf(token, payload) {
  return new TundaBusinessService().saveMergedPdfToDrive(token, payload);
}

function apiTundaSaveRevisi(token, payload) {
  return new TundaBusinessService().saveRevisi(token, payload);
}

function apiTundaMarkRevisiDone(token, revisiId) {
  return new TundaBusinessService().markRevisiDone(token, revisiId);
}

function apiTundaSaveReviewSession(token, payload) {
  return new TundaBusinessService().saveReviewSession(token, payload);
}

function apiTundaGenerateXml(token, payload) {
  return new TundaBusinessService().generateGoAmlXml(token, payload);
}

function apiTundaSaveXmlToDrive(token, payload) {
  return new TundaBusinessService().saveXmlToDrive(token, payload);
}

/* ============================================================================
   6. REGULATORY REPORTS (RISK RATING CUSTOMER, LTKT / CTR, LTKL / IFTI)
   ============================================================================ */

function apiRegReportsSyncBundle(token, forceRefresh) {
  return new RegReportsBusinessService().syncBundle(token, forceRefresh);
}

/** Optional: run once from Apps Script editor to prepare hiPRISM tab headers (CTR, IFTI, Risk_Rating — 0 dummy rows). */
function setupRegReportsSpreadsheet() {
  return RegReportsRepository.setupSpreadsheet();
}

/* ============================================================================
   7. ADVISORY MODULE ENDPOINTS (Log Kajian AML-CFT & Log Due Diligence)
   ============================================================================ */

function apiAdvisorySyncBundle(token, forceRefresh) {
  return new AdvisoryBusinessService().syncBundle(token, forceRefresh);
}

function apiAdvisorySaveKajian(token, payload) {
  return new AdvisoryBusinessService().saveKajian(token, payload);
}

function apiAdvisorySaveDueDiligence(token, payload) {
  return new AdvisoryBusinessService().saveDueDiligence(token, payload);
}

function apiAdvisoryUpdateStatus(token, payload) {
  return new AdvisoryBusinessService().updateStatus(token, payload);
}

/** Optional: run once from Apps Script editor to prepare Advisory tab headers (Log Kajian & Log Due Dilligence — 0 dummy rows). */
function setupAdvisorySpreadsheet() {
  return AdvisoryRepository.setupSpreadsheet();
}

/* ============================================================================
   8. OFFICE MIGRATION & MAINTENANCE (run manually from the Apps Script editor)
   ============================================================================ */

/**
 * Alias utama setup: membuat seluruh tab & header resmi di semua 7 Google Sheet
 * tanpa memasukkan 1 baris pun data dummy (aman dijalankan berulang kali).
 */
function setupAllPortalSheets() {
  return setupPortalDatabase();
}

/**
 * Helper Migrasi Cepat Kantor (@hibank.co.id):
 * Otomatis membuat 1 Folder Drive utama + 3 subfolder (BA PDF, IASC, BA Cabang) + 7 Google Sheet kosong baru
 * di akun Google Workspace kantor, lalu mencetak blok `PRODUCTION_RESOURCE_IDS` siap copy-paste
 * ke `Backend_Core_PortalConfig.gs`.
 */
function createOfficeSpreadsheets() {
  const rootFolder = DriveApp.createFolder('HiPortal AML-CFT — PT Bank Hibank Indonesia');
  const baFolder = rootFolder.createFolder('Arsip Berita Acara Tunda (PDF)');
  const iascFolder = rootFolder.createFolder('Folder Utama Penundaan (IASC)');
  const cabangBaFolder = rootFolder.createFolder('Berita Acara Kantor Cabang (Tunda)');

  const makeSheet = function (name) {
    const ss = SpreadsheetApp.create(name);
    try {
      const f = DriveApp.getFileById(ss.getId());
      f.moveTo(rootFolder);
    } catch (e) { /* keep in Drive root if move restricted */ }
    return ss.getId();
  };

  const created = {
    ADMIN_USERS_SHEET_ID: makeSheet('HiPortal — 01. Users & Audit Log'),
    KORESPONDENSI_SHEET_ID: makeSheet('HiPortal — 02. Korespondensi (Logbook & Master Kantor)'),
    KORESPONDENSI_MEMO_SHEET_ID: makeSheet('HiPortal — 03. Korespondensi Register Nomor Memo'),
    PENGKINIAN_SHEET_ID: makeSheet('HiPortal — 04. Pengkinian Data (Master & 14 Cabang)'),
    TUNDA_SHEET_ID: makeSheet('HiPortal — 05. Tunda IASC (Penundaan & Berita Acara)'),
    TUNDA_BERITA_ACARA_FOLDER_ID: baFolder.getId(),
    TUNDA_ROOT_FOLDER_IASC_ID: iascFolder.getId(),
    TUNDA_CABANG_BA_FOLDER_ID: cabangBaFolder.getId(),
    HIPRISM_REG_REPORTS_SHEET_ID: makeSheet('HiPortal — 06. hiPRISM (Risk Rating, CTR, IFTI)'),
    ADVISORY_SHEET_ID: makeSheet('HiPortal — 07. Advisory (Log Kajian & Due Diligence)')
  };

  // Blok LENGKAP (semua key) agar aman ditempel menimpa blok lama: key yang tidak bisa dibuat otomatis
  // (template Google Docs & sheet register milik unit lain) tetap memakai nilai sekarang + ditandai.
  const ids = {};
  const lines = [];
  Object.keys(PRODUCTION_RESOURCE_IDS).forEach(function (key) {
    const isNew = Object.prototype.hasOwnProperty.call(created, key);
    ids[key] = isNew ? created[key] : PRODUCTION_RESOURCE_IDS[key];
    lines.push('  ' + key + ": '" + ids[key] + "'," + (isNew ? '' : '  // <- MANUAL: ganti dengan ID milik kantor'));
  });
  const block = 'const PRODUCTION_RESOURCE_IDS = Object.freeze({\n' + lines.join('\n').replace(/,(\s*(?:\/\/[^\n]*)?)$/, '$1') + '\n});';

  Logger.log('=== 7 SPREADSHEET & 3 FOLDER KANTOR BERHASIL DIBUAT ===');
  Logger.log('Folder Utama: ' + rootFolder.getUrl());
  Logger.log('Salin SELURUH blok berikut untuk menggantikan blok PRODUCTION_RESOURCE_IDS di Backend_Core_PortalConfig.gs:\n\n' + block);
  Logger.log('Key bertanda MANUAL (template Google Docs Tunda, Register BMKPT, Log Cabang) tidak bisa dibuat otomatis — ganti dengan ID file kantor.');
  return ids;
}

/**
 * Moves old audit events from "Audit_Log" to "Audit_Log_Archive", keeping the newest
 * 20.000 rows in the live sheet so writes and the admin panel stay fast. Nothing is deleted.
 */
function maintenanceArchiveAuditLog() {
  const res = AuditLogRepository.archiveOldRows(AUDIT_KEEP_LIVE_ROWS);
  Logger.log(JSON.stringify(res));
  return res;
}

/** Optional: run once to archive automatically every Sunday at 02:00 (Asia/Jakarta). */
function installAuditLogMaintenanceTrigger() {
  const fn = 'maintenanceArchiveAuditLog';
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(fn).timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
  Logger.log('Trigger mingguan ' + fn + ' terpasang.');
}
