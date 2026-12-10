const path = require('path');
const fs = require('fs');
const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');
const { isValidThaiId, normalizeThaiId, maskThaiId, formatThaiId } = require('../utils/thaiId');
const { analyzeSubmission, CONFIG: AI_CONFIG } = require('../ai/verifyAI');
const notify = require('../notifications/notify');

const router = express.Router();

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB ต่อไฟล์
const ALLOWED_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// ถ่าย 2 ภาพแยกกัน: ภาพบัตรประชาชน + ภาพถ่ายใบหน้า (เซลฟี่)
// AI ตรวจแต่ละภาพ (บัตรจริง/อ่านข้อความได้, เซลฟี่เป็นคนจริง) แล้วเทียบว่าใบหน้าตรงกับรูปบนบัตรไหม
const REQUIRED_DOCS = [
  { kind: 'id_card', label: 'ภาพบัตรประชาชน (ด้านหน้า)' },
  { kind: 'selfie', label: 'ภาพถ่ายใบหน้าตนเอง (เซลฟี่)' },
  { kind: 'education_cert', label: 'ภาพใบจบการศึกษา / วุฒิการศึกษา' },
];

// รับไฟล์เป็น data URL (base64) เพื่อไม่ต้องเพิ่ม dependency multipart
// ตรวจสอบชนิดไฟล์และขนาดอย่างเข้มงวดก่อนบันทึกลงดิสก์เสมอ
function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    return { error: 'รูปแบบไฟล์ไม่ถูกต้อง' };
  }
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) {
    return { error: 'รูปแบบไฟล์ไม่ถูกต้อง กรุณาอัปโหลดไฟล์ภาพใหม่' };
  }
  const [, mimeType, b64] = match;
  const ext = ALLOWED_MIME[mimeType];
  if (!ext) {
    return { error: 'รองรับเฉพาะไฟล์ภาพ JPG, PNG หรือ WebP เท่านั้น' };
  }
  let buffer;
  try {
    buffer = Buffer.from(b64, 'base64');
  } catch {
    return { error: 'ไม่สามารถอ่านไฟล์ภาพได้' };
  }
  if (buffer.length === 0) {
    return { error: 'ไฟล์ภาพว่างเปล่า' };
  }
  if (buffer.length > MAX_FILE_BYTES) {
    return { error: `ไฟล์ภาพต้องมีขนาดไม่เกิน ${MAX_FILE_BYTES / 1024 / 1024} MB` };
  }
  return { buffer, mimeType, ext };
}

function submissionForOwner(sub, files) {
  if (!sub) return null;
  return {
    id: sub.id,
    // ไม่ส่งเลขบัตรเต็มกลับไปแม้กับเจ้าของ เพื่อลดความเสี่ยงหากอุปกรณ์ถูกเข้าถึง
    idNumberMasked: maskThaiId(sub.idNumber),
    fullNameOnCard: sub.fullNameOnCard,
    birthDate: sub.birthDate,
    status: sub.status,
    rejectReason: sub.rejectReason,
    submittedAt: sub.submittedAt,
    reviewedAt: sub.reviewedAt,
    aiVerdict: sub.aiVerdict,
    aiScore: sub.aiScore,
    aiReasons: sub.aiReasons,
    aiCheckedAt: sub.aiCheckedAt,
    files: files.map((f) => ({ id: f.id, kind: f.kind, mimeType: f.mimeType, sizeBytes: f.sizeBytes })),
  };
}

// ---------- ฝั่งผู้ดูแล ----------

// GET /api/verification/me - สถานะการยืนยันตัวตนของตนเอง
router.get('/me', requireAuth, requireRole('caregiver'), async (req, res) => {
  const sub = await repo.getLatestSubmissionByUser(req.userId);
  const profile = await repo.getCaregiverProfile(req.userId);
  const files = sub ? await repo.listFilesBySubmission(sub.id) : [];
  res.json({
    verificationStatus: profile ? profile.verificationStatus : 'pending',
    submission: submissionForOwner(sub, files),
    requiredDocs: REQUIRED_DOCS,
    canSubmit: !sub || sub.status === 'rejected',
  });
});

// POST /api/verification/submit - ส่งเอกสารยืนยันตัวตน
router.post('/submit', requireAuth, requireRole('caregiver'), async (req, res) => {
  const { idNumber, fullNameOnCard, birthDate, idCardImage, selfieImage, educationCertImage } = req.body || {};

  const existing = await repo.getLatestSubmissionByUser(req.userId);
  if (existing && existing.status === 'pending') {
    return res.status(409).json({ error: 'คุณมีคำขอที่รอการตรวจสอบอยู่แล้ว กรุณารอผลการพิจารณา' });
  }
  if (existing && existing.status === 'approved') {
    return res.status(409).json({ error: 'บัญชีของคุณผ่านการยืนยันตัวตนแล้ว' });
  }

  const normalized = normalizeThaiId(idNumber);
  if (!isValidThaiId(normalized)) {
    return res.status(400).json({ error: 'เลขบัตรประชาชนไม่ถูกต้อง กรุณาตรวจสอบเลข 13 หลักอีกครั้ง' });
  }
  if (await repo.isIdNumberTaken(normalized, req.userId)) {
    return res.status(409).json({ error: 'เลขบัตรประชาชนนี้ถูกใช้ยืนยันตัวตนกับบัญชีอื่นแล้ว' });
  }
  if (!fullNameOnCard || typeof fullNameOnCard !== 'string' || fullNameOnCard.trim().length < 2) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลตามที่ปรากฏบนบัตร' });
  }
  if (birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return res.status(400).json({ error: 'รูปแบบวันเกิดไม่ถูกต้อง' });
  }

  const idCard = decodeDataUrl(idCardImage);
  if (idCard.error) return res.status(400).json({ error: `ภาพบัตรประชาชน: ${idCard.error}` });
  const selfie = decodeDataUrl(selfieImage);
  if (selfie.error) return res.status(400).json({ error: `ภาพถ่ายใบหน้า: ${selfie.error}` });
  const educationCert = decodeDataUrl(educationCertImage);
  if (educationCert.error) return res.status(400).json({ error: `ภาพใบจบการศึกษา: ${educationCert.error}` });

  const submission = await repo.insertSubmission({
    id: db.nextId('verif'),
    userId: req.userId,
    idNumber: normalized,
    fullNameOnCard: fullNameOnCard.trim(),
    birthDate: birthDate || null,
  });

  for (const [doc, kind] of [[idCard, 'id_card'], [selfie, 'selfie'], [educationCert, 'education_cert']]) {
    const fileId = db.nextId('vfile');
    const fileName = `${fileId}.${doc.ext}`;
    fs.writeFileSync(path.join(db.UPLOAD_DIR, fileName), doc.buffer, { mode: 0o600 });
    await repo.insertVerificationFile({
      id: fileId,
      submissionId: submission.id,
      kind,
      fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.buffer.length,
    });
  }

  // ส่งเอกสารใหม่แล้วให้กลับสู่สถานะรอตรวจสอบเสมอ
  await repo.updateCaregiverProfile(req.userId, { verificationStatus: 'pending', verified: false });

  // ---------- ให้ AI ตรวจสอบทันทีหลังส่ง ----------
  const account = await repo.getUserById(req.userId);
  let ai = null;
  try {
    ai = await analyzeSubmission({
      submission: await repo.getSubmissionById(submission.id),
      accountName: account ? account.name : '',
      images: [
        { kind: 'id_card', buffer: idCard.buffer, mimeType: idCard.mimeType },
        { kind: 'selfie', buffer: selfie.buffer, mimeType: selfie.mimeType },
        { kind: 'education_cert', buffer: educationCert.buffer, mimeType: educationCert.mimeType },
      ],
    });
    await repo.saveAiResult(submission.id, ai);

    // AI ตัดสินได้เอง -> บันทึกผลเป็นการพิจารณาโดยระบบ
    if (ai.verdict === 'approved') {
      await repo.reviewSubmission(submission.id, { status: 'approved', reviewedBy: null });
      await repo.updateCaregiverProfile(req.userId, { verificationStatus: 'approved', verified: true });
      notify.verificationApproved(req.userId);
    } else if (ai.verdict === 'rejected') {
      await repo.reviewSubmission(submission.id, { status: 'rejected', rejectReason: ai.rejectReason, reviewedBy: null });
      await repo.updateCaregiverProfile(req.userId, { verificationStatus: 'rejected', verified: false });
      notify.verificationRejected(req.userId, ai.rejectReason);
    }
    // verdict 'review' หรือ 'skipped' -> คงสถานะ pending ให้แอดมินตรวจ
  } catch (err) {
    // AI ล้มเหลวต้องไม่ทำให้การส่งเอกสารล้มเหลว — ตกไปให้แอดมินตรวจแทน
    console.error('AI ตรวจสอบไม่สำเร็จ:', err.message);
    await repo.saveAiResult(submission.id, {
      verdict: 'review', score: null,
      reasons: [`เกิดข้อผิดพลาดระหว่างให้ AI ตรวจ: ${err.message}`, 'ส่งให้แอดมินตรวจสอบแทน'],
      model: 'error',
    });
  }
  await repo.recalcRiskLevel(req.userId); // คะแนน AI ตรวจตัวตนเปลี่ยน กระทบระดับความเสี่ยงด้วย

  const finalSubmission = await repo.getSubmissionById(submission.id);
  const files = await repo.listFilesBySubmission(submission.id);
  res.status(201).json({
    submission: submissionForOwner(finalSubmission, files),
    ai: ai ? { verdict: ai.verdict, score: ai.score, reasons: ai.reasons } : null,
  });
});

// ---------- ฝั่งแอดมิน ----------

// GET /api/verification/admin/submissions?status=pending
router.get('/admin/submissions', requireAuth, requireRole('admin'), async (req, res) => {
  const { status } = req.query;
  const list = status ? await repo.listSubmissionsByStatus(status) : await repo.listAllSubmissions();
  const submissions = [];
  for (const sub of list) {
    const user = await repo.getUserById(sub.userId);
    const profile = await repo.getCaregiverProfile(sub.userId);
    const files = await repo.listFilesBySubmission(sub.id);
    submissions.push({
      id: sub.id,
      userId: sub.userId,
      accountName: user ? user.name : 'ไม่ทราบชื่อ',
      accountPhone: user ? user.phone : '',
      // แอดมินเห็นเลขเต็มเพื่อใช้ตรวจสอบกับเอกสาร
      idNumber: formatThaiId(sub.idNumber),
      fullNameOnCard: sub.fullNameOnCard,
      // ชื่อบนบัตรตรงกับชื่อบัญชีหรือไม่ (ช่วยให้แอดมินสังเกตความผิดปกติ)
      nameMatchesAccount: user ? user.name.trim() === sub.fullNameOnCard.trim() : false,
      birthDate: sub.birthDate,
      status: sub.status,
      rejectReason: sub.rejectReason,
      submittedAt: sub.submittedAt,
      reviewedAt: sub.reviewedAt,
      reviewedByAI: !!sub.aiVerdict && !sub.reviewedBy && sub.status !== 'pending',
      aiVerdict: sub.aiVerdict,
      aiScore: sub.aiScore,
      aiReasons: sub.aiReasons,
      aiModel: sub.aiModel,
      aiCheckedAt: sub.aiCheckedAt,
      hourlyRate: profile ? profile.hourlyRate : null,
      skills: profile ? profile.skills : [],
      files: files.map((f) => ({ id: f.id, kind: f.kind, mimeType: f.mimeType, sizeBytes: f.sizeBytes })),
    });
  }
  res.json({ submissions });
});

// GET /api/verification/admin/files/:fileId - ดูภาพเอกสาร (เฉพาะแอดมิน)
router.get('/admin/files/:fileId', requireAuth, requireRole('admin'), async (req, res) => {
  const file = await repo.getVerificationFile(req.params.fileId);
  if (!file) return res.status(404).json({ error: 'ไม่พบไฟล์เอกสารนี้' });

  // ป้องกัน path traversal: ใช้เฉพาะชื่อไฟล์ที่ระบบสร้างเองและตรวจว่าอยู่ในโฟลเดอร์ที่กำหนด
  const safeName = path.basename(file.fileName);
  const fullPath = path.join(db.UPLOAD_DIR, safeName);
  if (!fullPath.startsWith(db.UPLOAD_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'ไม่พบไฟล์เอกสารนี้' });
  }

  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
  fs.createReadStream(fullPath).pipe(res);
});

// PATCH /api/verification/admin/submissions/:id/approve
router.patch('/admin/submissions/:id/approve', requireAuth, requireRole('admin'), async (req, res) => {
  const sub = await repo.getSubmissionById(req.params.id);
  if (!sub) return res.status(404).json({ error: 'ไม่พบคำขอนี้' });
  if (sub.status !== 'pending') {
    return res.status(409).json({ error: 'คำขอนี้ได้รับการพิจารณาไปแล้ว' });
  }
  await repo.reviewSubmission(sub.id, { status: 'approved', reviewedBy: req.userId });
  await repo.updateCaregiverProfile(sub.userId, { verificationStatus: 'approved', verified: true });
  await repo.recalcRiskLevel(sub.userId);
  notify.verificationApproved(sub.userId);
  res.json({ ok: true, status: 'approved' });
});

// PATCH /api/verification/admin/submissions/:id/reject
router.patch('/admin/submissions/:id/reject', requireAuth, requireRole('admin'), async (req, res) => {
  const sub = await repo.getSubmissionById(req.params.id);
  if (!sub) return res.status(404).json({ error: 'ไม่พบคำขอนี้' });
  if (sub.status !== 'pending') {
    return res.status(409).json({ error: 'คำขอนี้ได้รับการพิจารณาไปแล้ว' });
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (reason.length < 3) {
    return res.status(400).json({ error: 'กรุณาระบุเหตุผลที่ปฏิเสธ เพื่อให้ผู้ดูแลแก้ไขและส่งใหม่ได้' });
  }
  await repo.reviewSubmission(sub.id, { status: 'rejected', rejectReason: reason, reviewedBy: req.userId });
  await repo.updateCaregiverProfile(sub.userId, { verificationStatus: 'rejected', verified: false });
  await repo.recalcRiskLevel(sub.userId);
  notify.verificationRejected(sub.userId, reason);
  res.json({ ok: true, status: 'rejected' });
});

// GET /api/verification/admin/ai-status - ดูว่า AI ตรวจสอบตั้งค่าไว้อย่างไร
router.get('/admin/ai-status', requireAuth, requireRole('admin'), (req, res) => {
  res.json({
    enabled: AI_CONFIG.enabled,
    visionAvailable: AI_CONFIG.hasVision,
    autoApprove: AI_CONFIG.autoApprove,
    autoReject: AI_CONFIG.autoReject,
    approveThreshold: AI_CONFIG.approveThreshold,
    rejectThreshold: AI_CONFIG.rejectThreshold,
    model: AI_CONFIG.hasVision ? AI_CONFIG.model : 'rules-only',
  });
});

module.exports = router;
