// เข้ารหัสข้อมูลอ่อนไหวตาม PDPA (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562)
// ใช้ AES-256-GCM (มาตรฐาน authenticated encryption ในตัว Node.js ไม่ต้องติดตั้ง library เพิ่ม)
//
// ข้อมูลอ่อนไหวมากที่สุดในระบบคือ "เลขบัตรประชาชน" — เก็บแบบเข้ารหัสในดิสก์เสมอ
// ถอดรหัสเฉพาะตอนต้องใช้จริง (แสดงผลแบบปิดบัง/ให้ AI ตรวจ/แอดมินตรวจสอบ)
//
// เพราะ IV สุ่มใหม่ทุกครั้งที่เข้ารหัส ค่าที่เข้ารหัสแล้วจะ "ค้นหาด้วย WHERE ตรงตัวไม่ได้"
// จุดที่ต้องเช็คว่าเลขบัตรซ้ำ (isIdNumberTaken) จึงต้องใช้ hash แยกต่างหาก (deterministic) คู่กัน — ดู repo.js

const crypto = require('crypto');

const ALGO = 'aes-256-gcm';

function getKey() {
  const raw = process.env.PDPA_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('ไม่ได้ตั้งค่า PDPA_ENCRYPTION_KEY — ต้องตั้งค่าก่อนเก็บ/อ่านข้อมูลอ่อนไหว');
  }
  // รองรับทั้งคีย์แบบ base64 32 byte (แนะนำ, สร้างด้วย: openssl rand -base64 32)
  // และข้อความธรรมดา (จะ hash ด้วย sha256 ให้ได้ความยาว 32 byte เสมอ เผื่อผู้ใช้ตั้งค่าแบบง่าย)
  try {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 32) return buf;
  } catch {
    /* ตกไปใช้ sha256 ด้านล่าง */
  }
  return crypto.createHash('sha256').update(raw).digest();
}

/** เข้ารหัสข้อความ -> คืนสตริงรูปแบบ "iv:authTag:ciphertext" (แต่ละส่วนเป็น base64) */
function encrypt(plainText) {
  if (plainText == null) return null;
  const key = getKey();
  const iv = crypto.randomBytes(12); // 96-bit IV ตามมาตรฐานของ GCM
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/** ถอดรหัส — ถ้าค่าที่ให้มาไม่ใช่รูปแบบที่เข้ารหัสไว้ (ข้อมูลเก่าก่อนเปิดใช้ฟีเจอร์นี้) จะคืนค่าดิบกลับไปเฉย ๆ */
function decrypt(payload) {
  if (payload == null) return null;
  const parts = String(payload).split(':');
  if (parts.length !== 3) return payload;
  const [ivB64, tagB64, dataB64] = parts;
  try {
    const key = getKey();
    const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null; // คีย์ผิด หรือข้อมูลถูกแก้ไข/เสียหาย
  }
}

/** ค่า hash แบบ deterministic (คงที่ทุกครั้งสำหรับข้อความเดียวกัน) ไว้ค้นหา/เช็คซ้ำ โดยไม่ต้องถอดรหัส */
function hashForLookup(plainText) {
  if (plainText == null) return null;
  return crypto.createHash('sha256').update(String(plainText)).digest('hex');
}

module.exports = { encrypt, decrypt, hashForLookup };
