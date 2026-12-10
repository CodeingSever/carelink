// ตรวจสอบข้อมูลบัตรเครดิต/เดบิตแบบจำลอง (ไม่มีการเชื่อมต่อธนาคารจริง)
//
// หลักการสำคัญ: แม้เป็นระบบจำลอง ก็ยึดแนวทางเดียวกับระบบจริง (PCI DSS) คือ
// "ไม่เก็บหมายเลขบัตรเต็มหรือ CVV ลงฐานข้อมูลเด็ดขาด" — ฟังก์ชันนี้ตรวจสอบแล้ว
// คืนกลับมาแค่ยี่ห้อบัตรกับเลข 4 ตัวท้าย ส่วนหมายเลขเต็ม/CVV จะไม่ถูกส่งต่อหรือบันทึกที่ใดเลย

function luhnValid(digits) {
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function detectBrand(digits) {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'American Express';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover';
  return 'บัตร';
}

/**
 * @param {{number:string, expiry:string, cvv:string, holderName:string}} card
 * @returns {{error:string}|{brand:string, last4:string}}
 */
function validateCardPayment(card) {
  const { number, expiry, cvv, holderName } = card || {};

  if (!holderName || typeof holderName !== 'string' || holderName.trim().length < 2) {
    return { error: 'กรุณากรอกชื่อผู้ถือบัตรให้ถูกต้อง' };
  }

  const digits = typeof number === 'string' ? number.replace(/[\s-]/g, '') : '';
  if (!/^\d{13,19}$/.test(digits)) {
    return { error: 'หมายเลขบัตรต้องเป็นตัวเลข 13-19 หลัก' };
  }
  if (!luhnValid(digits)) {
    return { error: 'หมายเลขบัตรไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง' };
  }

  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(typeof expiry === 'string' ? expiry.trim() : '');
  if (!m) {
    return { error: 'รูปแบบวันหมดอายุไม่ถูกต้อง (MM/YY)' };
  }
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) {
    return { error: 'เดือนหมดอายุของบัตรไม่ถูกต้อง' };
  }
  // บัตรหมดอายุเมื่อพ้นเดือนที่ระบุ (นับสิ้นเดือนนั้นเป็นวันหมดอายุ)
  const firstOfNextMonth = new Date(year, month, 1);
  if (firstOfNextMonth <= new Date()) {
    return { error: 'บัตรใบนี้หมดอายุแล้ว' };
  }

  const brand = detectBrand(digits);
  const cvvLen = brand === 'American Express' ? 4 : 3;
  if (!new RegExp(`^\\d{${cvvLen}}$`).test(typeof cvv === 'string' ? cvv.trim() : '')) {
    return { error: `CVV ต้องเป็นตัวเลข ${cvvLen} หลัก` };
  }

  return { brand, last4: digits.slice(-4) };
}

module.exports = { validateCardPayment, luhnValid, detectBrand };
