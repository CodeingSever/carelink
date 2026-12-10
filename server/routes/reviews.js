const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');
const notify = require('../notifications/notify');

const router = express.Router();

// POST /api/reviews - ครอบครัวรีวิวการจองที่ชำระเงินแล้ว (ครั้งเดียวต่อการจอง)
router.post('/', requireAuth, requireRole('family'), async (req, res) => {
  const { bookingId, rating, comment } = req.body || {};

  const booking = await repo.getBookingById(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'ไม่พบรายการจองนี้' });
  }
  if (booking.familyId !== req.userId) {
    return res.status(403).json({ error: 'คุณไม่มีสิทธิ์รีวิวการจองนี้' });
  }
  if (booking.status !== 'paid') {
    return res.status(400).json({ error: 'รีวิวได้เฉพาะการจองที่ชำระเงินแล้วเท่านั้น' });
  }
  if (await repo.reviewExistsForBooking(bookingId)) {
    return res.status(409).json({ error: 'คุณได้รีวิวการจองนี้ไปแล้ว' });
  }
  const ratingNum = Number(rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ error: 'กรุณาให้คะแนน 1-5 ดาว' });
  }
  if (!comment || typeof comment !== 'string' || comment.trim().length < 2) {
    return res.status(400).json({ error: 'กรุณาเขียนความคิดเห็นอย่างน้อย 2 ตัวอักษร' });
  }

  const review = await repo.insertReview({
    id: db.nextId('review'),
    bookingId,
    caregiverId: booking.caregiverId,
    familyId: req.userId,
    rating: ratingNum,
    comment: comment.trim(),
  });

  // คำนวณคะแนนเฉลี่ยของผู้ดูแลใหม่จากรีวิวจริงทุกครั้ง
  await repo.recalcCaregiverRating(booking.caregiverId);
  await repo.recalcLevel(booking.caregiverId); // คะแนนรีวิวเปลี่ยน อาจกระทบเลเวลด้วย

  notify.reviewReceived(review); // แจ้งเตือนผู้ดูแลทางอีเมล

  res.status(201).json({ review });
});

module.exports = router;
