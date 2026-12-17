# HiPortal — PT Bank Hibank Indonesia (`v2.4.0` OOP Modular Architecture)

Google Apps Script Web App portal untuk operasional **AML/CFT PT Bank Hibank Indonesia** dengan arsitektur **OOP modular berbasis class**, **Zero-Latency Client Store** (pindah menu & filter dashboard instan `< 15 ms`), palet warna resmi **PALLETE HIBANK**, **Google Workspace SSO Strict (`@hibank.co.id` 1-to-1 exact match dengan Daftar Pengguna)**, **seluruh 7 Assignment AML sudah live 100%** (`Risk Rating Customer`, `Korespondensi`, `Pengkinian Data`, `Advisory`, `Tunda`, `LTKT`, `LTKL`), Dark/Light Mode, ekspor `.PNG` / `.PDF` / `.SVG` / `.HTML` (Interaktif Offline), serta **100% Responsif Desktop / Tablet / HP**.

---

## Struktur File OOP (46 File + `appsscript.json` — Auto-Terurut di Apps Script)

### 1. Backend Google Apps Script (`.gs`) — 15 File
| File | Pola OOP & Fungsi |
|---|---|
| `Code.gs` | **Thin RPC Controller**: `doGet()`, `include()`, dan delegasi seluruh endpoint `api*` (Auth, SSO, Admin, Korespondensi, Pengkinian, Tunda, RegReports) ke Service OOP |
| `Backend_Core_PortalConfig.gs` | **Core Config & Registry**: `HIBANK_PALETTE`, `PORTAL_CONFIG` (`APP_VERSION: '2.2.0'`, `SSO_DOMAINS: ['hibank.co.id']`), `HIBANK_BRANCH_ACCOUNTS` (14 akun KC/KCP `@hibank.co.id`), katalog 7 Assignment AML (`RISK_RATING`, `LTKT`, `LTKL` terkunci `dashboardOnly: true`), `AssignmentCatalog` |
| `Backend_Core_BaseSheetRepository.gs` | **Base Repository**: `SpreadsheetHandleCache` + `BaseSheetRepository` (isolasi Spreadsheet per modul + `appendEntity` / `updateByKey` / `deleteByKey` + fallback `ScriptProperties` + `CacheService`) |
| `Backend_Auth_AuthenticationAndUserAdminService.gs` | **Security, Strict SSO & Admin Services**: `CryptoHelper`, `AuditLogRepository` (paginated), `UserRepository` (auto-migrasi `@hibank.com` → `@hibank.co.id`), `AuthenticationService` (strict `@hibank.co.id` exact 1-to-1 match, duplicate email guard, cross-account auto-revoke), `UserAdminService` (termasuk edit email SSO user) |
| `Backend_Korespondensi_SheetRepositories.gs` | **Korespondensi Repositories**: Spreadsheet `1C9UdqVLztORQtJvqJQvZlDLtULaBnmU5PXMHN822Lf0` — tab `Input & Buat Surat` (42 kolom) & `Data Master Kantor` (7 kolom) |
| `Backend_Korespondensi_BusinessService.gs` | **Korespondensi Service**: `KorespondensiBusinessService` (`syncBundle()`, CRUD Maker/Reviewer, `KorespondensiDocGenerator`, `KorespondensiAnalyticsBuilder`) |
| `Backend_Korespondensi_MemoRegister.gs` | **Register Nomor Memo**: `MemoRegisterService` — nomor `DD.NN/AML/ROMAWI/YYYY` dari Sheet Memo `1ihGL9SKXZXOyEqplumFVtahMCpMWQWjMJIfI168Fd0k` (urut ulang tiap tanggal), `LockService` anti nomor dobel, cek ulang nomor saat simpan & ganti otomatis bila sudah dipakai, tulis baris No/Bulan/Nomor/CIF/File Original/Owner/Jenis Surat (BMKPT)/File PDF |
| `Backend_Pengkinian_SheetRepository.gs` | **Pengkinian Data Repository & 14 Branch Sheet Manager**: Spreadsheet `1l5dchkjQRu8lB8XmBIdMvLcIWW9uV4UQcOWsCU5B-_s` (tab master `Data_Pengkinian_AML` + 14 tab cabang terpisah) |
| `Backend_Pengkinian_BusinessService.gs` | **Pengkinian Branch-Isolated Service**: `PengkinianBusinessService` (isolasi ketat `user.branchScope` pada `syncBundle()`, `logCallResult()`, `editCustomerStatus()`, `addAdhocTarget()`) |
| `Backend_Tunda_SheetRepository.gs` | **Tunda Repository & Seeder**: Spreadsheet `17OlP5FYIC8YFZPGZYTGCAEZe7TOuP9kvIIPq68JgENg` (`Penundaan`, `Cust Onboard`, `Kertas Kerja Penundaan`, `Log_Review_Revisi`, `Log_Unduhan_Email`), `TundaFormatter`, `TundaDummySeeder`, `Library` URLs |
| `Backend_Tunda_BusinessService.gs` | **Tunda Business Service**: `syncBundle()`, **Berita Acara** otomatis (Shared Gmail hybrid query + auto-ekstrak `.ZIP` khusus PDF BA → Drive `1aYuJZQXZktjCe23Nq1IRTkrE6wUMre__`, 4 kategori, direct local PDF download + trigger 15 menit), DWH Lookup, Google Docs Surat + CSV + Register BMKPT/MIUKK, Fuzzy Rename BA, Drive PDF Merge, Workspace Reviewer, goAML v5.0.2 XML |
| `Backend_RegReports_SheetRepository.gs` | **hiPRISM RegReports Repository & Parser**: Spreadsheet `1z32zO9qNJ2qrl3tMpKozg1zDu32ukhWj_1KQjELOb7I` — tab `CTR`, `IFTI`, dan `Risk_Rating` (exact schema `hiPRISM.xlsx`: `Cut-Off Date` di B1, header baris 3, kolom masked IFTI) + `setupRegReportsSpreadsheet()` |
| `Backend_RegReports_BusinessService.gs` | **RegReports Business Service**: `RegReportsBusinessService.syncBundle(token)` dengan RBAC scoping ketat per assignment (`RISK_RATING`, `LTKT`, `LTKL`) |
| `Backend_Advisory_SheetRepository.gs` | **Advisory Repository & Parser**: Spreadsheet `1LqeAqLfmmLcp2pTntAamAUjfPhCOuPddKh7O7h1sock` — tab `Log Kajian` (16 kolom) & `Log Due Dilligence ` (11 kolom), auto-seed aman + `setupAdvisorySpreadsheet()` |
| `Backend_Advisory_BusinessService.gs` | **Advisory Business Service**: `syncBundle()`, `saveKajian()`, `saveDueDiligence()`, `updateStatus()` dengan RBAC Maker/Reviewer/View |

### 2. Frontend Stylesheets (`.html`) — 8 File
| File | Fungsi |
|---|---|
| `Style_01_ThemeTokensAndBaseComponents.html` | Palet Hibank, Light/Dark Mode tokens, colorful role badges (`.role-pill-*`), 8 gradient avatars, `--feat-*` feature landmark colors, `.hp-chart-tooltip`, responsive modals |
| `Style_02_PortalShellSidebarAndLogin.html` | Login card + tombol SSO `@hibank.co.id`, Sidebar Hijau Tua (dengan icon-rail mode & flyout), Topbar, Profile Popover, Executive Slides, slide-over Drawer (`<= 1024px`) & Mobile layout (`<= 640px`) |
| `Style_03_AdminUserManagementPage.html` | Halaman Admin User Management, matriks Assignment × Role (`Maker`/`Reviewer`/`Kantor Cabang`/`View Only`) & bar Scope Cabang |
| `Style_04_ReusableOnePageDashboardLayout.html` | Layout reusable 1-Page Zero-Scroll Desktop Dashboard + responsive vertical stack Mobile/Tablet, filter chips, RegReports watchlist & mini-table styles |
| `Style_05_KorespondensiOperationalPages.html` | Form 4 segmen Input & Buat Surat, Master Kantor split, Hasil Review & Antrean Review |
| `Style_06_PengkinianDataPages.html` | Dashboard 1-Page Pengkinian Data & Kertas Kerja / Input Pengkinian Cabang |
| `Style_07_TundaOperationalPages.html` | Dashboard 1-Page Tunda, subtabs, dropzones, split-screen Reviewer, VSCode-style XML Line Editor, Library cards |
| `Style_08_AdvisoryPages.html` | Dashboard 2-Pilar Advisory (`Rekapitulasi Kajian AML-CFT` & `Due Diligence`), Semi-Circular Gauges, Maker Kertas Kerja & Reviewer Bucket |

### 3. Frontend Core OOP Framework (`.html`) — 4 File (+ `Index.html`)
| File | Pola OOP & Fungsi |
|---|---|
| `Index.html` | Shell HTML bersih, tombol SSO `@hibank.co.id`, inline bootstrap JSON, `#hpChartTooltip`, dan urutan `<?!= include('...') ?>` terstruktur |
| `Client_Core_BaseFrameworkAndUtilities.html` | `SafeStorage`, `GasRpcClient`, `PortalEventBus`, `BaseClientStore`, `IconRegistry`, `HibankLogoSvg`, `DomHelper`, `InteractiveTooltip`, `ModuleRegistry` |
| `Client_Core_ReusableChartComponents.html` | Komponen chart OOP interaktif (`AreaLineChartComponent`, `PieChartComponent`, `GroupedModuleBarsComponent`, `CompactBarListComponent`, `IdentificationRatioComponent`), `DashboardVectorExporter`, dan `DashboardHtmlExporter` (ekspor offline `.HTML`) |
| `Client_Admin_UserManagementStoreAndView.html` | `AdminUserStore` & `AdminUserManagementView` (Register accordion, edit `Email SSO @hibank.co.id`, toggle `Select All`, 10-baris Users & Audit Log pager) |
| `Client_Core_PortalAppRouterAndShellController.html` | `ThemeController`, `SidebarController`, `ModalController`, `ExecutiveSlidesController`, `PortalApplication` (SSO `@hibank.co.id` + Username/Password, sequential prefetch, full-page dashboard lock) |

### 4. Frontend Modul Assignment OOP (`.html`) — 15 File
| File | Pola OOP & Fungsi |
|---|---|
| `Module_Korespondensi_*` (5 file) | Dashboard interaktif, Slide `02`/`02B`, Input & Buat Surat (Nomor Memo otomatis dicek tiap 1 menit, Reviewer = bucket bersama), Master Kantor, Hasil Review & Pengiriman, Antrean Review, Daftar Logbook View |
| `Module_Korespondensi_PdfAutofill.html` | **Drag & drop PDF → autofill** form Input & Buat Surat. PDF dibaca 100% di browser (tidak di-upload ke mana pun): `KoresPdfLibraryLoader`, `KoresPdfTextExtractor` (deteksi teks tertimpa), `KoresLetterParser` (No/Tanggal/Sifat/Hal/Instansi/Periode/Subjek/Ref PPATK) |
| `Module_Pengkinian_*` (3 file) | Dashboard interaktif 14 cabang, Slide `03`/`03B`, Kertas Kerja Read-Only, Input Pengkinian Cabang (terkunci per cabang) |
| `Module_Tunda_*` (3 file) | Dashboard interaktif + Cohort 12 bulan, Slide `05`/`05B`, serta 9 Menu Operasional Tunda (Aging, **Berita Acara** otomatis Gmail→Drive + Sync + Preview & Download PDF, Lookup DWH, Laporan & CSV, Rename BA, PDF Tools, Workspace Reviewer, XML goAML, Library) |
| `Module_RegReports_ClientStoreAndAnalyticsEngine.html` | `RegReportsClientStore`, `RegReportsUiHelpers`, `RiskRatingAnalyticsEngine`, `CtrIftiAnalyticsEngine` (LTKT/CTR & LTKL/IFTI) |
| `Module_RegReports_DashboardsAndExecutiveView.html` | 3 Dashboard 1-Halaman Interaktif (`Risk Rating Customer`, `LTKT`, `LTKL`) + Executive Slides `01`/`01B`, `06`/`06B`, `07`/`07B` (`.exec-fill-8` 8 baris/hal) + Ekspor CSV / `.PNG` / `.PDF` / `.SVG` / `.HTML` |
| `Module_Advisory_ClientStoreAndAnalyticsEngine.html` | `AdvisoryClientStore` & `AdvisoryAnalyticsEngine` (Kajian AML-CFT, Due Diligence KYV/KYP/KYE, Watchlist Hits DTTOT/PSPM/PEP/AML News, SLA) |
| `Module_Advisory_DashboardAndWorkpagesView.html` | Dashboard 2-Pilar Interaktif Advisory + Executive Slide `04`/`04B` (`.exec-fill-8`), Kertas Kerja Maker (`Log Kajian` & `Log Due Diligence`), Bucket Review Reviewer, & Ekspor CSV/`.PNG`/`.PDF`/`.SVG`/`.HTML` |

### 5. Vendor (`.html`) — 3 File, TIDAK di-include ke `Index.html`
| File | Fungsi |
|---|---|
| `Vendor_PdfJs_Lib_1.html`, `Vendor_PdfJs_Worker_1.html`, `Vendor_PdfJs_Worker_2.html` | pdf.js v3.11.174 (Apache-2.0) dalam format gzip+base64 (100% ASCII). Hanya dimuat on-demand lewat `apiKoresGetPdfLibrary` saat halaman Input & Buat Surat dibuka, lalu diverifikasi panjangnya di browser. Jangan diedit manual. |

---

## Cara Deploy ke Google Apps Script (via `clasp`)

1. Jalankan `clasp push -f` dari folder `hibank-portal-gas` (46 file source + `appsscript.json` langsung tersinkron; folder `preview/` otomatis diabaikan oleh `.claspignore`).
2. Di editor Apps Script, jalankan:
   - **`setupPortalDatabase`** → otomatis migrasi email `@hibank.com` → `@hibank.co.id`, melengkapi 14 akun Kantor Cabang, serta menginisialisasi tab yang masih kosong pada Sheet `hiPRISM` (`1z32zO9qNJ2qrl3tMpKozg1zDu32ukhWj_1KQjELOb7I`) dan Sheet `Advisory` (`1LqeAqLfmmLcp2pTntAamAUjfPhCOuPddKh7O7h1sock`).
3. Klik **Terapkan → Kelola deployment → Edit → Versi baru → Terapkan**:
   - Untuk mengaktifkan **Google Workspace SSO `@hibank.co.id`** otomatis tanpa ketik password, pastikan setting deployment Web App: **Who has access = Anyone within PT Bank Hibank Indonesia** (agar `Session.getActiveUser().getEmail()` membaca email `@hibank.co.id` pengguna aktif secara aman dan mencocokkannya 1-to-1 dengan kolom Email di sheet `Users`).
   - *(Opsional — untuk auto-sync Gmail Berita Acara tiap 15 menit di background)*: jalankan fungsi **`installBeritaAcaraAutoSyncTrigger()`** sekali di editor Apps Script.
   - Pastikan footer sidebar menampilkan **`v2.4.0`**.

---

## Migrasi ke Laptop Lain (mis. Laptop Kantor)

1. Salin **seluruh folder `hibank-portal-gas`** (termasuk file tersembunyi `.clasp.json` & `.claspignore`). Folder `_backup_*` di luar project tidak perlu ikut.
2. Di laptop baru, pasang Node.js (LTS), lalu di PowerShell: `npm install -g @google/clasp` dan `clasp login` dengan akun Google yang memiliki project Apps Script ini.
3. `cd` ke folder `hibank-portal-gas`, lalu `clasp push -f` seperti biasa. `.clasp.json` sudah berisi `scriptId`, jadi tidak perlu `clasp clone`.
4. Akun yang men-deploy Web App harus punya akses **edit** ke spreadsheet Memo, Logbook Korespondensi, dan spreadsheet modul lain (lihat ID di tabel di atas).
5. *(Opsional, hanya untuk developer)* Folder `preview/` berisi server tiruan lokal (`node preview/server.mjs`, port 4173) untuk mencoba UI tanpa Apps Script. Folder ini tidak ikut ter-push dan boleh dihapus jika tidak dipakai.

---

## Daftar Akun Default (23 Akun — Semua `@hibank.co.id`)
- **Admin:** `admin` (`admin@hibank.co.id`) / `Admin@2026`
- **8 Staff Hibank:** `Dewi Evarini`, `Rindah Gustri`, `Adi Tarigan`, `Alecander Hartanto`, `Ayu Kusumawardhani`, `Glenn Bonaventura`, `Rendi`, `Vinsensius` (`<nama>@hibank.co.id`) / `Hibank@2026`
- **14 Kantor Cabang (Pengkinian Data · Terkunci per Cabang):** `kc.tomang`, `kc.bandung`, `kc.surabaya`, `kc.denpasar`, `kc.lampung`, `kc.medan`, `kcp.bsd`, `kcp.daanmogot`, `kcp.jatinegara`, `kcp.kelapagading`, `kcp.lippocikarang`, `kcp.manggadua`, `kcp.panglimapolim`, `kcp.suryakencana` (`@hibank.co.id`) / `Hibank@2026`
