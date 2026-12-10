// ตรวจสอบเลขประจำตัวประชาชนไทย 13 หลัก ด้วยสูตร checksum อย่างเป็นทางการ
//
// วิธีคำนวณ: นำหลักที่ 1-12 คูณด้วยน้ำหนัก 13, 12, 11, ..., 2 ตามลำดับ แล้วรวมกัน
// จากนั้น checkDigit = (11 - (ผลรวม % 11)) % 10 ต้องตรงกับหลักที่ 13
//
// หมายเหตุ: การตรวจนี้ยืนยันได้เพียงว่า "รูปแบบเลขถูกต้อง" เท่านั้น
// ไม่ได้ยืนยันว่าเลขนี้มีอยู่จริงหรือเป็นของผู้สมัคร — ต้องให้แอดมินตรวจเอกสารประกอบเสมอ

function normalizeThaiId(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return '';
  return String(input).replace(/[\s-]/g, '');
}

function isValidThaiId(input) {
  const id = normalizeThaiId(input);
  if (!/^\d{13}$/.test(id)) return false;
  // หลักแรกเป็น 0 ไม่มีใช้จริงในระบบทะเบียนราษฎร
  if (id[0] === '0') return false;

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(id[i]) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === Number(id[12]);
}

// คำนวณหลักตรวจสอบจากเลข 12 หลักแรก (ใช้สร้างข้อมูลตัวอย่างที่ถูกต้องตามสูตร)
function thaiIdCheckDigit(first12) {
  const id = normalizeThaiId(first12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(id[i]) * (13 - i);
  }
  return (11 - (sum % 11)) % 10;
}

// ปิดบังเลขบัตรสำหรับแสดงผลทั่วไป: 1-2345-67890-12-3 -> 1-2345-xxxxx-xx-3
function maskThaiId(input) {
  const id = normalizeThaiId(input);
  if (!/^\d{13}$/.test(id)) return '';
  return `${id[0]}-${id.slice(1, 5)}-xxxxx-xx-${id[12]}`;
}

// จัดรูปแบบเต็มสำหรับแอดมินที่มีสิทธิ์ตรวจสอบ: 1-2345-67890-12-3
function formatThaiId(input) {
  const id = normalizeThaiId(input);
  if (!/^\d{13}$/.test(id)) return '';
  return `${id[0]}-${id.slice(1, 5)}-${id.slice(5, 10)}-${id.slice(10, 12)}-${id[12]}`;
}

module.exports = { isValidThaiId, normalizeThaiId, maskThaiId, formatThaiId, thaiIdCheckDigit };
