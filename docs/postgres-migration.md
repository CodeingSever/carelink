# ย้ายฐานข้อมูลไป PostgreSQL — สถานะ

## ✅ Cutover ขึ้น production จริงแล้ว (2026-09-09)

VM production (192.168.64.60) รัน **PostgreSQL 18 จริง** แล้ว ผ่านขั้นตอนทั้งหมด:
1. Backup SQLite เต็ม (checkpoint WAL ก่อน) → `/home/ubuntu/backups/carelink-pre-postgres-*.sqlite`
2. ติดตั้ง PostgreSQL + สร้าง role/database `carelink`
3. รัน `migrate-to-postgres.js` จริง — ย้ายครบทุกตาราง จำนวนแถวตรงกัน 100% (users 13, caregiver_profiles 7, bookings 9, reviews 8, verification_submissions 2 ฯลฯ)
4. **ตรวจสอบการเข้ารหัส PDPA ถอดรหัสตรงกันทุกไบต์** ระหว่าง SQLite ต้นทางกับ PostgreSQL ปลายทาง ก่อนสลับจริง (ใช้ `PDPA_ENCRYPTION_KEY` ตัวเดิม ไม่เปลี่ยน)
5. ตั้ง `DB_DRIVER=postgres` + `DATABASE_URL` ใน `.env` (สำรอง `.env` เดิมไว้ที่ `/home/ubuntu/backups/env-pre-postgres-*.bak`)
6. Restart service, ตรวจ log ไม่มี error, ทดสอบ login/search/admin overview ผ่าน API จริงและผ่าน public tunnel ครบ

ไฟล์ SQLite เดิมยังเก็บไว้ที่ `/home/ubuntu/backups/` บน VM (ตามคำแนะนำ เก็บไว้อย่างน้อย 30 วันก่อนลบ)

VM `CareLink Server` (192.168.64.50) ยังไม่ได้ทำ cutover นี้ — ปัจจุบันไม่ได้ใช้งานอยู่ (VM นี้หยุดทำงาน ไม่ได้เป็นส่วนหนึ่งของ tunnel สาธารณะ)

### หน้า "ฐานข้อมูล" ของแอดมิน + สำรองข้อมูล — พอร์ตให้รองรับ PostgreSQL แล้ว (2026-09-10)

เดิม `server/routes/adminDb.js` (ตัวดูตารางดิบ + SSE real-time + ลบผู้ใช้) และ `POST /api/admin/backup`
ผูกกับ SQLite โดยตรง (`db.raw.prepare`, `PRAGMA table_info`, `db.raw.exec('BEGIN')`, `db.backup()`)
ตอนนี้แก้ให้ทำงานได้ทั้งสอง backend:
- `adminDb.js` มี adapter ภายใน: SQL ใช้ placeholder `?` แล้วแปลงเป็น `$n` อัตโนมัติเมื่อรันบน PostgreSQL,
  introspection คอลัมน์ใช้ `information_schema` แทน `PRAGMA`, ทรานแซกชันการลบใช้ client เฉพาะจาก pool บน PG
  (SQLite ยังใช้ `BEGIN/COMMIT/ROLLBACK` แบบเดิม), มีคิว `serialize()` กันทรานแซกชันการลบทับกันเอง
- `POST /api/admin/backup`: SQLite = `VACUUM INTO` ไฟล์ `.sqlite` เหมือนเดิม, PostgreSQL = `pg_dump` เป็นไฟล์ `.sql`
  (`server/db.postgres.js` เพิ่ม `backup()`)
- `server/index.js`: `startExternalWatch()` (อาศัย `PRAGMA data_version`) รันเฉพาะโหมด SQLite
- ทดสอบครบทั้งสอง backend: ดูตาราง/ค้นหา/เรียงลำดับ, SSE snapshot, ลบผู้ใช้เดี่ยว+หลายคน (cascade), สำรองข้อมูล
  — ผ่านทั้ง SQLite (local) และ PostgreSQL (staging + production)

## สถานะก่อนหน้านี้ (เก็บไว้เป็นบันทึกอ้างอิง)

แอปเคย **ใช้ SQLite เป็นค่าเริ่มต้นเหมือนเดิมทุกประการ** — ไม่มีการเปลี่ยนแปลงพฤติกรรมใด ๆ ต่อระบบที่ทำงานอยู่บน VM จริง
สิ่งที่สร้างไว้ในรอบนั้นเป็น **โครงสร้าง PostgreSQL แบบขนาน (parallel)** ที่ทดสอบแล้วว่าใช้งานได้จริง แต่ยังไม่ได้เชื่อมเข้ากับ
`server/index.js` หรือ route ใด ๆ — เพื่อไม่ให้เสี่ยงต่อระบบ production (ดูบทเรียนจากเหตุการณ์ก่อนหน้านี้ที่การแก้ schema
พลาดจุดเดียวทำให้ทั้งสอง VM ครashลูปมาแล้ว)

### ไฟล์ที่สร้างและทดสอบแล้ว

| ไฟล์ | หน้าที่ | สถานะทดสอบ |
|---|---|---|
| `server/db.postgres.js` | schema PostgreSQL (แปลจาก `server/db.js` ทุกตาราง/ทุกฟิลด์) + connection pool | ✅ สร้างสคีมาสำเร็จบน PostgreSQL 16 ท้องถิ่น |
| `server/repo.postgres.js` | มิเรอร์ฟังก์ชันทั้งหมดของ `server/repo.js` แบบ async (90 ฟังก์ชัน signature ตรงกันทุกตัว) | ✅ ผ่านการทดสอบ 25/25 ข้อ (`server/tools/test-postgres-repo.js`) |
| `server/tools/test-postgres-repo.js` | ทดสอบ end-to-end: users/booking/payment/wallet(atomic)/review/verification(เข้ารหัส)/license/level/risk/push | ✅ ผ่านทั้งหมด รวมถึงทดสอบ rollback ธุรกรรมกระเป๋าเงินเมื่อยอดไม่พอ |
| `server/tools/migrate-to-postgres.js` | ย้ายข้อมูลจริงจาก SQLite → PostgreSQL ทีละตาราง พร้อมตรวจนับแถวให้ตรงกันท้ายสุด | ✅ ทดสอบย้ายข้อมูลตัวอย่างสำเร็จ (รวมถอดรหัส PDPA หลังย้ายได้ค่าตรงเป๊ะ) |

### จุดที่พิสูจน์แล้วว่าถูกต้อง (ไม่ใช่แค่ "เขียนโค้ดไว้")

- ธุรกรรมกระเป๋าเงินแบบอะตอมิก (`applyWalletDelta`) ใช้ `BEGIN/COMMIT/ROLLBACK` ผ่าน client เดียวกันของ `pg` — ทดสอบแล้วว่ายอดเงิน
  **ไม่เปลี่ยนแปลงเลย** เมื่อธุรกรรมถูกปฏิเสธ (ยอดไม่พอ)
- การเข้ารหัส PDPA (`server/utils/crypto.js`) ทำงานเหมือนกันทุกประการไม่ว่าฐานข้อมูลใด เพราะเข้ารหัส/ถอดรหัสเกิดขึ้นใน
  JavaScript layer ไม่ใช่ในตัวฐานข้อมูล — ทดสอบ round-trip ผ่านทั้งสองฐานข้อมูลแล้ว
- FOREIGN KEY / CHECK constraint ที่ SQLite บังคับอยู่แล้ว (`PRAGMA foreign_keys = ON`) ถูกแปลงมาเป็น constraint จริงใน
  PostgreSQL เช่นกัน (ไม่ได้ผ่อนปรนให้หลวมกว่าเดิม)

## สิ่งที่ยังไม่ได้ทำ (ตั้งใจเว้นไว้ — ต้องเป็นขั้นตอนที่ตัดสินใจแยก ไม่ปนกับงานอื่น)

1. **ตัวสลับ driver ใน `server/db.js`/`server/repo.js`** — ตอนนี้ `server/repo.js` (SQLite) ยังเป็น **synchronous function**
   ล้วน ๆ ไม่มี `async`/`await` เลย ในขณะที่ `repo.postgres.js` เป็น async ทั้งหมด (เพราะ `pg` เป็น async-only driver
   ไม่มีทางเลี่ยง) การจะสลับให้เลือก driver ได้ด้วย env var (`DB_DRIVER=postgres`) ต้องทำสองอย่างพร้อมกัน:
   - เปลี่ยน `server/repo.js` ทุกฟังก์ชันให้เป็น `async function` (เพื่อให้เรียกแบบเดียวกันได้ไม่ว่า driver ไหน)
   - เติม `await` หน้าทุกจุดที่เรียก `repo.xxx()` ใน **ทุกไฟล์ route** (`routes/*.js`, `middleware/auth.js` ทั้งหมด
     ประมาณ 10 ไฟล์) — ถ้าพลาดแม้แต่จุดเดียว โค้ดจะไม่ error แต่จะได้ Promise object แทนค่าจริง (เช่น `if (!user)`
     จะไม่มีวันเป็นจริง เพราะ Promise object ไม่ใช่ falsy) ทำให้เกิดบั๊กเงียบที่อันตรายกว่า error ปกติ — เช่น ระบบเช็ค
     แบนอาจไม่ทำงาน
   
   **เหตุผลที่ยังไม่ทำในรอบนี้**: การเปลี่ยนแปลงนี้แตะทุกไฟล์ route โดยไม่มี type-checker ช่วยตรวจ (JavaScript ล้วน)
   ความเสี่ยงสูงกว่าประโยชน์ที่ได้ทันที เมื่อเทียบกับการที่ระบบ production ยังทำงานปกติดีด้วย SQLite อยู่แล้ว — ทำตอนที่
   ตัดสินใจแล้วจริง ๆ ว่าจะย้ายฐานข้อมูล จะปลอดภัยกว่ามาก (ทดสอบ regression เต็มรูปแบบกับ SQLite ก่อน แล้วค่อยเปิด
   `DB_DRIVER=postgres` ทดสอบอีกรอบ)

2. **PostgreSQL บน VM จริง** — ทดสอบเสร็จเฉพาะบน PostgreSQL ท้องถิ่น (Mac) เท่านั้น ยังไม่ได้ติดตั้งบน Ubuntu VM ทั้งสองเครื่อง

3. **การย้ายข้อมูลจริงขึ้น production** — สคริปต์ `migrate-to-postgres.js` พร้อมใช้และทดสอบแล้ว แต่ยังไม่เคยรันกับข้อมูล
   จริงบน VM (ทดสอบด้วยข้อมูลตัวอย่างบนเครื่องนี้เท่านั้น)

## ขั้นตอนแนะนำเมื่อพร้อมจะสลับจริง (ทำทีละขั้น อย่ารวบ)

```bash
# 1) ติดตั้ง PostgreSQL บน VM
sudo apt install postgresql
sudo -u postgres createdb carelink

# 2) แก้ server/repo.js ให้เป็น async ทั้งหมด + เติม await ทุก route (งานแยกต่างหาก ทดสอบเต็มรูปแบบกับ SQLite ก่อน commit)

# 3) เพิ่ม dispatcher ใน server/repo.js:
#    const repo = process.env.DB_DRIVER === 'postgres' ? require('./repo.postgres') : require('./repo.sqlite');
#    module.exports = repo;

# 4) ทดสอบทั้งแอปกับ DB_DRIVER=postgres บนเครื่อง dev ให้ผ่านทุก flow ก่อน (booking, payment, verification, admin)

# 5) ตอน maintenance window บน VM จริง:
DATABASE_URL=postgres://localhost/carelink node server/tools/migrate-to-postgres.js
# ตรวจผลสรุปว่า "ย้ายข้อมูลสำเร็จ จำนวนแถวตรงกันทุกตาราง"

# 6) ตั้ง DB_DRIVER=postgres และ DATABASE_URL ใน .env ของ VM แล้ว restart
sudo systemctl restart carelink

# 7) เฝ้าดู journalctl -u carelink -f สักพักเพื่อความชัวร์ ก่อนลบ SQLite file ทิ้ง (เก็บสำรองไว้อย่างน้อย 30 วัน)
```

## ทำไมถึงทำแบบนี้ (แยกเป็น 2 เฟส แทนที่จะรวบทำทีเดียว)

รอบก่อนหน้านี้เคยเกิดเหตุการณ์ production crash-loop จากการแก้ schema พลาดจุดเดียว (ดู commit/บทสนทนาเรื่อง
`id_number_hash` migration bug) — บทเรียนคือการเปลี่ยนแปลงที่แตะฐานข้อมูล/หลาย route พร้อมกันควรทดสอบให้ครบก่อน
deploy เสมอ ไม่ใช่แก้แล้ว deploy ทันที การสร้าง PostgreSQL backend เป็นโครงสร้างขนานที่ทดสอบจบในตัวเองก่อน (เฟสนี้)
แล้วค่อยทำการ "เชื่อมเข้าจริง" เป็นอีกเฟสหนึ่งที่เตรียมทดสอบ regression เต็มรูปแบบ คือแนวทางที่ปลอดภัยที่สุดสำหรับ
ระบบที่มีผู้ใช้จริงอยู่แล้ว
