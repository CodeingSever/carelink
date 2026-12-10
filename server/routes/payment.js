// เส้นทางสาธารณะ (ไม่ต้องล็อกอิน) — บอกฝั่งไคลเอนต์ว่าตอนนี้ payment gateway อยู่โหมดจริงหรือจำลอง
// เพื่อให้หน้าเว็บสลับไปใช้ Omise.js tokenize บัตรจริงได้เองอัตโนมัติทันทีที่แอดมินตั้งค่า PAYMENT_PROVIDER=omise
// โดยไม่ต้องแก้โค้ดฝั่งไคลเอนต์เพิ่มเติม — ค่าเริ่มต้น (ยังไม่ตั้งค่า) จะได้ mode: 'mock' เหมือนเดิมทุกประการ
const express = require('express');
const paymentProvider = require('../providers/paymentProvider');

const router = express.Router();

router.get('/config', (req, res) => {
  res.json(paymentProvider.getPublicConfig());
});

module.exports = router;
