// ชั้นข้อมูล (data layer) — SQLite จริงผ่าน better-sqlite3
//
// ตารางถูกออกแบบให้ตรงกับ schema เชิงสัมพันธ์มาตรฐาน (users, caregiver_profiles,
// bookings, reviews) พร้อม index บนคอลัมน์ที่ query บ่อย เพื่อให้ย้ายไป PostgreSQL
// ในอนาคตทำได้โดยแทบไม่ต้องแก้ schema (ดูรายละเอียดใน README.md)

const path = require('path');
const fs = require('fs');

try {
  const envFile = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
} catch (err) {
  // ignore
}

// ใช้ node:sqlite ที่ติดมากับ Node.js 22+ โดยตรง
// ข้อดี: ไม่ต้องคอมไพล์ native module (ไม่ต้องมี Python/Xcode) ติดตั้งด้วย npm install ได้ทุกเครื่อง
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'carelink.sqlite');
// เก็บไฟล์เอกสารยืนยันตัวตนไว้นอกโฟลเดอร์ที่เสิร์ฟเป็น static
// เข้าถึงได้เฉพาะผ่าน endpoint ที่ตรวจสิทธิ์แล้วเท่านั้น
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const raw = new DatabaseSync(DB_FILE);
raw.exec('PRAGMA journal_mode = WAL');
raw.exec('PRAGMA foreign_keys = ON');

function initSchema() {
  raw.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('family','caregiver','admin')),
      name TEXT NOT NULL,
      -- phone/password_hash เป็น NULL ได้ เพราะผู้ใช้ที่ล็อกอินด้วย Google ไม่มีทั้งสองอย่าง
      phone TEXT UNIQUE,
      password_hash TEXT,
      email TEXT,
      google_sub TEXT UNIQUE,
      facebook_id TEXT UNIQUE,
      avatar_url TEXT,
      address TEXT DEFAULT '',
      lat REAL,
      lng REAL,
      -- ยอดเงินคงเหลือในกระเป๋าเงิน CareLink (จำลอง) — เติมเงิน/รับรายได้/ถอนเงินผ่านตาราง wallet_transactions
      wallet_balance REAL NOT NULL DEFAULT 0,
      -- ระงับบัญชี (แบน) — แอดมินกดเอง บัญชีที่ถูกแบนล็อกอิน/ใช้ token เดิมไม่ได้ทันที
      -- banned_until = NULL หมายถึงแบนถาวร (จนกว่าแอดมินจะปลดแบน) ถ้ามีค่า = แบนชั่วคราวถึงวันนั้น แล้วปลดให้อัตโนมัติ
      banned INTEGER NOT NULL DEFAULT 0,
      ban_reason TEXT,
      banned_until TEXT,
      banned_at TEXT,
      banned_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      -- ต้องมีอย่างน้อยหนึ่งวิธีเข้าสู่ระบบเสมอ
      CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL OR facebook_id IS NOT NULL)
    );

    CREATE TABLE IF NOT EXISTS caregiver_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      skills TEXT NOT NULL DEFAULT '[]',
      hourly_rate REAL NOT NULL,
      bio TEXT DEFAULT '',
      years_experience INTEGER,
      verified INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','approved','rejected')),
      rating_avg REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      -- ระดับความเสี่ยง คำนวณอัตโนมัติจากคะแนน AI ตรวจตัวตน + ธงที่ถูกปักไว้ + ที่อยู่ครบถ้วนหรือไม่
      risk_level TEXT NOT NULL DEFAULT 'unknown' CHECK(risk_level IN ('low','medium','high','unknown')),
      -- เลเวลผู้ดูแล (1-4) คำนวณอัตโนมัติจากงานที่เสร็จสมบูรณ์ + คะแนนรีวิว + มีใบรับรองผู้ดูแลผู้สูงอายุหรือไม่
      level INTEGER NOT NULL DEFAULT 1,
      level_score REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES users(id),
      caregiver_id TEXT NOT NULL REFERENCES users(id),
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      hours REAL NOT NULL,
      notes TEXT DEFAULT '',
      amount REAL NOT NULL,
      commission REAL NOT NULL,
      caregiver_payout REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      decline_reason TEXT,
      cancel_reason TEXT,
      payment_method TEXT,
      paid_at TEXT,
      -- AI ตอบรับงานให้อัตโนมัติเมื่อผู้ดูแลผ่านการยืนยันตัวตนแล้วและตารางเวลาไม่ชนกัน (ดู server/ai/autoAccept.js)
      auto_accepted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bookings_family ON bookings(family_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_caregiver ON bookings(caregiver_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
      caregiver_id TEXT NOT NULL REFERENCES users(id),
      family_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_caregiver ON reviews(caregiver_id);

    CREATE TABLE IF NOT EXISTS counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    -- ธุรกรรมการชำระเงิน (จำลอง) — 1 การจองมีได้ไม่เกิน 1 รายการชำระเงินที่สำเร็จ
    -- เก็บเฉพาะยี่ห้อบัตร + เลข 4 หลักท้าย ไม่เก็บหมายเลขบัตรเต็มหรือ CVV เด็ดขาด (ดู server/utils/cardValidate.js)
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
      family_id TEXT NOT NULL REFERENCES users(id),
      caregiver_id TEXT NOT NULL REFERENCES users(id),
      method TEXT NOT NULL CHECK(method IN ('card','promptpay','wallet')),
      amount REAL NOT NULL,
      commission REAL NOT NULL,
      caregiver_payout REAL NOT NULL,
      card_brand TEXT,
      card_last4 TEXT,
      promptpay_ref TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payments_family ON payments(family_id);
    CREATE INDEX IF NOT EXISTS idx_payments_caregiver ON payments(caregiver_id);

    -- กระเป๋าเงิน CareLink (จำลอง) — ประวัติทุกการเคลื่อนไหวของยอดเงินคงเหลือ (users.wallet_balance)
    -- topup = เติมเงินเข้ากระเป๋า (family), payment = จ่ายค่าบริการด้วยกระเป๋าเงิน (family, ยอดติดลบ)
    -- payout = ได้รับรายได้จากงานที่จ่ายแล้ว (caregiver), withdrawal = ถอนเงินออกไปบัญชีธนาคาร (caregiver, ยอดติดลบ)
    -- refund = คืนเงินเข้ากระเป๋า
    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL CHECK(type IN ('topup','payment','payout','withdrawal','refund')),
      amount REAL NOT NULL,
      balance_after REAL NOT NULL,
      booking_id TEXT REFERENCES bookings(id),
      method TEXT,
      reference TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id);

    -- ธงที่ปักโดยระบบตรวจจับการทำผิดอัตโนมัติ (หรือแอดมินปักเอง) — ใช้คำนวณระดับความเสี่ยงของผู้ดูแล
    -- ไม่ได้แบนอัตโนมัติ แค่เตือน/ให้คะแนนความเสี่ยงสูงขึ้น แอดมินเป็นคนตัดสินใจแบนเองเสมอ
    CREATE TABLE IF NOT EXISTS flags (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('low','medium','high')),
      detail TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('auto','admin')),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      resolved_by TEXT REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_flags_user ON flags(user_id);
    CREATE INDEX IF NOT EXISTS idx_flags_status ON flags(status);

    -- คำขอยืนยันตัวตนด้วยบัตรประชาชน (1 ผู้ใช้มีได้หลายคำขอ กรณีถูกปฏิเสธแล้วส่งใหม่)
    -- id_number เก็บแบบเข้ารหัส AES-256-GCM ตามหลัก PDPA (ดู server/utils/crypto.js)
    -- id_number_hash เป็น SHA-256 แบบ deterministic ไว้ค้นหา/เช็คเลขบัตรซ้ำโดยไม่ต้องถอดรหัส
    CREATE TABLE IF NOT EXISTS verification_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      id_number TEXT NOT NULL,
      id_number_hash TEXT,
      full_name_on_card TEXT NOT NULL,
      birth_date TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      reject_reason TEXT,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by TEXT REFERENCES users(id),
      ai_verdict TEXT,
      ai_score REAL,
      ai_reasons TEXT,
      ai_model TEXT,
      ai_checked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_verif_user ON verification_submissions(user_id);
    CREATE INDEX IF NOT EXISTS idx_verif_status ON verification_submissions(status);
    -- หมายเหตุ: idx_verif_id_hash (คอลัมน์ id_number_hash) สร้างใน migrate() แทน ไม่ใช่ที่นี่
    -- เพราะฐานข้อมูลเก่าที่มีตาราง verification_submissions อยู่แล้วยังไม่มีคอลัมน์นี้ตอน initSchema() รัน
    -- (CREATE TABLE IF NOT EXISTS เป็น no-op กับตารางเก่า) ต้องรอ ALTER TABLE ใน migrate() เพิ่มคอลัมน์ก่อนเสมอ

    -- ไฟล์เอกสารแนบของแต่ละคำขอ (เก็บเป็นไฟล์บนดิสก์ ไม่เก็บ binary ในฐานข้อมูล)
    CREATE TABLE IF NOT EXISTS verification_files (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES verification_submissions(id),
      kind TEXT NOT NULL CHECK(kind IN ('id_card','selfie','selfie_with_id','education_cert')),
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_verif_files_submission ON verification_files(submission_id);

    -- ใบรับรอง/ใบประกอบวิชาชีพผู้ดูแลผู้สูงอายุ (Elderly Care License) — ไม่บังคับ
    -- ไม่ผ่านก็ยังรับงานได้ตามปกติ ถ้าผ่านจะช่วยดันเลเวลและแสดง badge พิเศษให้ครอบครัวเห็น
    CREATE TABLE IF NOT EXISTS license_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      license_number TEXT NOT NULL,
      issuer TEXT DEFAULT '',
      issued_date TEXT,
      expiry_date TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      reject_reason TEXT,
      file_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by TEXT REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_license_user ON license_submissions(user_id);
    CREATE INDEX IF NOT EXISTS idx_license_status ON license_submissions(status);

    -- การสมัครรับ Push notification (Web Push มาตรฐาน W3C) — 1 ผู้ใช้มีได้หลายอุปกรณ์/เบราว์เซอร์
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
  `);
}

initSchema();

// เพิ่มคอลัมน์ที่มาทีหลังให้ฐานข้อมูลที่สร้างไว้ก่อนแล้ว (idempotent)
function migrate() {
  const bookingCols = new Set(raw.prepare('PRAGMA table_info(bookings)').all().map((c) => c.name));
  if (!bookingCols.has('auto_accepted')) {
    raw.exec('ALTER TABLE bookings ADD COLUMN auto_accepted INTEGER NOT NULL DEFAULT 0');
  }

  const verifCols = new Set(raw.prepare('PRAGMA table_info(verification_submissions)').all().map((c) => c.name));
  const additions = {
    ai_verdict: 'TEXT',
    ai_score: 'REAL',
    ai_reasons: 'TEXT',
    ai_model: 'TEXT',
    ai_checked_at: 'TEXT',
  };
  for (const [name, type] of Object.entries(additions)) {
    if (!verifCols.has(name)) {
      raw.exec(`ALTER TABLE verification_submissions ADD COLUMN ${name} ${type}`);
    }
  }

  // รองรับการเข้าสู่ระบบด้วย Google: ผู้ใช้กลุ่มนี้ไม่มีเบอร์โทรและรหัสผ่าน
  // SQLite เปลี่ยน NOT NULL ด้วย ALTER TABLE ไม่ได้ จึงต้องสร้างตารางใหม่แล้วย้ายข้อมูล
  const userCols = new Set(raw.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!userCols.has('google_sub')) {
    // ต้องปิด foreign_keys ระหว่างสลับตาราง และคำสั่งนี้ใช้ในทรานแซกชันไม่ได้
    raw.exec('PRAGMA foreign_keys = OFF');
    raw.exec(`
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK(role IN ('family','caregiver','admin')),
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        password_hash TEXT,
        email TEXT,
        google_sub TEXT UNIQUE,
        avatar_url TEXT,
        address TEXT DEFAULT '',
        lat REAL,
        lng REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        -- ต้องมีอย่างน้อยหนึ่งวิธีเข้าสู่ระบบเสมอ
        CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)
      );

      INSERT INTO users_new (id, role, name, phone, password_hash, address, lat, lng, created_at, updated_at)
        SELECT id, role, name, phone, password_hash, address, lat, lng, created_at, updated_at FROM users;

      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;

    `);
    raw.exec('PRAGMA foreign_keys = ON');
  }

  // เพิ่มคอลัมน์กระเป๋าเงิน — ต้องเช็คใหม่หลังบล็อกด้านบน เผื่อตาราง users เพิ่งถูกสร้างใหม่ไปแล้ว
  const userColsNow = new Set(raw.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!userColsNow.has('wallet_balance')) {
    raw.exec('ALTER TABLE users ADD COLUMN wallet_balance REAL NOT NULL DEFAULT 0');
  }
  if (!userColsNow.has('banned')) {
    raw.exec(`
      ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN ban_reason TEXT;
      ALTER TABLE users ADD COLUMN banned_at TEXT;
      ALTER TABLE users ADD COLUMN banned_by TEXT;
    `);
  }
  if (!userColsNow.has('banned_until')) {
    raw.exec('ALTER TABLE users ADD COLUMN banned_until TEXT');
  }

  // รองรับการเข้าสู่ระบบด้วย Facebook: ต้องเพิ่มคอลัมน์ facebook_id และแก้ CHECK ให้ยอมรับ
  // บัญชีที่มีแค่ facebook_id (ไม่มีทั้งรหัสผ่านและ google_sub) — SQLite แก้ CHECK ด้วย ALTER ไม่ได้
  // จึงต้องสร้างตารางใหม่แล้วย้ายข้อมูล (แบบเดียวกับตอนเพิ่ม google_sub)
  if (!userColsNow.has('facebook_id')) {
    raw.exec('PRAGMA foreign_keys = OFF');
    raw.exec(`
      CREATE TABLE users_fb_new (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK(role IN ('family','caregiver','admin')),
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        password_hash TEXT,
        email TEXT,
        google_sub TEXT UNIQUE,
        facebook_id TEXT UNIQUE,
        avatar_url TEXT,
        address TEXT DEFAULT '',
        lat REAL,
        lng REAL,
        wallet_balance REAL NOT NULL DEFAULT 0,
        banned INTEGER NOT NULL DEFAULT 0,
        ban_reason TEXT,
        banned_until TEXT,
        banned_at TEXT,
        banned_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL OR facebook_id IS NOT NULL)
      );

      INSERT INTO users_fb_new (id, role, name, phone, password_hash, email, google_sub, avatar_url,
        address, lat, lng, wallet_balance, banned, ban_reason, banned_until, banned_at, banned_by, created_at, updated_at)
        SELECT id, role, name, phone, password_hash, email, google_sub, avatar_url,
          address, lat, lng, wallet_balance, banned, ban_reason, banned_until, banned_at, banned_by, created_at, updated_at FROM users;

      DROP TABLE users;
      ALTER TABLE users_fb_new RENAME TO users;
      CREATE INDEX IF NOT EXISTS idx_users_google ON users(google_sub);
      CREATE INDEX IF NOT EXISTS idx_users_facebook ON users(facebook_id);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    `);
    raw.exec('PRAGMA foreign_keys = ON');
  }

  // เพิ่มคอลัมน์ระดับความเสี่ยง + เลเวลให้ caregiver_profiles ที่สร้างไว้ก่อนแล้ว
  const profileCols = new Set(raw.prepare('PRAGMA table_info(caregiver_profiles)').all().map((c) => c.name));
  if (!profileCols.has('risk_level')) {
    raw.exec("ALTER TABLE caregiver_profiles ADD COLUMN risk_level TEXT NOT NULL DEFAULT 'unknown'");
  }
  if (!profileCols.has('level')) {
    raw.exec(`
      ALTER TABLE caregiver_profiles ADD COLUMN level INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE caregiver_profiles ADD COLUMN level_score REAL NOT NULL DEFAULT 0;
    `);
  }

  // เพิ่มคอลัมน์ hash เลขบัตร (สำหรับเข้ารหัส PDPA) ให้ฐานข้อมูลเก่า
  const verifColsNow = new Set(raw.prepare('PRAGMA table_info(verification_submissions)').all().map((c) => c.name));
  if (!verifColsNow.has('id_number_hash')) {
    raw.exec('ALTER TABLE verification_submissions ADD COLUMN id_number_hash TEXT');
  }
  // สร้าง index แยกไว้นอก if เสมอ (ฐานข้อมูลใหม่มีคอลัมน์นี้จาก initSchema() อยู่แล้ว จึงไม่เข้า if ด้านบนเลย
  // แต่ก็ยังต้องสร้าง index ให้ — ตอนนี้คอลัมน์มีอยู่แน่นอนแล้วไม่ว่าจะมาทางไหน จึงปลอดภัยที่จะสร้างแบบไม่มีเงื่อนไข)
  raw.exec('CREATE INDEX IF NOT EXISTS idx_verif_id_hash ON verification_submissions(id_number_hash)');

  // เปิดให้ payments.method รับค่า 'wallet' ได้ (ฐานข้อมูลเก่ามี CHECK จำกัดแค่ card/promptpay)
  const paymentsSql = raw.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='payments'").get();
  if (paymentsSql && !paymentsSql.sql.includes("'wallet'")) {
    raw.exec('PRAGMA foreign_keys = OFF');
    raw.exec(`
      CREATE TABLE payments_new (
        id TEXT PRIMARY KEY,
        booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
        family_id TEXT NOT NULL REFERENCES users(id),
        caregiver_id TEXT NOT NULL REFERENCES users(id),
        method TEXT NOT NULL CHECK(method IN ('card','promptpay','wallet')),
        amount REAL NOT NULL,
        commission REAL NOT NULL,
        caregiver_payout REAL NOT NULL,
        card_brand TEXT,
        card_last4 TEXT,
        promptpay_ref TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO payments_new SELECT * FROM payments;
      DROP TABLE payments;
      ALTER TABLE payments_new RENAME TO payments;
      CREATE INDEX IF NOT EXISTS idx_payments_family ON payments(family_id);
      CREATE INDEX IF NOT EXISTS idx_payments_caregiver ON payments(caregiver_id);
    `);
    raw.exec('PRAGMA foreign_keys = ON');
  }

  // ถ่ายบัตร/หน้าแยกกัน: เปิดให้ verification_files.kind รับค่า 'selfie' ได้ (เดิมมีแค่ id_card/selfie_with_id)
  const verifFilesSql = raw.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='verification_files'").get();
  if (verifFilesSql && !verifFilesSql.sql.includes("'selfie'")) {
    raw.exec('PRAGMA foreign_keys = OFF');
    raw.exec(`
      CREATE TABLE verification_files_new (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES verification_submissions(id),
        kind TEXT NOT NULL CHECK(kind IN ('id_card','selfie','selfie_with_id')),
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO verification_files_new SELECT * FROM verification_files;
      DROP TABLE verification_files;
      ALTER TABLE verification_files_new RENAME TO verification_files;
      CREATE INDEX IF NOT EXISTS idx_verif_files_submission ON verification_files(submission_id);
    `);
    raw.exec('PRAGMA foreign_keys = ON');
  }

  // เพิ่มใบจบการศึกษาเป็นเอกสารบังคับ: เปิดให้ verification_files.kind รับค่า 'education_cert' ได้
  const verifFilesSql2 = raw.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='verification_files'").get();
  if (verifFilesSql2 && !verifFilesSql2.sql.includes("'education_cert'")) {
    raw.exec('PRAGMA foreign_keys = OFF');
    raw.exec(`
      CREATE TABLE verification_files_new2 (
        id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL REFERENCES verification_submissions(id),
        kind TEXT NOT NULL CHECK(kind IN ('id_card','selfie','selfie_with_id','education_cert')),
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO verification_files_new2 SELECT * FROM verification_files;
      DROP TABLE verification_files;
      ALTER TABLE verification_files_new2 RENAME TO verification_files;
      CREATE INDEX IF NOT EXISTS idx_verif_files_submission ON verification_files(submission_id);
    `);
    raw.exec('PRAGMA foreign_keys = ON');
  }

  // สร้างหลัง migrate เสมอ เพื่อให้แน่ใจว่าคอลัมน์มีอยู่แล้วทั้งฐานข้อมูลใหม่และเก่า
  raw.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_google ON users(google_sub);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_facebook ON users(facebook_id);
  `);
}

migrate();

const nextIdStmt = raw.prepare(
  `INSERT INTO counters (name, value) VALUES (?, 1)
   ON CONFLICT(name) DO UPDATE SET value = value + 1
   RETURNING value`
);

function nextId(prefix) {
  const row = nextIdStmt.get(prefix);
  return `${prefix}_${row.value}`;
}

function isEmpty() {
  const row = raw.prepare('SELECT COUNT(*) AS n FROM users').get();
  return row.n === 0;
}

function backup() {
  const backupDir = path.join(DATA_DIR, 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(backupDir, `carelink-${stamp}.sqlite`);
  // VACUUM INTO สร้างสำเนาฐานข้อมูลที่สมบูรณ์ (รวม WAL ที่ยังไม่ checkpoint) ในคำสั่งเดียว
  raw.prepare('VACUUM INTO ?').run(target);
  return target;
}

module.exports = { raw, nextId, isEmpty, backup, DB_FILE, DATA_DIR, UPLOAD_DIR };
