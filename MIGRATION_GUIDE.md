# HiPortal v2.4.0 — Panduan Migrasi Produksi (Zero Dummy Data)

Repo ini berisi **48 file siap push** (`appsscript.json`, `.claspignore`, **15 `.gs`**, **31 `.html`**) yang sudah dibersihkan 100% dari seluruh data dummy operasional dan sudah lolos uji otomatis GAS V8 + uji live browser (Desktop Light/Dark & Mobile).

> File panduan `MIGRATION_GUIDE.md` dan `.gitattributes` otomatis diabaikan oleh `.claspignore` saat `clasp push -f`.

---

## Ringkasan Isi yang Dipertahankan vs Dihapus
- **Dipertahankan (Master Produksi):**
  - Konfigurasi warna PALLETE HIBANK, 7 official AML Assignments, RBAC (`ADMIN`, `EXECUTIVE`, `MAKER`, `REVIEWER`, `KANTOR_CABANG`, `VIEW`), dan strict SSO `@hibank.co.id`.
  - Daftar **23 akun resmi `@hibank.co.id`** (`admin`, 8 staf AML Hibank, 14 akun KC/KCP).
  - Daftar resmi **14 Kantor Cabang (KC/KCP)** beserta wilayahnya.
  - Seluruh struktur header resmi di 7 Google Sheet (otomatis dibuat tanpa 1 baris pun data dummy).
- **Dihapus 100% (Zero Dummy Data):**
  - Tidak ada data dummy pada Korespondensi (Logbook 42 kolom, Master Kantor, Register Memo), Pengkinian Data (70 nasabah dummy dihapus), Tunda/IASC (48 nasabah + 6 Berita Acara dummy + simulasi preview dihapus), hiPRISM Risk Rating/CTR/IFTI, maupun Advisory (53 Kajian + 69 Due Diligence dummy dihapus).

---

## Langkah Cepat Push & Deploy di Akun Kantor (`@hibank.co.id`)

### Langkah 1 — Ambil Kode dari GitHub & Push ke Apps Script Kantor
Prasyarat di laptop kantor: **Git** dan **Node.js (LTS)**.

1. Ambil kode dari repo private (login dengan akun GitHub pemilik repo bila diminta):
   ```powershell
   git clone https://github.com/StevChrist/portal-HiBank.git
   cd portal-HiBank
   ```
   **Wajib — pasang aturan pengecualian lokal** (repo ini sengaja tidak memuat `.gitignore`), agar kredensial & dokumen kerja tidak pernah ikut ter-commit:
   ```powershell
   Set-Content -Path .git\info\exclude -Encoding ascii -Value @('.clasprc.json','.clasp.json','.env','.env.*','*.pem','*.key','*.p12','credentials*.json','client_secret*.json','service-account*.json','token*.json','*.pdf','*.zip','*.xlsx','*.xls','*.csv','*.docx','*.doc','*.xml','preview/','_backup_*/','*.bak','*.orig','*.tmp','*~','node_modules/','package-lock.json','*.log','logs/','.vscode/','.idea/','*.swp','*.code-workspace','.claude/','.DS_Store','Thumbs.db','desktop.ini','ehthumbs.db','.gitignore')
   ```
2. Pasang & login `clasp` (pakai akun Google kantor yang akan memiliki project Apps Script):
   ```powershell
   npm install -g @google/clasp
   clasp login
   ```
3. Buka **script.google.com** → **Project Baru** bernama `HiPortal — PT Bank Hibank Indonesia` → **Project Settings (⚙)** → salin **Script ID**.
   Aktifkan juga **Google Apps Script API** di https://script.google.com/home/usersettings (wajib untuk `clasp`).
4. Buat file `.clasp.json` di folder `portal-HiBank` (ganti `<SCRIPT_ID_KANTOR>`):
   ```powershell
   Set-Content -Path .clasp.json -Value '{"scriptId":"<SCRIPT_ID_KANTOR>","rootDir":"."}' -Encoding utf8
   ```
   > ⚠️ **Jangan** memakai `clasp clone` di folder ini — perintah itu menarik project kantor yang masih kosong dan **menimpa `Code.gs` & `appsscript.json`** lokal.
   > `.clasp.json` sengaja tidak ikut di GitHub (diabaikan lewat `.git/info/exclude`) karena Script ID tiap laptop/akun bisa berbeda.
5. Push seluruh 48 file ke Apps Script kantor:
   ```powershell
   clasp push -f
   ```

### Langkah 2 — Siapkan 7 Google Sheet & Folder Drive Kantor
Seluruh ID Sheet & Folder kini **terpusat di 1 tempat saja**: blok `PRODUCTION_RESOURCE_IDS` pada baris 29–55 file **`Backend_Core_PortalConfig.gs`**.

- **Cara Otomatis (1 Klik — Paling Cepat):**
  1. Buka editor Apps Script kantor → pilih fungsi **`createOfficeSpreadsheets`** di toolbar atas → klik **Run** (izinkan OAuth sekali).
  2. Buka **Execution Log** → salin **seluruh blok** `const PRODUCTION_RESOURCE_IDS = Object.freeze({...});` yang tercetak (7 Google Sheet kosong baru + Folder Drive Utama + 3 subfolder sudah otomatis dibuat di Drive akun kantor).
  3. Ganti blok `PRODUCTION_RESOURCE_IDS` di **`Backend_Core_PortalConfig.gs`** dengan blok tersebut, lalu `clasp push -f` (atau simpan langsung di editor).
  4. Untuk 4 key bertanda `// <- MANUAL` (template Google Docs Tunda, template BA Cabang, Register BMKPT, Log Cabang) ganti dengan ID file milik kantor — file ini tidak bisa dibuat otomatis. Pastikan akun deploy punya akses **edit** ke file-file tersebut.
- **Cara Manual (Pakai Sheet Kantor yang Sudah Ada):**
  - Cukup ganti nilai ID pada `PRODUCTION_RESOURCE_IDS` di **`Backend_Core_PortalConfig.gs`** dengan ID Spreadsheet & Folder Drive milik kantor.

### Langkah 3 — Inisialisasi Seluruh Header Sheet (0 Dummy Rows)
1. Di editor Apps Script kantor, pilih fungsi **`setupAllPortalSheets`** → klik **Run**.
2. Fungsi ini aman dijalankan berulang kali (tidak pernah menimpa data yang sudah ada) dan otomatis menyiapkan:
   - Sheet 1 (**Users & Audit Log**): Tab `Users` (23 akun `@hibank.co.id`) + Tab `Audit_Log`.
   - Sheet 2 (**Korespondensi**): Tab `Input & Buat Surat` (42 header) + Tab `Data Master Kantor` (7 header).
   - Sheet 3 (**Register Nomor Memo**): Header register memo otomatis (`No | Bulan | Nomor Surat | ...`).
   - Sheet 4 (**Pengkinian Data**): Tab `Data_Pengkinian_AML` + **14 Tab KC/KCP** (25 header, 0 baris).
   - Sheet 5 (**Tunda / IASC**): 5 Tab (`Penundaan`, `Cust Onboard`, `Kertas Kerja Penundaan`, `Log_Review_Revisi`, `Log_Unduhan_Email`).
   - Sheet 6 (**hiPRISM**): 3 Tab template (`CTR`, `IFTI`, `Risk_Rating`) siap diisi/paste data real hiPRISM.
   - Sheet 7 (**Advisory**): 2 Tab (`Log Kajian` 16 header + `Log Due Dilligence ` 11 header).

### Langkah 4 — (Opsional) Pasang Trigger Otomatis
- **Auto-Sync Berita Acara Tunda setiap 15 menit (dari shared Gmail → Drive PDF):** jalankan fungsi **`installBeritaAcaraAutoSyncTrigger`** sekali.
- **Arsip otomatis Audit Log mingguan (tiap Minggu 02:00 WIB):** jalankan fungsi **`installAuditLogMaintenanceTrigger`** sekali.

### Langkah 5 — Deploy Web App (Aktifkan SSO `@hibank.co.id`)
1. Klik **Deploy → New deployment → Web app**.
2. Pilih:
   - **Execute as:** `Me` (`USER_DEPLOYING` — akun shared/admin AML agar seluruh pengguna dapat mengakses Sheet, Drive & Shared Inbox Berita Acara tanpa popup OAuth berulang).
   - **Who has access:** `Anyone within PT Bank Hibank Indonesia` (wajib agar Google Apps Script selalu meneruskan email `@hibank.co.id` pengguna secara aman untuk tombol **Sign in with Hibank SSO**).
3. Klik **Deploy** dan bagikan URL `/exec` ke tim AML & 14 KC/KCP.

---

## Catatan Keamanan Pasca-Migrasi
- Segera login sebagai `admin` (`Admin@2026` atau via SSO `admin@hibank.co.id`) lalu ganti password default melalui **Profile (pojok kanan atas) → Settings · Change Password**.
- Pastikan email di kolom **Email** pada menu **User Management** persis sama dengan email Google Workspace `@hibank.co.id` masing-masing staf & cabang agar tombol SSO langsung cocok 1-klik.

---

## Alur Update Kode Selanjutnya (Laptop Rumah ⇄ Laptop Kantor via GitHub)
- Laptop yang mengubah kode: `git add -A` → `git commit -m "keterangan"` → `git push`.
- Laptop lain: `git pull` → `clasp push -f`.
- Aturan di `.git/info/exclude` (dipasang di Langkah 1, **di setiap laptop**) menahan kredensial (`.clasprc.json`, `.env`), `.clasp.json`, serta seluruh dokumen kerja (`*.pdf`, `*.xlsx`, `*.csv`, `*.docx`, `*.zip`) agar data classified tidak pernah ikut ter-commit. Cek sebelum commit: `git status` tidak boleh menampilkan file PDF/Excel/CSV.

