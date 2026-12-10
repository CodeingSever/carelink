// ---------- ตรวจสอบประวัติอาชญากรรม Adapter ----------
// ⚠️ ข้อจำกัดสำคัญ: ไม่มี API สาธารณะให้สมัครใช้เอง ต้องขอผ่านสำนักงานตำรวจแห่งชาติ
// (บริการ "หนังสือรับรองความประพฤติ" ปกติทำผ่านเว็บ/เคาน์เตอร์เป็นรายบุคคล ไม่ใช่ API สำหรับระบบภายนอก
// การเชื่อมต่อระดับองค์กรต้องขอเป็นทางการและมักใช้เวลาดำเนินการนาน)
//
// โค้ดนี้คือ "ท่อเชื่อมต่อ" พร้อมสลับเป็นของจริงทันทีที่มี credential
// สลับได้ผ่าน CRIMINAL_CHECK_PROVIDER=mock|demo|police (ค่าเริ่มต้น mock)
//   mock = ปิดชั้นนี้ไปเลย (available:false) — ค่าเริ่มต้นปลอดภัยสุด ไม่กระทบผลตรวจสอบเดิม
//   demo = จำลองผลว่า "ไม่พบประวัติ" สำหรับสาธิต/นำเสนอ ไม่ใช่ข้อมูลจริงจากสำนักงานตำรวจแห่งชาติ

const MODE = process.env.CRIMINAL_CHECK_PROVIDER || 'mock';

/**
 * ตรวจสอบประวัติอาชญากรรมจากเลขบัตรประชาชน
 * @param {{idNumber:string, fullName:string}} params
 * @returns {Promise<{available:boolean, mode:string, hasRecord?:boolean, reason?:string, raw?:object}>}
 */
async function checkCriminalRecord({ idNumber, fullName }) {
  if (MODE === 'police') return checkPolice({ idNumber, fullName });
  if (MODE === 'demo') {
    return {
      available: true,
      mode: 'demo',
      hasRecord: false,
      reason: 'ผลจำลองเพื่อสาธิต — สมมติว่า "ไม่พบประวัติ" เสมอ ไม่ใช่ข้อมูลจริงจากสำนักงานตำรวจแห่งชาติ',
    };
  }
  return {
    available: false,
    mode: 'mock',
    reason: 'โหมดจำลอง — ยังไม่ได้เชื่อมต่อระบบตรวจประวัติอาชญากรรมจริง (ต้องขอผ่านสำนักงานตำรวจแห่งชาติอย่างเป็นทางการ)',
  };
}

// โครงสร้างนี้เป็นตัวอย่างทั่วไป ต้องปรับตาม spec จริงที่ได้รับตอนขอใช้งานอย่างเป็นทางการ
async function checkPolice({ idNumber, fullName }) {
  const endpoint = process.env.CRIMINAL_CHECK_API_ENDPOINT;
  const apiKey = process.env.CRIMINAL_CHECK_API_KEY;
  if (!endpoint || !apiKey) {
    return { available: false, mode: 'police', reason: 'ยังไม่ได้ตั้งค่า CRIMINAL_CHECK_API_ENDPOINT / CRIMINAL_CHECK_API_KEY' };
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_number: idNumber, full_name: fullName }),
    });
    const data = await res.json();
    if (!res.ok) return { available: false, mode: 'police', reason: data.message || `API ตอบกลับผิดพลาด (HTTP ${res.status})` };
    return { available: true, mode: 'police', hasRecord: !!data.has_record, raw: data };
  } catch (err) {
    return { available: false, mode: 'police', reason: `เรียก API ไม่สำเร็จ: ${err.message}` };
  }
}

module.exports = { checkCriminalRecord, mode: MODE };
