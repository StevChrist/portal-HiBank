/**
 * Backend_Home_BannerService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Carousel Main Page: menampilkan 1 sampai 3 gambar dari satu folder Google Drive.
 * - Admin memilih gambar yang aktif lewat Kelola Banner. Sebelum ada pilihan, 3 gambar terbaru yang dipakai.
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
  PROP_AKTIF: 'HIPORTAL_CAROUSEL_AKTIF',
  THUMBS_PER_CALL: 6,
  CACHE_KEY: 'HIPORTAL_CAROUSEL_FILES_V2',
  CACHE_KEY_LIBRARY: 'HIPORTAL_CAROUSEL_LIBRARY_V1',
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

  /** Semua gambar di folder, terbaru lebih dulu, beserta alasan untuk file yang tidak bisa dipakai. */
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
    return { files: images, skipped: skipped, tooMany: it.hasNext() };
  }

  /** Gambar aktif sesuai urutan pilihan Admin. Pilihan yang filenya sudah tidak ada di folder dilewati. */
  pilihAktif(images) {
    let ids = [];
    try { ids = JSON.parse(this.props.getProperty(HOME_BANNER_CONFIG.PROP_AKTIF) || '[]'); } catch (e) { ids = []; }
    const dipilih = ids.map(function (id) { return images.find(function (f) { return f.id === id; }); }).filter(Boolean);
    return (dipilih.length ? dipilih : images).slice(0, HOME_BANNER_CONFIG.MAX_SLIDES);
  }

  list(token) {
    const auth = this.auth.validateSession(token);
    if (!auth.ok) return auth;
    const isAdmin = Boolean(auth.user && auth.user.isAdmin);
    const folderId = this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER);
    if (!folderId) return { ok: true, slides: [] };

    const slides = [];
    let files = null;
    try {
      // Admin selalu membaca folder langsung supaya perubahan segera terlihat.
      const cached = isAdmin ? null : this.cache.get(HOME_BANNER_CONFIG.CACHE_KEY);
      if (cached) {
        files = JSON.parse(cached);
      } else {
        files = this.pilihAktif(this.scan(DriveApp.getFolderById(folderId)).files);
        this.cache.put(HOME_BANNER_CONFIG.CACHE_KEY, JSON.stringify(files), HOME_BANNER_CONFIG.CACHE_TTL_SEC);
      }
    } catch (e) {
      Logger.log('Folder carousel tidak terbaca: ' + e.message);
      return { ok: true, slides: [], message: isAdmin ? 'Folder carousel tidak dapat dibaca: ' + e.message : '' };
    }

    files.forEach(function (f) {
      try {
        const bytes = DriveApp.getFileById(f.id).getBlob().getBytes();
        const mime = HomeBannerService.detectMime(bytes);
        if (mime) slides.push({ title: HomeBannerService.titleFromName(f.name), src: 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes) });
      } catch (e) {
        Logger.log('Gambar carousel tidak terbaca: ' + e.message);
      }
    });
    return { ok: true, slides: slides };
  }

  /** Isi folder untuk Kelola Banner. Gambar kecilnya diminta terpisah supaya daftar cepat tampil. */
  library(token) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const folderId = this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER);
    if (!folderId) return { ok: true, folder: null, items: [], aktif: [], skipped: [] };
    let folder, found;
    try {
      folder = DriveApp.getFolderById(folderId);
      found = this.scan(folder);
    } catch (e) {
      return { ok: true, folder: null, items: [], aktif: [], skipped: [], message: 'Folder carousel tidak dapat dibaca: ' + e.message };
    }
    this.cache.put(HOME_BANNER_CONFIG.CACHE_KEY_LIBRARY, JSON.stringify(found.files.map(function (f) { return f.id; })), 600);
    return {
      ok: true, folder: { name: folder.getName(), url: folder.getUrl() },
      items: found.files.map(function (f) { return { id: f.id, title: HomeBannerService.titleFromName(f.name) }; }),
      aktif: this.pilihAktif(found.files).map(function (f) { return f.id; }),
      skipped: found.skipped.slice(0, 20),
      message: found.tooMany ? 'Folder berisi lebih dari 100 file, sehingga sebagian gambar tidak terbaca. Pindahkan file lama ke folder lain.' : ''
    };
  }

  /** Hanya file di folder carousel yang boleh dibaca lewat sini. */
  thumbs(token, ids) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const cached = this.cache.get(HOME_BANNER_CONFIG.CACHE_KEY_LIBRARY);
    let boleh = [];
    try {
      boleh = cached ? JSON.parse(cached) : this.scan(DriveApp.getFolderById(this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER))).files.map(function (f) { return f.id; });
    } catch (e) {
      return { ok: false, message: 'Folder carousel tidak dapat dibaca.' };
    }
    const hasil = {};
    (Array.isArray(ids) ? ids : []).slice(0, HOME_BANNER_CONFIG.THUMBS_PER_CALL).forEach(function (id) {
      if (boleh.indexOf(id) === -1) return;
      try {
        const bytes = DriveApp.getFileById(id).getThumbnail().getBytes(), mime = HomeBannerService.detectMime(bytes);
        hasil[id] = mime ? 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes) : '';
      } catch (e) {
        hasil[id] = ''; // Drive belum membuat gambar kecil untuk file baru
      }
    });
    return { ok: true, thumbs: hasil };
  }

  setAktif(token, ids) {
    const auth = this.auth.requireAdmin(token);
    if (!auth.ok) return auth;
    const unik = (Array.isArray(ids) ? ids : []).map(String).filter(function (id, i, a) { return a.indexOf(id) === i; });
    if (!unik.length || unik.length > HOME_BANNER_CONFIG.MAX_SLIDES) return { ok: false, message: 'Aktifkan 1 sampai ' + HOME_BANNER_CONFIG.MAX_SLIDES + ' gambar.' };
    let images;
    try {
      images = this.scan(DriveApp.getFolderById(this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER))).files;
    } catch (e) {
      return { ok: false, message: 'Folder carousel tidak dapat dibaca: ' + e.message };
    }
    const names = [];
    for (let i = 0; i < unik.length; i++) {
      const f = images.find(function (x) { return x.id === unik[i]; });
      if (!f) return { ok: false, message: 'Ada gambar yang sudah tidak di folder. Klik Perbarui, lalu pilih lagi.' };
      if (!HomeBannerService.detectMime(DriveApp.getFileById(f.id).getBlob().getBytes())) return { ok: false, message: '"' + f.name + '" bukan file gambar yang valid.' };
      names.push(f.name);
    }
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_AKTIF, JSON.stringify(unik));
    this.cache.remove(HOME_BANNER_CONFIG.CACHE_KEY);
    AuditLogRepository.write('BANNER_ACTIVE_SET', auth.user.username, 'ADMIN', 'Banner aktif: ' + names.join(', '));
    return { ok: true, message: unik.length + ' banner aktif.' };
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
    if (id !== this.props.getProperty(HOME_BANNER_CONFIG.PROP_FOLDER)) this.props.deleteProperty(HOME_BANNER_CONFIG.PROP_AKTIF);
    this.props.setProperty(HOME_BANNER_CONFIG.PROP_FOLDER, id);
    this.cache.remove(HOME_BANNER_CONFIG.CACHE_KEY);
    this.cache.remove(HOME_BANNER_CONFIG.CACHE_KEY_LIBRARY);
    AuditLogRepository.write('BANNER_FOLDER_SET', auth.user.username, 'ADMIN', 'Folder carousel: ' + name);
    return { ok: true, message: 'Folder "' + name + '" dipakai untuk carousel.' };
  }
}

function apiHomeBannerLibrary(token) {
  return new HomeBannerService().library(token);
}

function apiHomeBannerThumbs(token, ids) {
  return new HomeBannerService().thumbs(token, ids);
}

function apiHomeBannerSetAktif(token, ids) {
  return PortalLock.run('HOME_BANNER', function () { return new HomeBannerService().setAktif(token, ids); });
}
