// AI ตอบรับงานอัตโนมัติ — เปิดใช้งานให้ผู้ดูแลทุกคนที่ผ่านการยืนยันตัวตนแล้วโดยอัตโนมัติ
// (ไม่ต้องตั้งค่าเพิ่ม เพราะการจองจะสร้างได้ก็ต่อเมื่อผู้ดูแล verificationStatus === 'approved' อยู่แล้ว
//  ดู server/routes/bookings.js จุดตรวจก่อนสร้างการจอง)
//
// เกณฑ์ตัดสิน: "ตารางเวลาต้องไม่ชนกัน" กับงานที่ผู้ดูแลรับไว้แล้ว (status = 'accepted') ในวันเดียวกัน
// ถ้าไม่ชน -> ตอบรับให้ทันที (status ข้าม 'pending' ไปเป็น 'accepted' เลย)
// ถ้าชน -> ปล่อยเป็น 'pending' ให้ผู้ดูแลตัดสินใจเองตามปกติ (เช่น อาจเลือกปฏิเสธงานเดิมแล้วรับงานใหม่แทน)
//
// เป็นตรรกะที่กำหนดผลลัพธ์ได้แน่นอน (deterministic) โดยเจตนา — ไม่ใช้ LLM ตัดสินเรื่องตารางเวลา
// เพราะเป็นการคำนวณช่วงเวลาซ้อนทับกันตรงไปตรงมา ไม่จำเป็นต้องใช้ AI ที่มีค่าใช้จ่าย/มีโอกาสผิดพลาด
const repo = require('../repo');

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

/**
 * ตรวจว่าช่วงเวลาที่ขอจอง (date + startTime + hours) ชนกับงานที่ผู้ดูแลคนนี้รับไว้แล้วหรือไม่
 * @returns {boolean} true ถ้าชนกับงานที่มีอยู่แล้วอย่างน้อย 1 งาน
 */
async function hasScheduleConflict({ caregiverId, date, startTime, hours, excludeBookingId }) {
  const startMin = timeToMinutes(startTime);
  const endMin = startMin + hours * 60;
  const existing = await repo.listAcceptedBookingsForCaregiverOnDate(caregiverId, date);
  return existing.some((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    const bStart = timeToMinutes(b.startTime);
    const bEnd = bStart + b.hours * 60;
    // สองช่วงเวลาทับกันเมื่อ start1 < end2 และ start2 < end1
    return startMin < bEnd && bStart < endMin;
  });
}

/**
 * ตัดสินใจว่าควรตอบรับงานให้อัตโนมัติหรือไม่
 * @returns {Promise<{autoAccept: boolean, reason: string}>}
 */
async function decide({ caregiverId, date, startTime, hours }) {
  const conflict = await hasScheduleConflict({ caregiverId, date, startTime, hours });
  if (conflict) {
    return { autoAccept: false, reason: 'ตารางเวลาชนกับงานที่รับไว้แล้ว ต้องให้ผู้ดูแลตัดสินใจเอง' };
  }
  return { autoAccept: true, reason: 'ผ่านการยืนยันตัวตนแล้วและตารางเวลาว่าง จึงตอบรับให้อัตโนมัติ' };
}

module.exports = { decide, hasScheduleConflict };
