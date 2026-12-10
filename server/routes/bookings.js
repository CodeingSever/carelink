const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getCommissionRate } = require('../seed');
const notify = require('../notifications/notify');
const { validateCardPayment } = require('../utils/cardValidate');
const autoAccept = require('../ai/autoAccept');
const paymentProvider = require('../providers/paymentProvider');

const router = express.Router();

const MIN_HOURS = 2;
const MAX_HOURS = 4;

async function serializeBooking(b) {
  const family = await repo.getUserById(b.familyId);
  const caregiver = await repo.getUserById(b.caregiverId);
  const profile = await repo.getCaregiverProfile(b.caregiverId);
  const alreadyReviewed = await repo.reviewExistsForBooking(b.id);
  // แนบใบเสร็จ (ถ้าชำระเงินแล้ว) ไปกับข้อมูลการจองเลย หน้าเว็บจะได้ไม่ต้องยิง endpoint แยก
  const payment = b.status === 'paid' ? await repo.getPaymentByBooking(b.id) : null;
  return {
    ...b,
    familyName: family ? family.name : 'ไม่ทราบชื่อ',
    caregiverName: caregiver ? caregiver.name : 'ไม่ทราบชื่อ',
    caregiverHourlyRate: profile ? profile.hourlyRate : null,
    alreadyReviewed,
    payment,
  };
}

// POST /api/bookings - ครอบครัวสร้างการจองใหม่
router.post('/', requireAuth, requireRole('family'), async (req, res) => {
  const { caregiverId, date, startTime, hours, notes } = req.body || {};

  const caregiverUser = await repo.getUserById(caregiverId);
  const profile = await repo.getCaregiverProfile(caregiverId);
  if (!caregiverUser || caregiverUser.role !== 'caregiver' || !profile) {
    return res.status(404).json({ error: 'ไม่พบผู้ดูแลรายนี้' });
  }
  if (profile.verificationStatus !== 'approved') {
    return res.status(400).json({ error: 'ผู้ดูแลรายนี้ยังไม่ผ่านการตรวจสอบประวัติ ไม่สามารถจองได้' });
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'กรุณาเลือกวันที่ให้ถูกต้อง' });
  }
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) {
    return res.status(400).json({ error: 'กรุณาเลือกเวลาเริ่มให้ถูกต้อง' });
  }
  const hoursNum = Number(hours);
  if (!Number.isFinite(hoursNum) || hoursNum < MIN_HOURS || hoursNum > MAX_HOURS) {
    return res.status(400).json({ error: `จำนวนชั่วโมงต้องอยู่ระหว่าง ${MIN_HOURS}-${MAX_HOURS} ชั่วโมงต่อการจอง (ไมโครชิฟต์)` });
  }

  const amount = Math.round(hoursNum * profile.hourlyRate);
  const commissionRate = getCommissionRate();
  const commission = Math.round(amount * commissionRate);
  const caregiverPayout = amount - commission;

  const booking = await repo.insertBooking({
    id: db.nextId('booking'),
    familyId: req.userId,
    caregiverId,
    date,
    startTime,
    hours: hoursNum,
    notes: (notes || '').trim(),
    amount,
    commission,
    caregiverPayout,
    status: 'pending',
  });

  // AI ตอบรับงานอัตโนมัติ: เปิดให้ผู้ดูแลทุกคนที่ผ่านการยืนยันตัวตนแล้ว (บังคับอยู่แล้วก่อนหน้านี้)
  // โดยตัดสินจากตารางเวลาว่าชนกับงานที่รับไว้แล้วหรือไม่ (ดู server/ai/autoAccept.js)
  const { autoAccept: shouldAutoAccept } = await autoAccept.decide({
    caregiverId, date, startTime, hours: hoursNum,
  });

  let finalBooking = booking;
  if (shouldAutoAccept) {
    finalBooking = await repo.updateBooking(booking.id, { status: 'accepted', autoAccepted: true });
    notify.bookingAutoAccepted(finalBooking); // แจ้งผู้ดูแลว่า AI ตอบรับให้แล้ว
    notify.bookingAccepted(finalBooking); // แจ้งครอบครัวว่าได้รับการตอบรับแล้ว
  } else {
    notify.bookingCreated(booking); // แจ้งผู้ดูแลว่ามีคำขอใหม่ ต้องตอบรับเอง (ตารางเวลาชนกัน)
  }

  res.status(201).json({ booking: await serializeBooking(finalBooking) });
});

// GET /api/bookings/mine - รายการจองของผู้ใช้ปัจจุบัน (ตามบทบาท)
router.get('/mine', requireAuth, async (req, res) => {
  let list;
  if (req.userRole === 'family') {
    list = await repo.listBookingsByFamily(req.userId);
  } else if (req.userRole === 'caregiver') {
    list = await repo.listBookingsByCaregiver(req.userId);
  } else {
    return res.status(403).json({ error: 'บทบาทนี้ไม่มีรายการจองส่วนตัว' });
  }
  res.json({ bookings: await Promise.all(list.map(serializeBooking)) });
});

async function findOwnedBooking(id, req, allowedRoleField) {
  const booking = await repo.getBookingById(id);
  if (!booking) return { error: 404, message: 'ไม่พบรายการจองนี้' };
  const ownerField = allowedRoleField === 'family' ? 'familyId' : 'caregiverId';
  if (booking[ownerField] !== req.userId) {
    return { error: 403, message: 'คุณไม่มีสิทธิ์ดำเนินการกับการจองนี้' };
  }
  return { booking };
}

async function applyTransition(res, booking, fromStatuses, toStatus, extra = {}, notifyFn = null) {
  if (!fromStatuses.includes(booking.status)) {
    return res.status(409).json({
      error: `ไม่สามารถเปลี่ยนสถานะได้ เนื่องจากสถานะปัจจุบันคือ "${statusLabel(booking.status)}"`,
    });
  }
  const updated = await repo.updateBooking(booking.id, { ...extra, status: toStatus });
  if (notifyFn) notifyFn(updated); // แจ้งเตือนทางอีเมลหลังเปลี่ยนสถานะสำเร็จ (ไม่รอผล)
  return res.json({ booking: await serializeBooking(updated) });
}

function statusLabel(status) {
  const labels = {
    pending: 'รอผู้ดูแลตอบรับ',
    accepted: 'ยืนยันแล้ว',
    completed: 'ให้บริการเสร็จสิ้น',
    paid: 'ชำระเงินแล้ว',
    declined: 'ผู้ดูแลปฏิเสธ',
    cancelled: 'ยกเลิกแล้ว',
  };
  return labels[status] || status;
}

// PATCH /api/bookings/:id/accept - ผู้ดูแลรับงาน
router.patch('/:id/accept', requireAuth, requireRole('caregiver'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'caregiver');
  if (error) return res.status(error).json({ error: message });
  return applyTransition(res, booking, ['pending'], 'accepted', {}, notify.bookingAccepted);
});

// PATCH /api/bookings/:id/decline - ผู้ดูแลปฏิเสธงาน
router.patch('/:id/decline', requireAuth, requireRole('caregiver'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'caregiver');
  if (error) return res.status(error).json({ error: message });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : null;
  return applyTransition(res, booking, ['pending'], 'declined', { declineReason: reason || null }, notify.bookingDeclined);
});

// PATCH /api/bookings/:id/complete - ผู้ดูแลทำเครื่องหมายว่าให้บริการเสร็จแล้ว
router.patch('/:id/complete', requireAuth, requireRole('caregiver'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'caregiver');
  if (error) return res.status(error).json({ error: message });
  return applyTransition(res, booking, ['accepted'], 'completed', {}, notify.bookingCompleted);
});

// PATCH /api/bookings/:id/cancel - ครอบครัวยกเลิกการจอง (ได้เฉพาะก่อน completed)
router.patch('/:id/cancel', requireAuth, requireRole('family'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'family');
  if (error) return res.status(error).json({ error: message });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : null;
  return applyTransition(res, booking, ['pending', 'accepted'], 'cancelled', { cancelReason: reason || null }, notify.bookingCancelled);
});

// POST /api/bookings/:id/pay/promptpay-intent - สร้างรหัสอ้างอิง QR พร้อมเพย์ (จำลอง)
// แยกเป็น endpoint ต่างหากเพื่อจำลองขั้นตอนจริง: "สร้าง QR ก่อน -> ผู้ใช้สแกน/ชำระ -> ยืนยันภายหลัง"
// ไม่มีการเชื่อมต่อธนาคารจริง จึงไม่บันทึกอะไรลงฐานข้อมูลในขั้นตอนนี้ (แค่ยืนยันว่าจองนี้พร้อมจ่าย)
router.post('/:id/pay/promptpay-intent', requireAuth, requireRole('family'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'family');
  if (error) return res.status(error).json({ error: message });
  if (booking.status !== 'completed') {
    return res.status(409).json({ error: 'การจองนี้ยังไม่พร้อมชำระเงิน' });
  }
  const ref = `PP-${booking.id.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
  res.json({
    ref,
    amount: booking.amount,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  });
});

// POST /api/bookings/:id/pay - ครอบครัวชำระเงิน (จำลอง — บัตรเครดิต/เดบิต, พร้อมเพย์ หรือกระเป๋าเงิน CareLink)
// ออกแบบแยก endpoint นี้ไว้เพื่อให้เชื่อมต่อ payment gateway จริง (Omise/2C2P/Stripe) ได้ในอนาคต
// โดยไม่กระทบ endpoint อื่น ๆ ของระบบการจอง
//
// สำคัญ: หมายเลขบัตรเต็ม/CVV จะไม่ถูกบันทึกลงฐานข้อมูลหรือ log เด็ดขาด
// เก็บแค่ยี่ห้อบัตร + เลข 4 หลักท้ายเพื่อออกใบเสร็จเท่านั้น (ดู server/utils/cardValidate.js)
router.post('/:id/pay', requireAuth, requireRole('family'), async (req, res) => {
  const { booking, error, message } = await findOwnedBooking(req.params.id, req, 'family');
  if (error) return res.status(error).json({ error: message });
  if (booking.status !== 'completed') {
    return res.status(409).json({
      error: `ไม่สามารถชำระเงินได้ เนื่องจากสถานะปัจจุบันคือ "${statusLabel(booking.status)}"`,
    });
  }

  const { method } = req.body || {};
  let paymentFields;
  if (method === 'card') {
    // ถ้าตั้งค่า payment gateway จริงไว้ (PAYMENT_PROVIDER=omise) และไคลเอนต์ส่ง card token มาด้วย
    // (ต้อง tokenize บัตรด้วย Omise.js ฝั่งเบราว์เซอร์ก่อน) จะเรียกเก็บเงินจริงผ่าน gateway
    // ถ้าไม่มี token (ค่าเริ่มต้นปัจจุบัน) จะใช้การตรวจสอบรูปแบบบัตรแบบจำลองเหมือนเดิมทุกประการ
    if (paymentProvider.mode !== 'mock' && req.body?.card?.token) {
      const charge = await paymentProvider.charge({
        amount: booking.amount,
        description: `CareLink booking ${booking.id}`,
        cardToken: req.body.card.token,
        metadata: { bookingId: booking.id },
      });
      if (!charge.success) return res.status(400).json({ error: charge.error || 'ชำระเงินไม่สำเร็จ' });
      paymentFields = { cardBrand: charge.cardBrand || 'บัตร', cardLast4: charge.cardLast4 || '', promptpayRef: null };
    } else {
      const result = validateCardPayment(req.body?.card);
      if (result.error) return res.status(400).json({ error: result.error });
      paymentFields = { cardBrand: result.brand, cardLast4: result.last4, promptpayRef: null };
    }
  } else if (method === 'promptpay') {
    const ref = typeof req.body?.promptpayRef === 'string' ? req.body.promptpayRef.trim() : '';
    if (!ref.startsWith('PP-')) {
      return res.status(400).json({ error: 'กรุณาสร้าง QR พร้อมเพย์ก่อนยืนยันการชำระเงิน' });
    }
    paymentFields = { cardBrand: null, cardLast4: null, promptpayRef: ref };
  } else if (method === 'wallet') {
    // หักเงินจากกระเป๋าครอบครัวก่อนเปลี่ยนสถานะการจอง — ถ้ายอดไม่พอจะ throw แล้วไม่มีอะไรถูกบันทึก
    try {
      await repo.walletDebitForBooking(req.userId, booking.amount, booking.id);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    paymentFields = { cardBrand: null, cardLast4: null, promptpayRef: null };
  } else {
    return res.status(400).json({ error: 'กรุณาเลือกวิธีชำระเงิน (บัตรเครดิต/เดบิต พร้อมเพย์ หรือกระเป๋าเงิน)' });
  }

  // จุดต่อยอด: เรียก payment gateway จริงที่นี่ แล้วรอผล callback/webhook ก่อนเปลี่ยนสถานะ
  const updated = await repo.updateBooking(booking.id, {
    status: 'paid',
    paidAt: new Date().toISOString(),
    paymentMethod: method,
  });

  const payment = await repo.insertPayment({
    id: db.nextId('payment'),
    bookingId: booking.id,
    familyId: booking.familyId,
    caregiverId: booking.caregiverId,
    method,
    amount: booking.amount,
    commission: booking.commission,
    caregiverPayout: booking.caregiverPayout,
    ...paymentFields,
  });

  // ผู้ดูแลได้รับรายได้เข้ากระเป๋าเงินทันทีทุกครั้งที่ชำระเงินสำเร็จ ไม่ว่าครอบครัวจะจ่ายด้วยวิธีใด
  await repo.walletCreditPayout(booking.caregiverId, booking.caregiverPayout, booking.id);
  await repo.recalcLevel(booking.caregiverId); // งานเสร็จ+จ่ายเงินแล้วนับเป็นงานที่สำเร็จ อาจดันเลเวลขึ้น

  notify.paymentReceived(updated); // แจ้งเตือนผู้ดูแลทางอีเมล

  res.json({ booking: await serializeBooking(updated), payment });
});

module.exports = router;
