/**
 * Backend_Home_BannerService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Carousel Main Page: maksimal 3 gambar (JPG, PNG, WEBP, GIF).
 * - Semua user yang sudah login boleh melihat; hanya Admin yang boleh mengubah.
 * - File disimpan di folder Drive privat milik akun deploy dan TIDAK pernah dibagikan lewat link:
 *   gambar dibaca server lalu dikirim langsung ke halaman setelah sesi diperiksa.
 */
const HOME_BANNER_CONFIG = Object.freeze({
  SLOTS: 3,
  MAX_BYTES: 2 * 1024 * 1024,
  MAX_TITLE: 80,
  FOLDER_NAME: 'HiPortal Banner',
  PROP_FOLDER: 'HIPORTAL_BANNER_FOLDER_ID',
  PROP_SLIDES: 'HIPORTAL_BANNER_SLIDES'
});

class HomeBannerService {
  constructor() {
    this.auth = new AuthenticationService();
    this.props = PropertiesService.getScriptProperties();
  }

  /** @returns {Array<Object|null>} selalu berisi 3 slot */
  readSlides() {
    let list = [];
    try { list = JSON.parse(this.props.getProperty(HOME_BANNER_CONFIG.PROP_SLIDES) || '[]'); } catch (e) { list = []; }
    const out = [];
    for (let i = 0; i < HOME_BANNER_CONFIG.SLOTS; i++) out.push(list[i] || null);
    return out;
  }

  list(token) {
    const auth = this.auth.validateSession(token);
    if (!auth.ok) return auth;
    const slides = [];
    this.readSlides().forEach(function (s, i) {
      if (!s) return;
      try {
        const bytes = DriveApp.getFileById(s.fileId).getBlob().getBytes();
        slides.push({ slot: i, title: s.title || '', src: 'data:' + s.mime + ';base64,' + Utilities.base64Encode(bytes) });
      } catch (e) {
        Logger.log('Banner slot ' + (i + 1) + ' tidak terbaca: ' + e.message);
      }
    });
    return { ok: true, slides: slides };
  }

  /** Jenis gambar ditentukan dari isi file, bukan dari nama atau tipe yang dikirim browser. */
  static detectMime(bytes) {
    const b = bytes.slice(0, 12).map(function (x) { return x & 0xff; });
    const text = String.fromCharCode.apply(null, b);
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x89 && text.slice(1, 4) === 'PNG') return 'image/png';
    if (text.slice(0, 6) === 'GIF87a' || text.slice(0, 6) === 'GIF89a') return 'image/gif';
    if (text.slice(0, 4) === 'RIFF' && text.slice(8, 12) === 'WEBP') return 'image/webp';
    return '';
  }

  getFolder() {
    const id = this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER);
    if (id) {
      try {
        const existing = DriveApp.getFolderById(id);
        if (!existing.isTrashed()) return existing;
      } catch (e) { /* folder lama sudah tidak ada: buat baru */ }
    }
    const folder = DriveApp.createFolder(HOME_BANNER_CONFIG.FOLDER_NAME);
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_FOLDER, folder.getId());
    return folder;
  }

  static trash(slide) {
    if (!slide) return;
    try { DriveApp.getFileById(slide.fileId).setTrashed(true); } catch (e) { Logger.log('Banner lama: ' + e.message); }
  }

  save(token, payload) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const d = payload || {};
    const slot = Number(d.slot);
    if (!(slot >= 0 && slot < HOME_BANNER_CONFIG.SLOTS && slot % 1 === 0)) return { ok: false, message: 'Posisi slide tidak valid.' };
    const base64 = String(d.base64 || '');
    if (!base64) return { ok: false, message: 'Pilih gambar terlebih dahulu.' };
    if (base64.length > HOME_BANNER_CONFIG.MAX_BYTES * 1.4) return { ok: false, message: 'Ukuran gambar maksimal 2 MB.' };

    let bytes;
    try { bytes = Utilities.base64Decode(base64); } catch (e) { return { ok: false, message: 'File gambar tidak dapat dibaca.' }; }
    if (bytes.length > HOME_BANNER_CONFIG.MAX_BYTES) return { ok: false, message: 'Ukuran gambar maksimal 2 MB.' };
    const mime = HomeBannerService.detectMime(bytes);
    if (!mime) return { ok: false, message: 'Format harus JPG, PNG, WEBP, atau GIF.' };

    const title = String(d.title || '').trim().slice(0, HOME_BANNER_CONFIG.MAX_TITLE);
    const file = this.getFolder().createFile(Utilities.newBlob(bytes, mime, 'banner_' + (slot + 1) + '.' + mime.split('/')[1]));
    const slides = this.readSlides();
    const old = slides[slot];
    slides[slot] = { fileId: file.getId(), mime: mime, title: title };
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_SLIDES, JSON.stringify(slides));
    HomeBannerService.trash(old);
    AuditLogRepository.write('BANNER_SAVED', auth.user.username, 'ADMIN', 'Slide ' + (slot + 1) + (title ? ': ' + title : ''));
    return { ok: true, message: 'Slide ' + (slot + 1) + ' berhasil disimpan.' };
  }

  remove(token, slotNo) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const slot = Number(slotNo);
    const slides = this.readSlides();
    if (!slides[slot]) return { ok: false, message: 'Slide ini masih kosong.' };
    const old = slides[slot];
    slides[slot] = null;
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_SLIDES, JSON.stringify(slides));
    HomeBannerService.trash(old);
    AuditLogRepository.write('BANNER_REMOVED', auth.user.username, 'ADMIN', 'Slide ' + (slot + 1));
    return { ok: true, message: 'Slide ' + (slot + 1) + ' berhasil dihapus.' };
  }
}
