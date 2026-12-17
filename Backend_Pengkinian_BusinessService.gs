/**
 * Backend_Pengkinian_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Pengkinian Data Business Service (Role-Split: Review View-Only vs Kantor Cabang Maker)
 * - syncBundle(): loads live rows across 14 branch tabs in 1 RPC + role capabilities
 * - logCallResult() / editCustomerStatus() / addAdhocTarget(): strictly guarded by KANTOR_CABANG (or ADMIN)
 *   and dual-synced to BOTH the specific branch tab AND Data_Pengkinian_AML master tab!
 * - Toolbar utilities: setupPengkinianDummyData, syncPengkinianBranchSheetsFromMaster, syncPengkinianMasterFromBranches
 */

class PengkinianBusinessService {
  constructor() {
    this.auth = new AuthenticationService();
    this.dataRepo = new PengkinianDataRepository();
  }

  syncBundle(token) {
    const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'DASHBOARD_ANY');
    if (!auth.ok) return auth;

    const user = auth.user;
    const eff = AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments);
    const roles = eff.PENGKINIAN_DATA || [];
    const canBranchMaker = user.isAdmin || roles.indexOf('KANTOR_CABANG') !== -1;
    const canReview = user.isAdmin || roles.indexOf('REVIEWER') !== -1 || roles.indexOf('VIEW') !== -1;
    const lockedBranch = (!user.isAdmin && user.branchScope) ? String(user.branchScope).trim() : '';

    let records = this.dataRepo.loadAll();
    if (lockedBranch) {
      records = records.filter(function (r) { return r.cabang === lockedBranch; });
    }

    return {
      ok: true,
      syncedAt: new Date().toISOString(),
      currentUserName: user.fullName || user.username,
      capabilities: {
        canDashboard: true,
        canReview: canReview,
        canBranchMaker: canBranchMaker,
        lockedBranch: lockedBranch
      },
      config: {
        branches: lockedBranch ? [lockedBranch] : PENGKINIAN_CONFIG.BRANCHES,
        allBranches: PENGKINIAN_CONFIG.BRANCHES,
        branchRegions: PENGKINIAN_CONFIG.BRANCH_REGIONS,
        quickNotes: PENGKINIAN_CONFIG.QUICK_NOTES
      },
      params: Object.assign({}, PENGKINIAN_CONFIG.DEFAULT_PARAMS),
      records: records
    };
  }

  logCallResult(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'KANTOR_CABANG');
    if (!auth.ok) return auth;

    const d = payload || {};
    const id = String(d.id || '').trim();
    const stepNumber = Number(d.stepNumber || 1);
    const resultType = String(d.resultType || '').trim();
    const keterangan = String(d.keterangan || '').trim();

    if (!id) return { ok: false, code: 'VALIDATION_ERROR', message: 'ID Nasabah tidak valid.' };
    if (stepNumber < 1 || stepNumber > 3) return { ok: false, code: 'VALIDATION_ERROR', message: 'Step panggilan harus 1, 2, atau 3.' };
    if (resultType !== 'Contactable' && resultType !== 'Uncontactable') {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Hasil panggilan harus Contactable atau Uncontactable.' };
    }
    if (!keterangan) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Keterangan Panggilan wajib diisi sebelum menyimpan!' };
    }

    const records = this.dataRepo.loadAll();
    const target = records.find(function (r) { return r.id === id; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Data nasabah tidak ditemukan.' };
    if (!auth.user.isAdmin && auth.user.branchScope && target.cabang !== auth.user.branchScope) {
      return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun cabang Anda hanya dapat memperbarui data milik ' + auth.user.branchScope + '.' };
    }

    if (stepNumber === 1) { target.p1 = resultType; target.p1Note = keterangan; }
    else if (stepNumber === 2) { target.p2 = resultType; target.p2Note = keterangan; }
    else { target.p3 = resultType; target.p3Note = keterangan; }

    let msg = '';
    if (resultType === 'Contactable') {
      target.status = 'Done'; target.nextStep = 0;
      msg = 'Panggilan ke-' + stepNumber + ' Contactable untuk ' + target.nama + ' dicatat. Status: Selesai (Done).';
    } else if (stepNumber >= 3) {
      target.status = 'Done'; target.nextStep = 0;
      msg = 'Panggilan ke-3 Uncontactable (Best Effort 3x) dicatat. Status otomatis Selesai (Done).';
    } else {
      target.status = 'In Progress'; target.nextStep = stepNumber + 1;
      msg = 'Panggilan ke-' + stepNumber + ' Uncontactable dicatat. Lanjut ke Panggilan ' + (stepNumber + 1) + '.';
    }
    target.timestamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    this.dataRepo.updateCustomerInBranchAndMaster(target);
    AuditLogRepository.write('PENGKINIAN_CALL_LOGGED', auth.user.username, 'PENGKINIAN_DATA:KANTOR_CABANG', target.id + ' (' + target.cabang + ') P' + stepNumber + '=' + resultType + ' -> ' + target.status);
    return { ok: true, record: target, message: msg };
  }

  editCustomerStatus(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'KANTOR_CABANG');
    if (!auth.ok) return auth;

    const d = payload || {};
    const id = String(d.id || '').trim();
    const editAction = String(d.editAction || '').trim();
    const records = this.dataRepo.loadAll();
    const target = records.find(function (r) { return r.id === id; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Nasabah tidak ditemukan.' };
    if (!auth.user.isAdmin && auth.user.branchScope && target.cabang !== auth.user.branchScope) {
      return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun cabang Anda hanya dapat mengubah status data milik ' + auth.user.branchScope + '.' };
    }

    let msg = '';
    if (editAction === 'reset_all') {
      target.p1 = '-'; target.p1Note = '';
      target.p2 = '-'; target.p2Note = '';
      target.p3 = '-'; target.p3Note = '';
      target.status = 'Pending'; target.nextStep = 1;
      msg = 'Riwayat panggilan ' + target.nama + ' berhasil di-reset total ke Pending.';
    } else if (editAction === 'cancel_last') {
      if (target.p3 && target.p3 !== '-') { target.p3 = '-'; target.p3Note = ''; target.status = 'In Progress'; target.nextStep = 3; msg = 'Pengkinian 3 dibatalkan.'; }
      else if (target.p2 && target.p2 !== '-') { target.p2 = '-'; target.p2Note = ''; target.status = 'In Progress'; target.nextStep = 2; msg = 'Pengkinian 2 dibatalkan.'; }
      else if (target.p1 && target.p1 !== '-') { target.p1 = '-'; target.p1Note = ''; target.status = 'Pending'; target.nextStep = 1; msg = 'Pengkinian 1 dibatalkan.'; }
      else return { ok: false, code: 'INVALID_STATE', message: 'Belum ada riwayat panggilan untuk dibatalkan.' };
    } else if (editAction === 'set_done') {
      target.status = 'Done'; target.nextStep = 0;
      msg = 'Status ' + target.nama + ' diubah manual menjadi Selesai (Done).';
    } else {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Tindakan edit tidak dikenal.' };
    }

    target.timestamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    this.dataRepo.updateCustomerInBranchAndMaster(target);
    AuditLogRepository.write('PENGKINIAN_STATUS_EDITED', auth.user.username, 'PENGKINIAN_DATA:KANTOR_CABANG', target.id + ' -> ' + editAction + ' (' + target.status + ')');
    return { ok: true, record: target, message: msg };
  }

  addAdhocTarget(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'KANTOR_CABANG');
    if (!auth.ok) return auth;

    const d = payload || {};
    const lockedBranch = (!auth.user.isAdmin && auth.user.branchScope) ? String(auth.user.branchScope).trim() : '';
    const cabang = lockedBranch || String(d.cabang || '').trim();
    if (lockedBranch && d.cabang && String(d.cabang).trim() !== lockedBranch) {
      return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun cabang Anda hanya dapat menerbitkan Ad-hoc untuk ' + lockedBranch + '.' };
    }
    const tipe = String(d.tipe || 'Individu').trim() === 'Korporasi' ? 'Korporasi' : 'Individu';
    const nama = String(d.nama || '').trim();
    const identitas = String(d.identitas || '').trim();
    const jenisId = String(d.jenisId || 'KTP').trim();
    const alasan = String(d.alasan || '').trim();

    if (!cabang || !nama || !identitas || !alasan) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Cabang, Nama Nasabah, Nomor Identitas, dan Alasan Ad-hoc wajib diisi.' };
    }

    const existing = this.dataRepo.loadAll();
    let maxAdhoc = 1000;
    existing.forEach(function (r) {
      const m = /^HB-ADHOC-(\d+)$/i.exec(String(r.id || ''));
      if (m) { const n = parseInt(m[1], 10); if (n > maxAdhoc) maxAdhoc = n; }
    });
    const newId = 'HB-ADHOC-' + (maxAdhoc + 1);
    const todayIso = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    const record = {
      id: newId, cabang: cabang, tipe: tipe, nama: nama, rawIdNum: identitas, jenisId: jenisId,
      identitas: identitas + ' (' + jenisId + ')', tglLahirBerdiri: '-', jabatan: '-', namaIbuKandung: '-',
      penghasilan: '-', pekerjaanSumberDana: '-', bidangUsaha: '-', risiko: 'High', tujuanDana: '-',
      beneficialOwner: '-', alasan: alasan, p1: '-', p1Note: '', p2: '-', p2Note: '', p3: '-', p3Note: '',
      status: 'Pending', nextStep: 1, isAdhoc: true, timestamp: todayIso,
      region: PENGKINIAN_CONFIG.BRANCH_REGIONS[cabang] || 'LAINNYA'
    };

    this.dataRepo.appendCustomerToBranchAndMaster(record);
    AuditLogRepository.write('PENGKINIAN_ADHOC_CREATED', auth.user.username, 'PENGKINIAN_DATA:KANTOR_CABANG', newId + ' — ' + nama + ' (' + cabang + ')');
    return { ok: true, record: record, message: 'Target Ad-hoc ' + nama + ' (' + newId + ') berhasil diterbitkan ke ' + cabang + '.' };
  }
}

/* --- Apps Script Editor Toolbar Utilities --- */
function setupPengkinianDummyData() {
  const repo = new PengkinianDataRepository();
  const dummy70 = PengkinianDummySeeder.buildDummy70();
  repo.saveAll(dummy70);
  const branchTabs = repo.writeBranchSheets(dummy70, true);
  const ss = repo.repo.getSpreadsheet();
  Logger.log('=== PENGKINIAN DATA DUMMY & 14 SHEET CABANG READY ===');
  Logger.log('Spreadsheet  : ' + (ss ? ss.getName() + ' (' + ss.getUrl() + ')' : 'ScriptProperties'));
  Logger.log('Master Tab   : ' + PENGKINIAN_CONFIG.SHEET_NAME + ' (' + dummy70.length + ' nasabah)');
  Logger.log('Sheet Cabang : ' + branchTabs + ' tab KC/KCP dibuat (1 cabang = 1 sheet)');
  AuditLogRepository.write('PENGKINIAN_SEEDED', 'system', 'ADMIN', 'Seeded 70 dummy rows into Data_Pengkinian_AML + ' + branchTabs + ' per-branch sheets');
  return { ok: true, count: dummy70.length, branchTabs: branchTabs, sheetUrl: ss ? ss.getUrl() : '' };
}

function syncPengkinianBranchSheetsFromMaster() {
  const repo = new PengkinianDataRepository();
  const masterRows = repo.repo.loadAll();
  const branchTabs = repo.writeBranchSheets(masterRows, true);
  Logger.log('Sinkronisasi selesai: ' + masterRows.length + ' baris dari ' + PENGKINIAN_CONFIG.SHEET_NAME + ' didistribusikan ke ' + branchTabs + ' sheet cabang.');
  return { ok: true, count: masterRows.length, branchTabs: branchTabs };
}

function syncPengkinianMasterFromBranches() {
  const repo = new PengkinianDataRepository();
  const liveRows = repo.syncMasterFromBranches();
  Logger.log('Konsolidasi selesai: ' + liveRows.length + ' baris dari 14 sheet cabang disatukan ke ' + PENGKINIAN_CONFIG.SHEET_NAME + '.');
  return { ok: true, count: liveRows.length };
}
