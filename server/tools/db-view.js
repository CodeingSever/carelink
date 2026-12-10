#!/usr/bin/env node
// เครื่องมือดูฐานข้อมูลจากบรรทัดคำสั่ง
//
//   npm run db              -> สรุปภาพรวมทั้งหมด
//   npm run db users        -> ดูเฉพาะหมวดที่ต้องการ
//   npm run db "SELECT ..." -> รัน SQL เอง (อ่านอย่างเดียว)

const path = require('path');
const Database = require('node:sqlite').DatabaseSync;

const DB_FILE = path.join(__dirname, '..', 'data', 'carelink.sqlite');

let db;
try {
  db = new Database(DB_FILE, { readOnly: true });
} catch (err) {
  console.error(`\n❌ เปิดฐานข้อมูลไม่ได้: ${DB_FILE}`);
  console.error('   ถ้ายังไม่เคยรันเซิร์ฟเวอร์ ให้รัน "npm start" หนึ่งครั้งก่อนเพื่อสร้างฐานข้อมูล\n');
  process.exit(1);
}

// ---------- ตัวช่วยวาดตาราง ----------
function width(str) {
  // อักษรไทยที่เป็นสระบน/ล่างและวรรณยุกต์ไม่กินความกว้างในการแสดงผล
  return [...String(str)].filter((ch) => !/[ัิ-ฺ็-๎]/.test(ch)).length;
}

function pad(str, len) {
  return String(str) + ' '.repeat(Math.max(0, len - width(str)));
}

function table(rows, title) {
  if (title) console.log(`\n\x1b[1;36m${title}\x1b[0m`);
  if (!rows || rows.length === 0) {
    console.log('  (ไม่มีข้อมูล)');
    return;
  }
  const cols = Object.keys(rows[0]);
  const w = cols.map((c) =>
    Math.max(width(c), ...rows.map((r) => width(r[c] ?? '')))
  );
  const line = (l, m, r) => l + w.map((n) => '─'.repeat(n + 2)).join(m) + r;

  console.log(line('┌', '┬', '┐'));
  console.log('│ ' + cols.map((c, i) => pad(c, w[i])).join(' │ ') + ' │');
  console.log(line('├', '┼', '┤'));
  for (const row of rows) {
    console.log('│ ' + cols.map((c, i) => pad(row[c] ?? '', w[i])).join(' │ ') + ' │');
  }
  console.log(line('└', '┴', '┘'));
}

function q(sql, params = []) {
  return db.prepare(sql).all(...params);
}

// ---------- มุมมองต่าง ๆ ----------
const views = {
  summary() {
    table(
      [
        { ตาราง: 'users (ผู้ใช้)', จำนวน: q('SELECT COUNT(*) n FROM users')[0].n },
        { ตาราง: 'caregiver_profiles (ผู้ดูแล)', จำนวน: q('SELECT COUNT(*) n FROM caregiver_profiles')[0].n },
        { ตาราง: 'bookings (การจอง)', จำนวน: q('SELECT COUNT(*) n FROM bookings')[0].n },
        { ตาราง: 'reviews (รีวิว)', จำนวน: q('SELECT COUNT(*) n FROM reviews')[0].n },
        { ตาราง: 'verification_submissions (คำขอยืนยันตัวตน)', จำนวน: q('SELECT COUNT(*) n FROM verification_submissions')[0].n },
      ],
      '📦 จำนวนข้อมูลในแต่ละตาราง'
    );
    views.money();
    views.bookings();
    views.caregivers();
  },

  users() {
    table(
      q(`SELECT id AS รหัส, role AS บทบาท, name AS ชื่อ, phone AS เบอร์โทร,
                COALESCE(address,'') AS ที่อยู่
         FROM users ORDER BY id`),
      '👥 ผู้ใช้ทั้งหมด'
    );
  },

  bookings() {
    table(
      q(`SELECT b.id AS รหัส,
                f.name AS ครอบครัว,
                c.name AS ผู้ดูแล,
                b.date AS วันที่,
                b.start_time AS เวลา,
                CAST(b.hours AS INT) || ' ชม.' AS ชั่วโมง,
                '฿' || CAST(b.amount AS INT) AS ยอดรวม,
                '฿' || CAST(b.commission AS INT) AS ค่าคอม,
                b.status AS สถานะ
         FROM bookings b
         JOIN users f ON f.id = b.family_id
         JOIN users c ON c.id = b.caregiver_id
         ORDER BY b.created_at DESC`),
      '📅 การจองทั้งหมด'
    );
  },

  caregivers() {
    table(
      q(`SELECT u.name AS ชื่อ,
                u.phone AS เบอร์โทร,
                '฿' || CAST(p.hourly_rate AS INT) AS ราคาต่อชม,
                CASE WHEN p.rating_count > 0
                     THEN p.rating_avg || ' ★ (' || p.rating_count || ')'
                     ELSE 'ยังไม่มีรีวิว' END AS คะแนน,
                COALESCE(p.years_experience,'-') AS ประสบการณ์,
                p.verification_status AS สถานะยืนยัน
         FROM caregiver_profiles p
         JOIN users u ON u.id = p.user_id
         ORDER BY p.rating_avg DESC, p.hourly_rate`),
      '🧑‍⚕️ ผู้ดูแลทั้งหมด'
    );
  },

  reviews() {
    table(
      q(`SELECT c.name AS ผู้ดูแล,
                f.name AS ผู้รีวิว,
                r.rating || ' ★' AS คะแนน,
                r.comment AS ความคิดเห็น
         FROM reviews r
         JOIN users c ON c.id = r.caregiver_id
         JOIN users f ON f.id = r.family_id
         ORDER BY r.created_at DESC`),
      '⭐ รีวิวทั้งหมด'
    );
  },

  verify() {
    table(
      q(`SELECT u.name AS ชื่อบัญชี,
                v.full_name_on_card AS ชื่อบนบัตร,
                substr(v.id_number,1,1) || '-' || substr(v.id_number,2,4) || '-xxxxx-xx-' || substr(v.id_number,13,1) AS เลขบัตร,
                v.status AS สถานะ,
                COALESCE(v.reject_reason,'-') AS เหตุผลที่ปฏิเสธ,
                (SELECT COUNT(*) FROM verification_files WHERE submission_id = v.id) AS ไฟล์
         FROM verification_submissions v
         JOIN users u ON u.id = v.user_id
         ORDER BY v.submitted_at DESC`),
      '🪪 คำขอยืนยันตัวตน (เลขบัตรถูกปิดบัง)'
    );
  },

  money() {
    table(
      q(`SELECT status AS สถานะ,
                COUNT(*) AS จำนวน,
                '฿' || CAST(SUM(amount) AS INT) AS ยอดรวม,
                '฿' || CAST(SUM(commission) AS INT) AS ค่าคอมแพลตฟอร์ม,
                '฿' || CAST(SUM(caregiver_payout) AS INT) AS ผู้ดูแลได้รับ
         FROM bookings GROUP BY status ORDER BY status`),
      '💰 สรุปเงินตามสถานะ'
    );
    const paid = q(
      `SELECT COALESCE(SUM(commission),0) c, COALESCE(SUM(amount),0) a, COALESCE(SUM(hours),0) h
       FROM bookings WHERE status='paid'`
    )[0];
    console.log(
      `  \x1b[1mรายได้จริงที่เก็บได้แล้ว (สถานะ paid):\x1b[0m ค่าคอมมิชชั่น ฿${Math.round(paid.c).toLocaleString()} ` +
        `จากยอดจอง ฿${Math.round(paid.a).toLocaleString()} รวม ${paid.h} ชั่วโมงดูแล`
    );
  },

  tables() {
    const names = q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    for (const { name } of names) {
      const cols = q(`PRAGMA table_info(${name})`);
      table(
        cols.map((c) => ({
          คอลัมน์: c.name,
          ชนิด: c.type,
          ห้ามว่าง: c.notnull ? 'ใช่' : '',
          'PK': c.pk ? '🔑' : '',
        })),
        `🗂  ตาราง ${name}  (${q(`SELECT COUNT(*) n FROM ${name}`)[0].n} แถว)`
      );
    }
  },
};

// ---------- main ----------
const arg = process.argv.slice(2).join(' ').trim();

const ALIASES = {
  '': 'summary', all: 'summary', สรุป: 'summary',
  users: 'users', user: 'users', ผู้ใช้: 'users',
  bookings: 'bookings', booking: 'bookings', การจอง: 'bookings',
  caregivers: 'caregivers', caregiver: 'caregivers', ผู้ดูแล: 'caregivers',
  reviews: 'reviews', review: 'reviews', รีวิว: 'reviews',
  verify: 'verify', verification: 'verify', ยืนยันตัวตน: 'verify',
  money: 'money', เงิน: 'money', รายได้: 'money',
  tables: 'tables', schema: 'tables', โครงสร้าง: 'tables',
};

if (/^\s*select\b/i.test(arg)) {
  // รัน SQL เอง — อนุญาตเฉพาะ SELECT เพื่อกันแก้ข้อมูลพลาด
  try {
    table(q(arg), '🔎 ผลลัพธ์');
  } catch (err) {
    console.error(`\n❌ SQL ผิดพลาด: ${err.message}\n`);
    process.exit(1);
  }
} else if (ALIASES[arg] !== undefined) {
  views[ALIASES[arg]]();
} else {
  console.log(`\n❌ ไม่รู้จักคำสั่ง "${arg}"\n`);
  console.log('ใช้ได้: (ว่าง)=สรุปทั้งหมด, users, bookings, caregivers, reviews, verify, money, tables');
  console.log('หรือใส่ SQL เอง เช่น:  npm run db "SELECT name FROM users WHERE role=\'caregiver\'"\n');
  process.exit(1);
}

console.log();
