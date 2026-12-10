// จุดรวมการยิงอีเมลแจ้งเตือนจากทุก route — แต่ละฟังก์ชัน "ห้ามโยน error เด็ดขาด"
// เพราะแจ้งเตือนเป็นแค่ผลข้างเคียง ต้องไม่ทำให้ request หลัก (จอง/รีวิว/ยืนยันตัวตน) ล้มเหลว
// เรียกใช้แบบ fire-and-forget ได้เลย เช่น  notify.bookingCreated(booking);
const repo = require('../repo');
const { sendMail, isEnabled } = require('./mailer');
const templates = require('./templates');
const push = require('./push');
const smsProvider = require('../providers/smsProvider');

// urgent: เหตุการณ์เร่งด่วนที่ผู้ใช้ควรรู้เร็วที่สุด — ช่องทางหลักคือ Gmail (ฟรี ไม่มีค่าใช้จ่ายต่อข้อความ)
// (หัวเรื่องขึ้น "🚨 ด่วน" + header Importance: high ให้เด่นในกล่องจดหมาย/แจ้งเตือนมือถือ) ควบคู่กับ push ที่ยิงอยู่แล้ว
// เสริมด้วย SMS สำหรับเหตุการณ์เร่งด่วนเท่านั้น — ค่าเริ่มต้น SMS_PROVIDER=mock (แค่ log ไม่มีค่าใช้จ่าย)
// ต้องการส่งจริงค่อยตั้ง SMS_PROVIDER=twilio + credential (ดู server/providers/smsProvider.js)
async function safeSend(user, tpl, { urgent = false } = {}) {
  // อีเมลผ่าน Gmail — ช่องทางหลัก ฟรี 100% ไม่มีค่าใช้จ่ายต่อข้อความไม่ว่าจะส่งกี่ครั้ง
  try {
    if (isEnabled() && user && user.email) {
      const { subject, html } = tpl;
      await sendMail({ to: user.email, subject, html, urgent });
    }
  } catch (err) {
    console.error('notify: ส่งอีเมลแจ้งเตือนล้มเหลว:', err.message);
  }
  // Push notification — ใช้หัวข้อเดียวกับอีเมล (subject มีอิโมจิ+ใจความสั้นอยู่แล้ว เหมาะกับ push โดยตรง)
  try {
    if (user) {
      await push.sendPush(user.id, { title: tpl.subject, body: 'แตะเพื่อดูรายละเอียดในแอป CareLink' });
    }
  } catch (err) {
    console.error('notify: ส่ง push แจ้งเตือนล้มเหลว:', err.message);
  }
  // SMS — เฉพาะเหตุการณ์เร่งด่วนเท่านั้น (โหมด mock แค่จำลอง/log ไม่ส่งจริงและไม่มีค่าใช้จ่าย)
  try {
    if (urgent && user && user.phone) {
      await smsProvider.sendSms(user.phone, tpl.subject);
    }
  } catch (err) {
    console.error('notify: ส่ง SMS แจ้งเตือนล้มเหลว:', err.message);
  }
}

async function bookingCreated(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(caregiver, templates.bookingRequested({
    familyName: family ? family.name : 'ครอบครัว',
    date: booking.date,
    startTime: booking.startTime,
    hours: booking.hours,
    amount: booking.amount,
  }), { urgent: true }); // เร่งด่วน — ผู้ดูแลควรรู้เร็วที่สุดว่ามีงานใหม่เข้ามา
}

async function bookingAutoAccepted(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(caregiver, templates.bookingAutoAccepted({
    familyName: family ? family.name : 'ครอบครัว',
    date: booking.date,
    startTime: booking.startTime,
    hours: booking.hours,
    amount: booking.amount,
  }));
}

async function bookingAccepted(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(family, templates.bookingAccepted({
    caregiverName: caregiver ? caregiver.name : 'ผู้ดูแล',
    date: booking.date,
    startTime: booking.startTime,
    hours: booking.hours,
  }), { urgent: true }); // เร่งด่วน — ครอบครัวควรรู้เร็วที่สุดว่างานได้รับการยืนยันแล้ว
}

async function bookingDeclined(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(family, templates.bookingDeclined({
    caregiverName: caregiver ? caregiver.name : 'ผู้ดูแล',
    date: booking.date,
    reason: booking.declineReason,
  }), { urgent: true }); // เร่งด่วน — ครอบครัวควรรู้เร็วที่สุดเพื่อหาผู้ดูแลคนอื่นทัน
}

async function bookingCancelled(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(caregiver, templates.bookingCancelled({
    familyName: family ? family.name : 'ครอบครัว',
    date: booking.date,
    reason: booking.cancelReason,
  }));
}

async function bookingCompleted(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(family, templates.bookingCompleted({
    caregiverName: caregiver ? caregiver.name : 'ผู้ดูแล',
    date: booking.date,
    amount: booking.amount,
  }));
}

async function paymentReceived(booking) {
  const caregiver = await repo.getUserById(booking.caregiverId);
  const family = await repo.getUserById(booking.familyId);
  return safeSend(caregiver, templates.paymentReceived({
    familyName: family ? family.name : 'ครอบครัว',
    date: booking.date,
    payout: booking.caregiverPayout,
  }));
}

async function reviewReceived(review) {
  const caregiver = await repo.getUserById(review.caregiverId);
  const family = await repo.getUserById(review.familyId);
  return safeSend(caregiver, templates.reviewReceived({
    familyName: family ? family.name : 'ครอบครัว',
    rating: review.rating,
    comment: review.comment,
  }));
}

async function verificationApproved(userId) {
  const user = await repo.getUserById(userId);
  return safeSend(user, templates.verificationApproved({}));
}

async function verificationRejected(userId, reason) {
  const user = await repo.getUserById(userId);
  return safeSend(user, templates.verificationRejected({ reason }));
}

async function accountBanned(userId, { reason, until }) {
  const user = await repo.getUserById(userId);
  return safeSend(user, templates.accountBanned({ reason, until }), { urgent: true }); // เร่งด่วน — ผู้ใช้ควรรู้ทันทีว่าเข้าระบบไม่ได้แล้วเพราะอะไร
}

async function accountUnbanned(userId) {
  const user = await repo.getUserById(userId);
  return safeSend(user, templates.accountUnbanned({}));
}

module.exports = {
  bookingCreated,
  bookingAutoAccepted,
  bookingAccepted,
  bookingDeclined,
  bookingCancelled,
  bookingCompleted,
  paymentReceived,
  reviewReceived,
  verificationApproved,
  verificationRejected,
  accountBanned,
  accountUnbanned,
};
