# Tunda tahap 2–5, banner, maintenance, dan portal lebih ringan (31 Desember 2026)

Isi: Kantor Cabang (Log Cabang, cari CIF, buat BA), Lampiran Email, Verifikasi Email IASC, Dashboard Direksi, alat perpindahan dari hiTunda, halaman yang dimuat hanya saat dibuka, pilihan banner aktif, Main Page yang dirapikan, dan menu Maintenance.

Kerjakan A sampai D dulu, lalu uji lewat **Test deployment**. Rilis New version setelah semuanya cocok. Bila batal, pilih versi lama di Manage deployments.

> **Jangan menempel seluruh isi `Backend_Core_PortalConfig`.** Versi di GitHub berisi ID dummy. Ikuti langkah C.

`Code` dan `appsscript.json` tidak berubah, jadi tidak ada izin baru di project HiPortal.

## A. Buat 8 file baru di project HiPortal

| Jenis | Nama file |
|---|---|
| Script | `Backend_Core_ModulAplikasi` |
| Script | `Backend_Core_MaintenanceService` |
| Script | `Backend_Tunda_Akses` |
| Script | `Backend_Tunda_CabangService` |
| Script | `Backend_Tunda_EmailService` |
| HTML | `Module_Admin_MaintenanceView` |
| HTML | `Module_Tunda_LogCabangView` |
| HTML | `Module_Tunda_EmailIascView` |

## B. Ganti seluruh isi 12 file

| File | Yang berubah |
|---|---|
| `Backend_Tunda_BusinessService` | Data dashboard dan data halaman kerja dipisah, sinkron BA lebih cepat |
| `Backend_Tunda_SheetRepository` | Kolom IASC di rekap, tab log hiTunda tidak lagi bisa terhapus |
| `Module_Tunda_ClientStoreAndAnalyticsEngine` | Mengikuti pemisahan data |
| `Module_Tunda_DashboardAndExecutiveView` | Dashboard Direksi |
| `Module_Tunda_OperationalToolsView` | Mengikuti pemisahan data |
| `Backend_Home_BannerService` | Pilihan 1 sampai 3 banner aktif |
| `Module_Home_MainPageView` | Kelola Banner baru, kartu rata tengah, popup maintenance |
| `Client_Core_PortalAppRouterAndShellController` | Halaman dimuat saat dibuka, layar Loading 5 detik dihapus, Main Page jadi menu tunggal |
| `Client_Admin_UserManagementStoreAndView` | Role Kantor Cabang untuk Tunda |
| `Style_02_PortalShellSidebarAndLogin` | Tampilan menu tunggal |
| `Style_07_TundaOperationalPages` | Tampilan |
| `Index` | Hanya memuat kerangka portal (lihat catatan) |

Catatan `Index`: bila Index kantor pernah Anda ubah sendiri, jangan diganti seluruhnya. Cukup hapus 17 baris `include` untuk `Client_Admin_...` dan semua `Module_...`, **kecuali** `Module_Home_MainPageView`. Hasil akhirnya:

```html
    <?!= include('Client_Core_BaseFrameworkAndUtilities'); ?>
    <?!= include('Client_Core_ReusableChartComponents'); ?>
    <?!= include('Module_Home_MainPageView'); ?>
    <?!= include('Client_Core_PortalAppRouterAndShellController'); ?>
```

## C. `Backend_Core_PortalConfig`: 9 perubahan

**C1. Dua ID baru.** Tambahkan tepat di bawah baris `TUNDA_LOG_CABANG_SHEET_ID`. Isi dengan ID Sheet yang dipakai hiTunda (yang ada di antara `/d/` dan `/edit` pada link):

```js
  TUNDA_MASTER_CABANG_SHEET_ID: 'ISI_ID_SHEET_MASTER_CABANG',
  TUNDA_MASTER_INDIVIDU_SHEET_ID: 'ISI_ID_SHEET_MASTER_DATA_INDIVIDU',
```

**C2. Role Tunda.** Cari `tundaWorkflowMode: true,` di dalam `ASSIGNMENTS_CATALOG`.

Before:

```js
    tundaWorkflowMode: true,
    allowedRoles: Object.freeze(['MAKER', 'REVIEWER', 'VIEW']),
```

After:

```js
    tundaWorkflowMode: true,
    allowedRoles: Object.freeze(['MAKER', 'REVIEWER', 'KANTOR_CABANG', 'VIEW']),
```

**C3. Menerima role Kantor Cabang.** Ada di fungsi `normalizeAssignmentsMap`.

Before:

```js
        else if (roleKey === 'DASHBOARD') seen.VIEW = true;
      });
      const ordered = [];
      if (seen.MAKER) ordered.push('MAKER');
      if (seen.REVIEWER) ordered.push('REVIEWER');
      if (seen.VIEW) ordered.push('VIEW');
```

After:

```js
        else if (roleKey === 'DASHBOARD') seen.VIEW = true;
        else if (roleKey === 'KANTOR_CABANG' && def.tundaWorkflowMode) seen.KANTOR_CABANG = true;
      });
      const ordered = [];
      if (seen.MAKER) ordered.push('MAKER');
      if (seen.REVIEWER) ordered.push('REVIEWER');
      if (seen.KANTOR_CABANG) ordered.push('KANTOR_CABANG');
      if (seen.VIEW) ordered.push('VIEW');
```

**C4. Hak Admin.** Ada di fungsi `getEffectiveAssignments`.

Before:

```js
          : ['MAKER', 'REVIEWER', 'VIEW'];
```

After:

```js
          : def.allowedRoles.slice();
```

**C5. Menu Tunda.** Ada di fungsi `buildNavigationForUser`. Ganti dari baris pertama Before sampai baris terakhirnya, dan biarkan `} else if (!def.dashboardOnly) {` di bawahnya.

Before:

```js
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
```

After:

```js
        } else if (def.tundaWorkflowMode) {
          items.splice.apply(items, [0, items.length].concat(TundaAkses.menu(roles)));
```

**C6. Pemeriksaan halaman.** Dua tempat di fungsi `resolveAuthorizedRoute`.

Before:

```js
    const match = /^assign-([A-Z_]+)-(dashboard|kertas-kerja|cabang-maker|maker-workpaper|reviewer-bucket|maker-input|maker-master|maker-feedback|reviewer-queue|view-list|aging|cari-ba|log-dwh|laporan-csv|rename-ba|pdf-tools|reviewer|xml-goaml|library)$/.exec(target);
```

After:

```js
    const match = /^assign-([A-Z_]+)-([a-z-]+)$/.exec(target);
```

Before:

```js
    if (!roles.length) return null;

    const defCopy = JSON.parse(JSON.stringify(def));
    const hasMaker
```

After:

```js
    if (!roles.length) return null;

    if (def.tundaWorkflowMode) return TundaAkses.rute(def, roles, target);

    const defCopy = JSON.parse(JSON.stringify(def));
    const hasMaker
```

**C7. Hapus blok lama.** Masih di `resolveAuthorizedRoute`. Hapus seluruh blok ini:

```js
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
```

**C8. Menu Maintenance.** Ada di fungsi `buildNavigationForUser`.

Before:

```js
          icon: 'users', accessMode: 'Admin Only', roleContext: 'ADMIN', featureId: 'ADMIN'
        }]
```

After:

```js
          icon: 'users', accessMode: 'Admin Only', roleContext: 'ADMIN', featureId: 'ADMIN'
        }, {
          id: 'admin-maintenance', routeId: 'admin-maintenance', label: 'Maintenance',
          icon: 'clock', accessMode: 'Admin Only', roleContext: 'ADMIN', featureId: 'ADMIN'
        }]
```

**C9. Halaman Maintenance.** Ada di fungsi `resolveAuthorizedRoute`. Tambahkan blok baru tepat di atas baris ini.

Before:

```js
    if (target === 'exec-all') {
```

After:

```js
    if (target === 'admin-maintenance') {
      if (type !== ACCESS_TYPES.ADMIN) return null;
      return {
        routeId: 'admin-maintenance', pageKind: 'ADMIN_MAINTENANCE', roleContext: 'ADMIN', featureId: 'ADMIN',
        sectionTitle: 'Administration', title: 'Maintenance',
        shortDesc: 'Jadwal maintenance dan update yang tampil saat user login.',
        accessMode: 'Admin Only'
      };
    }

    if (target === 'exec-all') {
```

Setelah semua disimpan, pilih fungsi `cekKesiapanTunda` di editor lalu klik Run. Hasilnya di Execution log harus `OK` di semua baris. Fungsi ini hanya membaca.

## D. Script di Google Sheet Tunda

1. Buka Sheet Tunda > Extensions > Apps Script.
2. Ganti seluruh isi `Kode` dengan `script_sheet_tunda/Kode.gs`, simpan, lalu muat ulang Sheet.
3. Klik menu **HiPortal > 2. Hitung sekarang**. Google meminta izin baru untuk membaca Gmail; ini untuk mengumpulkan email IASC.
4. Klik **HiPortal > Kumpulkan email IASC sekarang**. Ulangi sampai muncul "Semua nasabah sudah diperiksa", atau pilih **Aktifkan kumpulkan email otomatis**.

Jalankan dari akun yang mempunyai kotak masuk IASC.

## E. Akun Kantor Cabang

User Management > edit akun cabang > Tunda > centang **Kantor Cabang** > pilih cabangnya > simpan. Akun cabang yang sudah ada **tidak** otomatis mendapat menu Tunda.

## F. Yang perlu diuji di kantor

| Uji | Hasil yang benar |
|---|---|
| Login akun cabang | Menu Tunda hanya Input BA Penundaan dan Riwayat Log Cabang |
| Cari CIF, lalu Simpan & Buat BA | Baris masuk tab `Log_Cabang`, PDF ada di folder BA Cabang dan rapi satu halaman |
| Lampiran Email, cari hari ini | Lampiran berlabel IASC muncul dan tersimpan di folder tanggal hari ini |
| Verifikasi Email IASC | Daftar email muncul setelah langkah D4 |
| Dashboard | Bandingkan beberapa angka dengan dashboard hiTunda |
| Main Page > Kelola Banner | Semua gambar di folder terlihat; hanya 1 sampai 3 yang bisa aktif |
| Administration > Maintenance | Simpan satu jadwal, login dengan akun lain, popup muncul 5 detik; lalu hapus jadwal ujinya |

## G. Perpindahan dari hiTunda (setelah semua uji cocok)

1. Beri tahu pengguna bahwa hiTunda berhenti dipakai.
2. Di Sheet Tunda, klik **HiPortal > Salin data dari hiTunda...**, lalu tempel link Sheet yang berisi `Log_Cabang`. Boleh diulang; baris yang sudah ada tidak disalin lagi.
3. Di project Apps Script **hiTunda**, tambahkan file baru berisi `script_hitunda/MatikanHiTunda.gs`, lalu jalankan `matikanTriggerHiTunda`. Trigger milik akun lain harus dimatikan dari akun tersebut.
4. Di project hiTunda, buka Deploy > Manage deployments > **Archive** supaya tidak ada input baru. Sheet dan Drive tidak dihapus.
5. Di HiPortal, buka Lampiran Email > Unduh Berita Acara Otomatis, lalu pilih jadwalnya.

Bila batal pindah: jalankan `lihatCatatanTrigger` untuk melihat jadwal lama, lalu pasang lagi dan deploy ulang hiTunda.

---

# Audit log: akun Google, perangkat, dan tampilan ringkas (31 Desember 2026)

Terpisah dari Tunda tahap 1 di bawah; boleh dipasang lebih dulu atau sesudahnya.

## A. Ganti seluruh isi 5 file

| File | Yang berubah |
|---|---|
| `Backend_Auth_AuthenticationAndUserAdminService` | Mencatat akun Google dan perangkat, blokir login beruntun ikut tercatat |
| `Client_Core_BaseFrameworkAndUtilities` | Membuat ID perangkat di browser |
| `Client_Core_PortalAppRouterAndShellController` | Mengirim ID perangkat saat login |
| `Client_Admin_UserManagementStoreAndView` | Tampilan Ringkas / Detail, filter perangkat, peringatan |
| `Style_03_AdminUserManagementPage` | Tampilan |

## B. Code: ubah tiga fungsi

Before:

```js
  return new AuthenticationService().login(d.identifier, d.password);
}

function apiLoginSso() {
  return new AuthenticationService().loginWithSso();
}

function apiValidateSession(token) {
  return new AuthenticationService().resumeSession(token);
}
```

After:

```js
  return new AuthenticationService().login(d.identifier, d.password, d.device);
}

function apiLoginSso(device) {
  return new AuthenticationService().loginWithSso(device);
}

function apiValidateSession(token, device) {
  return new AuthenticationService().resumeSession(token, device);
}
```

Tab `Audit_Log` otomatis mendapat dua kolom baru, `Akun_Google` dan `Perangkat`. Catatan lama tetap ada, dan kedua kolom itu kosong untuknya.

---

# Tunda tahap 1 (31 Desember 2026)

Isi: aging proses 4 jalur, justifikasi QA, Editor Log, dan perbaikan bug Tunda.
Kerjakan berurutan. Uji lewat **Test deployment** dulu, baru rilis New version.

> **Jangan menempel seluruh isi `Backend_Core_PortalConfig`.** Versi di GitHub berisi ID dummy, sehingga portal kantor akan kehilangan semua Sheet-nya. Ubah hanya dua bagian di langkah B.

## A. Script di Google Sheet Tunda (bukan di project HiPortal)

1. Buka Sheet Tunda > Extensions > Apps Script.
2. Bila editor masih kosong, paste isi `script_sheet_tunda/Kode.gs`. Bila sudah ada script lain, buat file baru. Bila script lama itu punya fungsi `onOpen`, jangan simpan dulu karena keduanya akan bentrok; gabungkan menunya lebih dulu.
3. Save, muat ulang Sheet, lalu klik menu **HiPortal**: `1. Siapkan tab`, `2. Hitung sekarang`, `3. Aktifkan hitung otomatis`.
4. Isi tab `Cust Onboard` (tanggal dan jumlah onboard) dan `Days Off` (tanggal libur).

Tab baru: `Rekap_Tunda` dan `Rekap_Info` (jangan diedit manual), serta `Cust Onboard` dan `Days Off` bila belum ada. Di tab `Penundaan` hanya ditambah satu judul kolom `Justifikasi QA` di paling kanan.

## B. Backend_Core_PortalConfig: ubah dua bagian

**B1. Cari** `label: 'Monitoring Aging', icon: 'clock'`

Before:

```js
            label: 'Monitoring Aging', icon: 'clock', accessMode: 'Tunda · Aging & Cohort', roleContext: hasView && !hasMaker && !hasReviewer ? 'VIEW' : 'DASHBOARD'
          });
          if (hasMaker) {
```

After:

```js
            label: 'Monitoring Aging', icon: 'clock', accessMode: 'Tunda · Aging & Cohort', roleContext: hasView && !hasMaker && !hasReviewer ? 'VIEW' : 'DASHBOARD'
          });
          if (hasMaker || hasReviewer) {
            items.push({
              id: 'assign-TUNDA-editor-log', routeId: 'assign-TUNDA-editor-log', assignmentId: 'TUNDA', featureId: 'TUNDA',
              label: 'Editor Log', icon: 'edit-3', accessMode: 'Maker & Reviewer · Editor Log Penundaan', roleContext: hasMaker ? 'MAKER' : 'REVIEWER'
            });
          }
          if (hasMaker) {
```

**B2. Cari** `'cari-ba':     { roles: ['MAKER'],` lalu tambahkan satu baris ini tepat di atasnya:

```js
      'editor-log':  { roles: ['MAKER', 'REVIEWER'],         title: 'Editor Log', mode: 'Maker & Reviewer · Editor Log Penundaan', desc: 'Cari dan lengkapi data yang masih kosong di log Penundaan.' },
```

## C. Code: tambah tiga fungsi

**Cari** `function apiTundaSyncBeritaAcara(token) {` lalu tempel ini tepat di atasnya:

```js
function apiTundaQueryEditor(token, params) {
  return new TundaBusinessService().queryEditor(token, params);
}

function apiTundaSaveEditor(token, changes) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().saveEditor(token, changes);
  });
}

function apiTundaSaveJustifikasiQa(token, payload) {
  return PortalLock.run('TUNDA', function () {
    return new TundaBusinessService().saveJustifikasiQa(token, payload);
  });
}

```

## D. Index: tambah satu baris

Before:

```html
    <?!= include('Module_Tunda_OperationalToolsView'); ?>
```

After:

```html
    <?!= include('Module_Tunda_OperationalToolsView'); ?>
    <?!= include('Module_Tunda_AgingDanEditorView'); ?>
```

## E. File baru (tombol + > HTML)

`Module_Tunda_AgingDanEditorView`

## F. Ganti seluruh isi file

| File | Yang berubah |
|---|---|
| `Backend_Tunda_SheetRepository` | Baca rekap, kolom dicari lewat judul, simpan editor dan justifikasi |
| `Backend_Tunda_BusinessService` | Editor, justifikasi, Lookup DWH dan XML lebih aman |
| `Module_Tunda_ClientStoreAndAnalyticsEngine` | Format data baru, tahun tidak lagi terkunci 2026 |
| `Module_Tunda_DashboardAndExecutiveView` | Tahun di keterangan grafik |
| `Module_Tunda_OperationalToolsView` | Data contoh di layar XML dihapus |
| `Style_07_TundaOperationalPages` | Tampilan Aging dan Editor Log |

Langkah B sampai F harus lengkap sebelum diuji.

## Rollback

Deploy > Manage deployments > Edit > pilih Version sebelumnya. Sebelum merilis, jangan hapus versi lama.
Perhitungan di Sheet dihentikan lewat menu HiPortal > `Matikan hitung otomatis`.
Rollback tidak mengembalikan data yang sudah diedit lewat Editor Log; pakai File > Version history di Sheet Tunda.

---

# Perubahan 30 Desember 2026

Cara tercepat: buka file di GitHub, klik **Copy raw file**, lalu ganti seluruh isi file bernama sama di Apps Script.
File yang tidak tercantum di sini tidak berubah.

## Tambahan: carousel dari folder Google Drive

Bila langkah di bawah sudah dikerjakan sebelumnya, cukup ganti 3 file ini:
`Code`, `Backend_Home_BannerService`, `Module_Home_MainPageView`.

Setelah itu, Admin membuka **Kelola Banner** dan menempel link folder Drive satu kali.
Carousel menampilkan 3 gambar terbaru di folder itu (JPG, PNG, WEBP, GIF; maksimal 2 MB).

## 1. File baru (Apps Script: tombol + > Script)

| Nama file | Fungsi |
|---|---|
| `Backend_Core_PortalLock` | Antrean simpan. Lewati bila sudah dipasang. |
| `Backend_Home_BannerService` | Carousel dari folder Google Drive |

## 2. Wajib diganti

| File | Yang berubah |
|---|---|
| `Code` | Fungsi banner, nomor memo, antrean simpan |
| `Backend_Core_BaseSheetRepository` | Perbaikan stress test |
| `Backend_Auth_AuthenticationAndUserAdminService` | Perbaikan stress test |
| `Backend_Pengkinian_SheetRepository` | Perbaikan stress test |
| `Backend_Korespondensi_BusinessService` | Perbaikan stress test dan nomor memo |
| `Backend_Korespondensi_MemoRegister` | Sinkron nomor memo |
| `Module_Korespondensi_MakerWorkpagesView` | Nomor memo tidak tersangkut lagi |
| `Style_05_KorespondensiOperationalPages` | Tombol Perbarui nomor memo |
| `Module_Home_MainPageView` | Main Page baru dan carousel |
| `Index` | Label versi dan Storage dihapus |
| `Client_Core_PortalAppRouterAndShellController` | Label versi dan Storage dihapus |
| `Style_02_PortalShellSidebarAndLogin` | Label kosong di bar atas disembunyikan |

`Index` dan `Client_Core_PortalAppRouterAndShellController` harus diganti bersamaan.

## 3. Hanya label (boleh menyusul)

- `Module_Pengkinian_DashboardAndExecutiveView` (tulisan "versi 3.5.0")
- `Module_Pengkinian_WorkpaperAndModalsView`
- `Module_Korespondensi_DashboardAndExecutiveView`
- `Module_Korespondensi_ReviewerQueueAndModalView`
- `Module_Advisory_DashboardAndWorkpagesView`
- `Module_RegReports_DashboardsAndExecutiveView`
- `Module_Tunda_DashboardAndExecutiveView`
- `Module_Tunda_OperationalToolsView`

## 4. Script di Google Sheet Memo (bukan di project HiPortal)

1. Buka Sheet Memo > **Extensions > Apps Script**. Jika sudah ada script lain, simpan dulu dan jangan dihapus.
2. Paste isi `script_sheet_memo/Kode.gs`, lalu **Save**.
3. Muat ulang Sheet Memo. Menu **HiPortal** muncul di atas. Tidak perlu Deploy atau Trigger.

## 5. Deploy

**Deploy > Manage deployments > Edit > New version > Deploy.**

`Backend_Core_PortalConfig` tidak perlu diganti. Pakai yang sudah ada di kantor.
