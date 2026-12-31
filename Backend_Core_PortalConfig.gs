/**
 * Backend_Core_PortalConfig.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.7.0 OOP Architecture)
 *
 * OOP Role: Core Configuration & Assignment/RBAC Domain Registry
 * - Canonical PALLETE HIBANK colors + per-feature landmark accent colors
 * - Portal global constants, SSO corporate domains (@hibank.co.id), 14 Kantor Cabang registry
 * - Tree-based Pengkinian Data Drive & Summary Sheet + 25 Branch Sheet IDs (Individu & Korporasi)
 * - 7 Official AML Assignments catalog with VIEW, MAKER, REVIEWER, KANTOR_CABANG roles & 10 Tunda routes
 * - AssignmentCatalog class: access normalization, sidebar navigation builder, route RBAC guard
 */

const HIBANK_PALETTE = Object.freeze({
  gray: '#F0F1F2',       // Abu — canvas background & light neutral
  teal: '#047F8C',       // Hijau — primary brand, active states, primary actions
  tealLight: '#84B9BF',  // Hijau Muda — secondary accent, dividers, subtle highlights
  orange: '#D95829',     // Oranye — active marker, Maker accent, warning/logout
  brown: '#BF7154'       // Coklat — warm complement, Reviewer accent
});

/**
 * ============================================================================
 * PUSAT KONFIGURASI ID GOOGLE SHEETS & DRIVE KANTOR (EDIT CUKUP DI SINI!)
 * ============================================================================
 */
// PERHATIAN: file di laptop lokal ini memakai ID DUMMY supaya tidak menyentuh Sheet kantor.
// JANGAN menempel seluruh isi file ini ke Apps Script kantor; ubah hanya bagian yang disebut di PERUBAHAN.md.
const PRODUCTION_RESOURCE_IDS = Object.freeze({
  // 1. Database Users & Audit Log
  ADMIN_USERS_SHEET_ID: 'DUMMY_ADMIN_USERS_SHEET_ID',

  // 2. Korespondensi (Logbook 42 kolom + Master Kantor + Register Nomor Memo)
  KORESPONDENSI_SHEET_ID: 'DUMMY_KORESPONDENSI_SHEET_ID',
  KORESPONDENSI_MEMO_SHEET_ID: 'DUMMY_KORESPONDENSI_MEMO_SHEET_ID',

  // 3. Pengkinian Data (Tree Folder Utama + Sheet Summary Aggregator)
  PENGKINIAN_ROOT_FOLDER_ID: 'DUMMY_PENGKINIAN_ROOT_FOLDER_ID',
  PENGKINIAN_SUMMARY_SHEET_ID: 'DUMMY_PENGKINIAN_SUMMARY_SHEET_ID',
  PENGKINIAN_SHEET_ID: 'DUMMY_PENGKINIAN_SHEET_ID',

  // 4. Tunda / IASC (Penundaan, Cust Onboard, Kertas Kerja, Revisi, Log Berita Acara)
  TUNDA_SHEET_ID: 'DUMMY_TUNDA_SHEET_ID',
  TUNDA_BERITA_ACARA_FOLDER_ID: 'DUMMY_TUNDA_BERITA_ACARA_FOLDER_ID',
  TUNDA_ROOT_FOLDER_IASC_ID: 'DUMMY_TUNDA_ROOT_FOLDER_IASC_ID',
  TUNDA_CABANG_BA_FOLDER_ID: 'DUMMY_TUNDA_CABANG_BA_FOLDER_ID',
  TUNDA_DOC_TEMPLATE_ID: 'DUMMY_TUNDA_DOC_TEMPLATE_ID',
  TUNDA_BA_CABANG_TEMPLATE_ID: 'DUMMY_TUNDA_BA_CABANG_TEMPLATE_ID',
  TUNDA_REGISTER_BMKPT_SHEET_ID: 'DUMMY_TUNDA_REGISTER_BMKPT_SHEET_ID',
  TUNDA_LOG_CABANG_SHEET_ID: 'DUMMY_TUNDA_LOG_CABANG_SHEET_ID',

  // 5. hiPRISM — Risk Rating Customer, LTKT (CTR), LTKL (IFTI)
  HIPRISM_REG_REPORTS_SHEET_ID: 'DUMMY_HIPRISM_REG_REPORTS_SHEET_ID',

  // 6. Advisory (Log Kajian & Log Due Dilligence)
  ADVISORY_SHEET_ID: 'DUMMY_ADVISORY_SHEET_ID'
});

/**
 * Mapping 14 Kantor Cabang ke masing-masing Google Sheet Individu & Korporasi
 */
const PENGKINIAN_BRANCH_FILES = Object.freeze({
  'KC Tomang (KC Khusus)': Object.freeze({
    indvId: 'DUMMY_KC_TOMANG_KC_KHUSUS_INDV',
    korpId: 'DUMMY_KC_TOMANG_KC_KHUSUS_KORP'
  }),
  'KC A Yani Bandung': Object.freeze({
    indvId: 'DUMMY_KC_A_YANI_BANDUNG_INDV',
    korpId: ''
  }),
  'KC BKT Darmo Surabaya': Object.freeze({
    indvId: 'DUMMY_KC_BKT_DARMO_SURABAYA_INDV',
    korpId: 'DUMMY_KC_BKT_DARMO_SURABAYA_KORP'
  }),
  'KC Denpasar': Object.freeze({
    indvId: 'DUMMY_KC_DENPASAR_INDV',
    korpId: 'DUMMY_KC_DENPASAR_KORP'
  }),
  'KC Malahayati Lampung': Object.freeze({
    indvId: 'DUMMY_KC_MALAHAYATI_LAMPUNG_INDV',
    korpId: 'DUMMY_KC_MALAHAYATI_LAMPUNG_KORP'
  }),
  'KC Medan': Object.freeze({
    indvId: 'DUMMY_KC_MEDAN_INDV',
    korpId: ''
  }),
  'KCP Bumi Serpong Damai': Object.freeze({
    indvId: 'DUMMY_KCP_BUMI_SERPONG_DAMAI_INDV',
    korpId: 'DUMMY_KCP_BUMI_SERPONG_DAMAI_KORP'
  }),
  'KCP Daan Mogot': Object.freeze({
    indvId: 'DUMMY_KCP_DAAN_MOGOT_INDV',
    korpId: 'DUMMY_KCP_DAAN_MOGOT_KORP'
  }),
  'KCP Jatinegara': Object.freeze({
    indvId: 'DUMMY_KCP_JATINEGARA_INDV',
    korpId: 'DUMMY_KCP_JATINEGARA_KORP'
  }),
  'KCP Kelapa Gading': Object.freeze({
    indvId: 'DUMMY_KCP_KELAPA_GADING_INDV',
    korpId: 'DUMMY_KCP_KELAPA_GADING_KORP'
  }),
  'KCP Lippo Cikarang': Object.freeze({
    indvId: 'DUMMY_KCP_LIPPO_CIKARANG_INDV',
    korpId: 'DUMMY_KCP_LIPPO_CIKARANG_KORP'
  }),
  'KCP Mangga Dua': Object.freeze({
    indvId: 'DUMMY_KCP_MANGGA_DUA_INDV',
    korpId: 'DUMMY_KCP_MANGGA_DUA_KORP'
  }),
  'KCP Panglima Polim': Object.freeze({
    indvId: 'DUMMY_KCP_PANGLIMA_POLIM_INDV',
    korpId: 'DUMMY_KCP_PANGLIMA_POLIM_KORP'
  }),
  'KCP Surya Kencana': Object.freeze({
    indvId: 'DUMMY_KCP_SURYA_KENCANA_INDV',
    korpId: ''
  })
});

const PORTAL_CONFIG = Object.freeze({
  APP_NAME: 'HiPortal',
  COMPANY_NAME: 'PT Bank Hibank Indonesia',
  PORTAL_TAGLINE: 'Internal Portal',
  APP_VERSION: '4.4',
  LOGO_URL: '',
  ADMIN_SPREADSHEET_ID: PRODUCTION_RESOURCE_IDS.ADMIN_USERS_SHEET_ID,
  USERS_SHEET_NAME: 'Users',
  AUDIT_SHEET_NAME: 'Audit_Log',
  SESSION_TTL_SECONDS: 21600, // 6 hours
  DEFAULT_USER_PASSWORD: 'Hibank@2026',
  DEFAULT_ADMIN_PASSWORD: 'Admin@2026',
  MIN_PASSWORD_LENGTH: 6,
  SSO_DOMAINS: Object.freeze(['hibank.co.id']),
  PRIMARY_EMAIL_DOMAIN: 'hibank.co.id'
});

const ACCESS_TYPES = Object.freeze({
  ADMIN: 'ADMIN',
  EXECUTIVE: 'EXECUTIVE',
  STAFF: 'STAFF'
});

const HIBANK_BRANCH_ACCOUNTS = Object.freeze([
  Object.freeze({ userId: 'USR-101', username: 'kc.tomang',        email: 'kc.tomang@hibank.co.id',        fullName: 'KC Tomang (KC Khusus)',     branch: 'KC Tomang (KC Khusus)' }),
  Object.freeze({ userId: 'USR-102', username: 'kc.bandung',       email: 'kc.bandung@hibank.co.id',       fullName: 'KC A Yani Bandung',         branch: 'KC A Yani Bandung' }),
  Object.freeze({ userId: 'USR-103', username: 'kc.surabaya',      email: 'kc.surabaya@hibank.co.id',      fullName: 'KC BKT Darmo Surabaya',     branch: 'KC BKT Darmo Surabaya' }),
  Object.freeze({ userId: 'USR-104', username: 'kc.denpasar',      email: 'kc.denpasar@hibank.co.id',      fullName: 'KC Denpasar',               branch: 'KC Denpasar' }),
  Object.freeze({ userId: 'USR-105', username: 'kc.lampung',       email: 'kc.lampung@hibank.co.id',       fullName: 'KC Malahayati Lampung',     branch: 'KC Malahayati Lampung' }),
  Object.freeze({ userId: 'USR-106', username: 'kc.medan',         email: 'kc.medan@hibank.co.id',         fullName: 'KC Medan',                  branch: 'KC Medan' }),
  Object.freeze({ userId: 'USR-107', username: 'kcp.bsd',          email: 'kcp.bsd@hibank.co.id',          fullName: 'KCP Bumi Serpong Damai',    branch: 'KCP Bumi Serpong Damai' }),
  Object.freeze({ userId: 'USR-108', username: 'kcp.daanmogot',    email: 'kcp.daanmogot@hibank.co.id',    fullName: 'KCP Daan Mogot',            branch: 'KCP Daan Mogot' }),
  Object.freeze({ userId: 'USR-109', username: 'kcp.jatinegara',   email: 'kcp.jatinegara@hibank.co.id',   fullName: 'KCP Jatinegara',            branch: 'KCP Jatinegara' }),
  Object.freeze({ userId: 'USR-110', username: 'kcp.kelapagading', email: 'kcp.kelapagading@hibank.co.id', fullName: 'KCP Kelapa Gading',         branch: 'KCP Kelapa Gading' }),
  Object.freeze({ userId: 'USR-111', username: 'kcp.lippocikarang',email: 'kcp.lippocikarang@hibank.co.id',fullName: 'KCP Lippo Cikarang',        branch: 'KCP Lippo Cikarang' }),
  Object.freeze({ userId: 'USR-112', username: 'kcp.manggadua',    email: 'kcp.manggadua@hibank.co.id',    fullName: 'KCP Mangga Dua',            branch: 'KCP Mangga Dua' }),
  Object.freeze({ userId: 'USR-113', username: 'kcp.panglimapolim',email: 'kcp.panglimapolim@hibank.co.id',fullName: 'KCP Panglima Polim',        branch: 'KCP Panglima Polim' }),
  Object.freeze({ userId: 'USR-114', username: 'kcp.suryakencana', email: 'kcp.suryakencana@hibank.co.id', fullName: 'KCP Surya Kencana',         branch: 'KCP Surya Kencana' })
]);

const ASSIGNMENTS_CATALOG = Object.freeze([
  Object.freeze({
    id: 'RISK_RATING',
    name: 'Risk Rating Customer',
    shortName: 'Risk Rating',
    icon: 'shield-check',
    accentColor: '#0891B2',
    accentDark: '#22D3EE',
    dashboardOnly: true,
    allowedRoles: Object.freeze(['VIEW']),
    description: 'Customer risk profiling distribution, high-risk tier posture, and periodic rating summary.',
    execKpis: Object.freeze([
      { label: 'High-Risk Customers', icon: 'alert-circle', sub: 'Tier 1 risk classification' },
      { label: 'Medium-Risk Watch', icon: 'shield-check', sub: 'Tier 2 monitored base' },
      { label: 'Low-Risk Base', icon: 'check-circle', sub: 'Standard risk tier' },
      { label: 'Rating Coverage', icon: 'pie-chart', sub: 'Scored vs. active CIF' }
    ])
  }),
  Object.freeze({
    id: 'KORESPONDENSI',
    name: 'Korespondensi',
    shortName: 'Korespondensi',
    icon: 'mail',
    accentColor: '#047F8C',
    accentDark: '#2DD4BF',
    dashboardOnly: false,
    allowedRoles: Object.freeze(['MAKER', 'REVIEWER', 'VIEW']),
    description: 'Regulatory & institutional AML correspondence handling, response turnaround, and SLA tracking.',
    execKpis: Object.freeze([
      { label: 'Incoming Letters', icon: 'inbox', sub: 'Current reporting cycle' },
      { label: 'Completed Responses', icon: 'check-circle', sub: 'Approved & dispatched' },
      { label: 'In Bucket Review', icon: 'clipboard-list', sub: 'Awaiting reviewer sign-off' },
      { label: 'SLA On-Time Rate', icon: 'trending-up', sub: 'Correspondence turnaround' }
    ])
  }),
  Object.freeze({
    id: 'PENGKINIAN_DATA',
    name: 'Pengkinian Data',
    shortName: 'Pengkinian Data',
    icon: 'database',
    accentColor: '#059669',
    accentDark: '#34D399',
    dashboardOnly: false,
    branchMakerMode: true,
    allowedRoles: Object.freeze(['REVIEWER', 'KANTOR_CABANG', 'VIEW']),
    description: 'Monitoring & pelaksanaan pengkinian data nasabah (CDD/EDD) 14 KC/KCP oleh Kantor Cabang & Review AML.',
    execKpis: Object.freeze([
      { label: 'Target CIF Refresh', icon: 'users', sub: 'Scheduled KYC updates' },
      { label: 'Verified & Updated', icon: 'check-circle', sub: 'Completed by branches' },
      { label: 'Dalam Proses & Pending', icon: 'clock', sub: 'Active branch follow-up' },
      { label: 'Completion Rate', icon: 'bar-chart-2', sub: 'Overall refresh ratio' }
    ])
  }),
  Object.freeze({
    id: 'ADVISORY',
    name: 'Advisory',
    shortName: 'Advisory',
    icon: 'file-text',
    accentColor: '#7C3AED',
    accentDark: '#A78BFA',
    dashboardOnly: false,
    allowedRoles: Object.freeze(['MAKER', 'REVIEWER', 'VIEW']),
    description: 'AML/CFT compliance advisory requests, policy guidance cases, and review acceptance tracking.',
    execKpis: Object.freeze([
      { label: 'Advisory Requests', icon: 'inbox', sub: 'Logged in current period' },
      { label: 'Advisories Issued', icon: 'send', sub: 'Finalized & delivered' },
      { label: 'Under Review', icon: 'file-search', sub: 'Reviewer verification queue' },
      { label: 'Avg Turnaround', icon: 'clock', sub: 'Request-to-issue SLA' }
    ])
  }),
  Object.freeze({
    id: 'TUNDA',
    name: 'Tunda',
    shortName: 'Tunda',
    icon: 'pause-circle',
    accentColor: '#D95829',
    accentDark: '#FB923C',
    dashboardOnly: false,
    tundaWorkflowMode: true,
    allowedRoles: Object.freeze(['MAKER', 'REVIEWER', 'VIEW']),
    description: 'Portal Otomasi Penundaan Transaksi (IASC), Monitoring Aging, Lookup DWH, Berita Acara, PDF, Reviewer & XML goAML.',
    execKpis: Object.freeze([
      { label: 'Total CIF Ditunda', icon: 'users', sub: 'Nasabah unik terlapor IASC' },
      { label: 'Total Nomor Rekening', icon: 'pause-circle', sub: 'Rekening diblokir / ditunda' },
      { label: 'Saldo > Rp10 Juta', icon: 'banknote', sub: 'High-value exposure watch' },
      { label: 'Akumulasi Nominal', icon: 'trending-up', sub: 'Total dana tertunda' }
    ])
  }),
  Object.freeze({
    id: 'LTKT',
    name: 'LTKT',
    shortName: 'LTKT',
    icon: 'banknote',
    accentColor: '#B45309',
    accentDark: '#FBBF24',
    dashboardOnly: true,
    allowedRoles: Object.freeze(['VIEW']),
    description: 'Laporan Transaksi Keuangan Tunai (CTR) — Kas Masuk (LTKTM), Kas Keluar (LTKTK), & monitoring pelaporan goAML.',
    execKpis: Object.freeze([
      { label: 'Total Laporan LTKT', icon: 'bar-chart-2', sub: 'Cash threshold reports (CTR)' },
      { label: 'Total Nominal Tunai', icon: 'banknote', sub: 'Akumulasi nominal transaksi' },
      { label: 'Incoming vs Outgoing', icon: 'trending-up', sub: 'LTKTM vs LTKTK' },
      { label: 'Processed Rate', icon: 'check-circle', sub: 'Status pelaporan goAML' }
    ])
  }),
  Object.freeze({
    id: 'LTKL',
    name: 'LTKL',
    shortName: 'LTKL',
    icon: 'globe',
    accentColor: '#E11D48',
    accentDark: '#FB7185',
    dashboardOnly: true,
    allowedRoles: Object.freeze(['VIEW']),
    description: 'Laporan Transaksi Keuangan Luar Negeri (IFTI) — Outgoing Bank (TKLOB), Incoming Bank (TKLIB), & monitoring goAML.',
    execKpis: Object.freeze([
      { label: 'Total Laporan LTKL', icon: 'globe', sub: 'Cross-border reports (IFTI)' },
      { label: 'Total Nominal IFTI', icon: 'banknote', sub: 'Akumulasi dana lintas negara' },
      { label: 'Outgoing vs Incoming', icon: 'trending-up', sub: 'TKLOB vs TKLIB' },
      { label: 'Processed Rate', icon: 'check-circle', sub: 'Status pelaporan goAML' }
    ])
  })
]);

class AssignmentCatalog {
  static getAll() {
    return JSON.parse(JSON.stringify(ASSIGNMENTS_CATALOG));
  }

  static getById(id) {
    const key = String(id || '').trim().toUpperCase();
    for (let i = 0; i < ASSIGNMENTS_CATALOG.length; i++) {
      if (ASSIGNMENTS_CATALOG[i].id === key) return ASSIGNMENTS_CATALOG[i];
    }
    return null;
  }

  static normalizeAccessType(input) {
    const key = String(input || '').trim().toUpperCase();
    if (key === ACCESS_TYPES.ADMIN) return ACCESS_TYPES.ADMIN;
    if (key === ACCESS_TYPES.EXECUTIVE) return ACCESS_TYPES.EXECUTIVE;
    return ACCESS_TYPES.STAFF;
  }

  static normalizeAssignmentsMap(accessType, rawInput) {
    const type = AssignmentCatalog.normalizeAccessType(accessType);
    if (type === ACCESS_TYPES.EXECUTIVE || type === ACCESS_TYPES.ADMIN) return {};

    let parsed = rawInput;
    if (typeof rawInput === 'string') {
      const trimmed = rawInput.trim();
      if (!trimmed) return {};
      try { parsed = JSON.parse(trimmed); } catch (e) { return {}; }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const result = {};
    for (let i = 0; i < ASSIGNMENTS_CATALOG.length; i++) {
      const def = ASSIGNMENTS_CATALOG[i];
      const rawVal = parsed[def.id];
      if (!rawVal) continue;
      const list = Array.isArray(rawVal) ? rawVal : [rawVal];
      if (def.dashboardOnly) {
        if (list.length > 0) result[def.id] = ['VIEW'];
        continue;
      }
      if (def.branchMakerMode) {
        const seenB = {};
        list.forEach(function (r) {
          const rk = String(r || '').trim().toUpperCase();
          if (rk === 'REVIEWER') seenB.REVIEWER = true;
          if (rk === 'KANTOR_CABANG' || rk === 'MAKER') seenB.KANTOR_CABANG = true;
          if (rk === 'VIEW' || rk === 'DASHBOARD') seenB.VIEW = true;
        });
        const ordB = [];
        if (seenB.REVIEWER) ordB.push('REVIEWER');
        if (seenB.KANTOR_CABANG) ordB.push('KANTOR_CABANG');
        if (seenB.VIEW) ordB.push('VIEW');
        if (ordB.length > 0) result[def.id] = ordB;
        continue;
      }
      const seen = {};
      list.forEach(function (r) {
        const roleKey = String(r || '').trim().toUpperCase();
        if (roleKey === 'MAKER' || roleKey === 'REVIEWER' || roleKey === 'VIEW') seen[roleKey] = true;
        else if (roleKey === 'DASHBOARD') seen.VIEW = true;
      });
      const ordered = [];
      if (seen.MAKER) ordered.push('MAKER');
      if (seen.REVIEWER) ordered.push('REVIEWER');
      if (seen.VIEW) ordered.push('VIEW');
      if (ordered.length > 0) result[def.id] = ordered;
    }
    return result;
  }

  static getEffectiveAssignments(accessType, storedMap) {
    const type = AssignmentCatalog.normalizeAccessType(accessType);
    if (type === ACCESS_TYPES.ADMIN) {
      const full = {};
      ASSIGNMENTS_CATALOG.forEach(function (def) {
        full[def.id] = def.dashboardOnly
          ? ['VIEW']
          : def.branchMakerMode
          ? ['REVIEWER', 'KANTOR_CABANG', 'VIEW']
          : ['MAKER', 'REVIEWER', 'VIEW'];
      });
      return full;
    }
    if (type === ACCESS_TYPES.EXECUTIVE) return {};
    return AssignmentCatalog.normalizeAssignmentsMap(ACCESS_TYPES.STAFF, storedMap);
  }

  static buildNavigationForUser(accessType, storedAssignments) {
    const type = AssignmentCatalog.normalizeAccessType(accessType);
    const groups = [];

    if (type === ACCESS_TYPES.ADMIN) {
      groups.push({
        id: 'grp-admin',
        groupType: 'ADMIN',
        featureId: 'ADMIN',
        title: 'Administration',
        roleBadges: ['ADMIN'],
        defaultCollapsed: false,
        items: [{
          id: 'admin-users', routeId: 'admin-users', label: 'User Management',
          icon: 'users', accessMode: 'Admin Only', roleContext: 'ADMIN', featureId: 'ADMIN'
        }]
      });
    }

    if (type === ACCESS_TYPES.EXECUTIVE || type === ACCESS_TYPES.ADMIN) {
      groups.push({
        id: 'grp-executive',
        groupType: 'EXECUTIVE',
        featureId: 'EXECUTIVE',
        title: 'Executive Dashboards',
        roleBadges: ['EXECUTIVE'],
        defaultCollapsed: type === ACCESS_TYPES.ADMIN,
        items: ASSIGNMENTS_CATALOG.map(function (def) {
          return {
            id: 'exec-nav-' + def.id, routeId: 'exec-all', anchorId: 'exec-sec-' + def.id,
            assignmentId: def.id, featureId: def.id, label: def.name, icon: def.icon,
            accessMode: 'Executive · Dashboard Only', roleContext: 'EXECUTIVE'
          };
        })
      });
    }

    if (type === ACCESS_TYPES.STAFF || type === ACCESS_TYPES.ADMIN) {
      const effective = AssignmentCatalog.getEffectiveAssignments(type, storedAssignments);
      ASSIGNMENTS_CATALOG.forEach(function (def) {
        const roles = effective[def.id];
        if (!roles || !roles.length) return;
        const hasMaker = roles.indexOf('MAKER') !== -1;
        const hasReviewer = roles.indexOf('REVIEWER') !== -1;
        const hasView = roles.indexOf('VIEW') !== -1;
        const hasCabang = roles.indexOf('KANTOR_CABANG') !== -1;

        const items = [{
          id: 'assign-' + def.id + '-dashboard',
          routeId: 'assign-' + def.id + '-dashboard',
          assignmentId: def.id,
          featureId: def.id,
          label: 'Dashboard',
          icon: 'layout-dashboard',
          accessMode: def.dashboardOnly ? 'View · Dashboard Only' : def.name + ' · Dashboard',
          roleContext: hasView && !hasMaker && !hasReviewer && !hasCabang ? 'VIEW' : 'DASHBOARD'
        }];

        if (!def.dashboardOnly && def.id === 'KORESPONDENSI') {
          if (hasMaker) {
            items.push(
              { id: 'assign-KORESPONDENSI-maker-input', routeId: 'assign-KORESPONDENSI-maker-input', assignmentId: 'KORESPONDENSI', featureId: 'KORESPONDENSI', label: 'Input & Buat Surat', icon: 'file-plus', accessMode: 'Maker · Input & Buat Surat', roleContext: 'MAKER' },
              { id: 'assign-KORESPONDENSI-maker-master', routeId: 'assign-KORESPONDENSI-maker-master', assignmentId: 'KORESPONDENSI', featureId: 'KORESPONDENSI', label: 'Data Master Kantor', icon: 'database', accessMode: 'Maker · Master Kantor', roleContext: 'MAKER' },
              { id: 'assign-KORESPONDENSI-maker-feedback', routeId: 'assign-KORESPONDENSI-maker-feedback', assignmentId: 'KORESPONDENSI', featureId: 'KORESPONDENSI', label: 'Hasil Review & Pengiriman', icon: 'send', accessMode: 'Maker · Status & Pengiriman', roleContext: 'MAKER' }
            );
          }
          if (hasReviewer) {
            items.push({ id: 'assign-KORESPONDENSI-reviewer-queue', routeId: 'assign-KORESPONDENSI-reviewer-queue', assignmentId: 'KORESPONDENSI', featureId: 'KORESPONDENSI', label: 'Antrean Review', icon: 'check-circle', accessMode: 'Reviewer · Antrean Review', roleContext: 'REVIEWER' });
          }
          if (hasView && !hasMaker && !hasReviewer) {
            items.push({ id: 'assign-KORESPONDENSI-view-list', routeId: 'assign-KORESPONDENSI-view-list', assignmentId: 'KORESPONDENSI', featureId: 'KORESPONDENSI', label: 'Daftar Logbook (View)', icon: 'eye', accessMode: 'View · Read-Only Monitoring', roleContext: 'VIEW' });
          }
        } else if (def.branchMakerMode) {
          if (hasReviewer || hasView) {
            items.push({
              id: 'assign-' + def.id + '-kertas-kerja',
              routeId: 'assign-' + def.id + '-kertas-kerja',
              assignmentId: def.id,
              featureId: def.id,
              label: 'Kertas Kerja',
              icon: 'clipboard-list',
              accessMode: hasReviewer ? def.name + ' · Review (Read-Only)' : def.name + ' · View Only',
              roleContext: hasReviewer ? 'REVIEWER' : 'VIEW'
            });
          }
          if (hasCabang) {
            items.push({
              id: 'assign-' + def.id + '-cabang-maker',
              routeId: 'assign-' + def.id + '-cabang-maker',
              assignmentId: def.id,
              featureId: def.id,
              label: 'Input Pengkinian',
              icon: 'edit-3',
              accessMode: 'Kantor Cabang · Maker',
              roleContext: 'KANTOR_CABANG'
            });
          }
        } else if (def.tundaWorkflowMode) {
          items.push({
            id: 'assign-TUNDA-aging', routeId: 'assign-TUNDA-aging', assignmentId: 'TUNDA', featureId: 'TUNDA',
            label: 'Monitoring Aging', icon: 'clock', accessMode: 'Tunda · Aging & Cohort', roleContext: hasView && !hasMaker && !hasReviewer ? 'VIEW' : 'DASHBOARD'
          });
          if (hasMaker || hasReviewer) {
            items.push({
              id: 'assign-TUNDA-editor-log', routeId: 'assign-TUNDA-editor-log', assignmentId: 'TUNDA', featureId: 'TUNDA',
              label: 'Editor Log', icon: 'edit-3', accessMode: 'Maker & Reviewer · Editor Log Penundaan', roleContext: hasMaker ? 'MAKER' : 'REVIEWER'
            });
          }
          if (hasMaker) {
            items.push(
              { id: 'assign-TUNDA-cari-ba', routeId: 'assign-TUNDA-cari-ba', assignmentId: 'TUNDA', featureId: 'TUNDA', label: 'Berita Acara', icon: 'file-text', accessMode: 'Maker · Daftar Berita Acara', roleContext: 'MAKER' },
              { id: 'assign-TUNDA-log-dwh', routeId: 'assign-TUNDA-log-dwh', assignmentId: 'TUNDA', featureId: 'TUNDA', label: 'Log & Lookup DWH', icon: 'database', accessMode: 'Maker · Log & Lookup DWH', roleContext: 'MAKER' },
              { id: 'assign-TUNDA-laporan-csv', routeId: 'assign-TUNDA-laporan-csv', assignmentId: 'TUNDA', featureId: 'TUNDA', label: 'Buat Laporan & CSV', icon: 'file-plus', accessMode: 'Maker · Laporan Docs & CSV', roleContext: 'MAKER' },
              { id: 'assign-TUNDA-rename-ba', routeId: 'assign-TUNDA-rename-ba', assignmentId: 'TUNDA', featureId: 'TUNDA', label: 'Rename Berkas BA', icon: 'edit-3', accessMode: 'Maker · Rename Berkas BA', roleContext: 'MAKER' },
              { id: 'assign-TUNDA-pdf-tools', routeId: 'assign-TUNDA-pdf-tools', assignmentId: 'TUNDA', featureId: 'TUNDA', label: 'Alat Manajemen PDF', icon: 'layers', accessMode: 'Maker · Merge, Split & Kompres PDF', roleContext: 'MAKER' }
            );
          }
          if (hasReviewer) {
            items.push({
              id: 'assign-TUNDA-reviewer', routeId: 'assign-TUNDA-reviewer', assignmentId: 'TUNDA', featureId: 'TUNDA',
              label: 'Workspace Reviewer', icon: 'check-circle', accessMode: 'Reviewer · Split Screen & Revisi', roleContext: 'REVIEWER'
            });
          }
          if (hasMaker || hasReviewer) {
            items.push({
              id: 'assign-TUNDA-xml-goaml', routeId: 'assign-TUNDA-xml-goaml', assignmentId: 'TUNDA', featureId: 'TUNDA',
              label: 'XML goAML & Editor', icon: 'file-text', accessMode: 'Maker & Reviewer · XML goAML', roleContext: hasMaker ? 'MAKER' : 'REVIEWER'
            });
          }
          items.push({
            id: 'assign-TUNDA-library', routeId: 'assign-TUNDA-library', assignmentId: 'TUNDA', featureId: 'TUNDA',
            label: 'Library', icon: 'briefcase', accessMode: 'Tunda · Link & Template', roleContext: 'VIEW'
          });
        } else if (!def.dashboardOnly) {
          if (hasMaker) {
            items.push({ id: 'assign-' + def.id + '-maker-workpaper', routeId: 'assign-' + def.id + '-maker-workpaper', assignmentId: def.id, featureId: def.id, label: 'Kertas Kerja', icon: 'file-plus', accessMode: 'Maker · Kertas Kerja', roleContext: 'MAKER' });
          }
          if (hasReviewer) {
            items.push({ id: 'assign-' + def.id + '-reviewer-bucket', routeId: 'assign-' + def.id + '-reviewer-bucket', assignmentId: def.id, featureId: def.id, label: 'Bucket Review', icon: 'check-circle', accessMode: 'Reviewer · Bucket Review', roleContext: 'REVIEWER' });
          }
        }

        groups.push({
          id: 'grp-assign-' + def.id, groupType: 'ASSIGNMENT', assignmentId: def.id, featureId: def.id,
          title: def.name, roleBadges: roles.slice(),
          accentColor: def.accentColor, accentDark: def.accentDark,
          defaultCollapsed: type === ACCESS_TYPES.ADMIN, items: items
        });
      });
    }

    return groups;
  }

  static getDefaultRouteForUser(accessType, storedAssignments) {
    const nav = AssignmentCatalog.buildNavigationForUser(accessType, storedAssignments);
    if (!nav.length || !nav[0].items.length) return null;
    return nav[0].items[0].routeId;
  }

  static resolveAuthorizedRoute(accessType, storedAssignments, routeId) {
    const type = AssignmentCatalog.normalizeAccessType(accessType);
    const target = String(routeId || '').trim();

    if (target === 'admin-users') {
      if (type !== ACCESS_TYPES.ADMIN) return null;
      return {
        routeId: 'admin-users', pageKind: 'ADMIN_USERS', roleContext: 'ADMIN', featureId: 'ADMIN',
        sectionTitle: 'Administration', title: 'User Management',
        shortDesc: 'Register users, assign roles (Maker / Reviewer / Kantor Cabang / View) & manage accounts.',
        accessMode: 'Admin Only'
      };
    }

    if (target === 'exec-all') {
      if (type !== ACCESS_TYPES.EXECUTIVE && type !== ACCESS_TYPES.ADMIN) return null;
      return {
        routeId: 'exec-all', pageKind: 'EXECUTIVE_ALL', roleContext: 'EXECUTIVE', featureId: 'EXECUTIVE',
        sectionTitle: 'Executive Dashboards', title: 'Executive Dashboard',
        shortDesc: 'Consolidated read-only executive view across all 7 AML assignments.',
        accessMode: 'Executive · Dashboard Only', assignments: AssignmentCatalog.getAll()
      };
    }

    const match = /^assign-([A-Z_]+)-(dashboard|kertas-kerja|cabang-maker|maker-workpaper|reviewer-bucket|maker-input|maker-master|maker-feedback|reviewer-queue|view-list|aging|cari-ba|log-dwh|laporan-csv|rename-ba|pdf-tools|reviewer|xml-goaml|library)$/.exec(target);
    if (!match || type === ACCESS_TYPES.EXECUTIVE) return null;

    const assignmentId = match[1];
    const subpage = match[2];
    const def = AssignmentCatalog.getById(assignmentId);
    if (!def) return null;

    const effective = AssignmentCatalog.getEffectiveAssignments(type, storedAssignments);
    const roles = effective[assignmentId] || [];
    if (!roles.length) return null;

    const defCopy = JSON.parse(JSON.stringify(def));
    const hasMaker = roles.indexOf('MAKER') !== -1;
    const hasReviewer = roles.indexOf('REVIEWER') !== -1;
    const hasView = roles.indexOf('VIEW') !== -1;
    const hasCabang = roles.indexOf('KANTOR_CABANG') !== -1;

    if (subpage === 'dashboard') {
      return {
        routeId: target,
        pageKind: assignmentId === 'KORESPONDENSI' ? 'KORESPONDENSI_DASHBOARD' : 'ASSIGNMENT_DASHBOARD_ONLY',
        roleContext: hasView && !hasMaker && !hasReviewer && !hasCabang ? 'VIEW' : 'DASHBOARD',
        featureId: assignmentId,
        assignment: defCopy, sectionTitle: def.name,
        title: 'Dashboard',
        shortDesc: def.description,
        accessMode: def.dashboardOnly ? 'View · Dashboard Only' : def.name + ' · Dashboard'
      };
    }

    const koresRoutes = {
      'maker-input': { role: 'MAKER', kind: 'KORESPONDENSI_MAKER_INPUT', title: 'Input & Buat Surat', mode: 'Maker · Input & Buat Surat', desc: 'Catat logbook korespondensi regulator dan buat draf dokumen surat balasan otomatis.' },
      'maker-master': { role: 'MAKER', kind: 'KORESPONDENSI_MAKER_MASTER', title: 'Data Master Kantor', mode: 'Maker · Master Kantor', desc: 'Kelola database master instansi/KPP beserta format tujuan dan alamat korespondensi resmi.' },
      'maker-feedback': { role: 'MAKER', kind: 'KORESPONDENSI_MAKER_FEEDBACK', title: 'Hasil Review & Pengiriman', mode: 'Maker · Status & Pengiriman', desc: 'Pantau balikan dari Reviewer dan selesaikan pengiriman surat balasan.' },
      'reviewer-queue': { role: 'REVIEWER', kind: 'KORESPONDENSI_REVIEWER_QUEUE', title: 'Antrean Review', mode: 'Reviewer · Antrean Review', desc: 'Periksa rincian berkas & draf GDocs dari Maker untuk Approve atau Revisi.' },
      'view-list': { role: 'VIEW', kind: 'KORESPONDENSI_VIEW_LIST', title: 'Daftar Logbook (View)', mode: 'View · Read-Only Monitoring', desc: 'Monitoring daftar logbook korespondensi dan status penyelesaian (read-only).' }
    };

    if (assignmentId === 'KORESPONDENSI' && koresRoutes[subpage]) {
      const cfg = koresRoutes[subpage];
      if (roles.indexOf(cfg.role) === -1 && !(subpage === 'view-list' && (hasMaker || hasReviewer))) return null;
      return { routeId: target, pageKind: cfg.kind, roleContext: cfg.role, featureId: 'KORESPONDENSI', assignment: defCopy, sectionTitle: def.name, title: cfg.title, shortDesc: cfg.desc, accessMode: cfg.mode };
    }

    if (subpage === 'kertas-kerja' && def.branchMakerMode && (hasReviewer || hasView)) {
      return {
        routeId: target, pageKind: 'READONLY_WORKPAPER', roleContext: hasReviewer ? 'REVIEWER' : 'VIEW', featureId: assignmentId,
        assignment: defCopy, sectionTitle: def.name, title: 'Kertas Kerja',
        shortDesc: 'Monitoring daftar pengkinian data nasabah per cabang (Read-Only).',
        accessMode: hasReviewer ? def.name + ' · Review (Read-Only)' : def.name + ' · View Only'
      };
    }

    if (subpage === 'cabang-maker' && def.branchMakerMode && hasCabang) {
      return {
        routeId: target, pageKind: 'BRANCH_MAKER_WORKPAPER', roleContext: 'KANTOR_CABANG', featureId: assignmentId,
        assignment: defCopy, sectionTitle: def.name, title: 'Input Pengkinian',
        shortDesc: 'Workspace Kantor Cabang untuk melihat daftar target pengkinian dan menginput hasil pengkinian P1–P3.',
        accessMode: 'Kantor Cabang · Maker'
      };
    }

    const tundaRoutes = {
      'aging':       { roles: ['MAKER', 'REVIEWER', 'VIEW'], title: 'Monitoring Aging', mode: 'Tunda · Monitoring Aging & Cohort', desc: 'Analisis Aging Onboard–Tunda, Cohort bulanan, dan daftar rekening saldo tinggi.' },
      'editor-log':  { roles: ['MAKER', 'REVIEWER'],         title: 'Editor Log', mode: 'Maker & Reviewer · Editor Log Penundaan', desc: 'Cari dan lengkapi data yang masih kosong di log Penundaan.' },
      'cari-ba':     { roles: ['MAKER'],                     title: 'Berita Acara', mode: 'Maker · Daftar Berita Acara', desc: 'Daftar otomatis lampiran PDF Berita Acara dari shared inbox Gmail yang tersimpan di Google Drive.' },
      'log-dwh':     { roles: ['MAKER'],                     title: 'Log & Lookup DWH', mode: 'Maker · Log & Lookup DWH', desc: 'Standarisasi format tanggal & auto-lookup source_data.csv berdasarkan Nama Nasabah.' },
      'laporan-csv': { roles: ['MAKER'],                     title: 'Buat Laporan & CSV', mode: 'Maker · Buat Laporan Docs & CSV', desc: 'Auto-generate nomor register BMKPT/MIUKK, surat Google Docs & Laporan_Tunda.csv.' },
      'rename-ba':   { roles: ['MAKER'],                     title: 'Rename Berkas BA', mode: 'Maker · Rename Berkas BA', desc: 'Pencocokan otomatis nama file BA di Drive dengan urutan Kertas Kerja Penundaan.' },
      'pdf-tools':   { roles: ['MAKER'],                     title: 'Alat Manajemen PDF', mode: 'Maker · Merge, Split & Kompres PDF', desc: 'Gabungkan, pisahkan halaman non-BA, dan kompres dokumen PDF langsung dari Drive atau Lokal.' },
      'reviewer':    { roles: ['REVIEWER'],                  title: 'Workspace Reviewer', mode: 'Reviewer · Split Screen & Revisi', desc: 'Pemeriksaan berdampingan Laporan vs Bukti BA serta pencatatan temuan revisi.' },
      'xml-goaml':   { roles: ['MAKER', 'REVIEWER'],         title: 'XML goAML & Editor', mode: 'Maker & Reviewer · XML goAML', desc: 'Generate XML goAML v5.0.2 dari CSV dan sunting langsung dengan editor bernomor baris.' },
      'library':     { roles: ['MAKER', 'REVIEWER', 'VIEW'], title: 'Library', mode: 'Tunda · Link & Template', desc: 'Tautan cepat folder Drive, Spreadsheet log penundaan, template Docs/BA, dan panduan Juknis.' }
    };

    if (assignmentId === 'TUNDA' && tundaRoutes[subpage]) {
      const tCfg = tundaRoutes[subpage];
      const allowed = tCfg.roles.some(function (r) { return roles.indexOf(r) !== -1; });
      if (!allowed) return null;
      const rc = tCfg.roles.indexOf('MAKER') !== -1 && hasMaker ? 'MAKER'
        : tCfg.roles.indexOf('REVIEWER') !== -1 && hasReviewer ? 'REVIEWER'
        : 'VIEW';
      return {
        routeId: target, pageKind: 'TUNDA_' + subpage.toUpperCase().replace(/-/g, '_'),
        roleContext: rc, featureId: 'TUNDA',
        assignment: defCopy, sectionTitle: def.name, title: tCfg.title, shortDesc: tCfg.desc, accessMode: tCfg.mode
      };
    }

    if (subpage === 'maker-workpaper' && !def.dashboardOnly && !def.branchMakerMode && !def.tundaWorkflowMode && hasMaker) {
      return { routeId: target, pageKind: 'MAKER_WORKPAPER', roleContext: 'MAKER', featureId: assignmentId, assignment: defCopy, sectionTitle: def.name, title: 'Kertas Kerja', shortDesc: 'Maker working paper workspace for ' + def.name + '.', accessMode: 'Maker · Kertas Kerja' };
    }

    if (subpage === 'reviewer-bucket' && !def.dashboardOnly && !def.branchMakerMode && !def.tundaWorkflowMode && hasReviewer) {
      return { routeId: target, pageKind: 'REVIEWER_BUCKET', roleContext: 'REVIEWER', featureId: assignmentId, assignment: defCopy, sectionTitle: def.name, title: 'Bucket Review', shortDesc: 'Incoming Maker submissions queue for ' + def.name + '.', accessMode: 'Reviewer · Bucket Review' };
    }

    return null;
  }
}
