// ส่งอีเมลแจ้งเตือนผ่าน Gmail SMTP โดยใช้ "รหัสผ่านแอป" (App Password) ของ Gmail
// **ไม่ใช่** OAuth Client Secret และไม่เกี่ยวข้องกับระบบ "เข้าสู่ระบบด้วย Google" (../auth/google.js)
// ที่ตรวจ ID token ผ่าน JWKS เท่านั้น — สองระบบนี้แยกจากกันโดยสิ้นเชิง
//
// วิธีตั้งค่า (ทำครั้งเดียว):
//   1) เปิดการยืนยันตัวตน 2 ขั้นตอนที่บัญชี Gmail ที่จะใช้ส่ง: https://myaccount.google.com/security
//   2) สร้าง "รหัสผ่านแอป": https://myaccount.google.com/apppasswords (เลือกแอป "อื่นๆ" ตั้งชื่อ "CareLink")
//   3) จะได้รหัส 16 หลัก (เช่น "abcd efgh ijkl mnop") — นำไปใส่ EMAIL_APP_PASSWORD ใน .env
//      (ไม่ใช่รหัสผ่านล็อกอิน Gmail จริง จึงเพิกถอนได้โดยไม่กระทบบัญชีหลัก)
let nodemailer;
try {
  // eslint-disable-next-line global-require
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

const EMAIL_USER = process.env.EMAIL_USER || '';
const EMAIL_APP_PASSWORD = process.env.EMAIL_APP_PASSWORD || '';
const EMAIL_FROM_NAME = process.env.EMAIL_FROM_NAME || 'CareLink แคร์ลิงก์';

let transporter = null;

function isEnabled() {
  return !!(nodemailer && EMAIL_USER && EMAIL_APP_PASSWORD);
}

function getTransporter() {
  if (!isEnabled()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: EMAIL_USER, pass: EMAIL_APP_PASSWORD },
    });
  }
  return transporter;
}

/**
 * ส่งอีเมล — ออกแบบให้ "ไม่มีวันโยน error" เพราะการแจ้งเตือนต้องไม่ทำให้
 * การทำงานหลักของระบบ (จอง/รีวิว/ยืนยันตัวตน) ล้มเหลวไปด้วย
 * คืนค่า { ok, error? } เสมอ
 */
async function sendMail({ to, subject, html, text, urgent = false }) {
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    return { ok: false, error: 'no-recipient-email' };
  }
  const t = getTransporter();
  if (!t) {
    return { ok: false, error: 'email-not-configured' };
  }
  try {
    await t.sendMail({
      from: `"${EMAIL_FROM_NAME}" <${EMAIL_USER}>`,
      to,
      // เหตุการณ์เร่งด่วน (เดิมเคยส่ง SMS เพิ่ม) ตอนนี้ใช้หัวอีเมลระดับความสำคัญสูงแทน
      // เพื่อให้เด่นในกล่องจดหมาย/แจ้งเตือนบนมือถือ โดยไม่มีค่าใช้จ่ายเหมือน SMS ผู้ให้บริการจริง
      subject: urgent ? `🚨 ด่วน: ${subject}` : subject,
      html,
      text: text || undefined,
      priority: urgent ? 'high' : undefined,
      headers: urgent ? { 'X-Priority': '1', Importance: 'high' } : undefined,
    });
    return { ok: true };
  } catch (err) {
    console.error('ส่งอีเมลแจ้งเตือนไม่สำเร็จ:', err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = { isEnabled, sendMail };
