/**
 * Backend_Tunda_CabangService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * Input penundaan transaksi oleh Kantor Cabang, pembuatan Berita Acara dari template Google Docs, dan riwayatnya.
 * - Nama cabang diambil dari akun (branchScope), bukan dari isian browser.
 * - Baris log disimpan dulu, baru BA dibuat. Bila pembuatan BA gagal, BA dapat dibuat ulang dari baris yang sama.
 */
const TUNDA_CABANG = Object.freeze({
  TAB: 'Log_Cabang',
  TAB_MASTER: 'Master_Cabang',
  MASTER_CACHE: 'TUNDA_MASTER_CABANG_V1',
  CIF_MAKS: 30,          // pencarian CIF per akun
  CIF_JENDELA: 600,      // dalam 10 menit
  RIWAYAT_MAKS: 500
});

/** Urutan kolom tab Log_Cabang: [nama di kode, judul di Sheet]. Judul mengikuti hiTunda, ditambah kolom milik HiPortal di kanan. */
const TUNDA_CABANG_KOLOM = Object.freeze([
  ['noSurat', 'No Surat'], ['cabang', 'Cabang'], ['zona', 'Zona Waktu'], ['manager', 'Nama Manager'], ['jabatanManager', 'Jabatan Manager'],
  ['alamatKantor', 'Alamat Kantor'], ['cs', 'Nama CS'], ['jabatanCs', 'Jabatan CS'], ['alamatCs', 'Alamat CS'], ['cif', 'No CIF'], ['nama', 'Nama Nasabah'],
  ['tempatLahir', 'Tempat Lahir'], ['tglLahir', 'Tanggal Lahir'], ['pekerjaan', 'Pekerjaan'], ['alamatNasabah', 'Alamat Nasabah'], ['norek', 'No Rekening'],
  ['nominal', 'Nilai Nominal'], ['jenis', 'Jenis Transaksi'], ['info', 'Info Lain'], ['link', 'Link Dokumen'], ['waktuInput', 'Timestamp'], ['tglTunda', 'Tanggal Jam Tunda'],
  ['id', 'ID'], ['pertimbangan', 'Pertimbangan'], ['oleh', 'Diinput Oleh'], ['pdfId', 'ID PDF'], ['docId', 'ID Google Docs']
]);

const TUNDA_PERTIMBANGAN = Object.freeze({
  a: 'Nasabah melakukan transaksi yang patut diduga menggunakan harta kekayaan yang berasal dari tindak pidana',
  b: 'Nasabah memiliki rekening untuk menampung harta kekayaan yang berasal dari tindak pidana',
  c: 'Nasabah diketahui dan/atau patut diduga menggunakan dokumen palsu'
});

class TundaCabangService {
  constructor() {
    this.auth = new AuthenticationService();
    this.repo = new TundaDataRepository();
  }

  /* ==================== HAK AKSES ==================== */

  /** Pemeriksaan untuk input data. Mengembalikan cabang akun; Admin tidak terkunci ke satu cabang. */
  aksesInput(token) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'KANTOR_CABANG');
    if (!a.ok) return a;
    const cabang = String(a.user.branchScope || '').trim();
    if (!cabang && !a.user.isAdmin) return { ok: false, code: 'NO_BRANCH', message: 'Akun Anda belum dihubungkan ke Kantor Cabang. Hubungi Administrator.' };
    return { ok: true, user: a.user, cabang: a.user.isAdmin ? '' : cabang };
  }

  /** Pemeriksaan untuk melihat data: tim AML melihat semua cabang, Kantor Cabang hanya miliknya. */
  aksesLihat(token) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER', 'VIEW', 'KANTOR_CABANG']);
    if (!a.ok) return a;
    if (TundaAkses.timAml(a.user)) return { ok: true, user: a.user, cabang: '' };
    return this.aksesInput(token);
  }

  /** "KC Medan", "Kantor Cabang Medan", dan "Medan" dianggap cabang yang sama. */
  static kunciCabang(nama) {
    return String(nama || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(kantor cabang pembantu|kantor cabang|kcp|kc)\b/g, ' ').replace(/[^a-z0-9]/g, '');
  }

  /* ==================== DATA MASTER ==================== */

  masterCabang() {
    const cached = BaseSheetRepository.getCacheJson(TUNDA_CABANG.MASTER_CACHE);
    if (cached) return cached;
    const ss = SpreadsheetHandleCache.open(PRODUCTION_RESOURCE_IDS.TUNDA_MASTER_CABANG_SHEET_ID);
    const sh = ss.getSheetByName(TUNDA_CABANG.TAB_MASTER) || ss.getSheets()[0];
    const n = sh.getLastRow() - 1;
    const rows = n < 1 ? [] : sh.getRange(2, 1, n, 8).getDisplayValues().map(function (r) {
      const t = r.map(function (v) { return TundaFormatter.text(v); });
      return { cabang: t[0], alamatKantor: t[1], zona: t[2] || 'WIB', manager: t[3], jabatanManager: t[4] || 'Operation Manager', cs: t[5], jabatanCs: t[6] || 'Customer Service', alamatCs: t[7] };
    }).filter(function (r) { return r.cabang; });
    BaseSheetRepository.putCacheJson(TUNDA_CABANG.MASTER_CACHE, rows, 600);
    return rows;
  }

  formAwal(token) {
    const a = this.aksesInput(token);
    if (!a.ok) return a;
    let master = [], catatan = '';
    try { master = this.masterCabang(); } catch (e) { catatan = 'Master Cabang belum dapat dibaca. Isi data petugas secara manual.'; }
    const kunci = TundaCabangService.kunciCabang(a.cabang);
    if (a.cabang) {
      master = master.filter(function (m) { return TundaCabangService.kunciCabang(m.cabang) === kunci; }).slice(0, 1)
        .map(function (m) { return Object.assign({}, m, { cabang: a.cabang }); });
      if (!master.length && !catatan) catatan = 'Data ' + a.cabang + ' belum ada di Master Cabang. Isi data petugas secara manual.';
    }
    return {
      ok: true, terkunci: Boolean(a.cabang), cabang: a.cabang, master: master, catatan: catatan,
      pilihanCabang: a.cabang ? [a.cabang] : HIBANK_BRANCH_ACCOUNTS.map(function (b) { return b.branch; }),
      pertimbangan: TUNDA_PERTIMBANGAN
    };
  }

  cariCif(token, cifInput) {
    const a = this.aksesInput(token);
    if (!a.ok) return a;
    const cif = String(cifInput || '').replace(/\D/g, '');
    if (cif.length < 4) return { ok: false, message: 'Isi nomor CIF lengkap.' };

    const cache = CacheService.getScriptCache(), k = 'TUNDA_CIF_' + a.user.userId;
    const n = Number(cache.get(k) || 0) + 1;
    if (n > TUNDA_CABANG.CIF_MAKS) {
      AuditLogRepository.writeThrottled('cif:' + a.user.userId, TUNDA_CABANG.CIF_JENDELA, 'TUNDA_CIF_LOOKUP_BLOCKED', a.user.username, 'TUNDA:KANTOR_CABANG', 'Melewati ' + TUNDA_CABANG.CIF_MAKS + ' pencarian CIF dalam 10 menit');
      return { ok: false, code: 'THROTTLED', message: 'Terlalu banyak pencarian CIF. Coba lagi 10 menit lagi, atau isi data nasabah secara manual.' };
    }
    cache.put(k, String(n), TUNDA_CABANG.CIF_JENDELA);

    let data = null;
    try { data = this.bacaNasabah(cif, a.cabang); } catch (e) { Logger.log('cariCif: ' + e.message); return { ok: false, message: 'Master Data Individu belum dapat dibaca. Isi data nasabah secara manual.' }; }
    AuditLogRepository.write('TUNDA_CIF_LOOKUP', a.user.username, 'TUNDA:KANTOR_CABANG', 'CIF ' + cif + (data ? ' ditemukan' : ' tidak ditemukan') + (a.cabang ? ' [Cabang: ' + a.cabang + ']' : ''));
    return data ? { ok: true, data: data } : { ok: false, code: 'NOT_FOUND', message: 'CIF ' + cif + ' tidak ditemukan. Periksa nomornya atau isi secara manual.' };
  }

  /** Mencari satu CIF yang sama persis tanpa membaca seluruh sheet. */
  bacaNasabah(cif, cabangAkun) {
    const sh = SpreadsheetHandleCache.open(PRODUCTION_RESOURCE_IDS.TUNDA_MASTER_INDIVIDU_SHEET_ID).getSheets()[0];
    if (sh.getLastRow() < 2) return null;
    const lebar = sh.getLastColumn();
    const judul = sh.getRange(1, 1, 1, lebar).getDisplayValues()[0].map(function (h) { return h.toLowerCase().replace(/[^a-z0-9]/g, ''); });
    const cari = function (daftar) { return judul.findIndex(function (h) { return daftar.some(function (d) { return h.indexOf(d) !== -1; }); }); };
    const iCif = cari(['cifnumber', 'nomorcif', 'nocif', 'cif']);
    if (iCif === -1) throw new Error('Kolom CIF tidak ditemukan.');
    const sel = sh.getRange(2, iCif + 1, sh.getLastRow() - 1, 1).createTextFinder(cif).matchEntireCell(true).findNext();
    if (!sel) return null;
    const r = sh.getRange(sel.getRow(), 1, 1, lebar).getDisplayValues()[0];
    const isi = function (daftar) { const i = cari(daftar); return i === -1 ? '' : TundaFormatter.text(r[i]); };

    // Bila Master Data memuat nama cabang yang dikenal, cabang lain tidak boleh melihat nasabahnya.
    const milik = TundaCabangService.kunciCabang(isi(['namacabang', 'cabang', 'branch']));
    const dikenal = HIBANK_BRANCH_ACCOUNTS.some(function (b) { return TundaCabangService.kunciCabang(b.branch) === milik; });
    if (cabangAkun && dikenal && milik !== TundaCabangService.kunciCabang(cabangAkun)) return null;

    return {
      cif: cif, nama: isi(['namalengkap', 'nama']), alamatNasabah: isi(['alamattempattinggal', 'alamat', 'address']),
      tempatLahir: isi(['tempatlahir', 'placeofbirth']), tglLahir: isi(['tanggallahir', 'dateofbirth']), pekerjaan: isi(['pekerjaan', 'occupation'])
    };
  }

  /* ==================== LOG CABANG ==================== */

  tabLog(buat) {
    const ss = this.repo.getSpreadsheet();
    if (!ss) throw new Error('Sheet Tunda tidak dapat dibuka.');
    let sh = ss.getSheetByName(TUNDA_CABANG.TAB);
    if (!sh && !buat) return null;
    if (!sh) sh = ss.insertSheet(TUNDA_CABANG.TAB);
    const judul = TUNDA_CABANG_KOLOM.map(function (k) { return k[1]; });
    if (sh.getMaxColumns() < judul.length) sh.insertColumnsAfter(sh.getMaxColumns(), judul.length - sh.getMaxColumns());
    // Tab salinan dari hiTunda belum punya kolom milik HiPortal, jadi hanya judul yang kurang yang ditambahkan.
    const ada = sh.getLastRow() === 0 ? 0 : sh.getLastColumn();
    if (ada < judul.length) {
      sh.getRange(1, ada + 1, 1, judul.length - ada).setValues([judul.slice(ada)]);
      BaseSheetRepository.styleHeaderRow(sh, judul.length);
    }
    return sh;
  }

  static bacaBaris(r) {
    const o = {};
    TUNDA_CABANG_KOLOM.forEach(function (k, i) { o[k[0]] = String(r[i] == null ? '' : r[i]).replace(/^'/, ''); });
    return o;
  }

  cariBaris(sh, id) {
    const iId = TUNDA_CABANG_KOLOM.findIndex(function (k) { return k[0] === 'id'; });
    const n = sh.getLastRow() - 1;
    if (n < 1) return null;
    const ids = sh.getRange(2, iId + 1, n, 1).getDisplayValues();
    for (let i = n - 1; i >= 0; i--) {
      if (ids[i][0] === id) return { baris: i + 2, data: TundaCabangService.bacaBaris(sh.getRange(i + 2, 1, 1, TUNDA_CABANG_KOLOM.length).getDisplayValues()[0]) };
    }
    return null;
  }

  /** Baris log beserta pemeriksaan bahwa cabang akun memang pemiliknya. */
  barisMilik(akses, id) {
    const sh = this.tabLog(false);
    const b = sh && /^[A-Za-z0-9-]{16,40}$/.test(String(id || '')) ? this.cariBaris(sh, String(id)) : null;
    if (!b || (akses.cabang && TundaCabangService.kunciCabang(b.data.cabang) !== TundaCabangService.kunciCabang(akses.cabang))) return null;
    return { sh: sh, baris: b.baris, data: b.data };
  }

  static periksa(d) {
    const wajib = { noSurat: 'Nomor surat', manager: 'Nama Manager', cs: 'Nama CS', cif: 'No CIF', nama: 'Nama nasabah', norek: 'No rekening' };
    const kosong = Object.keys(wajib).filter(function (k) { return !d[k]; }).map(function (k) { return wajib[k]; });
    if (kosong.length) return kosong.join(', ') + ' wajib diisi.';
    if (!/^\d{4,20}$/.test(d.cif)) return 'No CIF hanya boleh berisi angka.';
    if (!/^\d{6,20}$/.test(d.norek)) return 'No rekening harus 6-20 angka.';
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(d.tglTunda)) return 'Tanggal dan jam tunda wajib diisi.';
    return '';
  }

  simpan(token, payload) {
    const a = this.aksesInput(token);
    if (!a.ok) return a;
    const p = payload || {}, d = {};
    TUNDA_CABANG_KOLOM.forEach(function (k) { d[k[0]] = String(p[k[0]] == null ? '' : p[k[0]]).replace(/\s+/g, ' ').trim().slice(0, 300); });
    if (!/^[A-Za-z0-9-]{16,40}$/.test(d.id)) return { ok: false, message: 'Permintaan tidak dikenali. Muat ulang halaman.' };

    d.cabang = a.cabang || d.cabang;
    if (!HIBANK_BRANCH_ACCOUNTS.some(function (b) { return b.branch === d.cabang; }) && !a.cabang) return { ok: false, message: 'Pilih Kantor Cabang.' };
    d.cif = d.cif.replace(/\D/g, '');
    d.norek = d.norek.replace(/\D/g, '');
    d.nominal = String(TundaFormatter.parseSaldo(d.nominal) || 0);
    d.zona = ['WIB', 'WITA', 'WIT'].indexOf(d.zona) !== -1 ? d.zona : 'WIB';
    d.jenis = d.jenis || 'Saldo Rekening';
    d.info = d.info || 'Pemblokiran Debit & Kredit';
    d.pertimbangan = ['a', 'b', 'c'].filter(function (x) { return d.pertimbangan.indexOf(x) !== -1; }).join('') || 'abc';
    d.waktuInput = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    d.oleh = a.user.username;
    d.link = d.pdfId = d.docId = '';
    const salah = TundaCabangService.periksa(d);
    if (salah) return { ok: false, message: salah };

    const self = this;
    const hasil = PortalLock.run('TUNDA_LOG_CABANG', function () {
      const sh = self.tabLog(true);
      // Id dibuat sekali per isian, jadi klik dua kali atau koneksi terputus tidak menghasilkan baris ganda.
      const lama = self.cariBaris(sh, d.id);
      if (lama) return TundaCabangService.kunciCabang(lama.data.cabang) === TundaCabangService.kunciCabang(d.cabang) ? { ok: true, sudahAda: true } : { ok: false, message: 'Permintaan tidak dikenali.' };
      const baris = sh.getLastRow() + 1;
      if (baris > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
      sh.getRange(baris, 1, 1, TUNDA_CABANG_KOLOM.length).setNumberFormat('@')
        .setValues([TUNDA_CABANG_KOLOM.map(function (k) { return TundaFormatter.safeCellText(d[k[0]]); })]);
      return { ok: true };
    });
    if (!hasil.ok) return hasil;
    if (!hasil.sudahAda) AuditLogRepository.write('TUNDA_CABANG_CREATED', a.user.username, 'TUNDA:KANTOR_CABANG', d.noSurat + ' CIF ' + d.cif + ' [Cabang: ' + d.cabang + ']');
    return this.terbitkan(a, d.id);
  }

  buatBa(token, id) {
    const a = this.aksesInput(token);
    if (!a.ok) return a;
    return this.terbitkan(a, id);
  }

  /** Membuat BA dari baris log. Aman dipanggil berulang: BA yang sudah jadi tidak dibuat dua kali. */
  terbitkan(akses, id) {
    const self = this;
    // Kunci per baris, sehingga cabang lain tidak ikut menunggu.
    return PortalLock.run('TUNDA_BA_' + String(id).slice(0, 40), function () {
      const b = self.barisMilik(akses, id);
      if (!b) return { ok: false, message: 'Data tidak ditemukan.' };
      if (b.data.pdfId) return { ok: true, item: TundaCabangService.ringkas(b.data, true), message: 'Berita Acara sudah tersedia.' };
      try {
        const f = TundaBaCabang.buat(b.data);
        Object.assign(b.data, f);
        const tulis = function (k) { b.sh.getRange(b.baris, TUNDA_CABANG_KOLOM.findIndex(function (x) { return x[0] === k; }) + 1).setValue(b.data[k]); };
        ['link', 'pdfId', 'docId'].forEach(tulis);
        AuditLogRepository.write('TUNDA_BA_GENERATED', akses.user.username, 'TUNDA:KANTOR_CABANG', b.data.noSurat + ' [Cabang: ' + b.data.cabang + ']');
        return { ok: true, item: TundaCabangService.ringkas(b.data, true), message: 'Data tersimpan dan Berita Acara selesai dibuat.' };
      } catch (e) {
        Logger.log('BA cabang gagal: ' + e.message);
        return { ok: true, baGagal: true, item: TundaCabangService.ringkas(b.data, true), message: 'Data tersimpan, tetapi Berita Acara gagal dibuat. Klik "Buat BA" di Riwayat untuk mencoba lagi.' };
      }
    });
  }

  static ringkas(d, boleh) {
    return {
      id: d.id, noSurat: d.noSurat, cabang: d.cabang, cif: d.cif, nama: d.nama, norek: d.norek, nominal: Number(d.nominal) || TundaFormatter.parseSaldo(d.nominal),
      tglTunda: d.tglTunda, zona: d.zona, waktuInput: d.waktuInput, oleh: d.oleh, adaBa: Boolean(d.pdfId), linkLama: d.pdfId ? '' : d.link,
      docUrl: d.docId ? 'https://docs.google.com/document/d/' + d.docId + '/edit' : '', bolehBuat: Boolean(boleh && d.id)
    };
  }

  riwayat(token) {
    const a = this.aksesLihat(token);
    if (!a.ok) return a;
    const sh = this.tabLog(false);
    const n = sh ? sh.getLastRow() - 1 : 0;
    const boleh = a.user.isAdmin || TundaAkses.rolesUser(a.user).indexOf('KANTOR_CABANG') !== -1;
    const kunci = TundaCabangService.kunciCabang(a.cabang);
    const items = n < 1 ? [] : sh.getRange(2, 1, n, TUNDA_CABANG_KOLOM.length).getDisplayValues().map(TundaCabangService.bacaBaris).filter(function (d) {
      return d.noSurat && (!a.cabang || TundaCabangService.kunciCabang(d.cabang) === kunci);
    });
    return {
      ok: true, cabang: a.cabang, total: items.length,
      items: items.slice(-TUNDA_CABANG.RIWAYAT_MAKS).reverse().map(function (d) {
        const r = TundaCabangService.ringkas(d, boleh);
        if (a.cabang) r.docUrl = ''; // folder Drive hanya dapat dibuka tim AML
        return r;
      })
    };
  }

  unduhBa(token, id) {
    const a = this.aksesLihat(token);
    if (!a.ok) return a;
    const b = this.barisMilik(a, id);
    if (!b || !b.data.pdfId) return { ok: false, message: 'Berita Acara belum tersedia.' };
    try {
      const blob = DriveApp.getFileById(b.data.pdfId).getBlob();
      AuditLogRepository.write('TUNDA_BA_DOWNLOADED', a.user.username, 'TUNDA', b.data.noSurat + ' [Cabang: ' + b.data.cabang + ']');
      return { ok: true, nama: blob.getName(), base64: Utilities.base64Encode(blob.getBytes()) };
    } catch (e) {
      return { ok: false, message: 'Berkas tidak dapat dibuka. Mungkin sudah dihapus dari Drive.' };
    }
  }
}

/** Mengisi template Berita Acara cabang. */
class TundaBaCabang {
  static isian(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(d.tglTunda);
    if (!m) throw new Error('Tanggal tunda tidak valid.');
    const tgl = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const lengkap = TundaFormatter.formatTanggalIndoDenganHari(tgl), tanggal = TundaFormatter.formatTanggalIndo(tgl);
    const poin = d.pertimbangan.split('').map(function (k) { return TUNDA_PERTIMBANGAN[k]; }).filter(Boolean);
    const daftar = poin.map(function (t, i) {
      return String.fromCharCode(97 + i) + '. ' + t + (i === poin.length - 1 ? '.' : i === poin.length - 2 ? '; atau' : ';');
    }).join('\n');
    return {
      NO_BA: d.noSurat, PETUGAS_NAMA: d.manager, PETUGAS_JABATAN: d.jabatanManager, PETUGAS_UNIT: d.cabang, PETUGAS_ALAMAT: d.alamatKantor, CABANG: d.cabang,
      HARI_TANGGAL: lengkap, HARI: lengkap.split(',')[0], TANGGAL: tanggal, TANGGAL_SLASH: m[3] + '/' + m[2] + '/' + m[1], JAM: m[4] + '.' + m[5], ZONA: d.zona,
      SAKSI_NAMA: d.cs, SAKSI_JABATAN: d.jabatanCs, SAKSI_ALAMAT: d.alamatCs,
      NASABAH_NAMA: d.nama, NASABAH_TTL: [d.tempatLahir, d.tglLahir].filter(Boolean).join(', '), NASABAH_PEKERJAAN: d.pekerjaan, NASABAH_ALAMAT: d.alamatNasabah,
      NO_REKENING: d.norek, NILAI_NOMINAL: 'Rp ' + String(Math.round(Number(d.nominal) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
      JENIS_TRANSAKSI: d.jenis, INFO_LAIN: d.info, PERTIMBANGAN_POIN: daftar, PERTIMBANGAN: daftar,
      TTD_PETUGAS_NAMA: d.manager, TTD_PETUGAS_JABATAN: d.jabatanManager, TTD_SAKSI_NAMA: d.cs, TTD_SAKSI_JABATAN: d.jabatanCs
    };
  }

  static namaBerkas(d) {
    const m = d.tglTunda.slice(0, 10).split('-').map(Number);
    return ['BA_Penundaan', d.nama, d.noSurat, TundaFormatter.formatTanggalIndo(new Date(m[0], m[1] - 1, m[2])).replace(/ /g, '-')]
      .map(function (t) { return String(t).replace(/[\\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_'); }).join('_').slice(0, 180);
  }

  /** Mengganti {{KEY}} atau [KEY] pada satu bagian dokumen tanpa mengubah format huruf di sekitarnya. */
  static isi(bagian, data) {
    if (!bagian) return;
    Object.keys(data).forEach(function (key) {
      const nilai = String(data[key] || '').trim() || '-';
      ['\\{\\{\\s*' + key + '\\s*\\}\\}', '\\[\\s*' + key + '\\s*\\]'].forEach(function (pola) {
        for (let i = 0; i < 50; i++) {
          const h = bagian.findText(pola);
          if (!h) break;
          const t = h.getElement().asText(), awal = h.getStartOffset(), akhir = h.getEndOffsetInclusive();
          // Sisipkan dulu baru hapus, supaya teks tidak pernah kosong (Google Docs menolak teks kosong).
          t.insertText(akhir + 1, nilai);
          t.deleteText(awal, akhir);
        }
      });
    });
  }

  static buat(d) {
    const data = TundaBaCabang.isian(d), nama = TundaBaCabang.namaBerkas(d);
    const folder = DriveApp.getFolderById(TUNDA_CONFIG.CABANG_BA_FOLDER_ID);
    const salinan = DriveApp.getFileById(TUNDA_CONFIG.BA_CABANG_TEMPLATE_ID).makeCopy(nama, folder);
    try {
      const doc = DocumentApp.openById(salinan.getId());
      const body = doc.getBody();
      [body, doc.getHeader(), doc.getFooter()].forEach(function (b) { TundaBaCabang.isi(b, data); });
      // Paragraf kosong di akhir template sering membuat halaman kedua yang kosong.
      for (let i = body.getNumChildren() - 1; i > 0; i--) {
        const c = body.getChild(i);
        if (c.getType() !== DocumentApp.ElementType.PARAGRAPH || c.asParagraph().getText().trim() || c.asParagraph().getNumChildren()) break;
        try { c.removeFromParent(); } catch (e) { break; }
      }
      doc.saveAndClose();
      const pdf = folder.createFile(salinan.getAs('application/pdf').setName(nama + '.pdf'));
      return { pdfId: pdf.getId(), docId: salinan.getId(), link: pdf.getUrl() };
    } catch (e) {
      try { salinan.setTrashed(true); } catch (e2) { /* salinan boleh tertinggal */ }
      throw e;
    }
  }
}

function apiTundaCabangForm(token) { return new TundaCabangService().formAwal(token); }
function apiTundaCabangCif(token, cif) { return new TundaCabangService().cariCif(token, cif); }
function apiTundaCabangSimpan(token, payload) { return new TundaCabangService().simpan(token, payload); }
function apiTundaCabangBuatBa(token, id) { return new TundaCabangService().buatBa(token, id); }
function apiTundaCabangRiwayat(token) { return new TundaCabangService().riwayat(token); }
function apiTundaCabangUnduhBa(token, id) { return new TundaCabangService().unduhBa(token, id); }
