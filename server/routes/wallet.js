// เส้นทาง API กระเป๋าเงิน CareLink (จำลอง) — ใช้ได้ทั้งครอบครัว (เติมเงิน/จ่ายค่าบริการ)
// และผู้ดูแล (รับรายได้อัตโนมัติ/ถอนเงิน) ดูตรรกะการเคลื่อนไหวยอดเงินที่ server/repo.js

const express = require('express');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');
const { validateCardPayment } = require('../utils/cardValidate');
const paymentProvider = require('../providers/paymentProvider');

const router = express.Router();

const MIN_TOPUP = 20;
const MAX_TOPUP = 50000;
const MIN_WITHDRAW = 100;

// GET /api/wallet - ยอดคงเหลือ + ประวัติธุรกรรมล่าสุด (ใช้ได้ทั้งครอบครัวและผู้ดูแล)
router.get('/', requireAuth, async (req, res) => {
  res.json(await repo.getWalletSummary(req.userId, 100));
});

// POST /api/wallet/topup/promptpay-intent - สร้างรหัสอ้างอิง QR พร้อมเพย์สำหรับเติมเงิน (จำลอง)
router.post('/topup/promptpay-intent', requireAuth, requireRole('family'), (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < MIN_TOPUP || amount > MAX_TOPUP) {
    return res.status(400).json({ error: `กรุณาระบุจำนวนเงินระหว่าง ฿${MIN_TOPUP}-฿${MAX_TOPUP.toLocaleString()}` });
  }
  const ref = `WTP-${req.userId.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
  res.json({ ref, amount, expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString() });
});

// POST /api/wallet/topup - เติมเงินเข้ากระเป๋า (บัตรเครดิต/เดบิต หรือ พร้อมเพย์)
// ถ้าตั้งค่า payment gateway จริงไว้ (PAYMENT_PROVIDER=omise) และไคลเอนต์ส่ง card token มาด้วย
// (tokenize บัตรด้วย Omise.js ฝั่งเบราว์เซอร์ก่อนเสมอ — เซิร์ฟเวอร์ไม่รับเลขบัตรดิบ) จะตัดเงินจริงผ่าน gateway
// ถ้าไม่มี token (ค่าเริ่มต้น/โหมดจำลอง) จะใช้การตรวจสอบรูปแบบบัตรแบบจำลองเหมือนเดิมทุกประการ
router.post('/topup', requireAuth, requireRole('family'), async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < MIN_TOPUP || amount > MAX_TOPUP) {
    return res.status(400).json({ error: `กรุณาระบุจำนวนเงินระหว่าง ฿${MIN_TOPUP}-฿${MAX_TOPUP.toLocaleString()}` });
  }

  const { method } = req.body || {};
  let reference = null;
  if (method === 'card') {
    if (paymentProvider.mode !== 'mock' && req.body?.card?.token) {
      const charge = await paymentProvider.charge({
        amount,
        description: `CareLink wallet topup — ${req.userId}`,
        cardToken: req.body.card.token,
        metadata: { userId: req.userId },
      });
      if (!charge.success) return res.status(400).json({ error: charge.error || 'เติมเงินไม่สำเร็จ' });
      reference = `${charge.cardBrand || 'บัตร'} •••• ${charge.cardLast4 || ''}`;
    } else {
      const result = validateCardPayment(req.body?.card);
      if (result.error) return res.status(400).json({ error: result.error });
      reference = `${result.brand} •••• ${result.last4}`;
    }
  } else if (method === 'promptpay') {
    const ref = typeof req.body?.promptpayRef === 'string' ? req.body.promptpayRef.trim() : '';
    if (!ref.startsWith('WTP-')) {
      return res.status(400).json({ error: 'กรุณาสร้าง QR พร้อมเพย์ก่อนยืนยันการเติมเงิน' });
    }
    reference = ref;
  } else {
    return res.status(400).json({ error: 'กรุณาเลือกวิธีเติมเงิน (บัตรเครดิต/เดบิต หรือ พร้อมเพย์)' });
  }

  try {
    const result = await repo.walletTopup(req.userId, amount, { method, reference });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/wallet/withdraw - ถอนเงินออกจากกระเป๋าไปยังบัญชีธนาคาร (ผู้ดูแลเท่านั้น)
// ถ้าตั้งค่า payment gateway จริงไว้ (PAYMENT_PROVIDER=omise) จะโอนเงินจริงผ่าน Omise Transfer API ก่อน
// แล้วค่อยหักยอดในกระเป๋า — ถ้าโอนไม่สำเร็จจะไม่หักเงินเลย (ดู server/providers/paymentProvider.js
// สำหรับข้อควรรู้เรื่องฟีเจอร์ Transfer ของ Omise ที่ต้องขอเปิดใช้แยกต่างหาก ไม่ใช่แค่ KYC ปกติ)
router.post('/withdraw', requireAuth, requireRole('caregiver'), async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < MIN_WITHDRAW) {
    return res.status(400).json({ error: `ยอดถอนขั้นต่ำ ฿${MIN_WITHDRAW.toLocaleString()}` });
  }

  const bank = req.body?.bankAccount || {};
  const bankName = typeof bank.bankName === 'string' ? bank.bankName.trim() : '';
  const accountName = typeof bank.accountName === 'string' ? bank.accountName.trim() : '';
  const accountNumber = typeof bank.accountNumber === 'string' ? bank.accountNumber.replace(/\D/g, '') : '';
  if (!bankName) return res.status(400).json({ error: 'กรุณาเลือกธนาคาร' });
  if (accountName.length < 2) return res.status(400).json({ error: 'กรุณากรอกชื่อบัญชีให้ถูกต้อง' });
  if (!/^\d{9,15}$/.test(accountNumber)) {
    return res.status(400).json({ error: 'เลขบัญชีต้องเป็นตัวเลข 9-15 หลัก' });
  }

  const currentBalance = await repo.getWalletBalance(req.userId);
  if (amount > currentBalance) {
    return res.status(400).json({ error: `ยอดเงินในกระเป๋าไม่พอ (คงเหลือ ฿${currentBalance.toLocaleString()})` });
  }

  const reference = `${bankName} •••• ${accountNumber.slice(-4)}`;

  // โหมดจริง: โอนเงินออกจริงก่อนเสมอ — ถ้าโอนไม่สำเร็จจะ return error ทันที ไม่มีการหักยอดในกระเป๋าเลย
  if (paymentProvider.mode !== 'mock') {
    const transfer = await paymentProvider.payout({
      amount,
      bankName,
      accountName,
      accountNumber,
      description: `CareLink withdrawal — ${req.userId}`,
    });
    if (!transfer.success) return res.status(400).json({ error: transfer.error || 'โอนเงินไม่สำเร็จ' });
    // ⚠️ ถ้าโอนสำเร็จแต่ repo.walletWithdraw ด้านล่างล้มเหลว (เช่น ยอดเปลี่ยนจากคำขอถอนพร้อมกัน)
    // เงินจะออกจากบัญชี Omise ของแพลตฟอร์มไปแล้วจริง แต่ยอดในกระเป๋าแอปไม่ถูกหัก — ต้องกระทบยอดด้วยมือ
    // (transfer.transferId ใช้ตรวจสอบย้อนหลังกับ Omise dashboard ได้) — สำหรับใช้งานจริงจำนวนมาก
    // ควรทำ idempotency key + คิวประมวลผลแยก ไม่ใช่ผูกกับ HTTP request เดียวแบบนี้
  }

  try {
    const result = await repo.walletWithdraw(req.userId, amount, {
      reference,
      note: `ถอนเงินไปบัญชี ${accountName} (${reference})`,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
