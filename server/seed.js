// สร้างข้อมูลตัวอย่าง (seed data) สำหรับทดสอบระบบทันทีตั้งแต่รันครั้งแรก
const bcrypt = require('bcryptjs');
const db = require('./db');
const repo = require('./repo');
const { thaiIdCheckDigit } = require('./utils/thaiId');

const SALT_ROUNDS = 10;

function hash(pw) {
  return bcrypt.hashSync(pw, SALT_ROUNDS);
}

// ศูนย์กลางย่านสมมติ: กรุงเทพฯ (เขตบางรัก) ใช้เป็นจุดอ้างอิงสำหรับผู้ใช้ตัวอย่างทั้งหมด
// เพื่อให้ฟีเจอร์ "ใกล้ฉันก่อน" มีระยะทางที่สมเหตุสมผลให้ทดสอบ
const CENTER = { lat: 13.728, lng: 100.524 };

function jitter(base, km) {
  const deg = km / 111;
  return base + (Math.random() * 2 - 1) * deg;
}

// สร้างเลขบัตรตัวอย่างที่ถูกต้องตามสูตร checksum (ไม่ใช่เลขของบุคคลจริง)
function demoThaiId(first12) {
  return first12 + thaiIdCheckDigit(first12);
}

// ภาพ placeholder ขนาดเล็ก (PNG 1x1) ใช้แทนภาพเอกสารในข้อมูลตัวอย่าง
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function seedVerificationSubmission({ userId, first12, fullNameOnCard, birthDate, status, rejectReason, adminId }) {
  const path = require('path');
  const fs = require('fs');
  const submission = await repo.insertSubmission({
    id: db.nextId('verif'),
    userId,
    idNumber: demoThaiId(first12),
    fullNameOnCard,
    birthDate,
  });
  for (const kind of ['id_card', 'selfie']) {
    const fileId = db.nextId('vfile');
    const fileName = `${fileId}.png`;
    fs.writeFileSync(path.join(db.UPLOAD_DIR, fileName), PLACEHOLDER_PNG, { mode: 0o600 });
    await repo.insertVerificationFile({
      id: fileId,
      submissionId: submission.id,
      kind,
      fileName,
      mimeType: 'image/png',
      sizeBytes: PLACEHOLDER_PNG.length,
    });
  }
  if (status && status !== 'pending') {
    await repo.reviewSubmission(submission.id, { status, rejectReason, reviewedBy: adminId });
  }
  return submission;
}

function getCommissionRate() {
  const rawVal = parseFloat(process.env.COMMISSION_RATE || '0.12');
  if (Number.isNaN(rawVal) || rawVal < 0 || rawVal > 0.9) return 0.12;
  return rawVal;
}

async function seedIfEmpty() {
  if (!db.isEmpty()) {
    return { seeded: false };
  }

  const commissionRate = getCommissionRate();

  // ---------- แอดมิน ----------
  const admin = await repo.insertUser({
    id: db.nextId('user'),
    role: 'admin',
    name: 'ผู้ดูแลระบบ CareLink',
    phone: '0800000000',
    passwordHash: hash('admin123'),
    address: 'สำนักงานใหญ่ CareLink กรุงเทพฯ',
    lat: CENTER.lat,
    lng: CENTER.lng,
  });

  // ---------- ครอบครัวตัวอย่าง ----------
  const familyDemo = await repo.insertUser({
    id: db.nextId('user'),
    role: 'family',
    name: 'สมศรี ใจดี',
    phone: '0811111111',
    passwordHash: hash('family123'),
    address: '99/1 ถนนสีลม แขวงสีลม เขตบางรัก กรุงเทพฯ',
    lat: CENTER.lat,
    lng: CENTER.lng,
  });

  const extraFamilies = [];
  for (const f of [
    { name: 'อรุณี พงษ์เจริญ', phone: '0812222222' },
    { name: 'วิชัย ตั้งสกุล', phone: '0813333333' },
  ]) {
    extraFamilies.push(await repo.insertUser({
      id: db.nextId('user'),
      role: 'family',
      name: f.name,
      phone: f.phone,
      passwordHash: hash('family123'),
      address: 'กรุงเทพฯ',
      lat: jitter(CENTER.lat, 3),
      lng: jitter(CENTER.lng, 3),
    }));
  }

  // ---------- ผู้ดูแลตัวอย่าง (บัญชีทดลองหลัก: อนุมัติแล้ว) ----------
  const caregiverDemo = await repo.insertUser({
    id: db.nextId('user'),
    role: 'caregiver',
    name: 'มาลี รักงาน',
    phone: '0822222222',
    passwordHash: hash('care123'),
    address: '12 ซอยสาทร 4 เขตสาทร กรุงเทพฯ',
    lat: jitter(CENTER.lat, 1),
    lng: jitter(CENTER.lng, 1),
  });
  await repo.insertCaregiverProfile({
    userId: caregiverDemo.id,
    skills: ['ดูแลผู้สูงอายุติดเตียง', 'ทำแผล/พลิกตัว', 'ทำอาหารเพื่อสุขภาพ'],
    hourlyRate: 220,
    bio: 'มีประสบการณ์ดูแลผู้สูงอายุมากกว่า 6 ปี ผ่านการอบรมผู้ดูแลผู้สูงอายุมาตรฐานกระทรวงสาธารณสุข',
    yearsExperience: 6,
    verified: true,
    verificationStatus: 'approved',
  });

  // ---------- ผู้ดูแลเพิ่มเติมหลากหลายสถานะ ----------
  const caregiverSeeds = [
    {
      name: 'สมพงษ์ ยิ้มแย้ม',
      phone: '0823333333',
      skills: ['พาไปหาหมอ', 'ทำกายภาพเบื้องต้น', 'ดูแลผู้ป่วยอัลไซเมอร์'],
      hourlyRate: 180,
      yearsExperience: 4,
      bio: 'อดีตผู้ช่วยพยาบาล ชำนาญการดูแลผู้ป่วยสมองเสื่อมและพาไปพบแพทย์',
      status: 'approved',
      distanceKm: 0.8,
    },
    {
      name: 'นงลักษณ์ ศรีสุข',
      phone: '0824444444',
      skills: ['ทำอาหารเพื่อสุขภาพ', 'ทำความสะอาดบ้าน', 'พูดคุยเป็นเพื่อน'],
      hourlyRate: 150,
      yearsExperience: 2,
      bio: 'ใจเย็น พูดจาไพเราะ ดูแลผู้สูงอายุแบบเพื่อนคู่คิด มีรีวิวดีต่อเนื่อง',
      status: 'approved',
      distanceKm: 2.5,
    },
    {
      name: 'ประยุทธ แข็งแรง',
      phone: '0825555555',
      skills: ['ดูแลผู้สูงอายุติดเตียง', 'ทำกายภาพเบื้องต้น'],
      hourlyRate: 250,
      yearsExperience: 8,
      bio: 'ผู้ช่วยดูแลผู้ป่วยติดเตียงมืออาชีพ ผ่านการอบรม CG มาตรฐาน 420 ชม.',
      status: 'approved',
      distanceKm: 4.2,
    },
    {
      name: 'กัญญา แสงทอง',
      phone: '0826666666',
      skills: ['พูดคุยเป็นเพื่อน', 'พาไปหาหมอ'],
      hourlyRate: 160,
      yearsExperience: 1,
      bio: 'เพิ่งสมัครสมาชิก กำลังรอการตรวจสอบประวัติจากแอดมิน',
      status: 'pending',
      distanceKm: 1.5,
    },
    {
      name: 'ธีระ ไม่ผ่านตรวจสอบ',
      phone: '0827777777',
      skills: ['ทำความสะอาดบ้าน'],
      hourlyRate: 140,
      yearsExperience: 0,
      bio: 'บัญชีตัวอย่างที่ถูกปฏิเสธการตรวจสอบประวัติ',
      status: 'rejected',
      distanceKm: 6,
    },
  ];

  const caregivers = [];
  for (const c of caregiverSeeds) {
    const user = await repo.insertUser({
      id: db.nextId('user'),
      role: 'caregiver',
      name: c.name,
      phone: c.phone,
      passwordHash: hash('care123'),
      address: 'กรุงเทพฯ',
      lat: jitter(CENTER.lat, c.distanceKm),
      lng: jitter(CENTER.lng, c.distanceKm),
    });
    await repo.insertCaregiverProfile({
      userId: user.id,
      skills: c.skills,
      hourlyRate: c.hourlyRate,
      bio: c.bio,
      yearsExperience: c.yearsExperience,
      verified: c.status === 'approved',
      verificationStatus: c.status,
    });
    caregivers.push(user);
  }

  // ---------- ตัวอย่างการจอง + รีวิว เพื่อให้แดชบอร์ดมีข้อมูลทันที ----------
  async function makeBooking({ familyId, caregiverId, hours, hourlyRate, status, daysAgo }) {
    const amount = hours * hourlyRate;
    const commission = Math.round(amount * commissionRate);
    const payout = amount - commission;
    const created = new Date(Date.now() - daysAgo * 86400000).toISOString();
    return repo.insertBooking({
      id: db.nextId('booking'),
      familyId,
      caregiverId,
      date: created.slice(0, 10),
      startTime: '09:00',
      hours,
      notes: 'ตัวอย่างข้อมูลสำหรับทดสอบระบบ',
      amount,
      commission,
      caregiverPayout: payout,
      status,
      createdAt: created,
      updatedAt: created,
    });
  }

  const paidBooking = await makeBooking({
    familyId: familyDemo.id,
    caregiverId: caregiverDemo.id,
    hours: 3,
    hourlyRate: 220,
    status: 'paid',
    daysAgo: 10,
  });
  await repo.insertReview({
    id: db.nextId('review'),
    bookingId: paidBooking.id,
    caregiverId: caregiverDemo.id,
    familyId: familyDemo.id,
    rating: 5,
    comment: 'ดูแลคุณแม่เป็นอย่างดี ใส่ใจทุกรายละเอียด ตรงเวลา แนะนำเลยค่ะ',
  });

  const paidBooking2 = await makeBooking({
    familyId: extraFamilies[0].id,
    caregiverId: caregiverDemo.id,
    hours: 2,
    hourlyRate: 220,
    status: 'paid',
    daysAgo: 5,
  });
  await repo.insertReview({
    id: db.nextId('review'),
    bookingId: paidBooking2.id,
    caregiverId: caregiverDemo.id,
    familyId: extraFamilies[0].id,
    rating: 4,
    comment: 'บริการดี มาตรงเวลา แต่ครั้งหน้าอยากให้โทรแจ้งล่วงหน้านานขึ้นนิดหน่อย',
  });

  await makeBooking({
    familyId: familyDemo.id,
    caregiverId: caregivers[0].id,
    hours: 4,
    hourlyRate: 180,
    status: 'completed',
    daysAgo: 1,
  });

  await makeBooking({
    familyId: familyDemo.id,
    caregiverId: caregivers[1].id,
    hours: 2,
    hourlyRate: 150,
    status: 'accepted',
    daysAgo: 0,
  });

  await makeBooking({
    familyId: extraFamilies[1].id,
    caregiverId: caregiverDemo.id,
    hours: 3,
    hourlyRate: 220,
    status: 'pending',
    daysAgo: 0,
  });

  // ---------- ตัวอย่างคำขอยืนยันตัวตนด้วยบัตรประชาชน ----------
  // ผู้ดูแลที่อนุมัติแล้ว: มีเอกสารที่ผ่านการตรวจสอบ
  await seedVerificationSubmission({
    userId: caregiverDemo.id,
    first12: '110170020736',
    fullNameOnCard: caregiverDemo.name,
    birthDate: '1985-04-12',
    status: 'approved',
    adminId: admin.id,
  });
  // ผู้ดูแลที่รอตรวจสอบ: มีคำขอค้างให้แอดมินพิจารณาทันที
  await seedVerificationSubmission({
    userId: caregivers[3].id,
    first12: '310120150478',
    fullNameOnCard: caregivers[3].name,
    birthDate: '1998-11-03',
    status: 'pending',
  });
  // ผู้ดูแลที่ถูกปฏิเสธ: มีเหตุผลให้เห็นตัวอย่างการแจ้งกลับ
  await seedVerificationSubmission({
    userId: caregivers[4].id,
    first12: '150990012345',
    fullNameOnCard: 'ธีระ นามสกุลไม่ตรง',
    birthDate: '1990-01-20',
    status: 'rejected',
    rejectReason: 'ชื่อบนบัตรไม่ตรงกับชื่อบัญชี และภาพบัตรไม่ชัดเจน กรุณาถ่ายใหม่ให้เห็นข้อความครบถ้วน',
    adminId: admin.id,
  });

  await repo.recalcCaregiverRating(caregiverDemo.id);

  return { seeded: true };
}

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--reset')) {
      db.raw.exec('PRAGMA foreign_keys = OFF; DELETE FROM reviews; DELETE FROM payments; DELETE FROM wallet_transactions; DELETE FROM flags; DELETE FROM verification_files; DELETE FROM verification_submissions; DELETE FROM license_submissions; DELETE FROM push_subscriptions; DELETE FROM bookings; DELETE FROM caregiver_profiles; DELETE FROM users; DELETE FROM counters; PRAGMA foreign_keys = ON;');
      console.log('ล้างฐานข้อมูลแล้ว กำลังสร้างข้อมูลตัวอย่างใหม่...');
    }
    const result = await seedIfEmpty();
    console.log(result.seeded ? 'สร้างข้อมูลตัวอย่างสำเร็จ' : 'มีข้อมูลอยู่แล้ว ข้ามการสร้างข้อมูลตัวอย่าง');
  })();
}

module.exports = { seedIfEmpty, getCommissionRate, CENTER };
