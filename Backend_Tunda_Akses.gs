/**
 * Backend_Tunda_Akses.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Satu-satunya daftar halaman Tunda beserta role yang boleh membukanya. Menu samping dan pemeriksaan
 * akses (AssignmentCatalog di PortalConfig) sama-sama membaca daftar ini.
 */
const TUNDA_ROLE_AML = Object.freeze(['MAKER', 'REVIEWER', 'VIEW']);

const TUNDA_HALAMAN = Object.freeze([
  { id: 'form-cabang', label: 'Input BA Penundaan', icon: 'file-plus', roles: ['KANTOR_CABANG'], mode: 'Kantor Cabang · Input BA Penundaan', desc: 'Catat penundaan transaksi dan buat Berita Acara.' },
  { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', roles: TUNDA_ROLE_AML, mode: 'Tunda · Dashboard', desc: 'Ringkasan penundaan transaksi (IASC).' },
  { id: 'aging', label: 'Monitoring Aging', icon: 'clock', roles: TUNDA_ROLE_AML, mode: 'Tunda · Monitoring Aging', desc: 'Lama proses penundaan dan umur rekening.' },
  { id: 'editor-log', label: 'Editor Log', icon: 'edit-3', roles: ['MAKER', 'REVIEWER'], mode: 'Maker & Reviewer · Editor Log Penundaan', desc: 'Cari dan lengkapi data yang masih kosong di log Penundaan.' },
  { id: 'verifikasi-email', label: 'Verifikasi Email IASC', icon: 'shield-check', roles: ['MAKER', 'REVIEWER'], mode: 'Maker & Reviewer · Verifikasi Email IASC', desc: 'Cocokkan email IASC dengan data Penundaan.' },
  { id: 'cari-ba', label: 'Berita Acara', icon: 'file-text', roles: ['MAKER'], mode: 'Maker · Daftar Berita Acara', desc: 'Daftar PDF Berita Acara dari Gmail yang tersimpan di Drive.' },
  { id: 'lampiran-email', label: 'Lampiran Email', icon: 'mail', roles: ['MAKER'], mode: 'Maker · Lampiran Email', desc: 'Cari lampiran email per tanggal, simpan atau gabungkan ke Drive.' },
  { id: 'log-dwh', label: 'Log & Lookup DWH', icon: 'database', roles: ['MAKER'], mode: 'Maker · Log & Lookup DWH', desc: 'Lengkapi data nasabah dari source_data.csv.' },
  { id: 'laporan-csv', label: 'Buat Laporan & CSV', icon: 'file-plus', roles: ['MAKER'], mode: 'Maker · Laporan Docs & CSV', desc: 'Buat surat laporan dan Laporan_Tunda.csv.' },
  { id: 'rename-ba', label: 'Rename Berkas BA', icon: 'edit-3', roles: ['MAKER'], mode: 'Maker · Rename Berkas BA', desc: 'Samakan nama file BA dengan urutan Kertas Kerja.' },
  { id: 'pdf-tools', label: 'Alat Manajemen PDF', icon: 'layers', roles: ['MAKER'], mode: 'Maker · Gabung & Pisah PDF', desc: 'Gabungkan atau pisahkan halaman PDF.' },
  { id: 'reviewer', label: 'Workspace Reviewer', icon: 'check-circle', roles: ['REVIEWER'], mode: 'Reviewer · Split Screen & Revisi', desc: 'Periksa laporan berdampingan dengan bukti BA.' },
  { id: 'xml-goaml', label: 'XML goAML & Editor', icon: 'file-text', roles: ['MAKER', 'REVIEWER'], mode: 'Maker & Reviewer · XML goAML', desc: 'Buat dan sunting XML goAML.' },
  { id: 'log-cabang', label: 'Riwayat Log Cabang', icon: 'clipboard-list', roles: ['MAKER', 'REVIEWER', 'VIEW', 'KANTOR_CABANG'], mode: 'Tunda · Riwayat Log Cabang', desc: 'Daftar penundaan yang dicatat Kantor Cabang.' },
  { id: 'library', label: 'Library', icon: 'briefcase', roles: TUNDA_ROLE_AML, mode: 'Tunda · Link & Template', desc: 'Tautan Sheet, folder Drive, dan template.' }
]);

class TundaAkses {
  static punya(roles, daftar) {
    return daftar.some(function (r) { return roles.indexOf(r) !== -1; });
  }

  static roleAktif(hal, roles) {
    if (hal.id === 'dashboard' || hal.id === 'aging') return TundaAkses.punya(roles, ['MAKER', 'REVIEWER']) ? 'DASHBOARD' : 'VIEW';
    return ['MAKER', 'REVIEWER', 'KANTOR_CABANG', 'VIEW'].filter(function (r) { return hal.roles.indexOf(r) !== -1 && roles.indexOf(r) !== -1; })[0] || 'VIEW';
  }

  /** Isi menu samping Tunda. */
  static menu(roles) {
    return TUNDA_HALAMAN.filter(function (h) { return TundaAkses.punya(roles, h.roles); }).map(function (h) {
      const rute = 'assign-TUNDA-' + h.id;
      return { id: rute, routeId: rute, assignmentId: 'TUNDA', featureId: 'TUNDA', label: h.label, icon: h.icon, accessMode: h.mode, roleContext: TundaAkses.roleAktif(h, roles) };
    });
  }

  /** Rincian halaman bila role-nya boleh membuka, selain itu null. */
  static rute(def, roles, routeId) {
    const id = String(routeId).replace('assign-TUNDA-', '');
    const h = TUNDA_HALAMAN.filter(function (x) { return x.id === id; })[0];
    if (!h || !TundaAkses.punya(roles, h.roles)) return null;
    return {
      routeId: routeId, pageKind: 'TUNDA_' + id.toUpperCase().replace(/-/g, '_'), roleContext: TundaAkses.roleAktif(h, roles), featureId: 'TUNDA',
      assignment: JSON.parse(JSON.stringify(def)), sectionTitle: def.name, title: h.label, shortDesc: h.desc, accessMode: h.mode
    };
  }

  static rolesUser(user) {
    return AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments).TUNDA || [];
  }

  /** True untuk tim AML, Executive, dan Admin. Kantor Cabang tidak boleh melihat data Tunda seluruh bank. */
  static timAml(user) {
    return user.isAdmin || user.isExecutive || TundaAkses.punya(TundaAkses.rolesUser(user), TUNDA_ROLE_AML);
  }
}

/** Data untuk halaman kerja Tunda, dipisah dari data dashboard agar dashboard tetap ringan. */
function apiTundaWorkBundle(token) {
  return new TundaBusinessService().workBundle(token);
}
