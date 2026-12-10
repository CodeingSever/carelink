const path = require('path');
const fs = require('fs');

// โหลดค่าตั้งค่าจากไฟล์ .env ถ้ามี (Node 20.12+ มี loadEnvFile ในตัว ไม่ต้องใช้ dotenv)
// ค่าที่ตั้งไว้ใน environment อยู่แล้วจะไม่ถูกเขียนทับ
try {
  const envFile = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
} catch (err) {
  console.warn('อ่านไฟล์ .env ไม่สำเร็จ:', err.message);
}
const express = require('express');
const cors = require('cors');

const db = require('./db');
const repo = require('./repo');
const { seedIfEmpty, getCommissionRate } = require('./seed');
const { startExternalWatch } = require('./events');

const authRoutes = require('./routes/auth');
const caregiverRoutes = require('./routes/caregivers');
const bookingRoutes = require('./routes/bookings');
const reviewRoutes = require('./routes/reviews');
const adminRoutes = require('./routes/admin');
const verificationRoutes = require('./routes/verification');
const adminDbRoutes = require('./routes/adminDb');
const walletRoutes = require('./routes/wallet');
const licenseRoutes = require('./routes/license');
const rulesRoutes = require('./routes/rules');
const pushRoutes = require('./routes/push');
const paymentRoutes = require('./routes/payment');
const { rateLimit, securityHeaders, requireJson } = require('./middleware/security');

const PORT = process.env.PORT || 4000;

// เฝ้าดูการแก้ไขจากนอกแอปทำได้เฉพาะ SQLite (อาศัย PRAGMA data_version)
// บน PostgreSQL การเขียนผ่านแอปยังส่ง event ผ่าน emitChange() ตามปกติ
if (process.env.DB_DRIVER !== 'postgres') startExternalWatch(db.raw);
// งาน startup ทั้งหมดนี้ไม่ block การตั้งค่า route ด้านล่าง (รันคู่ขนานกันไปเบื้องหลัง)
// เหมือนเดิมสมัยยัง sync อยู่ ต่างแค่ตอนนี้เป็น async เพราะต้องรองรับทั้ง SQLite และ PostgreSQL
(async () => {
  try {
    // SQLite รัน schema + migrate ตอน require('./db') อยู่แล้ว; PostgreSQL ต้องเรียกเอง (idempotent)
    if (process.env.DB_DRIVER === 'postgres') {
      await require('./db.postgres').initSchema();
    }
    const seedResult = await seedIfEmpty();
    if (seedResult.seeded) {
      console.log('✔ สร้างข้อมูลตัวอย่าง (seed data) สำเร็จ พร้อมบัญชีทดลองใช้ 3 บทบาท');
    }
    await repo.backfillCaregiverScores(); // ให้ผู้ดูแลเก่าที่มีงาน/รีวิวอยู่แล้วได้เลเวล+ระดับความเสี่ยงตั้งแต่เปิดเซิร์ฟเวอร์ครั้งแรกหลังอัปเดต
    const { migrated, skipped } = await repo.encryptLegacyIdNumbers(); // เข้ารหัสเลขบัตรเก่าที่ยังเป็นข้อความดิบตามหลัก PDPA
    if (skipped) console.warn('⚠ ยังไม่ได้ตั้งค่า PDPA_ENCRYPTION_KEY — ข้ามการเข้ารหัสเลขบัตรประชาชนเก่า');
    else if (migrated > 0) console.log(`🔒 เข้ารหัสเลขบัตรประชาชนเก่าตามหลัก PDPA แล้ว ${migrated} รายการ`);
  } catch (err) {
    console.error('เกิดข้อผิดพลาดระหว่างงาน startup (seed/backfill/เข้ารหัส):', err.message);
  }
})();

const app = express();

// รันหลัง reverse proxy (Cloudflare Tunnel) จึงต้องเชื่อ header ของ proxy
// เพื่อให้ req.ip / req.secure และการนับ rate limit อ้างอิง IP จริงของผู้ใช้
app.set('trust proxy', true);
app.disable('x-powered-by');   // ไม่บอกโลกว่าเบื้องหลังคือ Express

app.use(securityHeaders);
app.use(cors());

// เส้นทางอัปโหลดเอกสารยืนยันตัวตนรับ base64 จึงต้องผ่อนขนาด body เฉพาะจุดนี้
app.use('/api/verification', express.json({ limit: '12mb' }));
app.use('/api/license', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '256kb' }));   // endpoint อื่นไม่ควรรับ body ใหญ่
app.use('/api', requireJson);

// ---------- ป้องกันการยิงถล่ม (rate limiting) ----------
// ชั้นนอกสุด: จำกัดจำนวน request รวมต่อ IP
app.use('/api', rateLimit({ name: 'global', windowMs: 60_000, max: 300 }));
// endpoint ที่ใช้สร้างบัญชี/เข้าสู่ระบบ โดนยิงบ่อยสุด จึงคุมเข้มกว่า
// ปิดการล็อกบัญชีชั่วคราวหลังล็อกอินผิด (loginGuard) ตามคำขอ ให้ล็อกอินได้ไม่จำกัดจำนวนครั้ง
app.use('/api/auth/login', rateLimit({ name: 'login', windowMs: 15 * 60_000, max: 60 }));
app.use('/api/auth/register', rateLimit({ name: 'register', windowMs: 60 * 60_000, max: 10 }));
app.use('/api/auth/google', rateLimit({ name: 'google', windowMs: 15 * 60_000, max: 30 }));
// อัปโหลดเอกสารยืนยันตัวตนกิน bandwidth/CPU มาก (ภาพ + AI ตรวจ)
app.use('/api/verification/submit', rateLimit({ name: 'verify', windowMs: 60 * 60_000, max: 5 }));
app.use('/api/license/submit', rateLimit({ name: 'license', windowMs: 60 * 60_000, max: 5 }));
// เติมเงิน/ถอนเงิน เป็นธุรกรรมการเงิน จำกัดเข้มกว่า endpoint ทั่วไป กันการยิงถล่มลองสุ่มเลขบัตร/เลขบัญชี
app.use('/api/wallet/topup', rateLimit({ name: 'wallet-topup', windowMs: 60 * 60_000, max: 20 }));
app.use('/api/wallet/withdraw', rateLimit({ name: 'wallet-withdraw', windowMs: 60 * 60_000, max: 20 }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, commissionRate: getCommissionRate() });
});

app.use('/api/auth', authRoutes);
app.use('/api/caregivers', caregiverRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/admin/db', adminDbRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/license', licenseRoutes);
app.use('/api/rules', rulesRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/payment', paymentRoutes);

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'ไม่พบ endpoint นี้' });
  }
  next();
});

app.use((err, req, res, next) => {
  // body ใหญ่เกินกำหนด / JSON ผิดรูปแบบ — ตอบให้ชัดโดยไม่เผยรายละเอียดภายใน
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'ข้อมูลที่ส่งมามีขนาดใหญ่เกินกำหนด' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง' });
  }
  console.error(err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดที่ไม่คาดคิดในระบบ' });
});

// ---------- เสิร์ฟหน้าเว็บที่ build แล้ว 2 ชุดแยกกัน ----------
// /admin/*  -> เว็บแอดมิน (admin/dist)
// /*        -> เว็บผู้ใช้งาน (client/dist)
// การแยก build ทำให้โค้ดของแผงแอดมินไม่ถูกส่งไปให้ผู้ใช้ทั่วไป
// และปิดกั้น /admin ที่ชั้น reverse proxy / firewall ได้ในภายหลัง
const clientDist = path.join(__dirname, '..', 'client', 'dist');
const adminDist = path.join(__dirname, '..', 'admin', 'dist');

const hasAdmin = fs.existsSync(adminDist);
const hasClient = fs.existsSync(clientDist);

if (hasAdmin) {
  app.use('/admin', express.static(adminDist));
  app.get('/admin/*', (req, res) => {
    res.sendFile(path.join(adminDist, 'index.html'));
  });
}

if (hasClient) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res
      .status(200)
      .send(
        'CareLink API กำลังทำงาน แต่ยังไม่พบไฟล์ frontend ที่ build แล้ว\n' +
          'กรุณารัน "npm run build" ก่อน หรือใช้ "npm run dev:client" / "npm run dev:admin" สำหรับโหมดพัฒนา'
      );
  });
}

app.listen(PORT, () => {
  console.log(`\n🌿 CareLink กำลังทำงานที่ http://localhost:${PORT}`);
  console.log(`   เว็บผู้ใช้งาน : http://localhost:${PORT}/${hasClient ? '' : '  (ยังไม่ได้ build)'}`);
  console.log(`   เว็บแอดมิน   : http://localhost:${PORT}/admin${hasAdmin ? '' : '  (ยังไม่ได้ build)'}`);
  console.log(`   ฐานข้อมูล    : ${db.DB_FILE}`);
  console.log(`   ค่าคอมมิชชั่น : ${(getCommissionRate() * 100).toFixed(0)}%\n`);
});
