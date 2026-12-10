// ย้ายข้อมูลจริงทั้งหมดจาก SQLite (การใช้งานปัจจุบัน) ไปยัง PostgreSQL
// ไม่แก้ไข/ลบข้อมูลต้นทาง (อ่านอย่างเดียว) — ปลอดภัยที่จะรันซ้ำได้ (idempotent: ใช้ ON CONFLICT DO NOTHING)
//
// วิธีรัน (ตัวอย่างย้ายเข้าฐานทดสอบท้องถิ่นก่อน):
//   DATABASE_URL=postgres://localhost/carelink_test node server/tools/migrate-to-postgres.js
//
// ก่อนย้ายขึ้น production จริง ให้:
//   1) ติดตั้ง PostgreSQL บน VM (หรือใช้ managed DB)
//   2) ตั้ง DATABASE_URL ให้ชี้ไปฐานข้อมูลจริงบน VM
//   3) รันสคริปต์นี้ครั้งเดียวตอน maintenance window (หยุดรับ request ชั่วคราว เพื่อไม่ให้ข้อมูลเปลี่ยนระหว่างย้าย)
//   4) ตรวจนับแถวแต่ละตารางให้ตรงกันระหว่าง SQLite กับ PostgreSQL (สคริปต์พิมพ์สรุปให้ท้ายสุด)
//   5) ตั้ง DB_DRIVER=postgres แล้วค่อย restart แอป (การสลับ driver จริงต้องมีโค้ด dispatcher ใน db.js/repo.js เพิ่มก่อน — ดู docs/postgres-migration.md)

const path = require('path');
const dbSqlite = require(path.join(__dirname, '..', 'db'));
const dbpg = require(path.join(__dirname, '..', 'db.postgres'));

const TABLES = [
  { name: 'users', cols: ['id','role','name','phone','password_hash','email','google_sub','avatar_url','address','lat','lng','wallet_balance','banned','ban_reason','banned_until','banned_at','banned_by','created_at','updated_at'], bool: ['banned'] },
  { name: 'caregiver_profiles', cols: ['user_id','skills','hourly_rate','bio','years_experience','verified','verification_status','rating_avg','rating_count','risk_level','level','level_score','created_at','updated_at'], bool: ['verified'] },
  { name: 'bookings', cols: ['id','family_id','caregiver_id','date','start_time','hours','notes','amount','commission','caregiver_payout','status','decline_reason','cancel_reason','payment_method','paid_at','auto_accepted','created_at','updated_at'], bool: ['auto_accepted'] },
  { name: 'reviews', cols: ['id','booking_id','caregiver_id','family_id','rating','comment','created_at'] },
  { name: 'counters', cols: ['name','value'] },
  { name: 'payments', cols: ['id','booking_id','family_id','caregiver_id','method','amount','commission','caregiver_payout','card_brand','card_last4','promptpay_ref','created_at'] },
  { name: 'wallet_transactions', cols: ['id','user_id','type','amount','balance_after','booking_id','method','reference','note','created_at'] },
  { name: 'flags', cols: ['id','user_id','type','severity','detail','source','status','created_at','resolved_at','resolved_by'] },
  { name: 'verification_submissions', cols: ['id','user_id','id_number','id_number_hash','full_name_on_card','birth_date','status','reject_reason','submitted_at','reviewed_at','reviewed_by','ai_verdict','ai_score','ai_reasons','ai_model','ai_checked_at'] },
  { name: 'verification_files', cols: ['id','submission_id','kind','file_name','mime_type','size_bytes','created_at'] },
  { name: 'license_submissions', cols: ['id','user_id','license_number','issuer','issued_date','expiry_date','status','reject_reason','file_name','mime_type','size_bytes','submitted_at','reviewed_at','reviewed_by'] },
  { name: 'push_subscriptions', cols: ['id','user_id','endpoint','p256dh','auth','created_at'] },
];

// ตารางที่ต้องย้ายก่อนตารางอื่น (ผู้ถูกอ้างอิงด้วย FOREIGN KEY ต้องมาก่อนผู้ที่อ้างอิงถึง)
// ลำดับด้านบนใน TABLES จัดไว้ให้ถูกต้องตามนี้แล้ว (users -> caregiver_profiles -> bookings -> ...)

function toPgValue(val, colName, boolCols) {
  if (boolCols && boolCols.includes(colName)) return !!val; // SQLite เก็บ 0/1, Postgres ต้องการ true/false จริง
  return val;
}

async function migrateTable(table) {
  const rows = dbSqlite.raw.prepare(`SELECT * FROM ${table.name}`).all();
  if (rows.length === 0) {
    console.log(`  ${table.name}: ไม่มีข้อมูล (ข้าม)`);
    return { table: table.name, count: 0 };
  }

  const placeholders = table.cols.map((_, i) => `$${i + 1}`).join(',');
  const conflictCol = table.cols[0]; // คอลัมน์แรกคือ primary/unique key เสมอในลิสต์ด้านบน
  const sql = `INSERT INTO ${table.name} (${table.cols.join(',')}) VALUES (${placeholders})
               ON CONFLICT (${conflictCol}) DO NOTHING`;

  let migrated = 0;
  for (const row of rows) {
    const values = table.cols.map((c) => toPgValue(row[c], c, table.bool));
    const result = await dbpg.pool.query(sql, values);
    if (result.rowCount > 0) migrated += 1;
  }
  console.log(`  ${table.name}: ${migrated}/${rows.length} แถวถูกย้าย (ที่เหลือมีอยู่แล้ว/ถูก ON CONFLICT ข้าม)`);
  return { table: table.name, count: migrated, total: rows.length };
}

async function verifyCounts() {
  console.log('\n🔍 ตรวจนับแถวเปรียบเทียบ SQLite <-> PostgreSQL...');
  let allMatch = true;
  for (const table of TABLES) {
    const sqliteCount = dbSqlite.raw.prepare(`SELECT COUNT(*) AS n FROM ${table.name}`).get().n;
    const { rows } = await dbpg.pool.query(`SELECT COUNT(*)::int AS n FROM ${table.name}`);
    const pgCount = rows[0].n;
    const match = sqliteCount === pgCount;
    if (!match) allMatch = false;
    console.log(`  ${match ? '✅' : '❌'} ${table.name}: SQLite=${sqliteCount} PostgreSQL=${pgCount}`);
  }
  return allMatch;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('❌ ต้องตั้งค่า DATABASE_URL ก่อนรัน (เช่น DATABASE_URL=postgres://localhost/carelink_test)');
    process.exit(1);
  }

  console.log(`📂 ต้นทาง (SQLite): ${dbSqlite.DB_FILE}`);
  console.log(`📂 ปลายทาง (PostgreSQL): ${process.env.DATABASE_URL}\n`);

  console.log('🔧 กำลังสร้างสคีมาปลายทาง (ถ้ายังไม่มี)...');
  await dbpg.initSchema();

  console.log('\n📦 กำลังย้ายข้อมูลทีละตาราง (เรียงตามลำดับ FOREIGN KEY)...');
  const results = [];
  for (const table of TABLES) {
    results.push(await migrateTable(table));
  }

  const allMatch = await verifyCounts();

  console.log(`\n${'='.repeat(50)}`);
  if (allMatch) {
    console.log('✅ ย้ายข้อมูลสำเร็จ จำนวนแถวตรงกันทุกตาราง');
  } else {
    console.log('⚠️  จำนวนแถวไม่ตรงกันในบางตาราง — กรุณาตรวจสอบก่อนสลับไปใช้ PostgreSQL จริง');
  }
  console.log('='.repeat(50));

  await dbpg.pool.end();
  process.exit(allMatch ? 0 : 1);
}

main().catch(async (err) => {
  console.error('\n💥 เกิดข้อผิดพลาดระหว่างย้ายข้อมูล:', err);
  try { await dbpg.pool.end(); } catch { /* ignore */ }
  process.exit(1);
});
