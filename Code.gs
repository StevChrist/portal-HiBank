/**
 * Code.gs
 * HiPortal — PT Bank Hibank Indonesia (v3.1.0 OOP Architecture)
 *
 * OOP Role: Thin Web App Entrypoint & Public RPC Controller
 * - Serves Index.html and evaluates HTML partial includes
 * - Delegates google.script.run API endpoints to Backend OOP Service classes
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
 * Bootstrap data is rendered straight into the page to avoid an extra round-trip on load.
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
  return new AuthenticationService().login(d.identifier, d.password, d.device);
}

function apiLoginSso(device) {
  return new AuthenticationService().loginWithSso(device);
}

function apiValidateSession(token, device) {
  return new AuthenticationService().resumeSession(token, device);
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
  return PortalLock.run('USERS', function () {
    return new AuthenticationService().changeOwnPassword(token, d.currentPassword, d.newPassword);
  });
}

function apiHomeListBanners(token) {
  return new HomeBannerService().list(token);
}

function apiHomeSetBannerFolder(token, link) {
  return PortalLock.run('HOME_BANNER', function () {
    return new HomeBannerService().setFolder(token, link);
  });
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
  return PortalLock.run('USERS', function () {
    return new UserAdminService().registerUser(token, payload);
  });
}

function apiAdminUpdateUserAccess(token, targetUserId, accessType, assignments, branchScope, email) {
  return PortalLock.run('USERS', function () {
    return new UserAdminService().updateUserAccess(token, targetUserId, accessType, assignments, branchScope, email);
  });
}

function apiAdminUpdateUserPassword(token, targetUserId, mode, customPassword) {
  return PortalLock.run('USERS', function () {
    return new UserAdminService().updateUserPassword(token, targetUserId, mode, customPassword);
  });
}

function apiAdminToggleUserStatus(token, targetUserId, nextStatus) {
  return PortalLock.run('USERS', function () {
    return new UserAdminService().toggleUserStatus(token, targetUserId, nextStatus);
  });
}

function apiAdminDeleteUser(token, targetUserId) {
  return PortalLock.run('USERS', function () {
    return new UserAdminService().deleteUser(token, targetUserId);
  });
}

/* ============================================================================
   3. KORESPONDENSI MODULE ENDPOINTS
   ============================================================================ */

function apiKoresSyncBundle(token) {
  return new KorespondensiBusinessService().syncBundle(token);
}

function apiKoresSaveEntry(token, payload) {
  return new KorespondensiBusinessService().saveEntry(token, payload);
}

function apiKoresPeekMemoNumber(token, fresh) {
  return new KorespondensiBusinessService().peekMemoNumber(token, fresh);
}

function apiKoresGetPdfLibrary(token) {
  return new KorespondensiBusinessService().getPdfLibrary(token);
}

function apiKoresSaveMasterKantor(token, payload) {
  return PortalLock.run('KORES_MASTER', function () {
    return new KorespondensiBusinessService().saveMasterKantor(token, payload);
  });
}

function apiKoresDeleteMasterKantor(token, kantorId) {
  return PortalLock.run('KORES_MASTER', function () {
    return new KorespondensiBusinessService().deleteMasterKantor(token, kantorId);
  });
}

function apiKoresSubmitFinalDelivery(token, logId, tanggalPengiriman) {
  return PortalLock.run('KORES', function () {
    return new KorespondensiBusinessService().submitFinalDelivery(token, logId, tanggalPengiriman);
  });
}

function apiKoresSubmitReviewDecision(token, payload) {
  return PortalLock.run('KORES', function () {
    return new KorespondensiBusinessService().submitReviewDecision(token, payload);
  });
}

/* ============================================================================
   4. PENGKINIAN DATA MODULE ENDPOINTS (Sheets API v4 + Auto-Save & Reset 24h)
   ============================================================================ */

function apiPengkinianSyncBundle(token, forceRefresh) {
  return new PengkinianBusinessService().syncBundle(token, forceRefresh);
}

function apiPengkinianLoadBranchRecords(token, branchOrPayload) {
  return new PengkinianBusinessService().loadBranchRecords(token, branchOrPayload);
}

/** Tiap cabang punya antrean sendiri, jadi antar cabang tidak saling menunggu. */
function pengkinianLockName(payload) {
  return 'PENGKINIAN_' + PengkinianDataRepository.normalizeBranchName((payload && payload.cabang) || '');
}

function apiPengkinianSaveStep(token, payload) {
  return PortalLock.run(pengkinianLockName(payload), function () {
    return new PengkinianBusinessService().saveStepChoice(token, payload);
  });
}

function apiPengkinianResetStep(token, payload) {
  return PortalLock.run(pengkinianLockName(payload), function () {
    return new PengkinianBusinessService().resetStepChoice(token, payload);
  });
}

function apiPengkinianLogResult(token, payload) {
  return PortalLock.run(pengkinianLockName(payload), function () {
    return new PengkinianBusinessService().saveStepChoice(token, payload);
  });
}

function apiPengkinianEditStatus(token, payload) {
  return PortalLock.run(pengkinianLockName(payload), function () {
    return new PengkinianBusinessService().resetStepChoice(token, payload);
  });
}

/* ============================================================================
   5. TUNDA MODULE ENDPOINTS (hiTunda / IASC)
   ============================================================================ */

function apiTundaSyncBundle(token) {
  return new TundaBusinessService().syncBundle(token);
}

function apiTundaQueryEditor(token, params) {
  return new TundaBusinessService().queryEditor(token, params);
}

function apiTundaSaveEditor(token, changes) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().saveEditor(token, changes);
  });
}

function apiTundaSaveJustifikasiQa(token, payload) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().saveJustifikasiQa(token, payload);
  });
}

function apiTundaSyncBeritaAcara(token) {
  return new TundaBusinessService().syncBeritaAcara(token);
}

function apiTundaDownloadBaPdf(token, fileId) {
  return new TundaBusinessService().downloadBeritaAcaraPdf(token, fileId);
}

function apiTundaLookupSourceCsv(token, csvContent) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().lookupSourceDataCsv(token, csvContent);
  });
}

function apiTundaAddKertasKerja(token, payload) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().addKertasKerjaEntry(token, payload);
  });
}

function apiTundaSyncRegisterBmkpt(token, payload) {
  return PortalLock.run('TUNDA_BMKPT', function () {
    return new TundaBusinessService().syncRegisterBmkpt(token, payload);
  });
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
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().saveRevisi(token, payload);
  });
}

function apiTundaMarkRevisiDone(token, revisiId) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().markRevisiDone(token, revisiId);
  });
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
  return PortalLock.run('ADVISORY', function () {
    return new AdvisoryBusinessService().saveKajian(token, payload);
  });
}

function apiAdvisorySaveDueDiligence(token, payload) {
  return PortalLock.run('ADVISORY', function () {
    return new AdvisoryBusinessService().saveDueDiligence(token, payload);
  });
}

function apiAdvisoryUpdateStatus(token, payload) {
  return PortalLock.run('ADVISORY', function () {
    return new AdvisoryBusinessService().updateStatus(token, payload);
  });
}

function setupAdvisorySpreadsheet() {
  return AdvisoryRepository.setupSpreadsheet();
}

/* ============================================================================
   8. OFFICE MIGRATION & MAINTENANCE
   ============================================================================ */

function setupAllPortalSheets() {
  return setupPortalDatabase();
}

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
    } catch (e) {}
    return ss.getId();
  };

  const created = {
    ADMIN_USERS_SHEET_ID: makeSheet('HiPortal — 01. Users & Audit Log'),
    KORESPONDENSI_SHEET_ID: makeSheet('HiPortal — 02. Korespondensi (Logbook & Master Kantor)'),
    KORESPONDENSI_MEMO_SHEET_ID: makeSheet('HiPortal — 03. Korespondensi Register Nomor Memo'),
    PENGKINIAN_SHEET_ID: makeSheet('HiPortal — 04. Pengkinian Data (Summary)'),
    TUNDA_SHEET_ID: makeSheet('HiPortal — 05. Tunda IASC (Penundaan & Berita Acara)'),
    TUNDA_BERITA_ACARA_FOLDER_ID: baFolder.getId(),
    TUNDA_ROOT_FOLDER_IASC_ID: iascFolder.getId(),
    TUNDA_CABANG_BA_FOLDER_ID: cabangBaFolder.getId(),
    HIPRISM_REG_REPORTS_SHEET_ID: makeSheet('HiPortal — 06. hiPRISM (Risk Rating, CTR, IFTI)'),
    ADVISORY_SHEET_ID: makeSheet('HiPortal — 07. Advisory (Log Kajian & Due Diligence)')
  };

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
  return ids;
}

function maintenanceArchiveAuditLog() {
  const res = AuditLogRepository.archiveOldRows(AUDIT_KEEP_LIVE_ROWS);
  Logger.log(JSON.stringify(res));
  return res;
}

function installAuditLogMaintenanceTrigger() {
  const fn = 'maintenanceArchiveAuditLog';
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(fn).timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
  Logger.log('Trigger mingguan ' + fn + ' terpasang.');
}
