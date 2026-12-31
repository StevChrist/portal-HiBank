/**
 * Backend_Core_MaintenanceService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Jadwal maintenance dan update yang diisi Admin. User melihatnya sebagai popup saat login,
 * sejak jadwal disimpan sampai waktu selesainya lewat. Jadwal hanya pemberitahuan, tidak menutup portal.
 * Disimpan di Script Properties supaya pembacaan saat login tidak perlu membuka Sheet.
 */
const MAINTENANCE_CONFIG = Object.freeze({
  PROP: 'HIPORTAL_MAINTENANCE',
  MAKS_JADWAL: 20,
  MAKS_ALASAN: 300,
  MAKS_BYTE: 8500, // batas satu Script Property adalah 9 KB
  JENIS: ['MAINTENANCE', 'UPDATE']
});

class MaintenanceService {
  constructor() {
    this.auth = new AuthenticationService();
    this.props = PropertiesService.getScriptProperties();
  }

  /** 'yyyy-mm-dd hh:mm' WIB menjadi milidetik; NaN bila tanggal atau jamnya tidak ada. */
  static waktu(teks) {
    const m = /^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):[0-5]\d$/.exec(String(teks || ''));
    if (!m) return NaN;
    const hari = new Date(m[1] + 'T00:00:00Z');
    if (isNaN(hari.getTime()) || hari.toISOString().slice(0, 10) !== m[1]) return NaN;
    return Date.parse(teks.replace(' ', 'T') + ':00+07:00');
  }

  static status(j, kini) {
    if (MaintenanceService.waktu(j.selesai) <= kini) return 'SELESAI';
    return MaintenanceService.waktu(j.mulai) <= kini ? 'BERLANGSUNG' : 'AKAN_DATANG';
  }

  baca() {
    try {
      const d = JSON.parse(this.props.getProperty(MAINTENANCE_CONFIG.PROP) || '[]');
      return Array.isArray(d) ? d : [];
    } catch (e) {
      Logger.log('Jadwal maintenance tidak terbaca: ' + e.message);
      return [];
    }
  }

  /** Jadwal selesai yang paling lama dibuang lebih dulu bila tempat penuh. */
  tulis(daftar) {
    const kini = Date.now();
    const urut = daftar.slice().sort(function (a, b) { return MaintenanceService.waktu(a.mulai) - MaintenanceService.waktu(b.mulai); });
    const terlaluBesar = function () {
      return urut.length > MAINTENANCE_CONFIG.MAKS_JADWAL || encodeURIComponent(JSON.stringify(urut)).replace(/%../g, 'x').length > MAINTENANCE_CONFIG.MAKS_BYTE;
    };
    while (terlaluBesar()) {
      const i = urut.findIndex(function (j) { return MaintenanceService.status(j, kini) === 'SELESAI'; });
      if (i === -1) return false;
      urut.splice(i, 1);
    }
    this.props.setProperty(MAINTENANCE_CONFIG.PROP, JSON.stringify(urut));
    return true;
  }

  /** Untuk popup: jadwal yang belum selesai, terdekat lebih dulu. */
  info(token) {
    const cek = this.auth.validateSession(token);
    if (!cek.ok) return cek;
    const kini = Date.now();
    const items = this.baca().map(function (j) {
      return { kunci: j.id + '@' + j.versi, jenis: j.jenis, mulai: j.mulai, selesai: j.selesai, alasan: j.alasan, status: MaintenanceService.status(j, kini) };
    }).filter(function (j) { return j.status !== 'SELESAI'; }).slice(0, 3);
    return { ok: true, items: items };
  }

  daftar(token) {
    const cek = this.auth.requireAdmin(token);
    if (!cek.ok) return cek;
    const kini = Date.now();
    const urutan = { BERLANGSUNG: 0, AKAN_DATANG: 1, SELESAI: 2 };
    const items = this.baca().map(function (j) { return Object.assign({}, j, { status: MaintenanceService.status(j, kini) }); });
    items.sort(function (a, b) {
      if (a.status !== b.status) return urutan[a.status] - urutan[b.status];
      const selisih = MaintenanceService.waktu(a.mulai) - MaintenanceService.waktu(b.mulai);
      return a.status === 'SELESAI' ? -selisih : selisih;
    });
    return { ok: true, items: items };
  }

  simpan(token, data) {
    const cek = this.auth.requireAdmin(token);
    if (!cek.ok) return cek;
    const d = data || {};
    const tolak = function (pesan) { return { ok: false, code: 'VALIDATION_ERROR', message: pesan }; };
    const jenis = String(d.jenis || '');
    const mulai = String(d.tglMulai || '') + ' ' + String(d.jamMulai || '');
    const selesai = String(d.tglSelesai || d.tglMulai || '') + ' ' + String(d.jamSelesai || '');
    const alasan = String(d.alasan || '').trim();
    if (MAINTENANCE_CONFIG.JENIS.indexOf(jenis) === -1) return tolak('Pilih jenis: Maintenance atau Update.');
    const a = MaintenanceService.waktu(mulai), b = MaintenanceService.waktu(selesai);
    if (isNaN(a)) return tolak('Isi tanggal dan jam mulai.');
    if (isNaN(b)) return tolak('Isi jam selesai, dan periksa tanggal selesainya.');
    if (b <= a) return tolak('Waktu selesai harus setelah waktu mulai. Bila melewati tengah malam, isi tanggal selesainya.');
    if (b <= Date.now()) return tolak('Waktu selesai sudah lewat.');
    if (!alasan) return tolak('Isi alasannya.');
    if (alasan.length > MAINTENANCE_CONFIG.MAKS_ALASAN) return tolak('Alasan maksimal ' + MAINTENANCE_CONFIG.MAKS_ALASAN + ' karakter.');

    const daftar = this.baca();
    const lama = d.id ? daftar.find(function (j) { return j.id === String(d.id); }) : null;
    if (d.id && !lama) return { ok: false, code: 'NOT_FOUND', message: 'Jadwal ini sudah dihapus. Muat ulang halaman.' };
    const isi = { id: lama ? lama.id : Utilities.getUuid(), versi: Date.now(), jenis: jenis, mulai: mulai, selesai: selesai, alasan: alasan, oleh: cek.user.username };
    if (!this.tulis(daftar.filter(function (j) { return j !== lama; }).concat([isi]))) return tolak('Jadwal sudah penuh. Hapus jadwal yang tidak dipakai dulu.');
    AuditLogRepository.write(lama ? 'MAINTENANCE_UPDATED' : 'MAINTENANCE_CREATED', cek.user.username, 'ADMIN', jenis + ' ' + mulai + ' s.d. ' + selesai + ' WIB: ' + alasan);
    return { ok: true, message: lama ? 'Jadwal diperbarui.' : 'Jadwal disimpan. User akan melihatnya saat login.' };
  }

  hapus(token, id) {
    const cek = this.auth.requireAdmin(token);
    if (!cek.ok) return cek;
    const daftar = this.baca();
    const j = daftar.find(function (x) { return x.id === String(id || ''); });
    if (!j) return { ok: false, code: 'NOT_FOUND', message: 'Jadwal ini sudah dihapus.' };
    this.tulis(daftar.filter(function (x) { return x !== j; }));
    AuditLogRepository.write('MAINTENANCE_DELETED', cek.user.username, 'ADMIN', j.jenis + ' ' + j.mulai + ' s.d. ' + j.selesai + ' WIB');
    return { ok: true, message: 'Jadwal dihapus.' };
  }
}

function apiMaintenanceInfo(token) {
  return new MaintenanceService().info(token);
}

function apiMaintenanceList(token) {
  return new MaintenanceService().daftar(token);
}

function apiMaintenanceSave(token, data) {
  return PortalLock.run('MAINTENANCE', function () { return new MaintenanceService().simpan(token, data); });
}

function apiMaintenanceDelete(token, id) {
  return PortalLock.run('MAINTENANCE', function () { return new MaintenanceService().hapus(token, id); });
}
