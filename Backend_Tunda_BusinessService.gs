/**
 * Backend_Tunda_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.1.0 OOP Architecture)
 *
 * OOP Role: Tunda (Penundaan Transaksi / IASC) Business Service
 * - Single-RPC syncBundle() for zero-latency Dashboard, Aging, Kertas Kerja, Revisi & Library
 * - Gmail BA Search / Auto-Download / Watchdog (Cari & Split BA)
 * - Date Normalization & source_data.csv Auto-Lookup by Customer Name (Log & Lookup DWH)
 * - Google Docs Surat Laporan Penundaan + Laporan_Tunda.csv + Register BMKPT/MIUKK (Buat Laporan & CSV)
 * - Fuzzy BA Drive Rename (Rename Berkas BA) & Drive PDF Merge/Explorer (Alat Manajemen PDF)
 * - Split-Screen Review Session & Log_Review_Revisi (Workspace Reviewer)
 * - goAML v5.0.2 XML Generator & Drive Save (XML goAML & Editor)
 */

class TundaBusinessService {
  constructor() {
    this.auth = new AuthenticationService();
    this.repo = new TundaDataRepository();
  }

  syncBundle(token) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'DASHBOARD_ANY');
    if (!auth.ok) return auth;
    const user = auth.user;
    if (!TundaAkses.timAml(user)) return { ok: false, code: 'FORBIDDEN', message: 'Data ini hanya untuk tim AML.' };

    const ds = this.repo.loadDashboardDataset();
    return {
      ok: true,
      storageMode: ds.mode,
      syncedAt: new Date().toISOString(),
      capabilities: this.capabilities(user),
      // Dikirim sebagai tabel supaya ringkas; TundaClientStore mengubahnya menjadi objek.
      recordColumns: TUNDA_REKAP_KOLOM.map(function (k) { return k[0]; }),
      recordRows: ds.rows,
      rekap: ds.rekap,
      onboardDaily: ds.onboardDaily.map(function (o) { return [o.tglIso, o.totalOnboard]; })
    };
  }

  capabilities(user) {
    const roles = TundaAkses.rolesUser(user);
    const canMaker = user.isAdmin || roles.indexOf('MAKER') !== -1;
    const canReviewer = user.isAdmin || roles.indexOf('REVIEWER') !== -1;
    return { canDashboard: true, canMaker: canMaker, canReviewer: canReviewer, canXml: canMaker || canReviewer, isViewOnly: !canMaker && !canReviewer };
  }

  /** Kertas kerja, revisi, Berita Acara, dan tautan. Dimuat saat halaman kerja dibuka, bukan bersama dashboard. */
  workBundle(token) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', TUNDA_ROLE_AML);
    if (!auth.ok) return auth;
    const caps = this.capabilities(auth.user);
    const kerja = caps.canXml;
    return {
      ok: true,
      capabilities: caps,
      spreadsheetUrl: this.repo.getSpreadsheetUrl(),
      kertasKerja: kerja ? this.repo.loadKertasKerja() : [],
      revisiList: kerja ? this.repo.loadRevisiList() : [],
      beritaAcaraList: kerja ? this.repo.loadBeritaAcaraList() : [],
      beritaAcaraLastSync: this.repo.readPropJson(TUNDA_CONFIG.BERITA_ACARA_LASTSYNC_PROP) || '',
      beritaAcaraFolderUrl: 'https://drive.google.com/drive/folders/' + TUNDA_CONFIG.BERITA_ACARA_FOLDER_ID,
      beritaAcaraCategories: TUNDA_CONFIG.BERITA_ACARA_CATEGORIES,
      reviewSession: kerja ? this.repo.readPropJson(TUNDA_CONFIG.REVIEW_SESSION_PROP) || null : null,
      libraryLinks: TUNDA_CONFIG.LIBRARY_LINKS
    };
  }

  /* ==================== EDITOR LOG & JUSTIFIKASI QA ==================== */
  queryEditor(token, params) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    return this.repo.queryEditor(params);
  }

  saveEditor(token, changes) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    const list = Array.isArray(changes) ? changes : [];
    if (!list.length) return { ok: false, message: 'Tidak ada perubahan untuk disimpan.' };
    if (list.length > 200) return { ok: false, message: 'Maksimal 200 perubahan sekali simpan.' };
    const res = this.repo.saveEditorChanges(list);
    if (res.tersimpan.length) {
      AuditLogRepository.write('TUNDA_LOG_EDITED', auth.user.username, 'TUNDA', res.tersimpan.length + ' sel: ' +
        res.tersimpan.slice(0, 20).map(function (t) { return 'baris ' + t.baris + ' ' + t.key; }).join(', '));
    }
    return {
      ok: res.tersimpan.length > 0, tersimpan: res.tersimpan, gagal: res.gagal,
      message: res.tersimpan.length + ' perubahan tersimpan' + (res.gagal.length ? ', ' + res.gagal.length + ' tidak tersimpan.' : '.')
    };
  }

  saveJustifikasiQa(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'REVIEWER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const teks = String(d.teks || '').trim();
    if (teks.length > 1000) return { ok: false, message: 'Justifikasi maksimal 1.000 karakter.' };
    const res = this.repo.saveJustifikasi(d.baris, String(d.nama || ''), String(d.norek || ''), teks);
    if (!res.ok) return res;
    AuditLogRepository.write('TUNDA_JUSTIFIKASI_QA', auth.user.username, 'TUNDA:REVIEWER', 'Baris ' + d.baris + (teks ? ' diisi' : ' dikosongkan'));
    return { ok: true, teks: teks, message: teks ? 'Justifikasi QA tersimpan.' : 'Justifikasi QA dikosongkan.' };
  }

  /* ==================== STEP 1: BERITA ACARA (SHARED GMAIL -> DRIVE PDF + ZIP EXTRACT) ==================== */
  isBeritaAcaraPdf(fileName, subject, hasIascLabel) {
    const fn = String(fileName || '').trim();
    const lowFn = fn.toLowerCase();
    if (!lowFn.endsWith('.pdf')) return false;
    if (lowFn.indexOf('__macosx') !== -1 || lowFn.indexOf('._') === 0) return false;

    const normFn = lowFn.replace(/\.pdf$/i, '').replace(/[_\-./\\]+/g, ' ').replace(/\s+/g, ' ').trim();
    const normSubj = String(subject || '').toLowerCase().replace(/[_\-./\\]+/g, ' ').replace(/\s+/g, ' ').trim();

    const explicitBa = /\bba\b|berita\s+acara|penundaan|pemblokiran|henti\s+sementara|penghentian\s+sementara|\biasc\b/.test(normFn);
    if (explicitBa) return true;

    const nonBa = /call\s+memo|\bmemo\b|\bedd\b|\bktp\b|\bnpwp\b|formulir|\bform\b|rekening\s+koran|bukti\s+transfer|surat\s+kuasa|mutasi|identitas|specimen|spesimen/.test(normFn);
    if (nonBa) return false;

    if (hasIascLabel) return true;
    return /\bba\b|berita\s+acara|penundaan|pemblokiran|henti\s+sementara|\biasc\b/.test(normSubj);
  }

  classifyBeritaAcaraCategory(fileName, subject) {
    const combined = (String(fileName || '') + ' ' + String(subject || ''))
      .toLowerCase()
      .replace(/[_\-./\\]+/g, ' ')
      .replace(/\s+/g, ' ');
    if (/henti\s+sementara|penghentian\s+sementara/.test(combined)) return 'BA Henti Sementara';
    if (/pemblokiran|\bblokir\b/.test(combined)) return 'BA Pemblokiran';
    if (/\beksternal\b|\bexternal\b|\bpolres\b|\bpolda\b|\bpolri\b|kejaksaan|\bkpk\b|\baph\b/.test(combined) && combined.indexOf('iasc') === -1) {
      return 'BA Penundaan Eksternal';
    }
    return 'BA Penundaan IASC';
  }

  syncBeritaAcara(token) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    return this.syncBeritaAcaraCore(auth.user.username || 'maker');
  }

  syncBeritaAcaraCore(triggeredBy) {
    const folderId = TUNDA_CONFIG.BERITA_ACARA_FOLDER_ID;
    const folderUrl = 'https://drive.google.com/drive/folders/' + folderId;
    const existing = this.repo.loadBeritaAcaraList();
    const seenDedup = {};
    existing.forEach(function (it) {
      if (it.dedupKey) seenDedup[String(it.dedupKey).toLowerCase()] = true;
    });

    // Non-Apps Script environment guard (never injects dummy records)
    if (typeof GmailApp === 'undefined' || typeof DriveApp === 'undefined') {
      const syncedAt = this.repo.appendBeritaAcaraItems([]);
      return {
        ok: true,
        newCount: 0,
        zipExtractedCount: 0,
        skippedCount: existing.length,
        syncedAt: syncedAt,
        folderUrl: folderUrl,
        items: existing,
        message: 'Sinkronisasi Gmail & Drive Berita Acara aktif otomatis setelah di-deploy pada Google Apps Script.'
      };
    }

    try {
      const targetFolder = DriveApp.getFolderById(folderId);
      const driveFilesByName = {};
      const fIter = targetFolder.getFiles();
      while (fIter.hasNext()) {
        const f = fIter.next();
        driveFilesByName[String(f.getName() || '').toLowerCase()] = f;
      }

      // Combined Hybrid Query (2A Keyword Scan + 2B label:iasc), PDF & ZIP attachments
      // Setelah sinkronisasi pertama cukup membaca email 7 hari terakhir, jadi jauh lebih cepat.
      const query = '(label:iasc OR "Berita Acara" OR "BA Penundaan" OR "BA Pemblokiran" OR "BA Henti Sementara" OR "IASC") has:attachment (filename:pdf OR filename:zip) -subject:"Pembatasan Akses"' +
        (this.syncMasihBaru() ? ' newer_than:7d' : '');
      const threads = GmailApp.search(query, 0, 80);

      const newItems = [];
      let skippedCount = 0;
      let zipExtractedCount = 0;
      const self = this;

      const handlePdfBlob = function (msgId, msgTimeStr, subj, hasIascLabel, rawName, blob, sourceLabel, isFromZip) {
        if (String(rawName || '').toLowerCase().indexOf('__macosx') !== -1) return;
        const baseName = String(rawName || '').split(/[\\/]/).pop().trim();
        if (!baseName) return;
        const sizeKb = Math.round((blob.getBytes ? blob.getBytes().length : 0) / 1024);
        if (sizeKb < 8) return;
        if (!self.isBeritaAcaraPdf(baseName, subj, hasIascLabel)) return;

        const dedupKey = (msgId + '::' + baseName).toLowerCase();
        if (seenDedup[dedupKey]) {
          skippedCount++;
          return;
        }
        seenDedup[dedupKey] = true;

        // Nama sama tetapi ukuran berbeda berarti dokumen lain, jadi disimpan dengan nama bernomor.
        const ukuran = blob.getBytes().length;
        let namaSimpan = baseName, urut = 2;
        while (driveFilesByName[namaSimpan.toLowerCase()] && driveFilesByName[namaSimpan.toLowerCase()].getSize() !== ukuran) {
          namaSimpan = baseName.replace(/(\.pdf)$/i, ' (' + (urut++) + ')$1');
        }
        let driveFile = driveFilesByName[namaSimpan.toLowerCase()] || null;
        if (!driveFile) {
          const pdfBlob = blob.setName(namaSimpan);
          try { pdfBlob.setContentType('application/pdf'); } catch (eMime) { /* ignore */ }
          driveFile = targetFolder.createFile(pdfBlob);
          driveFilesByName[namaSimpan.toLowerCase()] = driveFile;
        }

        const fId = driveFile.getId();
        const kategori = self.classifyBeritaAcaraCategory(baseName, subj);
        if (isFromZip) zipExtractedCount++;

        newItems.push({
          dedupKey: dedupKey,
          namaBeritaAcara: baseName.replace(/\.pdf$/i, ''),
          namaFile: namaSimpan,
          subjekEmail: subj.length > 120 ? subj.slice(0, 120) + '…' : subj,
          kategori: kategori,
          ukuranKb: sizeKb,
          waktuEmail: msgTimeStr,
          driveFileId: fId,
          previewUrl: 'https://drive.google.com/file/d/' + fId + '/preview',
          downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fId,
          sumberArsip: sourceLabel
        });
      };

      for (let t = 0; t < threads.length; t++) {
        const thread = threads[t];
        let hasIascLabel = false;
        try {
          const labels = thread.getLabels();
          for (let li = 0; li < labels.length; li++) {
            if (String(labels[li].getName() || '').toLowerCase().indexOf('iasc') !== -1) {
              hasIascLabel = true;
              break;
            }
          }
        } catch (eLbl) { /* ignore */ }

        const msgs = thread.getMessages();
        for (let m = 0; m < msgs.length; m++) {
          const msg = msgs[m];
          const subj = String(msg.getSubject() || '').trim();
          if (/pembatasan\s*akses/i.test(subj)) continue;
          const msgId = msg.getId();
          const msgTimeStr = Utilities.formatDate(msg.getDate(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm') + ' WIB';
          const atts = msg.getAttachments({ includeInlineImages: false, includeAttachments: true });

          for (let a = 0; a < atts.length; a++) {
            const att = atts[a];
            const attName = String(att.getName() || '').trim();
            const lowAtt = attName.toLowerCase();

            if (lowAtt.endsWith('.pdf')) {
              handlePdfBlob(msgId, msgTimeStr, subj, hasIascLabel, attName, att.copyBlob(), 'PDF Langsung', false);
            } else if (lowAtt.endsWith('.zip')) {
              try {
                const zipBlob = att.copyBlob();
                try { zipBlob.setContentType('application/zip'); } catch (eCt) { /* ignore */ }
                const extracted = Utilities.unzip(zipBlob);
                for (let z = 0; z < extracted.length; z++) {
                  const entry = extracted[z];
                  const entryName = String(entry.getName() || '').trim();
                  if (entryName.toLowerCase().endsWith('.pdf')) {
                    handlePdfBlob(msgId, msgTimeStr, subj, hasIascLabel, entryName, entry, 'Ekstrak ZIP: ' + attName, true);
                  }
                }
              } catch (zipErr) {
                Logger.log('Skip unreadable ZIP (' + attName + '): ' + zipErr.message);
              }
            }
          }
        }
      }

      const syncedAt = this.repo.appendBeritaAcaraItems(newItems);
      const updatedList = this.repo.loadBeritaAcaraList();
      AuditLogRepository.write('TUNDA_BA_SYNC', String(triggeredBy || 'system'), 'TUNDA', 'Synced +' + newItems.length + ' PDF (' + zipExtractedCount + ' from ZIP), skipped ' + skippedCount);

      return {
        ok: true,
        newCount: newItems.length,
        zipExtractedCount: zipExtractedCount,
        skippedCount: skippedCount,
        syncedAt: syncedAt,
        folderUrl: folderUrl,
        items: updatedList,
        message: newItems.length > 0
          ? ('Sync selesai: ' + newItems.length + ' Berita Acara PDF baru disimpan ke Drive' + (zipExtractedCount > 0 ? ' (' + zipExtractedCount + ' diekstrak dari ZIP).' : '.'))
          : 'Sync selesai: Daftar Berita Acara sudah paling terbaru (0 berkas baru).'
      };
    } catch (err) {
      return { ok: false, message: 'Gagal sinkronisasi Gmail/Drive Berita Acara: ' + err.message };
    }
  }

  /** True bila sinkronisasi terakhir belum lewat 5 hari. */
  syncMasihBaru() {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(this.repo.readPropJson(TUNDA_CONFIG.BERITA_ACARA_LASTSYNC_PROP) || ''));
    return Boolean(m) && Date.now() - new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() < 5 * 86400000;
  }

  downloadBeritaAcaraPdf(token, fileId) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const cleanId = String(fileId || '').trim();
    if (!cleanId) return { ok: false, message: 'ID File Drive belum tersedia untuk berkas ini.' };
    const downloadUrl = 'https://drive.google.com/uc?export=download&id=' + cleanId;

    if (typeof DriveApp === 'undefined') {
      return { ok: true, fallbackUrl: downloadUrl, message: 'Preview mode — gunakan link Drive langsung.' };
    }
    try {
      const file = DriveApp.getFileById(cleanId);
      const sizeBytes = file.getSize();
      if (sizeBytes > 15 * 1024 * 1024) {
        return { ok: true, fileName: file.getName(), fallbackUrl: downloadUrl, message: 'Ukuran file > 15 MB, dialihkan ke unduhan Drive.' };
      }
      const b64 = Utilities.base64Encode(file.getBlob().getBytes());
      return {
        ok: true,
        fileName: file.getName(),
        mimeType: 'application/pdf',
        base64Data: b64,
        fallbackUrl: downloadUrl
      };
    } catch (err) {
      return { ok: false, fallbackUrl: downloadUrl, message: 'Gagal mengunduh PDF dari Drive: ' + err.message };
    }
  }

  /* ==================== STEP 2: LOG & LOOKUP DWH ==================== */
  parseCsvFlexible(csvText) {
    const clean = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!clean) return [];
    const firstLine = clean.split(/\r?\n/)[0];
    const delim = (firstLine.indexOf(';') !== -1 && firstLine.indexOf(',') === -1) ? ';' : ',';
    if (typeof Utilities !== 'undefined' && typeof Utilities.parseCsv === 'function') {
      try { return Utilities.parseCsv(clean, delim); } catch (e) { /* fallback */ }
    }
    return clean.split(/\r?\n/).map(function (line) {
      const cells = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === delim && !inQ) {
          cells.push(cur); cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur);
      return cells;
    });
  }

  lookupSourceDataCsv(token, csvContent) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;

    const lines = this.parseCsvFlexible(csvContent);
    if (lines.length < 2) return { ok: false, message: 'File source_data.csv kosong atau tidak memiliki baris data.' };

    const hdr = lines[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    const findIdx = function (names) {
      for (let i = 0; i < names.length; i++) {
        const idx = hdr.indexOf(names[i]);
        if (idx !== -1) return idx;
      }
      return -1;
    };
    const idxName = findIdx(['last_name', 'nama', 'account_name']);
    if (idxName === -1) return { ok: false, message: "Kolom nama ('last_name' / 'nama' / 'account_name') tidak ditemukan pada CSV." };
    const idxAcc = findIdx(['account', 'norek', 'acc_num']);
    const idxCif = findIdx(['client_number', 'cif']);
    const idxBal = findIdx(['balance', 'saldo', 'saldo_akhir']);
    const idxOpened = findIdx(['opened', 'tanggal_buka']);

    const nameBuckets = {};
    const previewRows = [];
    for (let i = 1; i < lines.length; i++) {
      const r = lines[i];
      if (!r || !r.length) continue;
      const rawNama = String(r[idxName] || '').trim();
      const acc = idxAcc !== -1 ? String(r[idxAcc] || '').replace(/^'/, '').trim() : '';
      if (!rawNama && !acc) continue;
      const cif = idxCif !== -1 ? String(r[idxCif] || '').trim() : '';
      const balRaw = idxBal !== -1 ? String(r[idxBal] || '').trim() : '';
      const openedRaw = idxOpened !== -1 ? String(r[idxOpened] || '').trim() : '';
      const openedObj = TundaFormatter.parseDateStrict(openedRaw);
      const item = {
        nama: rawNama, account: acc, cif: cif,
        balance: balRaw !== '' ? TundaFormatter.parseSaldo(balRaw) : '',
        openedDisplay: openedObj ? TundaFormatter.formatDmy(openedObj) : openedRaw
      };
      previewRows.push(item);
      const key = TundaFormatter.normalizeNameKey(rawNama);
      if (key) {
        if (!nameBuckets[key]) nameBuckets[key] = [];
        nameBuckets[key].push(item);
      }
    }

    let matchedCount = 0;
    const duplicateNames = [];
    // Hanya sel yang berubah pada baris yang cocok yang ditulis; baris lain dan sel berisi rumus tidak disentuh.
    const pen = this.repo.openPenundaan();
    const set = function (rowIdx, key, value, format) {
      if (pen.kol[key] === -1) return;
      const cell = pen.sheet.getRange(rowIdx + 1, pen.kol[key] + 1);
      if (!cell.getFormula()) cell.setNumberFormat(format).setValue(value);
    };
    for (let r = 1; r < pen.values.length; r++) {
      const row = pen.values[r];
      const isi = function (key) { return pen.kol[key] === -1 ? '' : TundaFormatter.text(row[pen.kol[key]]); };
      const key = TundaFormatter.normalizeNameKey(isi('nama'));
      if (!key || !nameBuckets[key]) continue;
      if (nameBuckets[key].length > 1) {
        const ket = isi('nama') + ' (' + nameBuckets[key].length + ' data)';
        if (duplicateNames.indexOf(ket) === -1) duplicateNames.push(ket);
        continue;
      }
      const src = nameBuckets[key][0];
      const tglBuka = TundaFormatter.parseDateStrict(src.openedDisplay);
      if (src.cif && !isi('cif')) set(r, 'cif', src.cif, '@');
      if (src.account && !isi('norek')) set(r, 'norek', src.account, '@');
      if (src.balance !== '' && TundaFormatter.parseSaldo(row[pen.kol.saldo]) !== src.balance) set(r, 'saldo', src.balance, '#,##0.00');
      if (tglBuka && !isi('buka')) set(r, 'buka', tglBuka, 'dd/mm/yyyy');
      matchedCount++;
    }

    AuditLogRepository.write('TUNDA_DWH_LOOKUP', auth.user.username, 'TUNDA:MAKER', 'Matched ' + matchedCount + ' / ' + previewRows.length + ' DWH rows');
    return {
      ok: true, matchedCount: matchedCount, totalSource: previewRows.length,
      duplicateNames: duplicateNames, previewRows: previewRows.slice(0, 200),
      message: 'Auto-Lookup DWH selesai: ' + matchedCount + ' nasabah berhasil dicocokkan dari ' + previewRows.length + ' baris CSV.'
    };
  }

  addKertasKerjaEntry(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    if (!String(d.nama || '').trim() || !String(d.norek || '').trim()) {
      return { ok: false, message: 'Nama Nasabah dan Nomor Rekening wajib diisi.' };
    }
    const created = this.repo.appendKertasKerjaRow(d);
    AuditLogRepository.write('TUNDA_KK_ADDED', auth.user.username, 'TUNDA:MAKER', created.nama + ' (' + created.norek + ')');
    return { ok: true, row: created, message: 'Baris Kertas Kerja Penundaan berhasil ditambahkan.' };
  }

  /* ==================== STEP 3: BUAT LAPORAN DOCS & CSV + REGISTER BMKPT ==================== */
  syncRegisterBmkpt(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const bulan = String(d.bulan || 'Desember').trim();
    const jenis = String(d.jenis || 'BMKPT').toUpperCase().trim() === 'MI' ? 'MI' : 'BMKPT';
    const romanMap = { januari:'I', februari:'II', maret:'III', april:'IV', mei:'V', juni:'VI', juli:'VII', agustus:'VIII', september:'IX', oktober:'X', november:'XI', desember:'XII' };
    const roman = romanMap[bulan.toLowerCase()] || 'XII';
    const yearVal = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
    const prefix = String(d.prefix || '02.01').trim();
    const segMid = jenis === 'MI' ? '/MI-AML/' : '/AML/';
    const regNo = String(d.nomorRegister || (prefix + segMid + roman + '/' + yearVal)).trim();

    let syncedToSheet = false;
    try {
      const ss = SpreadsheetHandleCache.open(TUNDA_CONFIG.REGISTER_BMKPT_SPREADSHEET_ID);
      if (ss) {
        const sh = ss.getSheetByName(jenis === 'MI' ? 'MIUKK' : 'BMKPT') || ss.getSheetByName('BMKPT & MIUKK') || ss.getSheets()[0];
        if (sh) {
          const targetRow = Math.max(2, sh.getLastRow() + 1);
          sh.getRange(targetRow, 3).setValue(bulan);
          sh.getRange(targetRow, 4).setValue(regNo);
          if (d.keterangan) sh.getRange(targetRow, 7).setValue(String(d.keterangan));
          sh.getRange(targetRow, 8).setValue(jenis);
          syncedToSheet = true;
        }
      }
    } catch (e) { /* preview fallback */ }

    return {
      ok: true, nomorRegister: regNo, bulan: bulan, jenis: jenis, syncedToSheet: syncedToSheet,
      message: 'Nomor register ' + regNo + (syncedToSheet ? ' berhasil dicatat ke Sheet Register BMKPT.' : ' berhasil di-generate.')
    };
  }

  buatLaporanDanCsv(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const kk = this.repo.loadKertasKerja();
    if (!kk.length) return { ok: false, message: "Tidak ada data pada 'Kertas Kerja Penundaan'." };

    const regNum = String(d.nomorRegister || kk[0].nomorRegister || '').trim();
    if (!regNum) return { ok: false, message: 'Nomor Register wajib diisi.' };
    const csvRows = [['ACC_NUM', 'TGL_TUNDA', 'STATIC', 'REG_NUM']];
    kk.forEach(function (row) {
      csvRows.push([row.norek, row.tglTunda, '0', regNum]);
    });
    const csvContent = csvRows.map(function (r) {
      return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n') + '\r\n';

    const awalan = regNum.split('/')[0];
    const jumlah = kk.length;
    const teksJml = TundaFormatter.angkaKeHuruf(jumlah).toLowerCase().replace(/\s+/g, ' ').trim();
    const namaFileBaru = awalan + ' Laporan Penundaan Transaksi ' + jumlah + ' (' + teksJml + ') Nasabah IASC';

    let docUrl = '', docId = '', folderUrl = '', folderName = TundaFormatter.formatTanggalIndo(new Date());
    try {
      if (typeof DriveApp !== 'undefined' && typeof DocumentApp !== 'undefined') {
        const targetFolder = this.resolveDriveFolder(d.folderTarget, TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
        folderUrl = targetFolder.getUrl();
        folderName = targetFolder.getName();

        const existingCsv = targetFolder.getFilesByName('Laporan_Tunda.csv');
        while (existingCsv.hasNext()) existingCsv.next().setTrashed(true);
        targetFolder.createFile(Utilities.newBlob(csvContent, 'text/csv', 'Laporan_Tunda.csv'));

        const fileCopy = DriveApp.getFileById(TUNDA_CONFIG.DOC_TEMPLATE_ID).makeCopy(namaFileBaru, targetFolder);
        const doc = DocumentApp.openById(fileCopy.getId());
        const body = doc.getBody();
        body.replaceText('<<NOMOR_SURAT>>', regNum);
        body.replaceText('<<TANGGAL_SURAT>>', TundaFormatter.formatTanggalIndo(new Date()));

        const grouped = {}, order = [];
        kk.forEach(function (r) {
          const dk = TundaFormatter.formatTanggalIndo(r.tglTundaIso || r.tglTunda);
          if (!grouped[dk]) { grouped[dk] = { rawDate: r.tglTundaIso || r.tglTunda, rows: [] }; order.push(dk); }
          grouped[dk].rows.push(r);
        });
        body.replaceText('<<TANGGAL_PENUNDAAN>>', TundaFormatter.formatTanggalIndoDenganHari(grouped[order[0]].rawDate));

        const tables = body.getTables();
        if (tables.length > 0) {
          const populate = function (tbl, rowsData, rowTpl) {
            let startIdx = -1;
            for (let i = 0; i < tbl.getNumRows(); i++) {
              if (tbl.getRow(i).getText().indexOf('<<TABEL_DATA>>') !== -1) { startIdx = i; break; }
            }
            if (startIdx === -1) startIdx = tbl.getNumRows();
            rowsData.forEach(function (rd, idx) {
              const tr = tbl.insertTableRow(startIdx + idx, rowTpl.copy());
              tr.getCell(0).setText(String(idx + 1));
              tr.getCell(1).setText(TundaFormatter.toTitleCase(rd.nama));
              tr.getCell(2).setText(String(rd.norek));
              tr.getCell(3).setText(TundaFormatter.formatTanggalIndo(rd.tglTundaIso || rd.tglTunda));
              tr.getCell(4).setText(String(rd.jamTunda || '-'));
              tr.getCell(5).setText(TundaFormatter.formatRupiah(rd.saldo));
            });
            for (let r = tbl.getNumRows() - 1; r >= 0; r--) {
              if (tbl.getRow(r).getText().indexOf('<<TABEL_DATA>>') !== -1) tbl.removeRow(r);
            }
          };
          const primaryTbl = tables[0], cleanTpl = primaryTbl.copy(), rowTpl = primaryTbl.getRow(1).copy();
          populate(primaryTbl, grouped[order[0]].rows, rowTpl);
          let lastEl = primaryTbl;
          for (let g = 1; g < order.length; g++) {
            const grp = grouped[order[g]];
            const pIdx = body.getChildIndex(lastEl);
            const p = body.insertParagraph(pIdx + 1, 'dan pada ' + TundaFormatter.formatTanggalIndoDenganHari(grp.rawDate) + ', telah dilakukan penundaan transaksi atas :');
            p.setFontFamily('Times New Roman'); p.setFontSize(10); p.setIndentStart(11.52); p.setIndentFirstLine(11.52);
            const nt = body.insertTable(pIdx + 2, cleanTpl.copy());
            populate(nt, grp.rows, rowTpl);
            lastEl = nt;
          }
        }
        doc.saveAndClose();
        docId = fileCopy.getId();
        docUrl = fileCopy.getUrl();
      }
    } catch (eDoc) { /* return CSV cleanly even if Docs template unavailable */ }

    AuditLogRepository.write('TUNDA_REPORT_GENERATED', auth.user.username, 'TUNDA:MAKER', namaFileBaru + ' (' + jumlah + ' nasabah)');
    return {
      ok: true,
      docName: namaFileBaru,
      docId: docId,
      docUrl: docUrl,
      docPreviewUrl: docId ? 'https://docs.google.com/document/d/' + docId + '/preview' : '',
      folderName: folderName,
      folderUrl: folderUrl,
      nomorRegister: regNum,
      totalBarisCSV: jumlah,
      csvContent: csvContent,
      message: docUrl
        ? 'Laporan Google Docs & Laporan_Tunda.csv (' + jumlah + ' nasabah) berhasil diterbitkan!'
        : 'Laporan_Tunda.csv (' + jumlah + ' nasabah) berhasil di-generate untuk ' + namaFileBaru + '.'
    };
  }

  /* ==================== STEP 4: RENAME BERKAS BA ==================== */
  scanDanCocokkanBa(token, folderInput) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const kk = this.repo.loadKertasKerja();

    if (typeof DriveApp === 'undefined') {
      return {
        ok: true,
        totalFiles: 0,
        files: [],
        folderName: folderInput || TundaFormatter.formatTanggalIndo(new Date()),
        folderUrl: 'https://drive.google.com/drive/folders/' + TUNDA_CONFIG.ROOT_FOLDER_IASC_ID,
        message: 'Pemindaian folder Google Drive aktif setelah di-deploy pada Google Apps Script.'
      };
    }

    try {
      const targetFolder = this.resolveDriveFolder(folderInput, TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
      const daftar = kk.map(function (r) {
        return { no: String(r.no), nama: r.nama, namaClean: r.nama.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(), norek: r.norek };
      });
      const filesIter = targetFolder.getFiles();
      const fileList = [];
      while (filesIter.hasNext()) {
        const f = filesIter.next();
        const cName = f.getName();
        const ext = cName.lastIndexOf('.') !== -1 ? cName.substring(cName.lastIndexOf('.')) : '';
        const clean = cName.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
        let best = null, bestScore = 0;
        for (let k = 0; k < daftar.length; k++) {
          const nItem = daftar[k];
          if (nItem.norek && nItem.norek.length >= 6 && clean.indexOf(nItem.norek) !== -1) { best = nItem; bestScore = 100; break; }
          if (clean.indexOf(nItem.namaClean) !== -1 && bestScore < 90) { best = nItem; bestScore = 90; continue; }
          const words = nItem.namaClean.split(' ').filter(function (w) { return w.length >= 3; });
          let mCnt = 0;
          words.forEach(function (w) { if (clean.indexOf(w) !== -1) mCnt++; });
          const sc = words.length ? mCnt / words.length : 0;
          if (mCnt >= 2 && sc > bestScore) { bestScore = sc; best = nItem; }
        }
        fileList.push({
          id: f.getId(), currentName: cName, matched: Boolean(best),
          nasabahNama: best ? best.nama : '-',
          suggestedName: best ? (best.no + '. BA Penundaan Transaksi a.n ' + TundaFormatter.toTitleCase(best.nama) + ext) : cName,
          orderNo: best ? parseInt(best.no, 10) : 9999
        });
      }
      fileList.sort(function (a, b) { return a.orderNo - b.orderNo || a.currentName.localeCompare(b.currentName); });
      return { ok: true, totalFiles: fileList.length, files: fileList, folderName: targetFolder.getName(), folderUrl: targetFolder.getUrl() };
    } catch (err) {
      return { ok: false, message: 'Gagal memindai folder Drive: ' + err.message };
    }
  }

  eksekusiRenameBa(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const list = (payload && Array.isArray(payload.items)) ? payload.items : [];
    let count = 0;
    if (typeof DriveApp !== 'undefined') {
      list.forEach(function (it) {
        if (it.id && it.newName && it.newName !== it.currentName) {
          DriveApp.getFileById(it.id).setName(it.newName);
          count++;
        }
      });
    } else {
      count = list.filter(function (it) { return it.newName && it.newName !== it.currentName; }).length;
    }
    AuditLogRepository.write('TUNDA_RENAME_BA', auth.user.username, 'TUNDA:MAKER', 'Renamed ' + count + ' BA files');
    return { ok: true, count: count, message: count + ' berkas BA berhasil di-rename berurutan.' };
  }

  /* ==================== STEP 5: ALAT MANAJEMEN PDF (DRIVE LIST & SAVE) ==================== */
  listDriveFilesForMerge(token, folderInput) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    if (typeof DriveApp === 'undefined') {
      return {
        ok: true,
        folderName: folderInput || TundaFormatter.formatTanggalIndo(new Date()),
        folderUrl: 'https://drive.google.com/drive/folders/' + TUNDA_CONFIG.ROOT_FOLDER_IASC_ID,
        data: [],
        message: 'Akses daftar file Google Drive aktif setelah di-deploy pada Google Apps Script.'
      };
    }
    try {
      const folder = this.resolveDriveFolder(folderInput, TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
      const list = [];
      const it = folder.getFiles();
      while (it.hasNext()) {
        const f = it.next(), m = f.getMimeType();
        if (m === 'application/pdf' || m === 'image/jpeg' || m === 'image/png') {
          list.push({ id: f.getId(), name: f.getName(), mimeType: m, sizeKb: Math.round(f.getSize() / 1024) });
        }
      }
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      return { ok: true, data: list, folderName: folder.getName(), folderUrl: folder.getUrl() };
    } catch (err) {
      return { ok: false, message: 'Gagal memuat file Drive: ' + err.message };
    }
  }

  saveMergedPdfToDrive(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    let fileName = String(d.fileName || ('BA_Gabungan_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd_HHmm') + '.pdf')).trim();
    if (!fileName.toLowerCase().endsWith('.pdf')) fileName += '.pdf';

    if (typeof DriveApp === 'undefined') {
      return { ok: true, name: fileName, fileUrl: 'https://drive.google.com/drive/folders/' + TUNDA_CONFIG.ROOT_FOLDER_IASC_ID, message: 'PDF ' + fileName + ' siap disimpan (mode preview).' };
    }
    try {
      const folder = this.resolveDriveFolder(d.folderTarget, TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
      const blob = Utilities.newBlob(Utilities.base64Decode(d.base64Pdf || ''), 'application/pdf', fileName);
      const created = folder.createFile(blob);
      return { ok: true, id: created.getId(), name: created.getName(), fileUrl: created.getUrl(), folderName: folder.getName(), message: 'PDF berhasil disimpan ke Drive: ' + created.getName() };
    } catch (err) {
      return { ok: false, message: 'Gagal menyimpan PDF ke Drive: ' + err.message };
    }
  }

  /* ==================== STEP 6: WORKSPACE REVIEWER ==================== */
  saveRevisi(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', 'REVIEWER');
    if (!auth.ok) return auth;
    const d = payload || {};
    if (!String(d.nasabah || '').trim() || !String(d.catatan || '').trim()) {
      return { ok: false, message: 'Nasabah dan Catatan Revisi wajib diisi.' };
    }
    const item = this.repo.saveNewRevisi(d.nasabah, d.kategori || 'Lainnya', d.catatan);
    AuditLogRepository.write('TUNDA_REVISI_CREATED', auth.user.username, 'TUNDA:REVIEWER', item.nasabah + ' [' + item.kategori + ']');
    return { ok: true, item: item, message: 'Catatan temuan revisi berhasil dikirim ke Maker.' };
  }

  markRevisiDone(token, revisiId) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['REVIEWER', 'MAKER']);
    if (!auth.ok) return auth;
    this.repo.markRevisiDone(revisiId);
    AuditLogRepository.write('TUNDA_REVISI_DONE', auth.user.username, 'TUNDA', 'Marked ' + revisiId + ' as Selesai');
    return { ok: true, message: 'Status temuan revisi ditandai Selesai.' };
  }

  saveReviewSession(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    const sess = {
      leftUrl: String((payload && payload.leftUrl) || '').trim(),
      leftTitle: String((payload && payload.leftTitle) || 'Dokumen Laporan').trim(),
      rightUrl: String((payload && payload.rightUrl) || '').trim(),
      rightTitle: String((payload && payload.rightTitle) || 'Bukti Berita Acara').trim(),
      updatedBy: auth.user.fullName || auth.user.username,
      updatedAt: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss') + ' WIB'
    };
    this.repo.writePropJson(TUNDA_CONFIG.REVIEW_SESSION_PROP, sess);
    return { ok: true, session: sess, message: 'Sesi split-screen berhasil disimpan & dibagikan ke Reviewer.' };
  }

  /* ==================== STEP 7: XML goAML v5.0.2 GENERATOR & DRIVE SAVE ==================== */
  generateGoAmlXml(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    const d = payload || {};
    const linesLaporan = this.parseCsvFlexible(d.csvLaporan || '');
    const linesSource = this.parseCsvFlexible(d.csvSource || '');
    if (linesLaporan.length < 2) return { ok: false, message: 'Data Laporan_Tunda.csv kosong atau tidak terbaca.' };
    if (linesSource.length < 2) return { ok: false, message: 'Data source_data.csv wajib diisi dari hasil query DWH.' };

    const hL = linesLaporan[0].map(function (h) { return String(h || '').trim().toUpperCase(); });
    const idxAccL = hL.indexOf('ACC_NUM'), idxTglL = hL.indexOf('TGL_TUNDA'), idxReg = hL.indexOf('REG_NUM');
    if (idxAccL === -1 || idxTglL === -1) return { ok: false, message: 'Header ACC_NUM / TGL_TUNDA tidak ditemukan di Laporan_Tunda.csv.' };

    const sourceMap = {};
    if (linesSource.length >= 2) {
      const hS = linesSource[0].map(function (h) { return String(h || '').trim(); });
      for (let i = 1; i < linesSource.length; i++) {
        const rw = linesSource[i];
        const obj = {};
        for (let c = 0; c < hS.length; c++) obj[hS[c]] = String(rw[c] != null ? rw[c] : '').trim();
        if (obj.account) sourceMap[obj.account] = obj;
      }
    }

    // Identitas nasabah di XML harus berasal dari DWH, jadi rekening tanpa data sumber dihentikan di sini.
    const tanpaSumber = linesLaporan.slice(1).map(function (r) { return String(r[idxAccL] || '').trim(); })
      .filter(function (acc) { return acc && !sourceMap[acc]; });
    if (tanpaSumber.length) {
      return { ok: false, message: tanpaSumber.length + ' rekening tidak ada di source_data.csv: ' + tanpaSumber.slice(0, 5).join(', ') + (tanpaSumber.length > 5 ? ', …' : '') };
    }

    const fmtXmlDate = function (dStr) {
      const dObj = TundaFormatter.parseDateStrict(dStr);
      return dObj ? TundaFormatter.formatIso(dObj) + 'T00:00:00' : '';
    };
    const esc = TundaFormatter.escapeXml;
    const todayIso = Utilities.formatDate(new Date(), 'Asia/Jakarta', "yyyy-MM-dd'T'00:00:00");
    const firstParsed = fmtXmlDate(linesLaporan[1][idxTglL]);
    const xmlDateTag = firstParsed.length >= 10 ? (firstParsed.substring(5, 7) + firstParsed.substring(8, 10)) : Utilities.formatDate(new Date(), 'Asia/Jakarta', 'MMdd');
    const userCode = String(d.userCode || auth.user.username).trim();
    const refNum = String(d.customRegNum || (idxReg !== -1 ? linesLaporan[1][idxReg] : '') || '').trim();
    if (!refNum) return { ok: false, message: 'Nomor Register wajib diisi.' };

    let xml = '<report>\n';
    xml += '    <schema_version>5.0.2</schema_version>\n';
    xml += '    <rentity_id>38278</rentity_id>\n';
    xml += '    <rentity_branch>PT Bank Hibank Indonesia</rentity_branch>\n';
    xml += '    <submission_code>E</submission_code>\n';
    xml += '    <report_code>TUNDA</report_code>\n';
    xml += '    <entity_reference>' + esc(refNum) + '</entity_reference>\n';
    xml += '    <report_date>' + todayIso + '</report_date>\n';
    xml += '    <currency_code_local>IDR</currency_code_local>\n';
    xml += '    <reporting_user_code>' + esc(userCode) + '</reporting_user_code>\n';
    xml += '    <location>\n        <address_type>K</address_type>\n        <address>Rajawali Place Lt. 22-23 Jl. H. R. Rasuna Said Kav. B.4. Kuningan</address>\n        <town>Setiabudi</town>\n        <city>Jakarta Selatan</city>\n        <zip>12910</zip>\n        <country_code>ID</country_code>\n        <state>DKI JAKARTA</state>\n    </location>\n';
    xml += '    <reason>Terdapat laporan pengaduan melalui IASC dugaan penipuan yang dilakukan oleh nasabah hibank.</reason>\n';
    xml += '    <action>Terlampir berita acara dan surat laporan penundaan transaksi.</action>\n';
    xml += '    <activity>\n        <report_parties>\n';

    let partyCount = 0;
    for (let r = 1; r < linesLaporan.length; r++) {
      const row = linesLaporan[r];
      const accNum = String(row[idxAccL] || '').trim();
      if (!accNum) continue;
      partyCount++;
      const n = sourceMap[accNum] || {};
      const genderChar = n.gender ? String(n.gender).trim().charAt(0).toUpperCase() : '';
      const balVal = n.balance ? String(Math.floor(TundaFormatter.parseSaldo(n.balance))) : '';

      xml += '            <report_party>\n                <account_my_client>\n';
      xml += '                    <institution_name>PT. Bank Hibank Indonesia</institution_name>\n                    <institution_code>553</institution_code>\n';
      xml += '                    <branch>' + esc(n.branch) + '</branch>\n';
      xml += '                    <account>' + esc(accNum) + '</account>\n';
      xml += '                    <currency_code>' + esc(n.currency_code || 'IDR') + '</currency_code>\n';
      xml += '                    <account_name>' + esc(n.last_name) + '</account_name>\n';
      xml += '                    <client_number>' + esc(n.client_number) + '</client_number>\n';
      xml += '                    <account_type>TPE</account_type>\n';
      xml += '                    <related_persons>\n                        <account_related_person>\n                            <t_person>\n';
      xml += '                                <gender>' + esc(genderChar) + '</gender>\n';
      xml += '                                <last_name>' + esc(n.last_name) + '</last_name>\n';
      xml += '                                <birthdate>' + fmtXmlDate(n.birthdate) + '</birthdate>\n';
      xml += '                                <birth_place>' + esc(n.birth_place) + '</birth_place>\n';
      xml += '                                <mothers_name>' + esc(n.mothers_name) + '</mothers_name>\n';
      xml += '                                <ssn>' + esc(n.ssn) + '</ssn>\n';
      xml += '                                <nationality1>' + esc(n.nationality1 || 'ID') + '</nationality1>\n';
      xml += '                                <residence>' + esc(n.residence || 'ID') + '</residence>\n';
      xml += '                                <phones>\n                                    <phone>\n                                        <tph_contact_type>D</tph_contact_type>\n                                        <tph_communication_type>MOB</tph_communication_type>\n                                        <tph_number>' + esc(n.tph_number) + '</tph_number>\n                                    </phone>\n                                </phones>\n';
      xml += '                                <addresses>\n                                    <address>\n                                        <address_type>D</address_type>\n                                        <address>' + esc(n.address) + '</address>\n                                        <town>' + esc(n.town) + '</town>\n                                        <city>' + esc(n.city) + '</city>\n                                        <zip>' + esc(n.zip) + '</zip>\n                                        <country_code>' + esc(n.country_code || 'ID') + '</country_code>\n                                        <state>' + esc(n.state) + '</state>\n                                    </address>\n                                </addresses>\n';
      xml += '                                <emails>\n                                    <email>' + esc(n.email) + '</email>\n                                </emails>\n';
      xml += '                                <occupation>' + esc(n.occupation) + '</occupation>\n';
      xml += '                                <tax_reg_number>T</tax_reg_number>\n';
      xml += '                                <source_of_wealth>' + esc(n.source_of_wealth) + '</source_of_wealth>\n';
      xml += '                            </t_person>\n                            <role>PR</role>\n                        </account_related_person>\n                    </related_persons>\n';
      xml += '                    <opened>' + fmtXmlDate(n.opened) + '</opened>\n';
      xml += '                    <balance>' + esc(balVal) + '</balance>\n';
      xml += '                    <date_balance>' + todayIso + '</date_balance>\n';
      xml += '                    <status_code>BLK</status_code>\n';
      xml += '                    <status_date>' + fmtXmlDate(row[idxTglL]) + '</status_date>\n';
      xml += '                </account_my_client>\n                <country>' + esc(n.residence || 'ID') + '</country>\n            </report_party>\n';
    }

    xml += '        </report_parties>\n    </activity>\n    <report_indicators>\n        <indicator>TUNDA-001</indicator>\n        <indicator>INDTPA-018</indicator>\n    </report_indicators>\n</report>';
    const fileName = 'TUNDA_38278_' + xmlDateTag + '_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy') + '.xml';
    AuditLogRepository.write('TUNDA_XML_GENERATED', auth.user.username, 'TUNDA', fileName + ' (' + partyCount + ' parties)');
    return { ok: true, xmlContent: xml, fileName: fileName, partyCount: partyCount, message: 'XML goAML v5.0.2 berhasil di-generate (' + partyCount + ' report_party).' };
  }

  saveXmlToDrive(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'TUNDA', ['MAKER', 'REVIEWER']);
    if (!auth.ok) return auth;
    const d = payload || {};
    let fileName = String(d.fileName || 'TUNDA_38278.xml').trim();
    if (!fileName.toLowerCase().endsWith('.xml')) fileName += '.xml';
    if (typeof DriveApp === 'undefined') {
      return { ok: true, fileName: fileName, fileUrl: 'https://drive.google.com/drive/folders/' + TUNDA_CONFIG.ROOT_FOLDER_IASC_ID, message: 'XML ' + fileName + ' siap disimpan ke Drive.' };
    }
    try {
      const folder = this.resolveDriveFolder(d.folderTarget, TUNDA_CONFIG.ROOT_FOLDER_IASC_ID);
      const file = folder.createFile(Utilities.newBlob(String(d.xmlContent || ''), 'application/xml', fileName));
      return { ok: true, fileId: file.getId(), fileName: file.getName(), fileUrl: file.getUrl(), folderName: folder.getName(), message: 'XML goAML berhasil disimpan ke Drive: ' + file.getName() };
    } catch (err) {
      return { ok: false, message: 'Gagal menyimpan XML ke Drive: ' + err.message };
    }
  }

  resolveDriveFolder(folderInput, fallbackId) {
    const input = String(folderInput || '').trim();
    const mUrl = /\/folders\/([a-zA-Z0-9\-_]+)/.exec(input);
    if (mUrl && mUrl[1]) return DriveApp.getFolderById(mUrl[1]);
    if (/^[a-zA-Z0-9\-_]{25,}$/.test(input)) return DriveApp.getFolderById(input);
    let root;
    try { root = DriveApp.getFolderById(fallbackId || TUNDA_CONFIG.ROOT_FOLDER_IASC_ID); } catch (e) { throw new Error('Folder utama IASC tidak dapat dibuka. Periksa TUNDA_ROOT_FOLDER_IASC_ID.'); }
    if (!input) {
      const nm = TundaFormatter.formatTanggalIndo(new Date());
      const it = root.getFoldersByName(nm);
      return it.hasNext() ? it.next() : root.createFolder(nm);
    }
    const sub = root.getFoldersByName(input);
    return sub.hasNext() ? sub.next() : root.createFolder(input);
  }
}

/* --- Apps Script Editor Toolbar Utilities --- */
function setupTundaSheets() {
  return new TundaDataRepository().ensureEmptySheetStructure();
}

/** Optional: run once from Apps Script editor to auto-sync Shared Gmail Berita Acara every 15 minutes. */
function installBeritaAcaraAutoSyncTrigger() {
  const fn = 'tundaScheduledSyncBeritaAcara';
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fn || t.getHandlerFunction() === 'tundaScheduledAutoDownloadBa') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger(fn).timeBased().everyMinutes(15).create();
  Logger.log('Trigger otomatis ' + fn + ' (setiap 15 menit) berhasil dipasang.');
  return { ok: true, message: 'Trigger otomatis setiap 15 menit aktif.' };
}
