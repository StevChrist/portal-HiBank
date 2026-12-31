/**
 * Backend_Tunda_EmailService.gs
 * HiPortal — PT Bank Hibank Indonesia
 *
 * - Lampiran Email: mencari lampiran di Gmail AML per tanggal, melihat isi ZIP, dan menyimpannya ke Drive.
 * - Unduh BA otomatis: menyalakan atau mematikan jadwal sinkronisasi Berita Acara.
 * - Verifikasi Email IASC: menyetujui hasil pencocokan email yang dikumpulkan script di Sheet Tunda.
 */
const TUNDA_EMAIL = Object.freeze({
  IZIN_CACHE: 'TUNDA_EMAIL_IZIN_',
  IZIN_DETIK: 3600,
  MAKS_THREAD: 60,
  MAKS_PRATINJAU: 12 * 1024 * 1024,
  MIN_UKURAN: 20 * 1024,
  UNDUH_PROP: 'TUNDA_LAMPIRAN_TERSIMPAN',
  AUTO_PROP: 'TUNDA_AUTO_BA_MENIT',
  RIWAYAT_PROP: 'TUNDA_AUTO_BA_RIWAYAT',
  TAB_VERIFIKASI: 'Cache_Email_IASC'
});

/** Judul tab Cache_Email_IASC, sama dengan yang ditulis script di Sheet Tunda. */
const TUNDA_VERIFIKASI_KOLOM = Object.freeze([
  ['key', 'Row_Key'], ['tglIasc', 'Tgl_IASC_Masuk'], ['waktuEmail', 'Timestamp_Notif_Email'], ['norek', 'Norek'], ['nama', 'Nama_Nasabah'],
  ['ntl', 'No_Tindak_Lanjut_IASC'], ['layer', 'Layer'], ['tglTrx', 'Tgl_Transaksi_Email'], ['subjek', 'Subjek'], ['threadId', 'Thread_ID'],
  ['cocok', 'Match_Type'], ['status', 'Status_Verifikasi'], ['cuplikan', 'Snippet_Email']
]);

class TundaEmailService {
  constructor() {
    this.auth = new AuthenticationService();
    this.repo = new TundaDataRepository();
  }

  /* ==================== LAMPIRAN EMAIL ==================== */

  static jenis(nama, ukuran) {
    if (/\.zip$/i.test(nama)) return 'ZIP';
    if (/berita\s*acara|(^|[^a-z])ba([^a-z]|$)|penundaan|pemblokiran|henti\s*sementara/i.test(nama)) return 'BA';
    return /\.(jpe?g|png)$/i.test(nama) || ukuran < 40 * 1024 ? 'PERIKSA' : 'LAIN';
  }

  cariLampiran(token, saring) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    const s = saring || {}, pola = /^\d{4}-\d{2}-\d{2}$/;
    if (!pola.test(s.dari) || !pola.test(s.sampai) || s.dari > s.sampai) return { ok: false, message: 'Rentang tanggal belum benar.' };
    const awal = new Date(s.dari + 'T' + (/^\d{2}:\d{2}$/.test(s.jamDari) ? s.jamDari : '00:00') + ':00+07:00').getTime();
    const akhir = new Date(s.sampai + 'T' + (/^\d{2}:\d{2}$/.test(s.jamSampai) ? s.jamSampai : '23:59') + ':59+07:00').getTime();
    if (akhir - awal > 31 * 86400000) return { ok: false, message: 'Rentang tanggal maksimal 31 hari.' };

    const threads = GmailApp.search('label:iasc has:attachment -subject:"Pembatasan Akses" after:' + Math.floor(awal / 1000) + ' before:' + (Math.floor(akhir / 1000) + 1), 0, TUNDA_EMAIL.MAKS_THREAD);
    const tersimpan = this.repo.readPropJson(TUNDA_EMAIL.UNDUH_PROP) || [];
    const items = [], izin = {};
    // Satu panggilan untuk semua email, jauh lebih cepat daripada membuka thread satu per satu.
    (threads.length ? GmailApp.getMessagesForThreads(threads) : []).forEach(function (msgs) {
      msgs.forEach(function (msg) {
        const t = msg.getDate().getTime();
        if (t < awal || t > akhir) return;
        msg.getAttachments({ includeInlineImages: false, includeAttachments: true }).forEach(function (att, i) {
          const nama = String(att.getName() || ''), ukuran = att.getSize();
          if (!/\.(pdf|jpe?g|png|zip)$/i.test(nama) || ukuran < TUNDA_EMAIL.MIN_UKURAN) return;
          const id = msg.getId();
          izin[id] = 1;
          items.push({
            msgId: id, idx: i, nama: nama, kb: Math.round(ukuran / 1024), jenis: TundaEmailService.jenis(nama, ukuran), subjek: String(msg.getSubject() || '').slice(0, 140),
            waktu: Utilities.formatDate(msg.getDate(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm'), tersimpan: tersimpan.indexOf(id + ':' + i) !== -1
          });
        });
      });
    });
    items.sort(function (x, y) { return x.waktu < y.waktu ? 1 : x.waktu > y.waktu ? -1 : x.idx - y.idx; });
    CacheService.getScriptCache().put(TUNDA_EMAIL.IZIN_CACHE + a.user.userId, JSON.stringify(Object.keys(izin)), TUNDA_EMAIL.IZIN_DETIK);
    return { ok: true, items: items, terpotong: threads.length === TUNDA_EMAIL.MAKS_THREAD };
  }

  /** Hanya email dari hasil pencarian user sendiri yang boleh dibuka, bukan sembarang email di kotak masuk. */
  lampiran(user, msgId, idx) {
    let izin = [];
    try { izin = JSON.parse(CacheService.getScriptCache().get(TUNDA_EMAIL.IZIN_CACHE + user.userId) || '[]'); } catch (e) { izin = []; }
    if (izin.indexOf(String(msgId)) === -1) throw new Error('Hasil pencarian sudah kedaluwarsa. Klik Cari lagi.');
    const att = GmailApp.getMessageById(String(msgId)).getAttachments({ includeInlineImages: false, includeAttachments: true })[Number(idx)];
    if (!att) throw new Error('Lampiran tidak ditemukan.');
    return att.copyBlob();
  }

  static isiZip(blob) {
    blob.setContentType('application/zip');
    return Utilities.unzip(blob).filter(function (b) { return /\.(pdf|jpe?g|png)$/i.test(b.getName()) && !/__MACOSX|(^|\/)\._/.test(b.getName()); });
  }

  lihatZip(token, msgId, idx) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    try {
      return { ok: true, isi: TundaEmailService.isiZip(this.lampiran(a.user, msgId, idx)).map(function (b, i) {
        const nama = b.getName().split('/').pop();
        const n = b.getBytes().length;
        return { entri: i, nama: nama, kb: Math.round(n / 1024), jenis: TundaEmailService.jenis(nama, n) };
      }) };
    } catch (e) { return { ok: false, message: 'ZIP tidak dapat dibuka: ' + e.message }; }
  }

  berkas(user, item) {
    const blob = this.lampiran(user, item.msgId, item.idx);
    if (item.entri === undefined || item.entri === null) return blob;
    const isi = TundaEmailService.isiZip(blob)[Number(item.entri)];
    if (!isi) throw new Error('Isi ZIP tidak ditemukan.');
    return isi.setName(isi.getName().split('/').pop());
  }

  ambil(token, item) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    try {
      const blob = this.berkas(a.user, item || {}), bytes = blob.getBytes();
      if (bytes.length > TUNDA_EMAIL.MAKS_PRATINJAU) return { ok: false, message: 'Berkas lebih dari 12 MB. Simpan ke Drive untuk membukanya.' };
      return { ok: true, nama: blob.getName(), base64: Utilities.base64Encode(bytes) };
    } catch (e) { return { ok: false, message: e.message }; }
  }

  /** Browser mengirim paling banyak 10 berkas per panggilan supaya tidak melewati batas waktu Apps Script. */
  simpan(token, payload) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    const p = payload || {}, self = this;
    const daftar = (Array.isArray(p.items) ? p.items : []).slice(0, 10);
    if (!daftar.length) return { ok: false, message: 'Pilih minimal satu lampiran.' };
    let folder;
    try {
      const batch = String(p.batch || '').replace(/[\\\/]/g, '-').trim().slice(0, 60);
      const root = DriveApp.getFolderById(TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
      const anak = function (induk, nama) { const it = induk.getFoldersByName(nama); return it.hasNext() ? it.next() : induk.createFolder(nama); };
      folder = PortalLock.run('TUNDA_FOLDER', function () {
        const harian = anak(root, TundaFormatter.formatTanggalIndo(new Date()));
        return { ok: true, f: batch ? anak(harian, batch) : harian };
      });
      if (!folder.ok) return folder;
      folder = folder.f;
    } catch (e) { return { ok: false, message: 'Folder Drive tidak dapat dibuka: ' + e.message }; }

    const berhasil = [], gagal = [];
    daftar.forEach(function (it) {
      try {
        const blob = self.berkas(a.user, it), nama = blob.getName();
        const sama = folder.getFilesByName(nama), ukuran = blob.getBytes().length;
        let ada = false;
        while (sama.hasNext()) if (sama.next().getSize() === ukuran) ada = true;
        if (!ada) folder.createFile(blob);
        berhasil.push({ msgId: it.msgId, idx: it.idx, entri: it.entri, nama: nama, sudahAda: ada });
      } catch (e) { gagal.push({ msgId: it.msgId, idx: it.idx, entri: it.entri, pesan: e.message }); }
    });
    const kunci = berhasil.map(function (b) { return b.msgId + ':' + b.idx; });
    if (kunci.length) {
      PortalLock.run('TUNDA_LAMPIRAN', function () {
        const lama = self.repo.readPropJson(TUNDA_EMAIL.UNDUH_PROP) || [];
        const baru = lama.concat(kunci.filter(function (k, i) { return lama.indexOf(k) === -1 && kunci.indexOf(k) === i; }));
        self.repo.writePropJson(TUNDA_EMAIL.UNDUH_PROP, baru.slice(-350)); // satu properti maksimal 9 KB
        return { ok: true };
      });
      AuditLogRepository.write('TUNDA_ATTACHMENT_SAVED', a.user.username, 'TUNDA:MAKER', kunci.length + ' lampiran ke folder ' + folder.getName());
    }
    return { ok: berhasil.length > 0, berhasil: berhasil, gagal: gagal, folderUrl: folder.getUrl(), folder: folder.getName(), message: berhasil.length ? '' : (gagal[0] && gagal[0].pesan) || 'Tidak ada berkas yang tersimpan.' };
  }

  /* ==================== UNDUH BA OTOMATIS ==================== */

  autoBa(token, menitBaru) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    const fn = 'tundaScheduledSyncBeritaAcara', props = PropertiesService.getScriptProperties();
    const milik = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === fn; });
    let menit = milik.length ? Number(props.getProperty(TUNDA_EMAIL.AUTO_PROP)) || 15 : 0;
    if (menitBaru !== undefined && menitBaru !== null) {
      const m = Number(menitBaru);
      if ([0, 15, 30, 60].indexOf(m) === -1) return { ok: false, message: 'Pilihan jadwal tidak dikenal.' };
      milik.forEach(function (t) { ScriptApp.deleteTrigger(t); });
      if (m === 60) ScriptApp.newTrigger(fn).timeBased().everyHours(1).create();
      else if (m) ScriptApp.newTrigger(fn).timeBased().everyMinutes(m).create();
      props.setProperty(TUNDA_EMAIL.AUTO_PROP, String(m));
      AuditLogRepository.write('TUNDA_AUTOBA_CONFIG', a.user.username, 'TUNDA:MAKER', m ? 'Unduh BA otomatis tiap ' + m + ' menit' : 'Unduh BA otomatis dimatikan');
      menit = m;
    }
    return { ok: true, menit: menit, riwayat: this.repo.readPropJson(TUNDA_EMAIL.RIWAYAT_PROP) || [] };
  }

  /** Dipanggil jadwal otomatis. Sepuluh hasil terakhir disimpan agar kegagalan terlihat di layar. */
  jalankanAuto() {
    let r;
    try { r = new TundaBusinessService().syncBeritaAcaraCore('AUTO_TRIGGER'); } catch (e) { r = { ok: false, message: e.message }; }
    const riwayat = this.repo.readPropJson(TUNDA_EMAIL.RIWAYAT_PROP) || [];
    riwayat.unshift({ waktu: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm'), ok: Boolean(r && r.ok), pesan: String((r && r.message) || '').slice(0, 160) });
    this.repo.writePropJson(TUNDA_EMAIL.RIWAYAT_PROP, riwayat.slice(0, 10));
    return r;
  }

  /** Membandingkan daftar BA dengan isi folder Drive. */
  cekKelengkapan(token) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!a.ok) return a;
    const daftar = this.repo.loadBeritaAcaraList(), ada = {};
    const it = DriveApp.getFolderById(TUNDA_CONFIG.BERITA_ACARA_FOLDER_ID).getFiles();
    while (it.hasNext()) ada[it.next().getId()] = true;
    const hilang = daftar.filter(function (d) { return !ada[d.driveFileId]; });
    return { ok: true, total: daftar.length, hilang: hilang.length, contoh: hilang.slice(0, 20).map(function (d) { return d.namaFile; }) };
  }

  /* ==================== VERIFIKASI EMAIL IASC ==================== */

  tabVerifikasi(buat) {
    const ss = this.repo.getSpreadsheet();
    if (!ss) throw new Error('Sheet Tunda tidak dapat dibuka.');
    let sh = ss.getSheetByName(TUNDA_EMAIL.TAB_VERIFIKASI);
    if (!sh && buat) sh = ss.insertSheet(TUNDA_EMAIL.TAB_VERIFIKASI);
    if (sh && buat && sh.getLastRow() === 0) {
      const judul = TUNDA_VERIFIKASI_KOLOM.map(function (k) { return k[1]; });
      sh.getRange(1, 1, 1, judul.length).setValues([judul]);
      BaseSheetRepository.styleHeaderRow(sh, judul.length);
    }
    return sh;
  }

  daftarVerifikasi(token, saring) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!a.ok) return a;
    const s = saring || {}, cari = String(s.cari || '').trim().toLowerCase();
    const status = ['PENDING', 'APPROVED', 'REJECTED'].indexOf(s.status) !== -1 ? s.status : 'PENDING';
    const sh = this.tabVerifikasi(false), n = sh ? sh.getLastRow() - 1 : 0;
    const jumlah = { PENDING: 0, APPROVED: 0, REJECTED: 0 }, hasil = [];
    if (n > 0) {
      sh.getRange(2, 1, n, TUNDA_VERIFIKASI_KOLOM.length).getDisplayValues().forEach(function (r) {
        const o = {};
        TUNDA_VERIFIKASI_KOLOM.forEach(function (k, i) { o[k[0]] = String(r[i]).replace(/^'/, ''); });
        if (!o.key) return;
        o.status = jumlah.hasOwnProperty(o.status) ? o.status : 'PENDING';
        jumlah[o.status]++;
        if (o.status === status && (!cari || [o.nama, o.norek, o.ntl, o.subjek].join(' ').toLowerCase().indexOf(cari) !== -1)) hasil.push(o);
      });
    }
    hasil.reverse();
    const hal = Math.max(1, Number(s.halaman) || 1), per = 50;
    return { ok: true, adaTab: Boolean(sh), jumlah: jumlah, total: hasil.length, halaman: hal, jumlahHalaman: Math.max(1, Math.ceil(hasil.length / per)), items: hasil.slice((hal - 1) * per, hal * per) };
  }

  ubahVerifikasi(token, kunciList, status) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!a.ok) return a;
    if (['PENDING', 'APPROVED', 'REJECTED'].indexOf(status) === -1) return { ok: false, message: 'Status tidak dikenal.' };
    const pilih = {};
    (Array.isArray(kunciList) ? kunciList : []).slice(0, 200).forEach(function (k) { pilih[String(k)] = true; });
    const self = this;
    const r = PortalLock.run('TUNDA_VERIFIKASI', function () {
      const sh = self.tabVerifikasi(false), n = sh ? sh.getLastRow() - 1 : 0;
      if (n < 1) return { ok: false, message: 'Data verifikasi belum tersedia.' };
      const iStatus = TUNDA_VERIFIKASI_KOLOM.findIndex(function (k) { return k[0] === 'status'; }) + 1;
      const kunci = sh.getRange(2, 1, n, 1).getDisplayValues();
      let ubah = 0;
      kunci.forEach(function (k, i) { if (pilih[k[0]]) { sh.getRange(i + 2, iStatus).setValue(status); ubah++; } });
      return ubah ? { ok: true, jumlah: ubah } : { ok: false, message: 'Data tidak ditemukan. Muat ulang halaman.' };
    });
    if (r.ok) AuditLogRepository.write('TUNDA_IASC_VERIFIED', a.user.username, 'TUNDA', r.jumlah + ' email menjadi ' + status);
    return r;
  }

  tambahVerifikasi(token, payload) {
    const a = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!a.ok) return a;
    const p = payload || {}, d = {};
    ['norek', 'nama', 'ntl', 'waktuEmail', 'tglTrx'].forEach(function (k) { d[k] = String(p[k] || '').replace(/\s+/g, ' ').trim().slice(0, 120); });
    d.norek = d.norek.replace(/\D/g, '');
    if (!d.norek && !d.nama) return { ok: false, message: 'Isi No Rekening atau Nama nasabah.' };
    const m = /(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/.exec(d.ntl);
    if (!m && !/^\d{4}-\d{2}-\d{2}/.test(d.waktuEmail)) return { ok: false, message: 'Isi No Tindak Lanjut atau waktu email IASC.' };
    d.waktuEmail = d.waktuEmail.replace('T', ' ').slice(0, 16);
    d.tglIasc = m ? m[1] + '-' + m[2] + '-' + m[3] : d.waktuEmail.slice(0, 10);
    d.key = 'MANUAL_' + Utilities.getUuid();
    d.cocok = 'MANUAL_VERIFIED'; d.status = 'APPROVED'; d.subjek = 'Diisi manual oleh ' + a.user.username;
    const self = this;
    const r = PortalLock.run('TUNDA_VERIFIKASI', function () {
      const sh = self.tabVerifikasi(true), baris = sh.getLastRow() + 1;
      if (baris > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
      sh.getRange(baris, 1, 1, TUNDA_VERIFIKASI_KOLOM.length).setNumberFormat('@').setValues([TUNDA_VERIFIKASI_KOLOM.map(function (k) { return TundaFormatter.safeCellText(d[k[0]]); })]);
      return { ok: true };
    });
    if (r.ok) AuditLogRepository.write('TUNDA_IASC_ADDED', a.user.username, 'TUNDA', (d.norek || d.nama) + ' ' + d.ntl);
    return r;
  }
}

function tundaScheduledSyncBeritaAcara() { return new TundaEmailService().jalankanAuto(); }

function apiTundaCariLampiran(token, saring) { return new TundaEmailService().cariLampiran(token, saring); }
function apiTundaLihatZip(token, msgId, idx) { return new TundaEmailService().lihatZip(token, msgId, idx); }
function apiTundaAmbilLampiran(token, item) { return new TundaEmailService().ambil(token, item); }
function apiTundaSimpanLampiran(token, payload) { return new TundaEmailService().simpan(token, payload); }
function apiTundaAutoBa(token, menit) { return new TundaEmailService().autoBa(token, menit); }
function apiTundaCekKelengkapanBa(token) { return new TundaEmailService().cekKelengkapan(token); }
function apiTundaVerifikasi(token, saring) { return new TundaEmailService().daftarVerifikasi(token, saring); }
function apiTundaVerifikasiUbah(token, kunciList, status) { return new TundaEmailService().ubahVerifikasi(token, kunciList, status); }
function apiTundaVerifikasiTambah(token, payload) { return new TundaEmailService().tambahVerifikasi(token, payload); }

/** Jalankan sekali dari editor Apps Script untuk memeriksa ID dan izin. Tidak mengubah data apa pun. */
function cekKesiapanTunda() {
  const cek = [
    ['TUNDA_SHEET_ID', 'sheet'], ['TUNDA_MASTER_CABANG_SHEET_ID', 'sheet'], ['TUNDA_MASTER_INDIVIDU_SHEET_ID', 'sheet'],
    ['TUNDA_BERITA_ACARA_FOLDER_ID', 'folder'], ['TUNDA_ROOT_FOLDER_IASC_ID', 'folder'], ['TUNDA_CABANG_BA_FOLDER_ID', 'folder'],
    ['TUNDA_DOC_TEMPLATE_ID', 'docs'], ['TUNDA_BA_CABANG_TEMPLATE_ID', 'docs']
  ];
  const hasil = cek.map(function (c) {
    try {
      const id = PRODUCTION_RESOURCE_IDS[c[0]];
      if (!id) return 'KOSONG  ' + c[0];
      const nama = c[1] === 'sheet' ? SpreadsheetApp.openById(id).getName() : c[1] === 'folder' ? DriveApp.getFolderById(id).getName() : DocumentApp.openById(id).getName();
      return 'OK      ' + c[0] + ' → ' + nama;
    } catch (e) { return 'GAGAL   ' + c[0] + ' → ' + e.message; }
  });
  try { GmailApp.search('label:iasc', 0, 1); hasil.push('OK      Gmail'); } catch (e) { hasil.push('GAGAL   Gmail → ' + e.message); }
  Logger.log('\n' + hasil.join('\n'));
  return hasil;
}
