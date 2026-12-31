/**
 * HiPortal — alat perpindahan untuk project Apps Script hiTunda LAMA (bukan untuk project HiPortal).
 *
 * Dipakai setelah Tunda di HiPortal selesai dicoba, supaya email dan data tidak diproses dua kali.
 * Cara pakai: buka project hiTunda > tambah file baru > paste > pilih fungsi > Run.
 *
 * 1. lihatTriggerHiTunda()     : hanya menampilkan jadwal otomatis yang aktif.
 * 2. matikanTriggerHiTunda()   : mematikan semua jadwal otomatis project hiTunda milik akun Anda. Daftarnya tetap tercatat.
 * 3. lihatCatatanTrigger()     : menampilkan daftar yang tadi dimatikan, untuk dipasang lagi bila batal pindah.
 *
 * Tidak ada data Sheet, Drive, atau email yang diubah. Trigger milik akun lain harus dimatikan dari akun tersebut.
 */
function lihatTriggerHiTunda() {
  const daftar = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction() + ' (' + t.getEventType() + ')'; });
  Logger.log(daftar.length ? daftar.join('\n') : 'Tidak ada jadwal otomatis milik akun ini.');
  return daftar;
}

function matikanTriggerHiTunda() {
  const daftar = lihatTriggerHiTunda();
  if (!daftar.length) return;
  PropertiesService.getScriptProperties().setProperty('TRIGGER_DIMATIKAN', new Date().toISOString() + '\n' + daftar.join('\n'));
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  Logger.log(daftar.length + ' jadwal dimatikan.');
}

function lihatCatatanTrigger() {
  Logger.log(PropertiesService.getScriptProperties().getProperty('TRIGGER_DIMATIKAN') || 'Belum ada catatan.');
}
