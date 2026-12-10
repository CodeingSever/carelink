const express = require('express');
const db = require('../db');
const repo = require('../repo');
// สำรองฐานข้อมูล: เลือก backend ตาม DB_DRIVER (SQLite = สำเนาไฟล์, PostgreSQL = pg_dump)
const dbBackup = process.env.DB_DRIVER === 'postgres' ? require('../db.postgres').backup : db.backup;
const { requireAuth, requireRole } = require('../middleware/auth');
const { publicUser } = require('../utils/serialize');
const notify = require('../notifications/notify');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

router.get('/overview', async (req, res) => {
  const stats = await repo.bookingStats();
  const statusCounts = await repo.caregiverStatusCounts();

  res.json({
    totalBookings: stats.totalBookings,
    verifiedCaregivers: statusCounts.approved,
    pendingCaregivers: statusCounts.pending,
    totalHours: stats.totalHours,
    totalCommission: stats.totalCommission,
    totalFamilies: await repo.countFamilies(),
    pendingVerificationDocs: await repo.countPendingSubmissions(),
  });
});

// GET /api/admin/analytics - ข้อมูลสำหรับกราฟในแดชบอร์ดแอดมิน
router.get('/analytics', async (req, res) => {
  const bookings = await repo.listAllBookings();

  // 1) จำนวนการจองแยกตามสถานะ (สำหรับกราฟวงกลม/แท่ง)
  const byStatus = {};
  for (const b of bookings) {
    byStatus[b.status] = (byStatus[b.status] || 0) + 1;
  }

  // 2) รายได้ค่าคอมมิชชั่นและจำนวนการจองรายวัน 14 วันล่าสุด (สำหรับกราฟเส้น)
  const days = 14;
  const today = new Date();
  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const dayBookings = bookings.filter((b) => b.createdAt.slice(0, 10) === key);
    daily.push({
      date: key,
      bookings: dayBookings.length,
      commission: dayBookings.filter((b) => b.status === 'paid').reduce((s, b) => s + b.commission, 0),
    });
  }

  // 3) ผู้ดูแล 5 อันดับแรกตามรายได้ที่ทำให้แพลตฟอร์ม (สำหรับกราฟแท่งแนวนอน)
  const byCaregiver = {};
  for (const b of bookings.filter((b) => b.status === 'paid')) {
    if (!byCaregiver[b.caregiverId]) {
      byCaregiver[b.caregiverId] = { caregiverId: b.caregiverId, bookings: 0, revenue: 0, hours: 0 };
    }
    byCaregiver[b.caregiverId].bookings += 1;
    byCaregiver[b.caregiverId].revenue += b.amount;
    byCaregiver[b.caregiverId].hours += b.hours;
  }
  const topCaregiversRaw = Object.values(byCaregiver)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);
  const topCaregivers = [];
  for (const c of topCaregiversRaw) {
    const user = await repo.getUserById(c.caregiverId);
    topCaregivers.push({ ...c, name: user ? user.name : 'ไม่ทราบชื่อ' });
  }

  // 4) การกระจายค่าบริการต่อชั่วโมงของผู้ดูแลที่อนุมัติแล้ว
  const approved = await repo.listCaregiverProfiles({ approvedOnly: true });
  const rateBuckets = [
    { label: 'ต่ำกว่า ฿150', min: 0, max: 149 },
    { label: '฿150–199', min: 150, max: 199 },
    { label: '฿200–249', min: 200, max: 249 },
    { label: '฿250 ขึ้นไป', min: 250, max: Infinity },
  ].map((b) => ({
    label: b.label,
    count: approved.filter((p) => p.hourlyRate >= b.min && p.hourlyRate <= b.max).length,
  }));

  res.json({ byStatus, daily, topCaregivers, rateBuckets });
});

router.get('/caregivers', async (req, res) => {
  const profiles = await repo.listCaregiverProfiles();
  const list = [];
  for (const profile of profiles) {
    const user = await repo.getUserById(profile.userId);
    list.push({
      userId: profile.userId,
      name: user ? user.name : 'ไม่ทราบชื่อ',
      phone: user ? user.phone : '',
      skills: profile.skills,
      hourlyRate: profile.hourlyRate,
      yearsExperience: profile.yearsExperience,
      verificationStatus: profile.verificationStatus,
      verified: profile.verified,
      ratingAvg: profile.ratingAvg,
      ratingCount: profile.ratingCount,
      riskLevel: profile.riskLevel,
      level: profile.level,
      levelScore: profile.levelScore,
      banned: user ? repo.isBanActive(user) : false,
      createdAt: profile.createdAt,
    });
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ caregivers: list });
});

async function setVerification(req, res, status) {
  const profile = await repo.getCaregiverProfile(req.params.userId);
  if (!profile) {
    return res.status(404).json({ error: 'ไม่พบผู้ดูแลรายนี้' });
  }
  const updated = await repo.updateCaregiverProfile(req.params.userId, {
    verificationStatus: status,
    verified: status === 'approved',
  });
  res.json({ ok: true, verificationStatus: updated.verificationStatus });
}

router.patch('/caregivers/:userId/approve', (req, res) => setVerification(req, res, 'approved'));
router.patch('/caregivers/:userId/reject', (req, res) => setVerification(req, res, 'rejected'));

router.get('/bookings', async (req, res) => {
  const all = await repo.listAllBookings();
  const list = [];
  for (const b of all) {
    const family = await repo.getUserById(b.familyId);
    const caregiver = await repo.getUserById(b.caregiverId);
    list.push({
      ...b,
      familyName: family ? family.name : 'ไม่ทราบชื่อ',
      caregiverName: caregiver ? caregiver.name : 'ไม่ทราบชื่อ',
    });
  }
  res.json({ bookings: list });
});

router.get('/families', async (req, res) => {
  res.json({ families: (await repo.listFamilies()).map(publicUser) });
});

// ---------- Export / Backup ----------

function toCsv(rows, columns) {
  const escape = (val) => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.label)).join(',');
  const body = rows.map((row) => columns.map((c) => escape(c.get(row))).join(',')).join('\n');
  // นำหน้าด้วย BOM เพื่อให้ Excel เปิดไฟล์ภาษาไทยได้ถูกต้อง
  return `﻿${header}\n${body}`;
}

function sendCsv(res, filename, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}

// GET /api/admin/export/bookings.csv
router.get('/export/bookings.csv', async (req, res) => {
  const all = await repo.listAllBookings();
  const rows = [];
  for (const b of all) {
    const family = await repo.getUserById(b.familyId);
    const caregiver = await repo.getUserById(b.caregiverId);
    rows.push({ ...b, familyName: family?.name || '', caregiverName: caregiver?.name || '' });
  }
  const csv = toCsv(rows, [
    { label: 'รหัสการจอง', get: (r) => r.id },
    { label: 'ครอบครัว', get: (r) => r.familyName },
    { label: 'ผู้ดูแล', get: (r) => r.caregiverName },
    { label: 'วันที่', get: (r) => r.date },
    { label: 'เวลาเริ่ม', get: (r) => r.startTime },
    { label: 'จำนวนชั่วโมง', get: (r) => r.hours },
    { label: 'ยอดรวม', get: (r) => r.amount },
    { label: 'ค่าคอมมิชชั่น', get: (r) => r.commission },
    { label: 'ยอดผู้ดูแลได้รับ', get: (r) => r.caregiverPayout },
    { label: 'สถานะ', get: (r) => r.status },
    { label: 'หมายเหตุ', get: (r) => r.notes },
    { label: 'วันที่สร้าง', get: (r) => r.createdAt },
  ]);
  sendCsv(res, 'carelink-bookings.csv', csv);
});

// GET /api/admin/export/caregivers.csv
router.get('/export/caregivers.csv', async (req, res) => {
  const profiles = await repo.listCaregiverProfiles();
  const rows = [];
  for (const p of profiles) {
    const user = await repo.getUserById(p.userId);
    rows.push({ ...p, name: user?.name || '', phone: user?.phone || '' });
  }
  const csv = toCsv(rows, [
    { label: 'รหัสผู้ใช้', get: (r) => r.userId },
    { label: 'ชื่อ', get: (r) => r.name },
    { label: 'เบอร์โทร', get: (r) => r.phone },
    { label: 'ทักษะ', get: (r) => r.skills.join(' / ') },
    { label: 'ค่าบริการต่อชั่วโมง', get: (r) => r.hourlyRate },
    { label: 'ประสบการณ์ (ปี)', get: (r) => r.yearsExperience },
    { label: 'สถานะตรวจสอบ', get: (r) => r.verificationStatus },
    { label: 'คะแนนเฉลี่ย', get: (r) => r.ratingAvg },
    { label: 'จำนวนรีวิว', get: (r) => r.ratingCount },
    { label: 'วันที่สมัคร', get: (r) => r.createdAt },
  ]);
  sendCsv(res, 'carelink-caregivers.csv', csv);
});

// ---------- แบนบัญชี / ธง (moderation) ----------

// POST /api/admin/users/:id/ban - ระงับบัญชี ใส่ days เพื่อแบนชั่วคราว ไม่ใส่ = แบนถาวร
router.post('/users/:id/ban', async (req, res) => {
  const { id } = req.params;
  const target = await repo.getUserById(id);
  if (!target) return res.status(404).json({ error: 'ไม่พบผู้ใช้รายนี้' });
  if (id === req.userId) return res.status(400).json({ error: 'ไม่สามารถแบนบัญชีของตัวเองได้' });
  if (target.role === 'admin') return res.status(400).json({ error: 'ไม่สามารถแบนบัญชีแอดมินได้' });

  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (!reason) return res.status(400).json({ error: 'กรุณาระบุเหตุผลในการแบน' });

  const days = Number(req.body?.days);
  const until = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;

  const updated = await repo.banUser(id, { reason, until, bannedBy: req.userId });
  notify.accountBanned(id, { reason, until }); // fire-and-forget — ไม่รอผลอีเมล ไม่ทำให้ request หลักช้า/ล้มเหลว
  res.json({ ok: true, user: publicUser(updated) });
});

// POST /api/admin/users/:id/unban - ปลดแบน
router.post('/users/:id/unban', async (req, res) => {
  const target = await repo.getUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'ไม่พบผู้ใช้รายนี้' });
  const updated = await repo.unbanUser(req.params.id);
  notify.accountUnbanned(req.params.id);
  res.json({ ok: true, user: publicUser(updated) });
});

// GET /api/admin/flags?status=open - รายการธงที่เปิดอยู่ทั้งระบบ (ค่าเริ่มต้น) ใช้จับตาความเสี่ยง
router.get('/flags', async (req, res) => {
  const openFlags = await repo.listOpenFlags();
  const flags = [];
  for (const f of openFlags) {
    const user = await repo.getUserById(f.userId);
    flags.push({ ...f, userName: user ? user.name : 'ไม่ทราบชื่อ', userRole: user ? user.role : null });
  }
  res.json({ flags });
});

// GET /api/admin/users/:id/flags - ประวัติธงทั้งหมดของผู้ใช้คนนี้ (ทุกสถานะ)
router.get('/users/:id/flags', async (req, res) => {
  res.json({ flags: await repo.listFlagsByUser(req.params.id) });
});

// POST /api/admin/users/:id/flags - แอดมินปักธงเอง (ไม่แบนอัตโนมัติ แค่ดันระดับความเสี่ยงขึ้น)
router.post('/users/:id/flags', async (req, res) => {
  const target = await repo.getUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'ไม่พบผู้ใช้รายนี้' });
  const { type, severity, detail } = req.body || {};
  if (!['low', 'medium', 'high'].includes(severity)) {
    return res.status(400).json({ error: 'severity ต้องเป็น low, medium หรือ high' });
  }
  if (typeof detail !== 'string' || !detail.trim()) {
    return res.status(400).json({ error: 'กรุณาระบุรายละเอียดของธง' });
  }
  const flag = await repo.insertFlag({
    userId: req.params.id,
    type: typeof type === 'string' && type.trim() ? type.trim() : 'admin_flag',
    severity,
    detail: detail.trim().slice(0, 300),
    source: 'admin',
  });
  await repo.recalcRiskLevel(req.params.id);
  res.status(201).json({ flag });
});

// PATCH /api/admin/flags/:id/resolve - ปิดธง (resolved = แก้ไขแล้ว, dismissed = ไม่ถือเป็นปัญหา)
router.patch('/flags/:id/resolve', async (req, res) => {
  const status = req.body?.status === 'dismissed' ? 'dismissed' : 'resolved';
  const flag = await repo.resolveFlag(req.params.id, { status, resolvedBy: req.userId });
  if (flag?.userId) await repo.recalcRiskLevel(flag.userId);
  res.json({ flag });
});

// POST /api/admin/backup - สำรองฐานข้อมูลทั้งหมด (SQLite = ไฟล์ .sqlite, PostgreSQL = ไฟล์ .sql จาก pg_dump)
router.post('/backup', async (req, res) => {
  try {
    const target = await dbBackup();
    res.json({ ok: true, file: target.split('/').pop(), path: target });
  } catch (err) {
    res.status(500).json({ error: `สำรองข้อมูลไม่สำเร็จ: ${err.message}` });
  }
});

module.exports = router;
