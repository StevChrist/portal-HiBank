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
