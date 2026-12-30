/**
 * Backend_Home_BannerService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Carousel Main Page: menampilkan 3 gambar terbaru dari satu folder Google Drive.
 * - Mengganti gambar cukup dengan mengunggah atau menghapus file di folder itu.
 * - Folder dipilih Admin lewat Kelola Banner; ID-nya disimpan di Script Properties, bukan di kode.
 * - Folder tidak perlu dibagikan lewat link: gambar dibaca server, lalu dikirim ke halaman
 *   setelah sesi user diperiksa. File selain gambar tidak pernah dikirim.
 */
const HOME_BANNER_CONFIG = Object.freeze({
  MAX_SLIDES: 3,
  MAX_BYTES: 2 * 1024 * 1024,
  MAX_FILES: 100,
  MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  PROP_FOLDER: 'HIPORTAL_CAROUSEL_FOLDER_ID',
  CACHE_KEY: 'HIPORTAL_CAROUSEL_FILES_V1',
  CACHE_TTL_SEC: 60
});

class HomeBannerService {
  constructor() {
    this.auth = new AuthenticationService();
    this.props = PropertiesService.getScriptProperties();
    this.cache = CacheService.getScriptCache();
  }

  /** Jenis gambar ditentukan dari isi file, bukan dari nama atau tipe yang tercatat. */
  static detectMime(bytes) {
    const b = bytes.slice(0, 12).map(function (x) { return x & 0xff; });
    const text = String.fromCharCode.apply(null, b);
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x89 && text.slice(1, 4) === 'PNG') return 'image/png';
    if (text.slice(0, 6) === 'GIF87a' || text.slice(0, 6) === 'GIF89a') return 'image/gif';
    if (text.slice(0, 4) === 'RIFF' && text.slice(8, 12) === 'WEBP') return 'image/webp';
    return '';
  }

  /** "Banner_Natal_2026.png" menjadi "Banner Natal 2026" */
  static titleFromName(name) {
    return String(name || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/[_\s]+/g, ' ').trim().slice(0, 80);
  }

  static folderIdFromLink(link) {
    const text = String(link || '').trim();
    const m = text.match(/\/folders\/([A-Za-z0-9_-]{10,})/) || text.match(/[?&]id=([A-Za-z0-9_-]{10,})/) || text.match(/^([A-Za-z0-9_-]{10,})$/);
    return m ? m[1] : '';
  }

  /** Memilih gambar terbaru di folder, beserta alasan untuk file yang tidak ditampilkan. */
  scan(folder) {
    const images = [], skipped = [];
    const it = folder.getFiles();
    let count = 0;
    while (it.hasNext() && count < HOME_BANNER_CONFIG.MAX_FILES) {
      const file = it.next();
      if (file.isTrashed()) continue;
      count++;
      const name = file.getName();
      if (HOME_BANNER_CONFIG.MIME_TYPES.indexOf(file.getMimeType()) === -1) {
        skipped.push({ name: name, reason: 'bukan JPG, PNG, WEBP, atau GIF' });
      } else if (file.getSize() > HOME_BANNER_CONFIG.MAX_BYTES) {
        skipped.push({ name: name, reason: 'lebih dari 2 MB' });
      } else {
        images.push({ id: file.getId(), name: name, created: file.getDateCreated().getTime() });
      }
    }
    images.sort(function (a, b) { return b.created - a.created; });
    images.slice(HOME_BANNER_CONFIG.MAX_SLIDES).forEach(function (f) {
      skipped.push({ name: f.name, reason: 'sudah ada 3 gambar yang lebih baru' });
    });
    return { files: images.slice(0, HOME_BANNER_CONFIG.MAX_SLIDES), skipped: skipped, tooMany: it.hasNext() };
  }

  list(token) {
    const auth = this.auth.validateSession(token);
    if (!auth.ok) return auth;
    const isAdmin = Boolean(auth.user && auth.user.isAdmin);
    const folderId = this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER);
    if (!folderId) return { ok: true, slides: [] };

    const slides = [];
    let found = null, folderInfo = null;
    try {
      // Admin selalu membaca folder langsung supaya gambar baru segera terlihat saat diperiksa.
      const cached = isAdmin ? null : this.cache.get(HOME_BANNER_CONFIG.CACHE_KEY);
      if (cached) {
        found = JSON.parse(cached);
      } else {
        const folder = DriveApp.getFolderById(folderId);
        found = this.scan(folder);
        if (isAdmin) folderInfo = { name: folder.getName(), url: folder.getUrl() };
        this.cache.put(HOME_BANNER_CONFIG.CACHE_KEY, JSON.stringify({ files: found.files }), HOME_BANNER_CONFIG.CACHE_TTL_SEC);
      }
    } catch (e) {
      Logger.log('Folder carousel tidak terbaca: ' + e.message);
      return { ok: true, slides: [], message: isAdmin ? 'Folder carousel tidak dapat dibaca: ' + e.message : '' };
    }

    found.files.forEach(function (f) {
      try {
        const bytes = DriveApp.getFileById(f.id).getBlob().getBytes();
        const mime = HomeBannerService.detectMime(bytes);
        if (!mime) {
          if (found.skipped) found.skipped.push({ name: f.name, reason: 'isi file bukan gambar' });
          return;
        }
        slides.push({ title: HomeBannerService.titleFromName(f.name), src: 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes) });
      } catch (e) {
        Logger.log('Gambar carousel tidak terbaca: ' + e.message);
      }
    });
    if (!isAdmin) return { ok: true, slides: slides };
    return {
      ok: true, slides: slides, folder: folderInfo, skipped: found.skipped.slice(0, 20),
      message: found.tooMany ? 'Folder berisi lebih dari 100 file, sehingga gambar terbaru bisa terlewat. Pindahkan file lama ke folder lain.' : ''
    };
  }

  setFolder(token, link) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const id = HomeBannerService.folderIdFromLink(link);
    if (!id) return { ok: false, message: 'Tempel link folder Google Drive, bukan link file.' };
    let name = '';
    try {
      name = DriveApp.getFolderById(id).getName();
    } catch (e) {
      return { ok: false, message: 'Folder tidak dapat dibuka. Pastikan akun deploy HiPortal punya akses ke folder itu. (' + e.message + ')' };
    }
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_FOLDER, id);
    this.cache.remove(HOME_BANNER_CONFIG.CACHE_KEY);
    AuditLogRepository.write('BANNER_FOLDER_SET', auth.user.username, 'ADMIN', 'Folder carousel: ' + name);
    return { ok: true, message: 'Folder "' + name + '" dipakai untuk carousel.' };
  }
}
