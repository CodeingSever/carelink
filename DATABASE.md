# 📊 วิธีดูฐานข้อมูล CareLink

ฐานข้อมูลเป็นไฟล์ SQLite ไฟล์เดียวที่ `server/data/carelink.sqlite`

> เครื่อง Mac มีคำสั่ง `sqlite3` ติดมาให้อยู่แล้ว ไม่ต้องติดตั้งอะไรเพิ่ม

---

## วิธีที่ 1: หน้าเว็บแอดมิน (ง่ายที่สุด ไม่ต้องพิมพ์คำสั่ง) ⭐

1. เปิด **http://localhost:4000/admin** แล้วเข้าสู่ระบบด้วยบัญชีแอดมิน
2. คลิกเมนู **🗄️ ฐานข้อมูล** ที่แถบด้านซ้าย

**หน้านี้อัปเดตสดแบบ real-time** — เมื่อมีคนสมัครสมาชิก จอง หรือรีวิว ตัวเลขและตารางจะขยับเองทันทีโดยไม่ต้องรีเฟรช (มีจุดเขียวกะพริบบอกสถานะ และปุ่มหยุดชั่วคราวถ้าอยากอ่านข้อมูลนิ่ง ๆ)

ในหน้านี้ทำได้:

- คลิกเลือกตารางที่ต้องการ (มีตัวเลขบอกจำนวนแถวในแต่ละตาราง)
- **ค้นหา** ข้อความในตารางนั้นได้ทุกคอลัมน์
- **คลิกหัวคอลัมน์เพื่อเรียงลำดับ** (คลิกซ้ำเพื่อสลับมาก↔น้อย)
- **แบ่งหน้า** อัตโนมัติหน้าละ 25 แถว
- กด **🗂 ดูโครงสร้าง** เพื่อดูว่าตารางมีคอลัมน์อะไร ชนิดอะไร คอลัมน์ไหนเป็น Primary Key
- ดู **feed กิจกรรมล่าสุด** ว่าเพิ่ง เพิ่ม/แก้ อะไรในตารางไหน เวลาใด

**ข้อมูลอ่อนไหวถูกปิดบังอัตโนมัติ:** รหัสผ่านแสดงเป็น `••••••••` และเลขบัตรประชาชนแสดงเป็น `1-5099-xxxxx-xx-3`
หน้านี้เป็นแบบ**อ่านอย่างเดียว** แก้ไขหรือลบข้อมูลจากหน้านี้ไม่ได้ จึงปลอดภัยที่จะเปิดดู

---

## วิธีที่ 2: เปิดด้วยคำสั่ง sqlite3

เปิด Terminal แล้วเข้าโฟลเดอร์ฐานข้อมูลก่อน:

```bash
cd "/Users/dev/Desktop/Farm Web/carelink/server/data"
```

### เข้าโหมดโต้ตอบ (พิมพ์คำสั่งได้เรื่อยๆ)

```bash
sqlite3 carelink.sqlite
```

เมื่อเข้ามาแล้วจะเห็น prompt `sqlite>` ให้ตั้งค่าการแสดงผลให้อ่านง่ายก่อน:

```sql
.mode box
.headers on
```

**คำสั่งพื้นฐานในโหมดนี้** (ขึ้นต้นด้วยจุด ไม่ต้องมี `;`)

| คำสั่ง | ความหมาย |
|---|---|
| `.tables` | ดูว่ามีตารางอะไรบ้าง |
| `.schema bookings` | ดูโครงสร้างตาราง bookings (คำสั่ง SQL ที่ใช้สร้าง) |
| `.mode box` | แสดงผลเป็นตารางสวยงาม |
| `.mode json` | แสดงผลเป็น JSON |
| `.headers on` | แสดงชื่อคอลัมน์ |
| `.quit` | ออก |

**ส่วนคำสั่ง SQL ต้องจบด้วย `;` เสมอ** ถ้าลืมใส่ ระบบจะรอต่อบรรทัดเรื่อยๆ (เห็น `...>`) ให้พิมพ์ `;` แล้ว Enter

### รันคำสั่งเดียวจบ (ไม่ต้องเข้าโหมดโต้ตอบ)

```bash
sqlite3 carelink.sqlite -box "SELECT id, role, name, phone FROM users;"
```

---

## วิธีที่ 3: ใช้สคริปต์ในเทอร์มินัล

```bash
cd "/Users/dev/Desktop/Farm Web/carelink"
npm run db
```

จะแสดงสรุปภาพรวมทั้งหมด (จำนวนข้อมูล, การจอง, ผู้ดูแล, รายได้) ในครั้งเดียว

ดูเฉพาะบางส่วน:

```bash
npm run db users      # ผู้ใช้ทั้งหมด
npm run db bookings   # การจองพร้อมชื่อคน
npm run db caregivers # ผู้ดูแล + คะแนน
npm run db reviews    # รีวิว
npm run db verify     # คำขอยืนยันตัวตน
npm run db money      # สรุปรายได้
npm run db tables     # โครงสร้างทุกตาราง
```

รัน SQL เองก็ได้:

```bash
npm run db "SELECT name, phone FROM users WHERE role='caregiver'"
```

---

## วิธีที่ 4: โปรแกรมแยกแบบมีหน้าจอ

เหมาะถ้าอยากคลิกดูข้อมูลเหมือน Excel

- **DB Browser for SQLite** (ฟรี) — https://sqlitebrowser.org
- **TablePlus** (มีเวอร์ชันฟรี) — https://tableplus.com

ติดตั้งแล้วเปิดโปรแกรม → File → Open Database → เลือกไฟล์:

```
/Users/dev/Desktop/Farm Web/carelink/server/data/carelink.sqlite
```

---

## ตารางในระบบ

| ตาราง | เก็บอะไร |
|---|---|
| `users` | ผู้ใช้ทุกบทบาท (family / caregiver / admin) |
| `caregiver_profiles` | ข้อมูลผู้ดูแล: ทักษะ, ค่าบริการ, คะแนน, สถานะยืนยันตัวตน |
| `bookings` | การจองไมโครชิฟต์ + ยอดเงิน + ค่าคอมมิชชั่น + สถานะ |
| `reviews` | รีวิว 1-5 ดาว (1 การจอง = 1 รีวิว) |
| `verification_submissions` | คำขอยืนยันตัวตนด้วยบัตรประชาชน |
| `verification_files` | ข้อมูลไฟล์ภาพเอกสาร (ตัวไฟล์จริงอยู่ใน `server/data/uploads/`) |
| `counters` | ตัวนับสำหรับออกเลข id |

> **หมายเหตุ:** ชื่อคอลัมน์ในฐานข้อมูลเป็น `snake_case` (เช่น `hourly_rate`)
> แต่ในโค้ด JavaScript เป็น `camelCase` (เช่น `hourlyRate`) — ตัวแปลงอยู่ที่ `server/repo.js`

---

## คำสั่ง SQL ที่ใช้บ่อย

### ดูข้อมูลทั้งตาราง
```sql
SELECT * FROM users;
```

### เลือกเฉพาะบางคอลัมน์
```sql
SELECT name, phone FROM users;
```

### กรองข้อมูล (WHERE)
```sql
SELECT name, phone FROM users WHERE role = 'caregiver';
SELECT * FROM bookings WHERE status = 'paid';
SELECT * FROM bookings WHERE amount > 500;
```

### เรียงลำดับ + จำกัดจำนวน
```sql
SELECT * FROM bookings ORDER BY created_at DESC LIMIT 5;
```

### นับจำนวน
```sql
SELECT COUNT(*) FROM bookings;
SELECT status, COUNT(*) FROM bookings GROUP BY status;
```

### รวมยอด
```sql
SELECT SUM(amount) AS ยอดรวม, SUM(commission) AS ค่าคอม
FROM bookings WHERE status = 'paid';
```

### เชื่อมตาราง (JOIN) — ดูการจองพร้อมชื่อคน
```sql
SELECT b.id, f.name AS ครอบครัว, c.name AS ผู้ดูแล, b.amount, b.status
FROM bookings b
JOIN users f ON f.id = b.family_id
JOIN users c ON c.id = b.caregiver_id;
```

### ดูผู้ดูแลพร้อมคะแนน
```sql
SELECT u.name, p.hourly_rate, p.rating_avg, p.verification_status
FROM caregiver_profiles p
JOIN users u ON u.id = p.user_id
ORDER BY p.rating_avg DESC;
```

### ดูรีวิวพร้อมชื่อผู้เขียน
```sql
SELECT c.name AS ผู้ดูแล, f.name AS ผู้รีวิว, r.rating, r.comment
FROM reviews r
JOIN users c ON c.id = r.caregiver_id
JOIN users f ON f.id = r.family_id;
```

---

## ⚠️ ข้อควรระวัง

**1. ไฟล์ `-wal` และ `-shm` อย่าลบ**

ฐานข้อมูลเปิดโหมด WAL จึงมี 3 ไฟล์คู่กัน ข้อมูลล่าสุดอาจยังอยู่ในไฟล์ `-wal`
ถ้าจะคัดลอกฐานข้อมูลไปที่อื่น **ต้องเอาไปทั้ง 3 ไฟล์** หรือใช้คำสั่งสำรองที่ถูกต้อง:

```bash
sqlite3 carelink.sqlite "VACUUM INTO 'สำเนา.sqlite';"
```

หรือกดปุ่ม **"💾 สำรองฐานข้อมูล"** ในเว็บแอดมิน

**2. แก้ข้อมูลตรงในฐานข้อมูลต้องระวัง**

การ `UPDATE` / `DELETE` ตรงๆ จะ**ข้ามกฎทางธุรกิจทั้งหมด** ที่เขียนไว้ในโค้ด
เช่น เปลี่ยน `status` ของ booking เป็น `paid` เองจะไม่มีการคำนวณค่าคอมมิชชั่นใหม่
และการแก้ `rating_avg` เองจะถูกเขียนทับเมื่อมีรีวิวใหม่

ถ้าจะแก้ข้อมูลจริง **ควรทำผ่านหน้าเว็บหรือ API** ส่วนการเปิดดูเฉยๆ (`SELECT`) ปลอดภัย 100%

ถ้าเผลอทำข้อมูลพัง สร้างใหม่ได้เสมอ:

```bash
npm run seed:reset
```

**3. อย่า commit ไฟล์ฐานข้อมูลขึ้น git**

ใน `.gitignore` กันไว้แล้ว เพราะมีข้อมูลส่วนบุคคล (เบอร์โทร, เลขบัตรประชาชน, รหัสผ่านที่เข้ารหัส)
