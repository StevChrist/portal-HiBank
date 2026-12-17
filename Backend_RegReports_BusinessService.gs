/**
 * Backend_RegReports_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.2.0 OOP Architecture)
 *
 * OOP Role: RBAC-Guarded Business Service for Regulatory Dashboard Modules
 * - Serves Risk Rating Customer (Risk_Rating), LTKT (CTR), and LTKL (IFTI) in a single fast SyncBundle
 * - Strictly scopes returned datasets to the authenticated user's permitted assignments
 */

class RegReportsBusinessService {
  constructor() {
    this.authService = new AuthenticationService();
  }

  getPermittedModules(user) {
    if (!user) return [];
    if (user.isAdmin || user.isExecutive) return ['RISK_RATING', 'LTKT', 'LTKL'];
    const map = user.assignments || {};
    const allowed = [];
    if (map.RISK_RATING && map.RISK_RATING.length) allowed.push('RISK_RATING');
    if (map.LTKT && map.LTKT.length) allowed.push('LTKT');
    if (map.LTKL && map.LTKL.length) allowed.push('LTKL');
    return allowed;
  }

  syncBundle(token, forceRefresh) {
    const auth = this.authService.validateSession(token);
    if (!auth.ok) return { ok: false, message: auth.message };

    const allowed = this.getPermittedModules(auth.user);
    if (!allowed.length) {
      return { ok: false, message: 'Akses ditolak. Akun Anda tidak memiliki akses ke Risk Rating, LTKT, atau LTKL.' };
    }

    const bundle = RegReportsRepository.loadBundle(Boolean(forceRefresh));
    return {
      ok: true,
      storageMode: bundle.storageMode,
      spreadsheetId: bundle.spreadsheetId || '',
      spreadsheetUrl: bundle.spreadsheetUrl || '',
      allowedModules: allowed,
      syncedAt: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH:mm') + ' WIB',
      riskRating: allowed.indexOf('RISK_RATING') !== -1 ? bundle.riskRating : null,
      ctr: allowed.indexOf('LTKT') !== -1 ? bundle.ctr : null,
      ifti: allowed.indexOf('LTKL') !== -1 ? bundle.ifti : null
    };
  }
}
