/**
 * Backend_Korespondensi_BusinessService.gs
 * HiPortal — PT Bank Hibank Indonesia (v2.0.0 OOP Architecture)
 *
 * OOP Role: Korespondensi Business Logic, Single-Shot SyncBundle & Docs Generator
 * - KorespondensiDocGenerator: optional Google Docs draft creation from template
 * - KorespondensiBusinessService: syncBundle() + Maker/Reviewer CRUD & workflow actions
 */

class KorespondensiDocGenerator {
  static generateDraft(entry) {
    try {
      if (typeof DocumentApp === 'undefined' || typeof DriveApp === 'undefined') {
        return { generated: false, docId: '', docUrl: '', pdfUrl: '' };
      }
      const docTitle = entry.logId + ' — ' + entry.kategoriModul + ' — ' + entry.instansiDeskripsi;
      let docId = '';
      const usePpatk =
        entry.templateMethod === 'Template Surat PITP / PDTP (PPATK)' ||
        (entry.templateMethod === 'Otomatis Sesuai Modul' && entry.kategoriModul.indexOf('PPATK') !== -1);
      const templateId = usePpatk ? KORESPONDENSI_CONFIG.TEMPLATE_PPATK_DOC_ID : KORESPONDENSI_CONFIG.TEMPLATE_PAJAK_DOC_ID;

      if (templateId) {
        docId = DriveApp.getFileById(templateId).makeCopy(docTitle).getId();
        const doc = DocumentApp.openById(docId);
        const body = doc.getBody();
        const subjText = (entry.subjects || []).map(function (s, idx) {
          return (idx + 1) + '. ' + s.nama + ' (' + s.type + ' — ' + s.hasil + (s.cifRekening ? ', ' + s.cifRekening : '') + ')';
        }).join('\n');
        body.replaceText('\\{\\{LOG_ID\\}\\}', entry.logId || '');
        body.replaceText('\\{\\{NO_SURAT_BALASAN\\}\\}', entry.noSuratBalasan || '');
        body.replaceText('\\{\\{NO_SURAT_MASUK\\}\\}', entry.noSurat || '');
        body.replaceText('\\{\\{TANGGAL_SURAT\\}\\}', entry.tanggalSurat || '');
        body.replaceText('\\{\\{TUJUAN_BALASAN\\}\\}', entry.tujuanBalasan || entry.instansiDeskripsi || '');
        body.replaceText('\\{\\{ALAMAT_BALASAN\\}\\}', entry.alamatSuratBalasan || '');
        body.replaceText('\\{\\{PERIHAL\\}\\}', entry.perihal || '');
        body.replaceText('\\{\\{DAFTAR_SUBJEK\\}\\}', subjText || '-');
        body.replaceText('\\{\\{PERIODE\\}\\}', entry.periodePermintaan || '-');
        doc.saveAndClose();
      } else {
        const doc = DocumentApp.create(docTitle);
        docId = doc.getId();
        const body = doc.getBody();
        body.appendParagraph('PT BANK HIBANK INDONESIA').setHeading(DocumentApp.ParagraphHeading.HEADING2);
        body.appendParagraph('Nomor: ' + (entry.noSuratBalasan || '-'));
        body.appendParagraph('Perihal: ' + (entry.perihal || '-'));
        body.appendParagraph('Kepada: ' + (entry.tujuanBalasan || entry.instansiDeskripsi || '-'));
        body.appendParagraph(entry.alamatSuratBalasan || '');
        body.appendParagraph('');
        (entry.subjects || []).forEach(function (s, idx) {
          body.appendParagraph((idx + 1) + '. ' + s.nama + ' [' + s.type + '] — ' + s.hasil + (s.cifRekening ? ' (' + s.cifRekening + ')' : ''));
        });
        doc.saveAndClose();
      }
      return {
        generated: true, docId: docId,
        docUrl: 'https://docs.google.com/document/d/' + docId + '/edit',
        pdfUrl: 'https://docs.google.com/document/d/' + docId + '/export?format=pdf'
      };
    } catch (err) {
      Logger.log('Doc generation fallback: ' + err.message);
      return { generated: false, docId: '', docUrl: '', pdfUrl: '' };
    }
  }
}

const KORES_REVIEWER_BUCKET_LABEL = 'Bucket Reviewer';

class KorespondensiBusinessService {
  constructor() {
    this.auth = new AuthenticationService();
    this.logbookRepo = new KorespondensiLogbookRepository();
    this.masterRepo = new KorespondensiMasterKantorRepository();
  }

  /**
   * ZERO-LATENCY SINGLE-SHOT BUNDLE ENDPOINT:
   * Loads logbook + master kantor + staff autocomplete lists in 1 single RPC call!
   * Client stores it in RAM (`KorespondensiClientStore`) so switching between
   * Dashboard, Input, Master Kantor, Hasil Review, Antrean Review & Filter runs in <15ms!
   */
  syncBundle(token) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'DASHBOARD_ANY');
    if (!auth.ok) return auth;

    const user = auth.user;
    const eff = AssignmentCatalog.getEffectiveAssignments(user.accessType, user.assignments);
    const koresRoles = eff.KORESPONDENSI || [];
    const canMaker = user.isAdmin || koresRoles.indexOf('MAKER') !== -1;
    const canReviewer = user.isAdmin || koresRoles.indexOf('REVIEWER') !== -1;

    const entries = this.logbookRepo.loadAll().slice().reverse();
    const masterKantor = canMaker ? this.masterRepo.loadAll() : [];

    const dlPics = [];
    const dlReviewers = [];
    if (canMaker || canReviewer) {
      const userStore = this.auth.userRepo.loadAllWithMode();
      userStore.users.forEach(function (u) {
        if (u.status !== 'ACTIVE' || u.username.toLowerCase() === 'admin') return;
        const label = u.fullName || u.username;
        dlPics.push(label);
        dlReviewers.push(label);
      });
    }

    return {
      ok: true,
      syncedAt: new Date().toISOString(),
      currentUserName: user.fullName || user.username,
      capabilities: { canDashboard: true, canMaker: canMaker, canReviewer: canReviewer },
      config: {
        slaDaysLimit: KORESPONDENSI_CONFIG.SLA_DAYS_LIMIT,
        kategoriModulOptions: KORESPONDENSI_CONFIG.KATEGORI_MODUL_OPTIONS,
        folderOptions: KORESPONDENSI_CONFIG.DRIVE_FOLDERS,
        presetKeterangan: KORESPONDENSI_CONFIG.PRESET_KETERANGAN_SUBJEK
      },
      dlPics: dlPics,
      dlReviewers: dlReviewers,
      masterKantor: masterKantor,
      entries: entries
    };
  }

  /**
   * Memesan nomor LOG berikutnya sebelum dokumen dibuat, sehingga dua Maker tidak mendapat nomor yang sama.
   * Pesanan berlaku 10 menit; setelah itu nomor kembali mengikuti isi sheet.
   */
  reserveLogId() {
    const repo = this.logbookRepo;
    return PortalLock.run('KORES_LOGID', function () {
      const props = PropertiesService.getScriptProperties();
      const known = repo.loadAll().map(function (e) { return { logId: e.logId }; });
      const last = String(props.getProperty('HIPORTAL_KORES_LAST_LOGID') || '').split('|');
      if (last[0] && Date.now() - Number(last[1]) < 600000) known.push({ logId: last[0] });
      const logId = KorespondensiLogbookRepository.generateNextLogId(known);
      props.setProperty('HIPORTAL_KORES_LAST_LOGID', logId + '|' + Date.now());
      return { ok: true, logId: logId };
    });
  }

  saveEntry(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const modePenyelesaian = d.modePenyelesaian === 'logbook_only' ? 'logbook_only' : 'generate_doc';
    const kategoriModul = String(d.kategoriModul || '').trim();
    const picInput = String(d.picInput || '').trim();
    // Review memakai bucket bersama: semua Reviewer Korespondensi bisa mengambil berkas.
    // Nama reviewer sebenarnya dicatat saat keputusan review diambil (submitReviewDecision).
    const instansi = String(d.instansi || '').trim();
    const instansiDeskripsi = String(d.instansiDeskripsi || '').trim();
    const tanggalDiterima = String(d.tanggalDiterima || '').trim();
    const perihal = String(d.perihal || '').trim();
    const statusBalasan = String(d.statusBalasan || '').trim();

    if (!kategoriModul || !picInput || !instansi || !instansiDeskripsi || !tanggalDiterima || !perihal || !statusBalasan) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Mohon lengkapi seluruh kolom wajib (Kategori Modul, PIC Maker, Instansi, Nama KPP/Unit, Tanggal Diterima Bank, Perihal, dan Status Penyelesaian).' };
    }

    const subjects = Array.isArray(d.subjects)
      ? d.subjects.map(function (s) {
          return {
            type: s.type === 'Korporasi' ? 'Korporasi' : 'Individu',
            nama: String(s.nama || '').trim(),
            identitas: String(s.identitas || '').trim(),
            hasil: s.hasil === 'Terdapat' ? 'Terdapat' : 'Tidak Terdapat',
            cifRekening: String(s.cifRekening || '').trim(),
            keterangan: String(s.keterangan || '').trim()
          };
        }).filter(function (s) { return Boolean(s.nama); })
      : [];

    const korpList = subjects.filter(function (s) { return s.type === 'Korporasi'; });
    const indivList = subjects.filter(function (s) { return s.type === 'Individu'; });
    const hasFound = subjects.some(function (s) { return s.hasil === 'Terdapat'; });
    const allCifs = subjects.map(function (s) { return s.cifRekening; }).filter(Boolean);
    if (d.cif && allCifs.indexOf(String(d.cif).trim()) === -1) allCifs.push(String(d.cif).trim());

    const masterList = this.masterRepo.loadAll();
    const matchedKantor = masterList.find(function (k) { return k.deskripsi.toLowerCase() === instansiDeskripsi.toLowerCase(); });
    const alamatSuratBalasan = matchedKantor ? [matchedKantor.alamat1, matchedKantor.alamat2].filter(Boolean).join(', ') : '';

    const periodeParts = [];
    if (d.periodeMulai || d.periodeSelesai) periodeParts.push((d.periodeMulai || '-') + ' s.d. ' + (d.periodeSelesai || '-'));
    if (d.periodePermintaan) periodeParts.push(String(d.periodePermintaan).trim());

    const entries = this.logbookRepo.loadAll();
    const isUpdate = Boolean(d.editLogId);
    const targetIndex = isUpdate ? entries.findIndex(function (e) { return e.logId === d.editLogId; }) : -1;
    const existing = targetIndex !== -1 ? entries[targetIndex] : null;
    const reserved = existing ? { ok: true, logId: existing.logId } : this.reserveLogId();
    if (!reserved.ok) return reserved;
    const logId = reserved.logId;
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');

    const record = {
      logId: logId, kategoriModul: kategoriModul, modePenyelesaian: modePenyelesaian,
      picInput: picInput, cif: allCifs.join(' / '), instansi: instansi, instansiDeskripsi: instansiDeskripsi,
      noSurat: String(d.noSurat || '').trim(), tanggalSurat: String(d.tanggalSurat || '').trim(),
      perihal: perihal, tanggalDiterima: tanggalDiterima,
      korporasiPadaSurat: korpList.map(function (s) { return s.nama; }).join(', '),
      namaPadaSurat: indivList.map(function (s) { return s.nama; }).join(', '),
      individuKorporasi: korpList.length && indivList.length ? 'Individu & Korporasi' : (korpList.length ? 'Korporasi' : 'Individu'),
      jumlahIndividu: indivList.length, jumlahKorporasi: korpList.length,
      pekerjaanJabatan: existing ? existing.pekerjaanJabatan : '-',
      bidangUsaha: existing ? existing.bidangUsaha : '-',
      nomorIdentitas: subjects.map(function (s) { return s.identitas; }).filter(Boolean).join(', '),
      npwp: existing ? existing.npwp : '', tempatLahir: existing ? existing.tempatLahir : '-',
      tanggalLahir: existing ? existing.tanggalLahir : '', alamat: existing ? existing.alamat : '',
      hasilIdentifikasi: subjects.length ? (hasFound ? 'Terdapat' : 'Tidak Terdapat') : 'Tidak Terdapat',
      keterangan: String(d.keterangan || '').trim() || subjects.map(function (s) { return s.keterangan; }).filter(Boolean).join('; '),
      periodeMulai: String(d.periodeMulai || '').trim(), periodeSelesai: String(d.periodeSelesai || '').trim(),
      periodePermintaan: periodeParts.join(' — '),
      tanggalPemblokiran: kategoriModul.indexOf('Penghentian') !== -1 ? tanggalDiterima : '',
      tujuanBalasan: modePenyelesaian === 'generate_doc' ? String(d.tujuanBalasan || '').trim() : '',
      alamatSuratBalasan: alamatSuratBalasan, noSuratBalasan: String(d.noSuratBalasan || '').trim(),
      tanggalSuratBalasan: modePenyelesaian === 'generate_doc' ? todayStr : '',
      tanggalPengiriman: existing ? existing.tanggalPengiriman : '', statusBalasan: statusBalasan,
      linkSuratMasuk: existing ? existing.linkSuratMasuk : '',
      path: '/' + (d.targetFolderChoice || 'ROOT_KORESPONDENSI') + (d.customFolderName ? '/' + String(d.customFolderName).trim() : ''),
      picReviewer: isUpdate && !d.resubmitForReview && existing && existing.picReviewer ? existing.picReviewer : KORES_REVIEWER_BUCKET_LABEL,
      statusReview: isUpdate && d.resubmitForReview ? 'Menunggu Review' : String(d.statusReview || 'Menunggu Review').trim(),
      reviewerNotes: existing ? existing.reviewerNotes : '',
      docIdDraft: existing ? existing.docIdDraft : '', docUrl: existing ? existing.docUrl : '', pdfUrl: existing ? existing.pdfUrl : '',
      targetFolderChoice: modePenyelesaian === 'generate_doc' ? String(d.targetFolderChoice || '') : '',
      customFolderName: modePenyelesaian === 'generate_doc' ? String(d.customFolderName || '').trim() : '',
      templateMethod: modePenyelesaian === 'generate_doc' ? String(d.templateMethod || 'Otomatis Sesuai Modul') : '',
      prioritas: String(d.prioritas || 'Normal').trim(), subjects: subjects,
      lampiranReviewerUrl: existing ? existing.lampiranReviewerUrl : '',
      reviewedBy: existing ? existing.reviewedBy : '', reviewedAt: existing ? existing.reviewedAt : ''
    };

    // Nomor Memo SELALU otomatis: dicek ulang & dikunci di Sheet Memo tepat saat disimpan.
    // Bila nomor yang tampil di form sudah dipakai pengguna lain, diganti otomatis ke nomor kosong berikutnya.
    let memoReservation = null;
    if (existing && existing.noSuratBalasan) {
      record.noSuratBalasan = existing.noSuratBalasan; // berkas lama: nomor tidak pernah berubah
    } else {
      memoReservation = MemoRegisterService.reserve({
        cif: allCifs.join(', '),
        fileOriginal: String(d.sourcePdfName || '').trim(),
        owner: picInput,
        expected: String(d.expectedMemoNumber || '').trim()
      });
      if (!memoReservation.ok) {
        return { ok: false, code: 'MEMO_REGISTER_ERROR', message: 'Nomor Memo gagal dibuat: ' + memoReservation.message + ' Data belum disimpan — silakan coba simpan lagi.' };
      }
      record.noSuratBalasan = memoReservation.nomor;
    }

    let docNote = '';
    if (d.actionType === 'save_and_generate' && modePenyelesaian === 'generate_doc') {
      const docRes = KorespondensiDocGenerator.generateDraft(record);
      if (docRes.docId) {
        record.docIdDraft = docRes.docId; record.docUrl = docRes.docUrl; record.pdfUrl = docRes.pdfUrl;
        docNote = ' Dokumen Google Docs berhasil dibuat.';
      }
    }

    if (targetIndex !== -1) {
      this.logbookRepo.updateByLogId(record.logId, record);
    } else {
      this.logbookRepo.append(record);
    }
    if (memoReservation) {
      MemoRegisterService.attachPdf(memoReservation.row, record.pdfUrl);
      docNote += ' Nomor Memo ' + record.noSuratBalasan + ' dicatat ke Sheet Memo.';
    }
    const memoInfo = memoReservation
      ? { nomor: memoReservation.nomor, requested: memoReservation.requested, changed: memoReservation.changed }
      : null;
    AuditLogRepository.write(isUpdate ? 'KORES_UPDATED' : 'KORES_CREATED', auth.user.username, 'KORESPONDENSI:MAKER', record.logId + ' (' + record.kategoriModul + ') — ' + record.instansiDeskripsi);
    return {
      ok: true, entry: record, memo: memoInfo,
      message: (isUpdate ? 'Berkas ' + record.logId + ' berhasil diperbarui.' : 'Logbook ' + record.logId + ' berhasil disimpan.') + docNote
    };
  }

  /** Preview nomor memo berikutnya untuk ditampilkan di form (tidak menulis apa pun). */
  peekMemoNumber(token, fresh) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    return MemoRegisterService.peekNext(Boolean(fresh));
  }

  /**
   * pdf.js (v3.11, Apache-2.0) untuk autofill PDF di browser. Dikirim on-demand (bukan di Index.html)
   * agar halaman tetap ringan; PDF pengguna TIDAK pernah dikirim ke server — hanya library ini yang turun.
   */
  getPdfLibrary(token) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    // Disimpan sebagai gzip+base64 (100% ASCII) agar isi library tidak mungkin berubah saat disimpan/dikirim Apps Script.
    const read = function (name) {
      const raw = HtmlService.createHtmlOutputFromFile(name).getContent();
      const body = raw.indexOf('/*__HIPORTAL_VENDOR_CHUNK__') === 0 ? raw.slice(raw.indexOf('*/') + 2) : raw;
      return body.replace(/[^A-Za-z0-9+\/=]/g, '');
    };
    return {
      ok: true,
      version: '3.11.174',
      encoding: 'gzip-base64',
      lib: ['Vendor_PdfJs_Lib_1'].map(read).join(''),
      libLength: 377100,
      worker: ['Vendor_PdfJs_Worker_1', 'Vendor_PdfJs_Worker_2'].map(read).join(''),
      workerLength: 1133628
    };
  }

  saveMasterKantor(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const instansi = String(d.m_instansi || '').trim();
    const deskripsi = String(d.m_deskripsi || '').trim();
    const yth1 = String(d.m_yth1 || '').trim();
    const alamat1 = String(d.m_alamat1 || '').trim();
    if (!instansi || !deskripsi || !yth1 || !alamat1) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'Instansi, Nama KPP/Kantor, Baris Tujuan 1 (YTH_1), dan Alamat Baris 1 wajib diisi.' };
    }

    const list = this.masterRepo.loadAll();
    if (list.some(function (k) { return k.deskripsi.toLowerCase() === deskripsi.toLowerCase(); })) {
      return { ok: false, code: 'DUPLICATE', message: 'Kantor "' + deskripsi + '" sudah terdaftar di Master Kantor.' };
    }

    const item = {
      kantorId: 'KTR-' + ('000' + (list.length + 1)).slice(-3),
      instansi: instansi, deskripsi: deskripsi,
      yth1: yth1, yth2: String(d.m_yth2 || '').trim(), yth3: String(d.m_yth3 || '').trim(),
      alamat1: alamat1, alamat2: String(d.m_alamat2 || '').trim()
    };
    this.masterRepo.append(item);
    list.push(item);
    AuditLogRepository.write('MASTER_KANTOR_ADDED', auth.user.username, 'KORESPONDENSI:MAKER', item.instansi + ' — ' + item.deskripsi);
    return { ok: true, item: item, count: list.length, items: list, message: 'Data kantor "' + item.deskripsi + '" berhasil disimpan.' };
  }

  deleteMasterKantor(token, kantorId) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    const list = this.masterRepo.loadAll();
    const idx = list.findIndex(function (k) { return k.kantorId === kantorId; });
    if (idx === -1) return { ok: false, code: 'NOT_FOUND', message: 'Data kantor tidak ditemukan.' };
    const removed = list.splice(idx, 1)[0];
    this.masterRepo.deleteByDeskripsi(removed.deskripsi);
    AuditLogRepository.write('MASTER_KANTOR_DELETED', auth.user.username, 'KORESPONDENSI:MAKER', removed.deskripsi);
    return { ok: true, count: list.length, items: list, message: 'Data kantor "' + removed.deskripsi + '" berhasil dihapus.' };
  }

  submitFinalDelivery(token, logId, tanggalPengiriman) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'MAKER');
    if (!auth.ok) return auth;
    const cleanDate = String(tanggalPengiriman || '').trim();
    if (!cleanDate) return { ok: false, code: 'VALIDATION_ERROR', message: 'Mohon pilih Tanggal Pengiriman terlebih dahulu.' };

    const entries = this.logbookRepo.loadAll();
    const target = entries.find(function (e) { return e.logId === logId; });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Berkas logbook tidak ditemukan.' };
    if (target.statusReview !== 'Approved') return { ok: false, code: 'INVALID_STATE', message: 'Hanya berkas berstatus Approved yang dapat disubmit selesai.' };

    target.tanggalPengiriman = cleanDate;
    target.statusBalasan = 'Closed / Selesai';
    this.logbookRepo.updateByLogId(target.logId, target);
    AuditLogRepository.write('KORES_DELIVERED', auth.user.username, 'KORESPONDENSI:MAKER', target.logId + ' dikirim pada ' + cleanDate + ' -> Closed / Selesai');
    return { ok: true, entry: target, message: 'Berkas ' + target.logId + ' resmi ditandai terkirim (' + cleanDate + ') dan status menjadi Closed / Selesai.' };
  }

  submitReviewDecision(token, payload) {
    const auth = this.auth.requireAssignmentRole(token, 'KORESPONDENSI', 'REVIEWER');
    if (!auth.ok) return auth;
    const d = payload || {};
    const decision = String(d.decision || '').trim();
    const notes = String(d.reviewerNotes || '').trim();
    const lampiranUrl = String(d.lampiranReviewerUrl || '').trim();

    if (decision !== 'Approved' && decision !== 'Perlu Revisi') return { ok: false, code: 'VALIDATION_ERROR', message: 'Keputusan review harus Approved atau Perlu Revisi.' };
    if (decision === 'Perlu Revisi' && !notes) return { ok: false, code: 'VALIDATION_ERROR', message: 'Catatan revisi wajib diisi saat mengembalikan berkas ke Maker.' };

    const entries = this.logbookRepo.loadAll();
    const target = entries.find(function (e) { return e.logId === String(d.logId || '').trim(); });
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Berkas tidak ditemukan.' };

    target.statusReview = decision;
    target.reviewerNotes = notes;
    if (lampiranUrl) target.lampiranReviewerUrl = lampiranUrl;
    target.reviewedBy = auth.user.fullName || auth.user.username;
    target.picReviewer = target.reviewedBy; // berkas diambil dari bucket oleh reviewer ini
    target.reviewedAt = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    if (decision === 'Approved' && !target.tanggalSuratBalasan) target.tanggalSuratBalasan = target.reviewedAt;
    if (decision === 'Perlu Revisi') target.statusBalasan = 'In Progress';

    this.logbookRepo.updateByLogId(target.logId, target);
    AuditLogRepository.write(decision === 'Approved' ? 'KORES_APPROVED' : 'KORES_REVISION_REQUESTED', auth.user.username, 'KORESPONDENSI:REVIEWER', target.logId + ' -> ' + decision + (notes ? ' | ' + notes : ''));
    return {
      ok: true, entry: target,
      message: decision === 'Approved' ? 'Berkas ' + target.logId + ' telah disetujui (Approved — Siap Kirim).' : 'Berkas ' + target.logId + ' dikembalikan ke Maker untuk revisi.'
    };
  }
}
