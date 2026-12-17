/**
 * preview/server.mjs
 * Local zero-dependency preview harness for HiPortal v2.0.0 OOP Architecture.
 * Dynamically executes all *.gs backend modules inside a GAS VM sandbox
 * and resolves every <?!= include('...'); ?> partial in Index.html on localhost.
 * DO NOT upload this preview folder to Google Apps Script.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4173);

const ALLOWED_RPC = [
  'apiGetBootstrap',
  'apiLogin',
  'apiLoginSso',
  'apiValidateSession',
  'apiLogout',
  'apiGetRouteShell',
  'apiChangeOwnPassword',
  'apiAdminListUsers',
  'apiAdminListAuditLogs',
  'apiLogPageView',
  'apiAdminRegisterUser',
  'apiAdminUpdateUserAccess',
  'apiAdminUpdateUserPassword',
  'apiAdminToggleUserStatus',
  'apiAdminDeleteUser',
  'apiKoresSyncBundle',
  'apiKoresSaveEntry',
  'apiKoresSaveMasterKantor',
  'apiKoresDeleteMasterKantor',
  'apiKoresSubmitFinalDelivery',
  'apiKoresSubmitReviewDecision',
  'apiKoresPeekMemoNumber',
  'apiKoresGetPdfLibrary',
  'apiPengkinianSyncBundle',
  'apiPengkinianLogResult',
  'apiPengkinianEditStatus',
  'apiPengkinianAddAdhoc',
  'apiTundaSyncBundle',
  'apiTundaSyncBeritaAcara',
  'apiTundaDownloadBaPdf',
  'apiTundaLookupSourceCsv',
  'apiTundaAddKertasKerja',
  'apiTundaSyncRegisterBmkpt',
  'apiTundaBuatLaporan',
  'apiTundaScanRenameBa',
  'apiTundaApplyRenameBa',
  'apiTundaListMergeFiles',
  'apiTundaSaveMergedPdf',
  'apiTundaSaveRevisi',
  'apiTundaMarkRevisiDone',
  'apiTundaSaveReviewSession',
  'apiTundaGenerateXml',
  'apiTundaSaveXmlToDrive',
  'apiRegReportsSyncBundle',
  'apiAdvisorySyncBundle',
  'apiAdvisorySaveKajian',
  'apiAdvisorySaveDueDiligence',
  'apiAdvisoryUpdateStatus'
];

function createGasSandbox() {
  const scriptProps = new Map();
  const scriptCache = new Map();

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest(algo, value) {
      const buf = crypto.createHash(algo).update(String(value), 'utf8').digest();
      return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
    },
    getUuid() {
      return crypto.randomUUID();
    },
    formatDate(date, _tz, pattern) {
      const d = date instanceof Date ? date : new Date(date);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const pad = (n) => String(n).padStart(2, '0');
      if (pattern === 'yyyy') return String(d.getFullYear());
      if (pattern === 'yyyy-MM-dd') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (pattern && pattern.includes('MMM')) {
        return `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      }
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
  };

  const PropertiesService = {
    getScriptProperties() {
      return {
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => { scriptProps.set(k, String(v)); },
        deleteProperty: (k) => { scriptProps.delete(k); }
      };
    }
  };

  const CacheService = {
    getScriptCache() {
      return {
        get(k) {
          const item = scriptCache.get(k);
          if (!item) return null;
          if (Date.now() > item.expiresAt) { scriptCache.delete(k); return null; }
          return item.value;
        },
        put(k, v, ttlSeconds) {
          scriptCache.set(k, { value: String(v), expiresAt: Date.now() + Number(ttlSeconds || 600) * 1000 });
        },
        remove(k) { scriptCache.delete(k); }
      };
    }
  };

  const context = vm.createContext({
    Utilities,
    PropertiesService,
    CacheService,
    Session: {
      getActiveUser: () => ({ getEmail: () => process.env.PREVIEW_SSO_EMAIL || 'admin@hibank.co.id' }),
      getScriptTimeZone: () => 'Asia/Jakarta'
    },
    SpreadsheetApp: { getActiveSpreadsheet: () => null, openById: () => null },
    HtmlService: {
      createHtmlOutputFromFile: (name) => ({
        getContent: () => fs.readFileSync(path.join(ROOT_DIR, String(name).endsWith('.html') ? name : name + '.html'), 'utf8')
      })
    },
    Logger: { log: (...args) => console.log('[GAS Logger]', ...args) },
    Date, JSON, Object, Array, String, Number, Boolean, Error, Math, RegExp, parseInt, parseFloat, isNaN
  });

  // Dynamically load every .gs backend module in ROOT_DIR
  const gsFiles = fs.readdirSync(ROOT_DIR)
    .filter((f) => f.endsWith('.gs'))
    .sort((a, b) => a.localeCompare(b));

  for (const gsFile of gsFiles) {
    const code = fs.readFileSync(path.join(ROOT_DIR, gsFile), 'utf8');
    vm.runInContext(code, context, { filename: gsFile });
  }
  // Preview-only sample Korespondensi entries & Audit Logs (never pushed to GAS)
  try {
    const kSamples = [
      { logId: 'LOG-2026-0001', kategoriModul: '(PPATK) PITP', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Rendi', instansi: 'PPATK', instansiDeskripsi: 'PPATK', noSurat: 'SR/101/PPATK/2026', tanggalSurat: '2026-01-04', tanggalDiterima: '2026-01-05', tanggalPengiriman: '2026-01-07', perihal: 'Permintaan Informasi Transaksi', individuKorporasi: 'Individu', namaPadaSurat: 'BUDI SANTOSO', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '01.01/AML/I/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0002', kategoriModul: '(PPATK) PDTP', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Alecander Hartanto', instansi: 'PPATK', instansiDeskripsi: 'PPATK', noSurat: 'SR/102/PPATK/2026', tanggalSurat: '2026-02-08', tanggalDiterima: '2026-02-10', tanggalPengiriman: '2026-02-13', perihal: 'Permintaan Data Transaksi', individuKorporasi: 'Korporasi', korporasiPadaSurat: 'PT SINAR MAJU', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '02.02/AML/II/2026', picReviewer: 'Dewi Evarini' },
      { logId: 'LOG-2026-0003', kategoriModul: '(DJP) Surat Pajak', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Rendi', instansi: 'DJP (Pajak)', instansiDeskripsi: 'KPP Madya Bekasi', noSurat: 'S-203/WPJ/2026', tanggalSurat: '2026-03-01', tanggalDiterima: '2026-03-02', tanggalPengiriman: '2026-03-09', perihal: 'Permintaan Keterangan Rekening WP', individuKorporasi: 'Korporasi', korporasiPadaSurat: 'PT KARYA LOGISTIK', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '03.03/AML/III/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0004', kategoriModul: '(DJBC) Bea dan Cukai', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Glenn Bonaventura', instansi: 'DJ Bea dan Cukai', instansiDeskripsi: 'KPU Bea Cukai Tanjung Priok', noSurat: 'S-304/BC/2026', tanggalSurat: '2026-03-10', tanggalDiterima: '2026-03-11', tanggalPengiriman: '2026-03-19', perihal: 'Verifikasi Transaksi Ekspor Impor', individuKorporasi: 'Korporasi', korporasiPadaSurat: 'CV NUSANTARA CARGO', hasilIdentifikasi: 'Tidak Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '04.03/AML/III/2026', picReviewer: 'Dewi Evarini' },
      { logId: 'LOG-2026-0005', kategoriModul: '(OJK) SIGAP / DTTOT', modePenyelesaian: 'Pencatatan Logbook Tanpa Dokumen', picInput: 'Ayu Kusumawardhani', instansi: 'OJK', instansiDeskripsi: 'OJK Pusat', noSurat: 'S-405/OJK/2026', tanggalSurat: '2026-04-02', tanggalDiterima: '2026-04-03', tanggalPengiriman: '2026-04-07', perihal: 'Pembaruan Daftar DTTOT', individuKorporasi: 'Individu', namaPadaSurat: 'HENDRA WIJAYA', hasilIdentifikasi: 'Tidak Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '05.04/AML/IV/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0006', kategoriModul: '(PPATK) PITP', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Rendi', instansi: 'PPATK', instansiDeskripsi: 'PPATK', noSurat: 'SR/106/PPATK/2026', tanggalSurat: '2026-05-05', tanggalDiterima: '2026-05-06', tanggalPengiriman: '2026-05-08', perihal: 'Penelusuran Mutasi Nasabah', individuKorporasi: 'Individu', namaPadaSurat: 'SITI AMINAH', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '06.05/AML/V/2026', picReviewer: 'Dewi Evarini' },
      { logId: 'LOG-2026-0007', kategoriModul: '(DJP) Surat Pajak', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Vinsensius', instansi: 'DJP (Pajak)', instansiDeskripsi: 'KPP Pratama Jakarta Setiabudi', noSurat: 'S-207/WPJ/2026', tanggalSurat: '2026-06-02', tanggalDiterima: '2026-06-03', tanggalPengiriman: '2026-06-11', perihal: 'Permintaan Mutasi Rekening', individuKorporasi: 'Individu', namaPadaSurat: 'ANDI PRATAMA', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '07.06/AML/VI/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0008', kategoriModul: '(PPATK) Permintaan Data Tambahan', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Alecander Hartanto', instansi: 'PPATK', instansiDeskripsi: 'PPATK', noSurat: 'SR/108/PPATK/2026', tanggalSurat: '2026-07-09', tanggalDiterima: '2026-07-10', tanggalPengiriman: '2026-07-12', perihal: 'Data Tambahan Rekening', individuKorporasi: 'Individu', namaPadaSurat: 'RINA KUSUMA', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '08.07/AML/VII/2026', picReviewer: 'Dewi Evarini' },
      { logId: 'LOG-2026-0009', kategoriModul: '(OJK) SIGAP / DTTOT', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Ayu Kusumawardhani', instansi: 'OJK', instansiDeskripsi: 'OJK Pusat', noSurat: 'S-409/OJK/2026', tanggalSurat: '2026-08-03', tanggalDiterima: '2026-08-04', tanggalPengiriman: '2026-08-09', perihal: 'Konfirmasi Pemblokiran', individuKorporasi: 'Individu', namaPadaSurat: 'AGUS SETIAWAN', hasilIdentifikasi: 'Tidak Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '09.08/AML/VIII/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0010', kategoriModul: '(DJP) Surat Pajak', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Rendi', instansi: 'DJP (Pajak)', instansiDeskripsi: 'KPP Cibinong', noSurat: 'S-210/WPJ/2026', tanggalSurat: '2026-09-07', tanggalDiterima: '2026-09-08', tanggalPengiriman: '2026-09-15', perihal: 'Pemeriksaan Pajak Badan', individuKorporasi: 'Korporasi', korporasiPadaSurat: 'PT MEGA PROPERTI', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'Closed / Selesai', noSuratBalasan: '10.09/AML/IX/2026', picReviewer: 'Dewi Evarini' },
      { logId: 'LOG-2026-0011', kategoriModul: '(PPATK) Penghentian Sementara', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Glenn Bonaventura', instansi: 'PPATK', instansiDeskripsi: 'PPATK', noSurat: 'SR/111/PPATK/2026', tanggalSurat: '2026-10-12', tanggalDiterima: '2026-10-13', tanggalPengiriman: '2026-10-15', perihal: 'Penghentian Sementara Transaksi', individuKorporasi: 'Individu', namaPadaSurat: 'DEDI KURNIAWAN', hasilIdentifikasi: 'Terdapat', statusReview: 'Approved', statusBalasan: 'In Progress', noSuratBalasan: '11.10/AML/X/2026', picReviewer: 'Rindah Gustri' },
      { logId: 'LOG-2026-0012', kategoriModul: '(DJP) Surat Pajak', modePenyelesaian: 'Buat Dokumen Surat Balasan', picInput: 'Vinsensius', instansi: 'DJP (Pajak)', instansiDeskripsi: 'KPP Madya Jakarta Selatan', noSurat: 'S-212/WPJ/2026', tanggalSurat: '2026-11-02', tanggalDiterima: '2026-11-03', tanggalPengiriman: '', perihal: 'Permintaan Rekening Koran', individuKorporasi: 'Korporasi', korporasiPadaSurat: 'PT SENTOSA ABADI', hasilIdentifikasi: 'Tidak Terdapat', statusReview: 'Menunggu Review', statusBalasan: 'In Progress', noSuratBalasan: '12.11/AML/XI/2026', picReviewer: 'Dewi Evarini' }
    ];
    context.__kSamples = kSamples;
    vm.runInContext(`
      (function () {
        var repo = new KorespondensiLogbookRepository();
        repo.saveAll(__kSamples);
        for (var i = 1; i <= 15; i++) {
          AuditLogRepository.write(
            i % 3 === 0 ? 'ACCESS_UPDATED' : i % 2 === 0 ? 'LOGIN_SUCCESS' : 'PENGKINIAN_CALL_LOGGED',
            i % 2 === 0 ? 'admin' : 'Rendi',
            i % 3 === 0 ? 'USER_ADMIN' : 'PORTAL_AUTH',
            'Preview audit event #' + i + ' untuk verifikasi paginasi 10 baris'
          );
        }
      })();
    `, context);
    delete context.__kSamples;
  } catch (e) { console.warn('[Preview Seed Warn]', e.message); }
  console.log('[GAS VM] Loaded backend modules:', gsFiles.join(', '));
  return context;
}

const gasVm = createGasSandbox();
const ALLOWED_SET = new Set(ALLOWED_RPC);

const CLIENT_RPC_SHIM = `<script>
  window.__gasRpcLog = [];
  window.google = {
    script: {
      run: (function () {
        const methods = ${JSON.stringify(ALLOWED_RPC)};
        function makeRunner(onSuccess, onFailure) {
          const runner = {
            withSuccessHandler: function (fn) { return makeRunner(fn, onFailure); },
            withFailureHandler: function (fn) { return makeRunner(onSuccess, fn); }
          };
          methods.forEach(function (name) {
            runner[name] = function () {
              const args = Array.prototype.slice.call(arguments);
              window.__gasRpcLog.push({ method: name, at: Date.now() });
              fetch('/__gas_rpc', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ method: name, args: args })
              })
                .then(function (r) { return r.json(); })
                .then(function (data) {
                  if (data && data.error) { if (onFailure) onFailure(new Error(data.error)); }
                  else if (onSuccess) onSuccess(data.result);
                })
                .catch(function (err) { if (onFailure) onFailure(err); });
            };
          });
          return runner;
        }
        return makeRunner(null, null);
      })()
    }
  };
</script>`;

function renderAssembledIndex() {
  let html = fs.readFileSync(path.join(ROOT_DIR, 'Index.html'), 'utf8');
  let shimInjected = false;
  html = html.replace(/<\?!=\s*include\(['"]([^'"]+)['"]\);\s*\?>/g, (_match, fileBase) => {
    const partialPath = path.join(ROOT_DIR, fileBase.endsWith('.html') ? fileBase : fileBase + '.html');
    const content = fs.readFileSync(partialPath, 'utf8');
    if (!shimInjected && fileBase.startsWith('Client_')) {
      shimInjected = true;
      return CLIENT_RPC_SHIM + '\n' + content;
    }
    return content;
  });
  html = html.replace(/<\?!=\s*bootstrapJson\s*\?>/g, () => {
    try { return gasVm.buildInlineBootstrapJson(); } catch (e) { return 'null'; }
  });
  return html;
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    try {
      const html = renderAssembledIndex();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Preview render error: ' + err.message);
    }
    return;
  }

  if (req.method === 'POST' && req.url === '/__gas_rpc') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const { method, args } = JSON.parse(body || '{}');
        if (!ALLOWED_SET.has(method) || typeof gasVm[method] !== 'function') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Unknown RPC method: ' + method }));
          return;
        }
        const result = gasVm[method](...(Array.isArray(args) ? args : []));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`HiPortal v2.0.0 OOP preview running at http://127.0.0.1:${PORT}`);
});
