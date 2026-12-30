/**
 * Backend_Core_PortalLock.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Antrean simpan per bagian data. Dua user yang menyimpan ke bagian yang sama akan bergantian,
 * sedangkan bagian lain (misalnya cabang lain) tetap berjalan tanpa saling menunggu.
 *
 * LockService hanya punya satu kunci untuk seluruh script, jadi di sini kunci itu dipegang
 * sebentar saja untuk mencatat siapa yang sedang memakai bagian tersebut di ScriptProperties.
 */
const PORTAL_LOCK_WAIT_MS = 25000;
const PORTAL_LOCK_EXPIRE_MS = 120000; // pengaman bila proses berhenti sebelum sempat melepas kunci

class PortalLock {
  /** Menjalankan fn saat giliran tiba. Mengembalikan { ok:false, code:'BUSY' } bila terlalu lama menunggu. */
  static run(name, fn) {
    if (!PortalLock.held) PortalLock.held = {};
    if (PortalLock.held[name]) return fn(); // proses ini sudah memegang kunci yang sama

    const key = 'HIPORTAL_LOCK_' + String(name).replace(/[^A-Za-z0-9_]/g, '_');
    const token = Utilities.getUuid();
    if (!PortalLock.acquire(key, token)) {
      return { ok: false, code: 'BUSY', message: 'Data sedang disimpan oleh pengguna lain. Data Anda belum tersimpan, silakan coba lagi beberapa detik lagi.' };
    }
    PortalLock.held[name] = true;
    try {
      return fn();
    } finally {
      try { SpreadsheetApp.flush(); } catch (e) { Logger.log('PortalLock flush: ' + e.message); }
      delete PortalLock.held[name];
      PortalLock.release(key, token);
    }
  }

  static acquire(key, token) {
    const props = PropertiesService.getScriptProperties();
    const deadline = Date.now() + PORTAL_LOCK_WAIT_MS;
    do {
      const lock = LockService.getScriptLock();
      if (lock.tryLock(5000)) {
        try {
          const expiresAt = Number(String(props.getProperty(key) || '0').split('|')[0]);
          if (expiresAt < Date.now()) {
            props.setProperty(key, (Date.now() + PORTAL_LOCK_EXPIRE_MS) + '|' + token);
            return true;
          }
        } finally {
          lock.releaseLock();
        }
      }
      Utilities.sleep(200 + Math.floor(Math.random() * 200));
    } while (Date.now() < deadline);
    return false;
  }

  static release(key, token) {
    try {
      const props = PropertiesService.getScriptProperties();
      if (String(props.getProperty(key) || '').split('|')[1] === token) props.deleteProperty(key);
    } catch (e) {
      Logger.log('PortalLock release: ' + e.message);
    }
  }
}
