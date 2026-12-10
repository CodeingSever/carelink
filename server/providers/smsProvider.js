// ---------- SMS Gateway Adapter ----------
// สลับผู้ให้บริการได้ผ่าน SMS_PROVIDER=mock|twilio (ค่าเริ่มต้น mock — พิมพ์ลง log แทนการส่งจริง)
// ใช้จริงกับ Twilio: ตั้ง SMS_PROVIDER=twilio + TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER
// (ผู้ให้บริการไทย เช่น THSMS/Deesmsx ก็เชื่อมแบบเดียวกันได้ — เพิ่มฟังก์ชัน sendThsms แล้วสลับใน sendSms ด้านล่าง)

const MODE = process.env.SMS_PROVIDER || 'mock';

/**
 * ส่ง SMS
 * @param {string} to เบอร์โทรผู้รับ (แนะนำรูปแบบสากล เช่น +66812345678)
 * @param {string} message ข้อความ
 * @returns {Promise<{success:boolean, provider:string, error?:string}>}
 */
async function sendSms(to, message) {
  if (MODE === 'twilio') return sendTwilio(to, message);
  console.log(`📱 [SMS จำลอง] ถึง ${to}: ${message}`);
  return { success: true, provider: 'mock' };
}

async function sendTwilio(to, message) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    return { success: false, provider: 'twilio', error: 'ยังไม่ได้ตั้งค่า Twilio credentials ครบ' };
  }
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: from, Body: message }),
    });
    const data = await res.json();
    if (!res.ok) return { success: false, provider: 'twilio', error: data.message || 'ส่ง SMS ไม่สำเร็จ', raw: data };
    return { success: true, provider: 'twilio', sid: data.sid };
  } catch (err) {
    return { success: false, provider: 'twilio', error: `เชื่อมต่อ Twilio ไม่สำเร็จ: ${err.message}` };
  }
}

module.exports = { sendSms, mode: MODE };
