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
