// เส้นทาง API สำหรับสมัคร/ยกเลิก Web Push notification
const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth } = require('../middleware/auth');
const { configured } = require('../notifications/push');

const router = express.Router();

// GET /api/push/vapid-public-key - คีย์สาธารณะให้ฝั่งเบราว์เซอร์ใช้สมัครรับ push (ไม่ต้องล็อกอิน)
router.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || null, enabled: configured() });
});

// POST /api/push/subscribe - บันทึกการสมัครรับ push ของอุปกรณ์นี้ (รับ object ที่ได้จาก PushSubscription.toJSON())
router.post('/subscribe', requireAuth, async (req, res) => {
  const sub = req.body?.subscription || req.body || {};
  const endpoint = sub.endpoint;
  const p256dh = sub.keys?.p256dh;
  const auth = sub.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    return res.status(400).json({ error: 'ข้อมูล subscription ไม่ถูกต้อง' });
  }
  await repo.upsertPushSubscription({ id: db.nextId('push'), userId: req.userId, endpoint, p256dh, auth });
  res.status(201).json({ ok: true });
});

// POST /api/push/unsubscribe - ยกเลิกรับ push ของอุปกรณ์นี้
router.post('/unsubscribe', requireAuth, async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (endpoint) await repo.deletePushSubscriptionByEndpoint(endpoint);
  res.json({ ok: true });
});

module.exports = router;
