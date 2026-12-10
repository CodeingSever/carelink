// ตัวสลับ driver ฐานข้อมูล — ค่าเริ่มต้น (ไม่ตั้ง DB_DRIVER หรือ DB_DRIVER=sqlite) ใช้ SQLite เหมือนเดิมทุกประการ
// ตั้ง DB_DRIVER=postgres เพื่อสลับไปใช้ server/repo.postgres.js แทน (ต้องตั้ง DATABASE_URL ด้วย)
// ทั้งสอง driver มี signature ตรงกันทุกฟังก์ชันแบบ async ทั้งหมด (ดู server/repo.sqlite.js / server/repo.postgres.js)
module.exports = process.env.DB_DRIVER === 'postgres'
  ? require('./repo.postgres')
  : require('./repo.sqlite');
