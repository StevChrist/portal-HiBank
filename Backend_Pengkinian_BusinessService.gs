/**
 * Backend_Pengkinian_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v3.1.0 Google Sheets API v4 Hybrid RAM + Safe Error Guard)
 *
 * OOP Role: Pengkinian Data Business Service
 * - syncBundle(): fast Dashboard sync from `Summary Pengkinian Data` via Sheets API v4
 * - loadBranchRecords(): fetches compact branch dataset in ~0.5-1.5s via `Sheets.Spreadsheets.Values.batchGet`
 *   with structured `try / catch` error reporting (never hangs silently!)
 * - saveStepChoice() & resetStepChoice(): fast targeted row update via `Sheets.Spreadsheets.Values.update`
 */

const PENGKINIAN_SUMMARY_CACHE_PREFIX = 'HIPORTAL_PD_SUMCUBE_V31_';

class PengkinianBusinessService {
  constructor() {
    this.auth = new AuthenticationService();
    this.dataRepo = new PengkinianDataRepository();
  }

  static clearSummaryCache(branchName) {
    try {
      const cache = CacheService.getScriptCache();
      cache.remove(PENGKINIAN_SUMMARY_CACHE_PREFIX + 'ALL');
      if (branchName) {
        cache.remove(PENGKINIAN_SUMMARY_CACHE_PREFIX + PengkinianDataRepository.normalizeBranchName(branchName));
      }
    } catch (e) {}
  }

  syncBundle(token, forceRefresh) {
    try {
      const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'DASHBOARD_ANY');
      if (!auth.ok) return auth;

      const user = auth.user;
      const eff = AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments);
      const roles = eff.PENGKINIAN_DATA || [];
      const canBranchMaker = user.isAdmin || roles.indexOf('KANTOR_CABANG') !== -1;
      const canReview = user.isAdmin || roles.indexOf('REVIEWER') !== -1 || roles.indexOf('VIEW') !== -1;
      const lockedBranch = (!user.isAdmin && user.branchScope)
        ? PengkinianDataRepository.normalizeBranchName(user.branchScope)
        : '';

      const cacheKey = PENGKINIAN_SUMMARY_CACHE_PREFIX + (lockedBranch || 'ALL');
      let cubeData = null;

      if (!forceRefresh) {
        try {
          const rawCached = CacheService.getScriptCache().get(cacheKey);
          if (rawCached) cubeData = JSON.parse(rawCached);
        } catch (e) {}
      }

      if (!cubeData) {
        cubeData = this.dataRepo.loadAnalyticsCubeFromSummary(lockedBranch);
        try {
          if (cubeData && cubeData.cube && cubeData.cube.length > 0) {
            CacheService.getScriptCache().put(cacheKey, JSON.stringify(cubeData), 300);
          }
        } catch (e) {}
      }

      const allowedBranches = lockedBranch ? [lockedBranch] : PENGKINIAN_CONFIG.BRANCHES;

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
          branches: allowedBranches,
          allBranches: allowedBranches,
          branchRegions: PENGKINIAN_CONFIG.BRANCH_REGIONS,
          callOptions: PENGKINIAN_CONFIG.CALL_OPTIONS,
          maxStepResets: PENGKINIAN_CONFIG.MAX_STEP_RESETS,
          resetWindowHours: 24
        },
        params: Object.assign({}, PENGKINIAN_CONFIG.DEFAULT_PARAMS),
        totalRecords: cubeData.totalRecords || 0,
        analyticsCube: cubeData.cube || [],
        records: []
      };
    } catch (err) {
      return {
        ok: false,
        code: 'SYNC_ERROR',
        message: 'Gagal memuat Summary Pengkinian Data: ' + (err && err.message ? err.message : String(err))
      };
    }
  }

  /**
   * Fast Sheets API v4 Branch Loader
   */
  loadBranchRecords(token, branchOrPayload) {
    try {
      const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'DASHBOARD_ANY');
      if (!auth.ok) return auth;

      const user = auth.user;
      const lockedBranch = (!user.isAdmin && user.branchScope)
        ? PengkinianDataRepository.normalizeBranchName(user.branchScope)
        : '';

      const isObj = branchOrPayload && typeof branchOrPayload === 'object';
      const reqBranchRaw = isObj ? branchOrPayload.branch : branchOrPayload;
      const targetBranch = lockedBranch || PengkinianDataRepository.normalizeBranchName(reqBranchRaw || PENGKINIAN_CONFIG.BRANCHES[0]);

      if (lockedBranch && reqBranchRaw && PengkinianDataRepository.normalizeBranchName(reqBranchRaw) !== lockedBranch) {
        return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun Anda hanya dapat melihat data cabang ' + lockedBranch + '.' };
      }

      return this.dataRepo.queryBranchFastV4(targetBranch, isObj ? branchOrPayload : {});
    } catch (err) {
      return {
        ok: false,
        code: 'BRANCH_LOAD_ERROR',
        message: 'Gagal membaca Google Sheet cabang: ' + (err && err.message ? err.message : String(err))
      };
    }
  }

  saveStepChoice(token, payload) {
    try {
      const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'KANTOR_CABANG');
      if (!auth.ok) return auth;

      const d = payload || {};
      const stepNumber = Number(d.stepNumber || 0);
      const choice = PengkinianDataRepository.normalizeCallChoice(d.choice || d.resultType);
      const reqBranch = PengkinianDataRepository.normalizeBranchName(d.cabang || '');
      const tipe = String(d.tipe || 'Individu').trim() === 'Korporasi' ? 'Korporasi' : 'Individu';
      const rowNo = Number(d.rowNo || 0);
      const customerId = String(d.id || '').trim();

      if (stepNumber !== 1 && stepNumber !== 2 && stepNumber !== 3) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Tahap pengkinian harus P1, P2, atau P3.' };
      }
      if (PENGKINIAN_CONFIG.CALL_OPTIONS.indexOf(choice) === -1) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Pilihan hasil pengkinian tidak valid.' };
      }

      const lockedBranch = (!auth.user.isAdmin && auth.user.branchScope)
        ? PengkinianDataRepository.normalizeBranchName(auth.user.branchScope)
        : '';
      const branchName = lockedBranch || reqBranch;
      if (!branchName) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Kantor cabang tidak valid.' };
      }
      if (lockedBranch && reqBranch && reqBranch !== lockedBranch) {
        return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun Anda terkunci untuk cabang ' + lockedBranch + '.' };
      }

      const rowCtx = this.dataRepo.openTargetCustomerRow(branchName, tipe, rowNo, customerId);
      if (!rowCtx.ok) return { ok: false, code: 'NOT_FOUND', message: rowCtx.message };

      const now = new Date();
      const nowMs = now.getTime();
      const current = rowCtx.entity;
      const cols = rowCtx.cols;
      const cellMap = rowCtx.cellMap;

      let p1 = current.p1, p2 = current.p2, p3 = current.p3;
      const m1 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet1], current.p1Ts, p1 !== '-', nowMs);
      const m2 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet2], current.p2Ts, p2 !== '-', nowMs);
      const m3 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet3], current.p3Ts, p3 !== '-', nowMs);

      if (stepNumber === 1) {
        if (p1 !== '-') {
          return { ok: false, code: 'LOCKED_STEP', message: 'P1 sudah terisi. Klik tombol Reset pada P1 jika ingin mengubah pilihan.' };
        }
        p1 = choice;
        m1.firstAt = m1.firstAt > 0 ? m1.firstAt : nowMs;
        m1.ts = PengkinianDataRepository.formatWibStepTimestamp(now);
      } else if (stepNumber === 2) {
        if (p1 === '-') {
          return { ok: false, code: 'SEQUENCE_ERROR', message: 'Pengkinian wajib dimulai dari P1 terlebih dahulu.' };
        }
        if (p1 === 'Berhasil' && p2 === '-') {
          return { ok: false, code: 'SEQUENCE_ERROR', message: 'P1 sudah Berhasil, tidak perlu mengisi P2.' };
        }
        if (p2 !== '-') {
          return { ok: false, code: 'LOCKED_STEP', message: 'P2 sudah terisi. Klik tombol Reset pada P2 jika ingin mengubah pilihan.' };
        }
        p2 = choice;
        m2.firstAt = m2.firstAt > 0 ? m2.firstAt : nowMs;
        m2.ts = PengkinianDataRepository.formatWibStepTimestamp(now);
      } else {
        if (p1 === '-' || p2 === '-') {
          return { ok: false, code: 'SEQUENCE_ERROR', message: 'Pengkinian P1 dan P2 wajib diselesaikan terlebih dahulu sebelum mengisi P3.' };
        }
        if (p1 === 'Berhasil' || p2 === 'Berhasil') {
          return { ok: false, code: 'SEQUENCE_ERROR', message: 'Pengkinian sudah Berhasil pada tahap sebelumnya.' };
        }
        if (p3 !== '-') {
          return { ok: false, code: 'LOCKED_STEP', message: 'P3 sudah terisi. Klik tombol Reset pada P3 jika ingin mengubah pilihan.' };
        }
        p3 = choice;
        m3.firstAt = m3.firstAt > 0 ? m3.firstAt : nowMs;
        m3.ts = PengkinianDataRepository.formatWibStepTimestamp(now);
      }

      const oldStatus = current.status;
      const oldMonthIdx = oldStatus === 'Berhasil' ? PengkinianDataRepository.parseMonthIndexFromTs(current.timestamp) : -1;

      const auto = PengkinianDataRepository.computeAutoStatus(p1, p2, p3, '');
      const combinedTs = PengkinianDataRepository.buildCombinedTimestamp(p1, m1.ts, p2, m2.ts, p3, m3.ts);
      const newMonthIdx = auto.status === 'Berhasil' ? PengkinianDataRepository.parseMonthIndexFromTs(combinedTs) : -1;

      const updatedEntity = this.dataRepo.writeStepColumnsToRow(rowCtx, {
        p1: p1,
        p2: p2,
        p3: p3,
        status: auto.status,
        timestamp: combinedTs,
        ket1: PengkinianDataRepository.encodeStepMeta(m1.firstAt, m1.count, p1 !== '-' ? m1.ts : ''),
        ket2: PengkinianDataRepository.encodeStepMeta(m2.firstAt, m2.count, p2 !== '-' ? m2.ts : ''),
        ket3: PengkinianDataRepository.encodeStepMeta(m3.firstAt, m3.count, p3 !== '-' ? m3.ts : '')
      });

      this.dataRepo.applySummaryDelta(
        branchName, current.region, tipe, current.risiko,
        oldStatus, oldMonthIdx, auto.status, newMonthIdx
      );
      PengkinianBusinessService.clearSummaryCache(branchName);

      AuditLogRepository.write(
        'PENGKINIAN_STEP_SAVED',
        auth.user.username,
        'PENGKINIAN_DATA:KANTOR_CABANG',
        current.id + ' (' + branchName + ' · ' + tipe + ') P' + stepNumber + '=' + choice + ' -> ' + auto.status
      );

      return {
        ok: true,
        record: updatedEntity,
        oldStatus: oldStatus,
        oldMonthIdx: oldMonthIdx,
        newStatus: auto.status,
        newMonthIdx: newMonthIdx,
        message: 'P' + stepNumber + ' (' + choice + ') untuk ' + current.nama + ' tersimpan otomatis. Status: ' + auto.status + '.'
      };
    } catch (err) {
      return {
        ok: false,
        code: 'SAVE_STEP_ERROR',
        message: 'Gagal menyimpan pengkinian: ' + (err && err.message ? err.message : String(err))
      };
    }
  }

  resetStepChoice(token, payload) {
    try {
      const auth = this.auth.requireAssignmentRole(token, 'PENGKINIAN_DATA', 'KANTOR_CABANG');
      if (!auth.ok) return auth;

      const d = payload || {};
      const stepNumber = Number(d.stepNumber || 0);
      const reqBranch = PengkinianDataRepository.normalizeBranchName(d.cabang || '');
      const tipe = String(d.tipe || 'Individu').trim() === 'Korporasi' ? 'Korporasi' : 'Individu';
      const rowNo = Number(d.rowNo || 0);
      const customerId = String(d.id || '').trim();

      if (stepNumber !== 1 && stepNumber !== 2 && stepNumber !== 3) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Pilih tahap P1, P2, atau P3 yang akan di-reset.' };
      }

      const lockedBranch = (!auth.user.isAdmin && auth.user.branchScope)
        ? PengkinianDataRepository.normalizeBranchName(auth.user.branchScope)
        : '';
      const branchName = lockedBranch || reqBranch;
      if (!branchName) {
        return { ok: false, code: 'VALIDATION_ERROR', message: 'Kantor cabang tidak valid.' };
      }
      if (lockedBranch && reqBranch && reqBranch !== lockedBranch) {
        return { ok: false, code: 'FORBIDDEN', message: 'Akses ditolak. Akun Anda terkunci untuk cabang ' + lockedBranch + '.' };
      }

      const rowCtx = this.dataRepo.openTargetCustomerRow(branchName, tipe, rowNo, customerId);
      if (!rowCtx.ok) return { ok: false, code: 'NOT_FOUND', message: rowCtx.message };

      const nowMs = Date.now();
      const current = rowCtx.entity;
      const cols = rowCtx.cols;
      const cellMap = rowCtx.cellMap;

      let p1 = current.p1, p2 = current.p2, p3 = current.p3;
      const m1 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet1], current.p1Ts, p1 !== '-', nowMs);
      const m2 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet2], current.p2Ts, p2 !== '-', nowMs);
      const m3 = PengkinianDataRepository.parseStepMeta(cellMap[cols.cKet3], current.p3Ts, p3 !== '-', nowMs);

      const targetVal = stepNumber === 1 ? p1 : (stepNumber === 2 ? p2 : p3);
      const targetMeta = stepNumber === 1 ? m1 : (stepNumber === 2 ? m2 : m3);

      if (targetVal === '-') {
        return { ok: false, code: 'INVALID_STATE', message: 'P' + stepNumber + ' masih kosong dan belum memiliki riwayat untuk di-reset.' };
      }
      if (!targetMeta.firstAt || (nowMs - targetMeta.firstAt) > PENGKINIAN_CONFIG.RESET_WINDOW_MS) {
        return { ok: false, code: 'RESET_EXPIRED', message: 'Batas waktu reset 24 jam sejak perubahan pertama pada P' + stepNumber + ' telah berakhir.' };
      }
      if (targetMeta.count >= PENGKINIAN_CONFIG.MAX_STEP_RESETS) {
        return { ok: false, code: 'RESET_LIMIT_REACHED', message: 'Batas maksimal ' + PENGKINIAN_CONFIG.MAX_STEP_RESETS + 'x perubahan dalam 24 jam untuk P' + stepNumber + ' telah tercapai.' };
      }

      if (stepNumber === 1) {
        p1 = '-'; m1.count += 1; m1.ts = '';
      } else if (stepNumber === 2) {
        p2 = '-'; m2.count += 1; m2.ts = '';
      } else {
        p3 = '-'; m3.count += 1; m3.ts = '';
      }

      const oldStatus = current.status;
      const oldMonthIdx = oldStatus === 'Berhasil' ? PengkinianDataRepository.parseMonthIndexFromTs(current.timestamp) : -1;

      const auto = PengkinianDataRepository.computeAutoStatus(p1, p2, p3, '');
      const combinedTs = PengkinianDataRepository.buildCombinedTimestamp(p1, m1.ts, p2, m2.ts, p3, m3.ts);
      const newMonthIdx = auto.status === 'Berhasil' ? PengkinianDataRepository.parseMonthIndexFromTs(combinedTs) : -1;

      const updatedEntity = this.dataRepo.writeStepColumnsToRow(rowCtx, {
        p1: p1,
        p2: p2,
        p3: p3,
        status: auto.status,
        timestamp: combinedTs,
        ket1: PengkinianDataRepository.encodeStepMeta(m1.firstAt, m1.count, p1 !== '-' ? m1.ts : ''),
        ket2: PengkinianDataRepository.encodeStepMeta(m2.firstAt, m2.count, p2 !== '-' ? m2.ts : ''),
        ket3: PengkinianDataRepository.encodeStepMeta(m3.firstAt, m3.count, p3 !== '-' ? m3.ts : '')
      });

      this.dataRepo.applySummaryDelta(
        branchName, current.region, tipe, current.risiko,
        oldStatus, oldMonthIdx, auto.status, newMonthIdx
      );
      PengkinianBusinessService.clearSummaryCache(branchName);

      const sisa = Math.max(0, PENGKINIAN_CONFIG.MAX_STEP_RESETS - (stepNumber === 1 ? m1.count : (stepNumber === 2 ? m2.count : m3.count)));
      AuditLogRepository.write(
        'PENGKINIAN_STEP_RESET',
        auth.user.username,
        'PENGKINIAN_DATA:KANTOR_CABANG',
        current.id + ' (' + branchName + ' · ' + tipe + ') Reset P' + stepNumber + ' (sisa kuota reset: ' + sisa + 'x) -> ' + auto.status
      );

      return {
        ok: true,
        record: updatedEntity,
        oldStatus: oldStatus,
        oldMonthIdx: oldMonthIdx,
        newStatus: auto.status,
        newMonthIdx: newMonthIdx,
        message: 'P' + stepNumber + ' untuk ' + current.nama + ' berhasil di-reset. Silakan pilih ulang hasil P' + stepNumber + ' (sisa kuota reset: ' + sisa + 'x).'
      };
    } catch (err) {
      return {
        ok: false,
        code: 'RESET_STEP_ERROR',
        message: 'Gagal melakukan reset tahap pengkinian: ' + (err && err.message ? err.message : String(err))
      };
    }
  }
}

function setupPengkinianSheets() {
  Logger.log('Pengkinian Data v3.1.0 menggunakan Google Sheets API v4 + Summary Sheet (' + PENGKINIAN_CONFIG.SUMMARY_SPREADSHEET_ID + ').');
  return { ok: true, summarySheetId: PENGKINIAN_CONFIG.SUMMARY_SPREADSHEET_ID };
}
