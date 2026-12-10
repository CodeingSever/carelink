// ---------- DOPA (กรมการปกครอง) Identity Verification Adapter ----------
// ⚠️ ข้อจำกัดสำคัญ: DOPA ไม่มี API สาธารณะให้สมัครใช้เองได้
// การเข้าถึงฐานข้อมูลทะเบียนราษฎร์ต้องทำ MOU (บันทึกข้อตกลง) กับกรมการปกครองอย่างเป็นทางการเท่านั้น
// (ธนาคาร/โอเปอเรเตอร์มือถือที่ทำ e-KYC ได้ ใช้ช่องทางนี้) ไม่ใช่สิ่งที่นักพัฒนาทั่วไปสมัครเองผ่านเว็บได้
//
// โค้ดนี้คือ "ท่อเชื่อมต่อ" พร้อมสลับเป็นของจริงทันทีที่มี credential จาก DOPA
// สลับได้ผ่าน IDENTITY_PROVIDER=mock|demo|dopa (ค่าเริ่มต้น mock)
//   mock = ปิดชั้นนี้ไปเลย (available:false) — ค่าเริ่มต้นปลอดภัยสุด ไม่กระทบผลตรวจสอบเดิม
//   demo = จำลองผลตรวจสอบแบบสมจริง (available:true) สำหรับสาธิต/นำเสนอ ไม่ใช่ข้อมูลจริงจาก DOPA
const { isValidThaiId } = require('../utils/thaiId');

const MODE = process.env.IDENTITY_PROVIDER || 'mock';

/**
 * ตรวจสอบเลขบัตรประชาชน + เทียบใบหน้ากับฐานข้อมูลทะเบียนราษฎร์
 * @param {{idNumber:string, fullName:string, birthDate?:string, faceImageBase64?:string}} params
 * @returns {Promise<{available:boolean, mode:string, match?:boolean, faceMatchScore?:number, reason?:string, raw?:object}>}
 */
async function verifyIdCard({ idNumber, fullName, birthDate, faceImageBase64 }) {
  if (MODE === 'dopa') return verifyDopa({ idNumber, fullName, birthDate, faceImageBase64 });
  if (MODE === 'demo') return verifyDemo({ idNumber, fullName });
  return {
    available: false,
    mode: 'mock',
    reason: 'โหมดจำลอง — ยังไม่ได้เชื่อมต่อ DOPA จริง (ต้องทำ MOU กับกรมการปกครองก่อน)',
  };
}

// จำลองผลตรวจสอบเพื่อสาธิต/นำเสนอเท่านั้น — ตรวจแค่รูปแบบเลขบัตร (checksum) และว่ามีชื่อส่งมาหรือไม่
// "match" ไม่ได้แปลว่าเลขนี้มีอยู่จริงในทะเบียนราษฎร์ เป็นเพียงผลจำลองไว้โชว์ flow เท่านั้น
function verifyDemo({ idNumber, fullName }) {
  const validFormat = isValidThaiId(idNumber);
  const hasName = !!(fullName && fullName.trim().length >= 2);
  const match = validFormat && hasName;
  // คะแนนหน้าตรงกันจำลอง อิงจากความยาว/hash ง่าย ๆ ของเลขบัตร ให้ได้ค่าคงที่ต่อคนเดิมเสมอ (ไม่ใช่สุ่มทุกครั้ง)
  const seed = String(idNumber || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0);
  const faceMatchScore = match ? Number((0.88 + (seed % 10) / 100).toFixed(2)) : Number((0.2 + (seed % 20) / 100).toFixed(2));
  return {
    available: true,
    mode: 'demo',
    match,
    faceMatchScore,
    reason: 'ผลจำลองเพื่อสาธิต — ไม่ใช่การตรวจสอบกับฐานข้อมูลทะเบียนราษฎร์จริง (ยังไม่ได้ทำ MOU กับ DOPA)',
  };
}

// โครงสร้าง request/response นี้เป็นตัวอย่างทั่วไปตามรูปแบบ e-KYC มาตรฐาน
// ต้องปรับ endpoint/field ให้ตรงกับ spec จริงที่กรมการปกครองส่งมอบให้ตอนทำ MOU
async function verifyDopa({ idNumber, fullName, birthDate, faceImageBase64 }) {
  const endpoint = process.env.DOPA_API_ENDPOINT;
  const apiKey = process.env.DOPA_API_KEY;
  if (!endpoint || !apiKey) {
    return { available: false, mode: 'dopa', reason: 'ยังไม่ได้ตั้งค่า DOPA_API_ENDPOINT / DOPA_API_KEY' };
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id_number: idNumber,
        full_name: fullName,
        birth_date: birthDate || null,
        face_image_base64: faceImageBase64 || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) return { available: false, mode: 'dopa', reason: data.message || `DOPA API ตอบกลับผิดพลาด (HTTP ${res.status})` };
    return {
      available: true,
      mode: 'dopa',
      match: !!data.match,
      faceMatchScore: typeof data.face_match_score === 'number' ? data.face_match_score : null,
      raw: data,
    };
  } catch (err) {
    return { available: false, mode: 'dopa', reason: `เรียก DOPA API ไม่สำเร็จ: ${err.message}` };
  }
}

module.exports = { verifyIdCard, mode: MODE };
