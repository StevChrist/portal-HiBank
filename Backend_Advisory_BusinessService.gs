/**
 * Backend_Advisory_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.3.0 OOP Architecture)
 *
 * OOP Role: RBAC-Guarded Business Service for Assignment "Advisory"
 * - syncBundle(token, forceRefresh): serves Log Kajian + Log Due Diligence in 1 fast call
 * - saveKajian(token, payload): Maker/Admin creates a new Kajian AML-CFT row
 * - saveDueDiligence(token, payload): Maker/Admin creates a new Due Diligence (KYV/KYP/KYE) row
 * - updateStatus(token, payload): Maker/Reviewer/Admin updates Done / Inprogress status & memo/link details
 */

class AdvisoryBusinessService {
  constructor() {
    this.authService = new AuthenticationService();
  }

  hasRole(user, allowedRoles) {
    if (!user) return false;
    if (user.isAdmin) return true;
    if (user.isExecutive && allowedRoles.indexOf('VIEW') !== -1) return true;
    const roles = (user.assignments && user.assignments.ADVISORY) ? user.assignments.ADVISORY : [];
    for (let i = 0; i < allowedRoles.length; i++) {
      if (roles.indexOf(allowedRoles[i]) !== -1) return true;
    }
    return false;
  }

  syncBundle(token, forceRefresh) {
    const auth = this.authService.validateSession(token);
    if (!auth.ok) return { ok: false, message: auth.message };
    if (!this.hasRole(auth.user, ['MAKER', 'REVIEWER', 'VIEW'])) {
      return { ok: false, message: 'Akses ditolak. Akun Anda tidak memiliki assignment Advisory.' };
    }
    const bundle = AdvisoryRepository.loadBundle(Boolean(forceRefresh));
    return {
      ok: true,
      storageMode: bundle.storageMode,
      spreadsheetId: bundle.spreadsheetId,
      spreadsheetUrl: bundle.spreadsheetUrl,
      syncedAt: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd MMM yyyy, HH:mm') + ' WIB',
      kajian: bundle.kajian,
      dueDiligence: bundle.dueDiligence
    };
  }

  saveKajian(token, payload) {
    const auth = this.authService.validateSession(token);
    if (!auth.ok) return { ok: false, message: auth.message };
    if (!this.hasRole(auth.user, ['MAKER'])) {
      return { ok: false, message: 'Hanya Maker / Admin Advisory yang dapat menambahkan Log Kajian.' };
    }
    const p = payload || {};
    const judul = String(p.judulMemo || '').trim();
    if (!judul) return { ok: false, message: 'Judul Memo wajib diisi.' };

    const rec = AdvisoryRepository.appendKajian({
      tanggalEmail: AdvisoryFormatter.parseDateToIso(p.tanggalEmail) || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd'),
      permintaanBy: String(p.permintaanBy || 'Email').trim(),
      divisi: String(p.divisi || '').trim(),
      pic: String(p.pic || '').trim(),
      jenisDokumen: AdvisoryFormatter.normalizeKajianCategory(p.jenisDokumen),
      progress: AdvisoryFormatter.normalizeProgress(p.progress || 'Inprogress'),
      deadline: AdvisoryFormatter.parseDateToIso(p.deadline),
      linkPermintaan: String(p.linkPermintaan || '').trim(),
      linkPendukung: String(p.linkPendukung || '').trim(),
      picAml: String(p.picAml || auth.user.fullName || 'AML').trim(),
      linkDraftMemo: String(p.linkDraftMemo || '').trim(),
      tanggalMemo: AdvisoryFormatter.parseDateToIso(p.tanggalMemo),
      noMemo: String(p.noMemo || '').trim(),
      judulMemo: judul,
      fileMemo: String(p.fileMemo || '').trim()
    });

    AuditLogRepository.write('ADVISORY_KAJIAN_SAVED', auth.user.username, 'ADVISORY', 'Saved ' + rec.id + ' (' + rec.jenisDokumen + ')');
    return { ok: true, message: 'Log Kajian ' + rec.id + ' berhasil disimpan.', record: rec };
  }

  saveDueDiligence(token, payload) {
    const auth = this.authService.validateSession(token);
    if (!auth.ok) return { ok: false, message: auth.message };
    if (!this.hasRole(auth.user, ['MAKER'])) {
      return { ok: false, message: 'Hanya Maker / Admin Advisory yang dapat menambahkan Log Due Diligence.' };
    }
    const p = payload || {};
    const detail = String(p.detail || '').trim();
    if (!detail) return { ok: false, message: 'Detail pengecekan Due Diligence wajib diisi.' };

    const rec = AdvisoryRepository.appendDueDiligence({
      jenis: AdvisoryFormatter.normalizeDdJenis(p.jenis),
      tanggalPermintaan: AdvisoryFormatter.parseDateToIso(p.tanggalPermintaan) || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd'),
      tanggalTindakLanjut: AdvisoryFormatter.parseDateToIso(p.tanggalTindakLanjut),
      jumlahData: Math.max(0, AdvisoryFormatter.parseIntSafe(p.jumlahData)),
      dttot: Math.max(0, AdvisoryFormatter.parseIntSafe(p.dttot)),
      pspm: Math.max(0, AdvisoryFormatter.parseIntSafe(p.pspm)),
      pep: Math.max(0, AdvisoryFormatter.parseIntSafe(p.pep)),
      amlNews: Math.max(0, AdvisoryFormatter.parseIntSafe(p.amlNews)),
      linkHasil: String(p.linkHasil || '').trim(),
      status: AdvisoryFormatter.normalizeProgress(p.status || 'Inprogress'),
      detail: detail
    });

    AuditLogRepository.write('ADVISORY_DD_SAVED', auth.user.username, 'ADVISORY', 'Saved ' + rec.id + ' (' + rec.jenis + ')');
    return { ok: true, message: 'Log Due Diligence ' + rec.id + ' berhasil disimpan.', record: rec };
  }

  updateStatus(token, payload) {
    const auth = this.authService.validateSession(token);
    if (!auth.ok) return { ok: false, message: auth.message };
    if (!this.hasRole(auth.user, ['MAKER', 'REVIEWER'])) {
      return { ok: false, message: 'Akses ditolak. Hanya Maker/Reviewer Advisory yang dapat memperbarui status.' };
    }
    const p = payload || {};
    const type = String(p.type || '').toUpperCase();
    const id = String(p.id || '').trim();
    const nextStatus = AdvisoryFormatter.normalizeProgress(p.status);
    let updated = null;
    if (type === 'KAJIAN') {
      updated = AdvisoryRepository.updateKajianStatus(id, nextStatus, {
        tanggalMemo: p.tanggalMemo,
        noMemo: p.noMemo,
        fileMemo: p.fileMemo
      });
    } else if (type === 'DD') {
      updated = AdvisoryRepository.updateDdStatus(id, nextStatus, {
        tanggalTindakLanjut: p.tanggalTindakLanjut,
        linkHasil: p.linkHasil
      });
    }
    if (!updated) return { ok: false, message: 'Data Advisory ' + id + ' tidak ditemukan.' };
    AuditLogRepository.write('ADVISORY_STATUS_UPDATED', auth.user.username, 'ADVISORY', type + ' ' + id + ' -> ' + nextStatus);
    return { ok: true, message: 'Status ' + id + ' diperbarui menjadi ' + nextStatus + '.', record: updated };
  }
}
