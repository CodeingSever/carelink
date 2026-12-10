// ทดสอบ repo.postgres.js แบบ end-to-end กับฐานข้อมูล PostgreSQL จริง (ท้องถิ่น)
// รันแยกต่างหาก ไม่เกี่ยวข้องกับแอปหลัก (ซึ่งยังใช้ SQLite เป็นค่าเริ่มต้นเหมือนเดิมทุกประการ)
//
// วิธีรัน:
//   DATABASE_URL=postgres://localhost/carelink_test node server/tools/test-postgres-repo.js
//
// สคริปต์นี้จะ: สร้างสคีมา -> insert ผู้ใช้/โปรไฟล์/booking/payment ตัวอย่าง -> ทดสอบ wallet transaction แบบอะตอมิก
// -> ทดสอบ verification+encryption -> ทดสอบ level/risk คำนวณ -> ลบข้อมูลทดสอบทิ้งท้ายสุด (ทำความสะอาดตัวเอง)

process.env.PDPA_ENCRYPTION_KEY = process.env.PDPA_ENCRYPTION_KEY || 'dGVzdC1rZXktZm9yLXBvc3RncmVzLXRlc3Qtc2NyaXB0ITEh';

const path = require('path');
const dbpg = require(path.join(__dirname, '..', 'db.postgres'));
const repo = require(path.join(__dirname, '..', 'repo.postgres'));

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed += 1;
    console.log(`  ✅ ${msg}`);
  } else {
    failed += 1;
    console.error(`  ❌ ${msg}`);
  }
}

async function main() {
  console.log('🔧 กำลังสร้างสคีมา PostgreSQL...');
  await dbpg.initSchema();
  console.log('✅ สคีมาพร้อมแล้ว\n');

  const suffix = Date.now();
  const familyId = `test_family_${suffix}`;
  const caregiverId = `test_caregiver_${suffix}`;
  const adminId = `test_admin_${suffix}`;

  console.log('👤 ทดสอบ users...');
  const family = await repo.insertUser({
    id: familyId, role: 'family', name: 'ทดสอบ ครอบครัว', phone: `081${suffix}`.slice(0, 10),
    passwordHash: 'x', email: `family${suffix}@test.local`,
  });
  assert(family && family.id === familyId, 'insertUser (family) สำเร็จ');

  const caregiver = await repo.insertUser({
    id: caregiverId, role: 'caregiver', name: 'ทดสอบ ผู้ดูแล', phone: `082${suffix}`.slice(0, 10),
    passwordHash: 'x', email: `caregiver${suffix}@test.local`,
  });
  assert(caregiver && caregiver.id === caregiverId, 'insertUser (caregiver) สำเร็จ');

  await repo.insertUser({
    id: adminId, role: 'admin', name: 'ทดสอบ แอดมิน', phone: `083${suffix}`.slice(0, 10),
    passwordHash: 'x', email: `admin${suffix}@test.local`,
  });

  const fetched = await repo.getUserById(familyId);
  assert(fetched?.name === 'ทดสอบ ครอบครัว', 'getUserById คืนค่าตรง');

  const byPhone = await repo.getUserByPhone(family.phone);
  assert(byPhone?.id === familyId, 'getUserByPhone ทำงานถูกต้อง');

  console.log('\n🚫 ทดสอบระบบแบน...');
  await repo.banUser(caregiverId, { reason: 'ทดสอบ', until: null, bannedBy: adminId });
  const banned = await repo.getUserById(caregiverId);
  assert(banned.banned === true && repo.isBanActive(banned), 'banUser + isBanActive (แบนถาวร) ทำงานถูกต้อง');
  await repo.unbanUser(caregiverId);
  const unbanned = await repo.getUserById(caregiverId);
  assert(unbanned.banned === false && !repo.isBanActive(unbanned), 'unbanUser ทำงานถูกต้อง');

  console.log('\n🧑‍⚕️ ทดสอบ caregiver_profiles...');
  await repo.insertCaregiverProfile({ userId: caregiverId, skills: ['ทำอาหาร', 'พาเดิน'], hourlyRate: 200, bio: 'ทดสอบ' });
  const profile = await repo.getCaregiverProfile(caregiverId);
  assert(profile && profile.hourlyRate === 200 && profile.skills.length === 2, 'insertCaregiverProfile + skills JSON ทำงานถูกต้อง');

  console.log('\n📅 ทดสอบ bookings + payments...');
  const bookingId = `test_booking_${suffix}`;
  const booking = await repo.insertBooking({
    id: bookingId, familyId, caregiverId, date: '2026-09-10', startTime: '09:00', hours: 3,
    amount: 600, commission: 72, caregiverPayout: 528, status: 'pending',
  });
  assert(booking?.status === 'pending', 'insertBooking สำเร็จ');

  await repo.updateBooking(bookingId, { status: 'accepted' });
  const accepted = await repo.getBookingById(bookingId);
  assert(accepted?.status === 'accepted', 'updateBooking (accept) ทำงานถูกต้อง');

  await repo.updateBooking(bookingId, { status: 'paid', paymentMethod: 'wallet', paidAt: new Date().toISOString() });
  await repo.insertPayment({
    id: `test_pay_${suffix}`, bookingId, familyId, caregiverId, method: 'wallet',
    amount: 600, commission: 72, caregiverPayout: 528,
  });
  const payment = await repo.getPaymentByBooking(bookingId);
  assert(payment?.amount === 600, 'insertPayment + getPaymentByBooking ทำงานถูกต้อง');

  console.log('\n💰 ทดสอบ wallet (ธุรกรรมแบบอะตอมิก)...');
  const afterTopup = await repo.walletTopup(familyId, 1000, { method: 'card' });
  assert(afterTopup.balance === 1000, `walletTopup ได้ยอด 1000 (จริง: ${afterTopup.balance})`);

  const afterDebit = await repo.walletDebitForBooking(familyId, 600, bookingId);
  assert(Math.abs(afterDebit.balance - 400) < 0.001, `walletDebitForBooking เหลือ 400 (จริง: ${afterDebit.balance})`);

  let insufficientCaught = false;
  try {
    await repo.walletWithdraw(familyId, 999999);
  } catch (err) {
    insufficientCaught = /ไม่เพียงพอ/.test(err.message);
  }
  assert(insufficientCaught, 'walletWithdraw ป้องกันยอดติดลบถูกต้อง (throw + ไม่บันทึกอะไรเลย)');

  const balanceAfterFailedWithdraw = await repo.getWalletBalance(familyId);
  assert(Math.abs(balanceAfterFailedWithdraw - 400) < 0.001, 'ยอดเงินไม่เปลี่ยนหลังธุรกรรมที่ถูก rollback (atomic ถูกต้อง)');

  await repo.walletCreditPayout(caregiverId, 528, bookingId);
  const cgBalance = await repo.getWalletBalance(caregiverId);
  assert(Math.abs(cgBalance - 528) < 0.001, 'walletCreditPayout เข้ากระเป๋าผู้ดูแลถูกต้อง');

  const walletHistory = await repo.listWalletTransactions(familyId);
  assert(walletHistory.length === 2, `listWalletTransactions มี 2 รายการ (จริง: ${walletHistory.length})`);

  console.log('\n⭐ ทดสอบ reviews + recalcCaregiverRating...');
  await repo.insertReview({ id: `test_rev_${suffix}`, bookingId, caregiverId, familyId, rating: 5, comment: 'ดีมาก' });
  await repo.recalcCaregiverRating(caregiverId);
  const ratedProfile = await repo.getCaregiverProfile(caregiverId);
  assert(ratedProfile.ratingAvg === 5 && ratedProfile.ratingCount === 1, 'recalcCaregiverRating คำนวณถูกต้อง');

  console.log('\n🔐 ทดสอบ verification + การเข้ารหัส PDPA...');
  const idNumber = '1234567890123';
  const sub = await repo.insertSubmission({
    id: `test_verif_${suffix}`, userId: caregiverId, idNumber, fullNameOnCard: 'ทดสอบ ผู้ดูแล', birthDate: '1990-01-01',
  });
  assert(sub.idNumber === idNumber, 'insertSubmission เข้ารหัสแล้วถอดกลับได้ค่าเดิม (round-trip ถูกต้อง)');

  const rawCheck = await dbpg.pool.query('SELECT id_number FROM verification_submissions WHERE id = $1', [sub.id]);
  assert(rawCheck.rows[0].id_number !== idNumber, 'ค่าที่เก็บจริงในดิสก์ถูกเข้ารหัส (ไม่ใช่ข้อความดิบ)');

  const taken = await repo.isIdNumberTaken(idNumber, familyId);
  assert(taken === true, 'isIdNumberTaken ตรวจจับเลขบัตรซ้ำผ่าน hash ได้ถูกต้อง (โดยไม่ต้องถอดรหัส)');

  await repo.reviewSubmission(sub.id, { status: 'approved', reviewedBy: adminId });
  const reviewed = await repo.getSubmissionById(sub.id);
  assert(reviewed.status === 'approved', 'reviewSubmission ทำงานถูกต้อง');

  console.log('\n📜 ทดสอบ license_submissions + level...');
  await repo.insertLicenseSubmission({ id: `test_lic_${suffix}`, userId: caregiverId, licenseNumber: 'LIC-001', issuer: 'กรมอนามัย' });
  await repo.reviewLicenseSubmission(`test_lic_${suffix}`, { status: 'approved', reviewedBy: adminId });
  await repo.recalcLevel(caregiverId);
  const leveled = await repo.getCaregiverProfile(caregiverId);
  assert(leveled.level >= 1 && leveled.levelScore > 0, `recalcLevel คำนวณเลเวลได้ (level=${leveled.level}, score=${leveled.levelScore.toFixed(3)})`);

  console.log('\n🚩 ทดสอบ flags + risk level...');
  await repo.insertFlag({ userId: caregiverId, type: 'test_flag', severity: 'high', detail: 'ทดสอบ' });
  await repo.recalcRiskLevel(caregiverId);
  const risky = await repo.getCaregiverProfile(caregiverId);
  assert(risky.riskLevel === 'high' || risky.riskLevel === 'medium', `recalcRiskLevel ตรวจจับธง severity=high ได้ (riskLevel=${risky.riskLevel})`);

  console.log('\n🔔 ทดสอบ push_subscriptions...');
  await repo.upsertPushSubscription({ id: `test_push_${suffix}`, userId: familyId, endpoint: `https://fcm.test/${suffix}`, p256dh: 'x', auth: 'y' });
  const pushList = await repo.listPushSubscriptionsByUser(familyId);
  assert(pushList.length === 1, 'upsertPushSubscription + listPushSubscriptionsByUser ทำงานถูกต้อง');
  await repo.deletePushSubscriptionByEndpoint(`https://fcm.test/${suffix}`);
  const pushListAfter = await repo.listPushSubscriptionsByUser(familyId);
  assert(pushListAfter.length === 0, 'deletePushSubscriptionByEndpoint ทำงานถูกต้อง');

  // ---------- ทำความสะอาดข้อมูลทดสอบ ----------
  console.log('\n🧹 ล้างข้อมูลทดสอบ...');
  await dbpg.pool.query('DELETE FROM flags WHERE user_id = $1', [caregiverId]);
  await dbpg.pool.query('DELETE FROM license_submissions WHERE user_id = $1', [caregiverId]);
  await dbpg.pool.query('DELETE FROM verification_submissions WHERE id = $1', [sub.id]);
  await dbpg.pool.query('DELETE FROM reviews WHERE booking_id = $1', [bookingId]);
  await dbpg.pool.query('DELETE FROM wallet_transactions WHERE user_id IN ($1,$2)', [familyId, caregiverId]);
  await dbpg.pool.query('DELETE FROM payments WHERE booking_id = $1', [bookingId]);
  await dbpg.pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  await dbpg.pool.query('DELETE FROM caregiver_profiles WHERE user_id = $1', [caregiverId]);
  await dbpg.pool.query('DELETE FROM users WHERE id IN ($1,$2,$3)', [familyId, caregiverId, adminId]);
  console.log('✅ ล้างข้อมูลทดสอบเรียบร้อย');

  console.log(`\n${'='.repeat(50)}`);
  console.log(`ผลทดสอบ: ผ่าน ${passed} ข้อ, ล้มเหลว ${failed} ข้อ`);
  console.log('='.repeat(50));

  await dbpg.pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('\n💥 เกิดข้อผิดพลาดระหว่างทดสอบ:', err);
  try { await dbpg.pool.end(); } catch { /* ignore */ }
  process.exit(1);
});
