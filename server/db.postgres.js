// ชั้นข้อมูล PostgreSQL — ใช้เมื่อตั้งค่า DB_DRIVER=postgres (ค่าเริ่มต้นยังเป็น SQLite ใน db.js)
// โครงสร้างตารางแปลจาก server/db.js (SQLite) ให้ตรงกันทุกฟิลด์ ต่างกันแค่ syntax เฉพาะของแต่ละฐานข้อมูล
// (BOOLEAN แทน INTEGER 0/1, TIMESTAMPTZ แทน TEXT วันที่, SERIAL/identity ไม่ใช้เพราะ id เป็น TEXT กำหนดเองอยู่แล้ว)

const { Pool, types } = require('pg');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

// pg แปลง TIMESTAMPTZ/TIMESTAMP เป็น Date object โดยค่าเริ่มต้น แต่โค้ดทั้งแอปเขียนให้ทำงานกับ
// "สตริง ISO" แบบ SQLite (เช่น b.createdAt.slice(0,10)) — จึงบังคับให้ทุกคอลัมน์วันที่คืนเป็นสตริง ISO
// 1184 = timestamptz, 1114 = timestamp — ทำให้ผลลัพธ์ตรงกับ SQLite ทุกจุดโดยไม่ต้องแก้ทีละ field
types.setTypeParser(1184, (v) => (v == null ? null : new Date(v).toISOString()));
types.setTypeParser(1114, (v) => (v == null ? null : new Date(v).toISOString()));

const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// DATABASE_URL แบบมาตรฐาน postgres://user:pass@host:port/dbname
// หรือแยกตัวแปรก็ได้ (PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE — pg อ่านเองอัตโนมัติถ้าไม่ส่ง connectionString)
const pool = new Pool(
  process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : undefined
);

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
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
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    wallet_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
    banned BOOLEAN NOT NULL DEFAULT FALSE,
    ban_reason TEXT,
    banned_until TIMESTAMPTZ,
    banned_at TIMESTAMPTZ,
    banned_by TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL OR facebook_id IS NOT NULL)
  );
  CREATE INDEX IF NOT EXISTS idx_users_google ON users(google_sub);
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

  CREATE TABLE IF NOT EXISTS caregiver_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    skills TEXT NOT NULL DEFAULT '[]',
    hourly_rate DOUBLE PRECISION NOT NULL,
    bio TEXT DEFAULT '',
    years_experience INTEGER,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','approved','rejected')),
    rating_avg DOUBLE PRECISION NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    risk_level TEXT NOT NULL DEFAULT 'unknown' CHECK(risk_level IN ('low','medium','high','unknown')),
    level INTEGER NOT NULL DEFAULT 1,
    level_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    family_id TEXT NOT NULL REFERENCES users(id),
    caregiver_id TEXT NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    hours DOUBLE PRECISION NOT NULL,
    notes TEXT DEFAULT '',
    amount DOUBLE PRECISION NOT NULL,
    commission DOUBLE PRECISION NOT NULL,
    caregiver_payout DOUBLE PRECISION NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    decline_reason TEXT,
    cancel_reason TEXT,
    payment_method TEXT,
    paid_at TIMESTAMPTZ,
    auto_accepted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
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
    created_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reviews_caregiver ON reviews(caregiver_id);

  CREATE TABLE IF NOT EXISTS counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
    family_id TEXT NOT NULL REFERENCES users(id),
    caregiver_id TEXT NOT NULL REFERENCES users(id),
    method TEXT NOT NULL CHECK(method IN ('card','promptpay','wallet')),
    amount DOUBLE PRECISION NOT NULL,
    commission DOUBLE PRECISION NOT NULL,
    caregiver_payout DOUBLE PRECISION NOT NULL,
    card_brand TEXT,
    card_last4 TEXT,
    promptpay_ref TEXT,
    created_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_payments_family ON payments(family_id);
  CREATE INDEX IF NOT EXISTS idx_payments_caregiver ON payments(caregiver_id);

  CREATE TABLE IF NOT EXISTS wallet_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    type TEXT NOT NULL CHECK(type IN ('topup','payment','payout','withdrawal','refund')),
    amount DOUBLE PRECISION NOT NULL,
    balance_after DOUBLE PRECISION NOT NULL,
    booking_id TEXT REFERENCES bookings(id),
    method TEXT,
    reference TEXT,
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id);

  CREATE TABLE IF NOT EXISTS flags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('low','medium','high')),
    detail TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('auto','admin')),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
    created_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    resolved_by TEXT REFERENCES users(id)
  );
  CREATE INDEX IF NOT EXISTS idx_flags_user ON flags(user_id);
  CREATE INDEX IF NOT EXISTS idx_flags_status ON flags(status);

  CREATE TABLE IF NOT EXISTS verification_submissions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    id_number TEXT NOT NULL,
    id_number_hash TEXT,
    full_name_on_card TEXT NOT NULL,
    birth_date TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    reject_reason TEXT,
    submitted_at TIMESTAMPTZ NOT NULL,
    reviewed_at TIMESTAMPTZ,
    reviewed_by TEXT REFERENCES users(id),
    ai_verdict TEXT,
    ai_score DOUBLE PRECISION,
    ai_reasons TEXT,
    ai_model TEXT,
    ai_checked_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_verif_user ON verification_submissions(user_id);
  CREATE INDEX IF NOT EXISTS idx_verif_status ON verification_submissions(status);
  CREATE INDEX IF NOT EXISTS idx_verif_id_hash ON verification_submissions(id_number_hash);

  CREATE TABLE IF NOT EXISTS verification_files (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL REFERENCES verification_submissions(id),
    kind TEXT NOT NULL CHECK(kind IN ('id_card','selfie','selfie_with_id','education_cert')),
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_verif_files_submission ON verification_files(submission_id);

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
    submitted_at TIMESTAMPTZ NOT NULL,
    reviewed_at TIMESTAMPTZ,
    reviewed_by TEXT REFERENCES users(id)
  );
  CREATE INDEX IF NOT EXISTS idx_license_user ON license_submissions(user_id);
  CREATE INDEX IF NOT EXISTS idx_license_status ON license_submissions(status);

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
`;

// migration สำหรับฐานข้อมูลที่สร้างไว้ก่อนมีคอลัมน์ facebook_id (CREATE TABLE IF NOT EXISTS ไม่แก้ตารางเดิม)
// เขียนให้รันซ้ำได้ทุกครั้งที่บูต (idempotent)
const MIGRATIONS_SQL = `
  ALTER TABLE users ADD COLUMN IF NOT EXISTS facebook_id TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_facebook ON users(facebook_id);
  ALTER TABLE users DROP CONSTRAINT IF EXISTS users_check;
  ALTER TABLE users DROP CONSTRAINT IF EXISTS users_login_method;
  ALTER TABLE users ADD CONSTRAINT users_login_method
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL OR facebook_id IS NOT NULL);

  -- ถ่ายบัตร/หน้าแยกกัน: เพิ่มค่า kind 'selfie' (เก็บ 'selfie_with_id' ไว้เผื่อข้อมูลเก่า)
  ALTER TABLE verification_files DROP CONSTRAINT IF EXISTS verification_files_kind_check;
  ALTER TABLE verification_files DROP CONSTRAINT IF EXISTS verification_files_kind_allowed;
  ALTER TABLE verification_files ADD CONSTRAINT verification_files_kind_allowed
    CHECK (kind IN ('id_card','selfie','selfie_with_id','education_cert'));
`;

async function initSchema() {
  await pool.query(SCHEMA_SQL);
  await pool.query(MIGRATIONS_SQL);
}

async function nextId(prefix) {
  const { rows } = await pool.query(
    `INSERT INTO counters (name, value) VALUES ($1, 1)
     ON CONFLICT(name) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
    [prefix]
  );
  return `${prefix}_${rows[0].value}`;
}

async function isEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  return rows[0].n === 0;
}

// สำรองฐานข้อมูล PostgreSQL ทั้งหมดเป็นไฟล์ .sql ด้วย pg_dump (เทียบเท่า db.backup() ของ SQLite)
// ต้องมี pg_dump ในเครื่อง (มากับแพ็กเกจ postgresql-client ซึ่งติดตั้งพร้อม postgresql อยู่แล้ว)
function backup() {
  return new Promise((resolve, reject) => {
    const backupDir = path.join(DATA_DIR, 'backups');
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(backupDir, `carelink-${stamp}.sql`);
    const args = ['--no-owner', '--no-privileges', '--file', target];
    if (process.env.DATABASE_URL) args.push('--dbname', process.env.DATABASE_URL);
    execFile('pg_dump', args, { timeout: 120000 }, (err) => {
      if (err) return reject(new Error(`pg_dump ล้มเหลว: ${err.message}`));
      resolve(target);
    });
  });
}

module.exports = { pool, initSchema, nextId, isEmpty, backup, DATA_DIR, UPLOAD_DIR };
