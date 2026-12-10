// เส้นทาง API ใบรับรอง/ใบประกอบวิชาชีพผู้ดูแลผู้สูงอายุ (Elderly Care License) — ไม่บังคับ
// ผู้ดูแลที่ไม่มีใบรับรองยังรับงานได้ปกติ ถ้ามีและผ่านการอนุมัติจะช่วยดันเลเวลและโชว์ badge พิเศษ

const path = require('path');
const fs = require('fs');
const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const ALLOWED_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return { error: 'รูปแบบไฟล์ไม่ถูกต้อง' };
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) return { error: 'รูปแบบไฟล์ไม่ถูกต้อง กรุณาอัปโหลดไฟล์ภาพใหม่' };
  const [, mimeType, b64] = match;
  const ext = ALLOWED_MIME[mimeType];
  if (!ext) return { error: 'รองรับเฉพาะไฟล์ภาพ JPG, PNG หรือ WebP เท่านั้น' };
  let buffer;
  try {
    buffer = Buffer.from(b64, 'base64');
  } catch {
    return { error: 'ไม่สามารถอ่านไฟล์ภาพได้' };
  }
  if (buffer.length === 0) return { error: 'ไฟล์ภาพว่างเปล่า' };
  if (buffer.length > MAX_FILE_BYTES) {
    return { error: `ไฟล์ภาพต้องมีขนาดไม่เกิน ${MAX_FILE_BYTES / 1024 / 1024} MB` };
  }
  return { buffer, mimeType, ext };
}

function serialize(sub) {
  if (!sub) return null;
  return {
    id: sub.id,
    licenseNumber: sub.licenseNumber,
    issuer: sub.issuer,
    issuedDate: sub.issuedDate,
    expiryDate: sub.expiryDate,
    status: sub.status,
    rejectReason: sub.rejectReason,
    hasFile: !!sub.fileName,
    submittedAt: sub.submittedAt,
    reviewedAt: sub.reviewedAt,
  };
}

// GET /api/license/mine - สถานะใบรับรองล่าสุดของฉัน (ผู้ดูแล)
router.get('/mine', requireAuth, requireRole('caregiver'), async (req, res) => {
  const sub = await repo.getLatestLicenseSubmissionByUser(req.userId);
  res.json({ submission: serialize(sub) });
});

// POST /api/license/submit - ส่ง/ส่งใหม่ใบรับรองผู้ดูแลผู้สูงอายุ (ไม่บังคับ)
router.post('/submit', requireAuth, requireRole('caregiver'), async (req, res) => {
  const { licenseNumber, issuer, issuedDate, expiryDate, fileImage } = req.body || {};

  const number = typeof licenseNumber === 'string' ? licenseNumber.trim() : '';
  if (number.length < 3) {
    return res.status(400).json({ error: 'กรุณากรอกเลขที่ใบรับรองให้ถูกต้อง' });
  }

  const latest = await repo.getLatestLicenseSubmissionByUser(req.userId);
  if (latest && latest.status === 'pending') {
    return res.status(409).json({ error: 'คุณมีคำขอที่รอตรวจสอบอยู่แล้ว กรุณารอผลก่อนส่งใหม่' });
  }
  if (latest && latest.status === 'approved') {
    return res.status(409).json({ error: 'ใบรับรองของคุณผ่านการอนุมัติแล้ว' });
  }

  let fileFields = { fileName: null, mimeType: null, sizeBytes: null };
  if (fileImage) {
    const decoded = decodeDataUrl(fileImage);
    if (decoded.error) return res.status(400).json({ error: `ไฟล์ใบรับรอง: ${decoded.error}` });
    const fileId = db.nextId('license_file');
    const fileName = `${fileId}.${decoded.ext}`;
    fs.writeFileSync(path.join(db.UPLOAD_DIR, fileName), decoded.buffer, { mode: 0o600 });
    fileFields = { fileName, mimeType: decoded.mimeType, sizeBytes: decoded.buffer.length };
  }

  const sub = await repo.insertLicenseSubmission({
    id: db.nextId('license'),
    userId: req.userId,
    licenseNumber: number,
    issuer: typeof issuer === 'string' ? issuer.trim().slice(0, 200) : '',
    issuedDate: issuedDate || null,
    expiryDate: expiryDate || null,
    ...fileFields,
  });

  res.status(201).json({ submission: serialize(sub) });
});

// ---------- ฝั่งแอดมิน ----------

// GET /api/license/admin/submissions?status=pending
router.get('/admin/submissions', requireAuth, requireRole('admin'), async (req, res) => {
  const { status } = req.query;
  const list = status ? await repo.listLicenseSubmissionsByStatus(status) : await repo.listAllLicenseSubmissions();
  const submissions = [];
  for (const s of list) {
    const user = await repo.getUserById(s.userId);
    submissions.push({
      ...serialize(s),
      userId: s.userId,
      userName: user ? user.name : 'ไม่ทราบชื่อ',
      userPhone: user ? user.phone : '',
      fileId: s.fileName ? s.id : null,
    });
  }
  res.json({ submissions });
});

// GET /api/license/admin/files/:id - ดูไฟล์ใบรับรอง (เฉพาะแอดมิน)
router.get('/admin/files/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const sub = await repo.getLicenseSubmissionById(req.params.id);
  if (!sub || !sub.fileName) return res.status(404).json({ error: 'ไม่พบไฟล์นี้' });

  const safeName = path.basename(sub.fileName);
  const fullPath = path.join(db.UPLOAD_DIR, safeName);
  if (!fullPath.startsWith(db.UPLOAD_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'ไม่พบไฟล์นี้' });
  }

  res.setHeader('Content-Type', sub.mimeType || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
  fs.createReadStream(fullPath).pipe(res);
});

// PATCH /api/license/admin/:id/approve
router.patch('/admin/:id/approve', requireAuth, requireRole('admin'), async (req, res) => {
  const sub = await repo.getLicenseSubmissionById(req.params.id);
  if (!sub) return res.status(404).json({ error: 'ไม่พบคำขอนี้' });
  const updated = await repo.reviewLicenseSubmission(req.params.id, { status: 'approved', reviewedBy: req.userId });
  await repo.recalcLevel(sub.userId);
  res.json({ submission: serialize(updated) });
});

// PATCH /api/license/admin/:id/reject
router.patch('/admin/:id/reject', requireAuth, requireRole('admin'), async (req, res) => {
  const sub = await repo.getLicenseSubmissionById(req.params.id);
  if (!sub) return res.status(404).json({ error: 'ไม่พบคำขอนี้' });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  const updated = await repo.reviewLicenseSubmission(req.params.id, {
    status: 'rejected',
    rejectReason: reason || 'เอกสารไม่ผ่านการตรวจสอบ',
    reviewedBy: req.userId,
  });
  await repo.recalcLevel(sub.userId);
  res.json({ submission: serialize(updated) });
});

module.exports = router;
