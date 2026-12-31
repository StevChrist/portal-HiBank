/**
 * Backend_Core_ModulAplikasi.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Pengirim kode halaman sesuai kebutuhan. Index hanya memuat kerangka portal; halaman tiap assignment
 * dikirim saat dibuka atau di latar belakang setelah login, dan hanya kepada user yang punya aksesnya.
 */
const MODUL_APLIKASI = Object.freeze({
  ADMIN: { file: ['Client_Admin_UserManagementStoreAndView'] },
  ADMIN_MAINTENANCE: { file: ['Module_Admin_MaintenanceView'] },
  KORESPONDENSI: {
    assignment: ['KORESPONDENSI'],
    file: ['Module_Korespondensi_ClientStoreAndAnalyticsEngine', 'Module_Korespondensi_DashboardAndExecutiveView', 'Module_Korespondensi_PdfAutofill',
      'Module_Korespondensi_MakerWorkpagesView', 'Module_Korespondensi_ReviewerQueueAndModalView']
  },
  PENGKINIAN_DATA: {
    assignment: ['PENGKINIAN_DATA'],
    file: ['Module_Pengkinian_ClientStoreAndAnalyticsEngine', 'Module_Pengkinian_DashboardAndExecutiveView', 'Module_Pengkinian_WorkpaperAndModalsView']
  },
  REG_REPORTS: {
    assignment: ['RISK_RATING', 'LTKT', 'LTKL'],
    file: ['Module_RegReports_ClientStoreAndAnalyticsEngine', 'Module_RegReports_DashboardsAndExecutiveView']
  },
  ADVISORY: {
    assignment: ['ADVISORY'],
    file: ['Module_Advisory_ClientStoreAndAnalyticsEngine', 'Module_Advisory_DashboardAndWorkpagesView']
  },
  TUNDA: {
    assignment: ['TUNDA'], role: ['MAKER', 'REVIEWER', 'VIEW'],
    file: ['Module_Tunda_ClientStoreAndAnalyticsEngine', 'Module_Tunda_DashboardAndExecutiveView']
  },
  TUNDA_ALAT: {
    assignment: ['TUNDA'], role: ['MAKER', 'REVIEWER', 'VIEW'],
    file: ['Module_Tunda_OperationalToolsView', 'Module_Tunda_AgingDanEditorView']
  },
  TUNDA_EMAIL: { assignment: ['TUNDA'], role: ['MAKER', 'REVIEWER'], file: ['Module_Tunda_EmailIascView'] },
  TUNDA_CABANG: { assignment: ['TUNDA'], file: ['Module_Tunda_LogCabangView'] }
});

function apiMuatModul(token, nama) {
  const check = new AuthenticationService().validateSession(token);
  if (!check.ok) return check;
  const user = check.user;
  const kunci = String(nama || '');
  const def = Object.prototype.hasOwnProperty.call(MODUL_APLIKASI, kunci) ? MODUL_APLIKASI[kunci] : null;
  if (!def) return { ok: false, message: 'Halaman tidak dikenal.' };

  let boleh = Boolean(user.isAdmin);
  if (!boleh && def.assignment) {
    const eff = AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments);
    boleh = user.isExecutive || def.assignment.some(function (id) {
      const roles = eff[id] || [];
      return def.role ? def.role.some(function (r) { return roles.indexOf(r) !== -1; }) : roles.length > 0;
    });
  }
  if (!boleh) return { ok: false, code: 'FORBIDDEN', message: 'Anda tidak memiliki akses ke halaman ini.' };

  return {
    ok: true, nama: kunci,
    skrip: def.file.map(function (f) {
      return include(f).replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');
    })
  };
}
