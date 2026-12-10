// เทมเพลตอีเมลแจ้งเตือน — โทนสีเขียวมิ้นต์/เขียวทีลให้ตรงกับดีไซน์ของเว็บ CareLink
const APP_URL = (process.env.APP_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '');
const TEAL = '#0f766e';
const TEAL_LIGHT = '#f0fdfa';

function baht(n) {
  return Number(n || 0).toLocaleString('th-TH');
}

function thaiDate(dateStr) {
  if (!dateStr) return '';
  try {
    return new Date(dateStr).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

function stars(rating) {
  const n = Math.max(0, Math.min(5, Number(rating) || 0));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

// โครงอีเมลกลาง: หัวเรื่องสี teal + กล่องเนื้อหา + ปุ่ม CTA (ถ้ามี) + ท้ายอีเมล
function wrap({ heading, bodyHtml, ctaLabel, ctaPath }) {
  const ctaHtml = ctaLabel && ctaPath
    ? `<div style="text-align:center;margin:28px 0 8px;">
         <a href="${APP_URL}${ctaPath}" style="background:${TEAL};color:#ffffff;text-decoration:none;
            padding:12px 28px;border-radius:999px;font-weight:600;display:inline-block;">${ctaLabel}</a>
       </div>`
    : '';
  return `
  <div style="background:#f4f6f5;padding:32px 16px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;
                box-shadow:0 1px 4px rgba(0,0,0,0.06);">
      <div style="background:${TEAL};padding:20px 28px;">
        <span style="color:#ffffff;font-size:20px;font-weight:700;">🌿 CareLink แคร์ลิงก์</span>
      </div>
      <div style="padding:28px;">
        <h2 style="margin:0 0 16px;color:#134e4a;font-size:19px;">${heading}</h2>
        <div style="color:#334155;font-size:15px;line-height:1.7;">${bodyHtml}</div>
        ${ctaHtml}
      </div>
      <div style="background:${TEAL_LIGHT};padding:16px 28px;color:#64748b;font-size:12px;line-height:1.6;">
        อีเมลนี้ส่งอัตโนมัติจากระบบ CareLink เพื่อแจ้งความเคลื่อนไหวเกี่ยวกับบัญชีของคุณ
        หากไม่ต้องการรับอีเมลแจ้งเตือน สามารถลบอีเมลออกจากหน้าโปรไฟล์ได้ทุกเมื่อ
      </div>
    </div>
  </div>`;
}

function row(label, value) {
  return `<div style="margin:4px 0;"><strong style="color:#134e4a;">${label}:</strong> ${value}</div>`;
}

const templates = {
  bookingRequested: ({ familyName, date, startTime, hours, amount }) => ({
    subject: `📩 มีคำขอจองใหม่จาก ${familyName}`,
    html: wrap({
      heading: 'มีคำขอจองงานใหม่เข้ามา',
      bodyHtml: `
        <p>คุณได้รับคำขอจองไมโครชิฟต์ใหม่ กรุณาตอบรับหรือปฏิเสธภายในเร็ววัน</p>
        ${row('ครอบครัว', familyName)}
        ${row('วันที่', thaiDate(date))}
        ${row('เวลาเริ่ม', startTime)}
        ${row('จำนวนชั่วโมง', `${hours} ชั่วโมง`)}
        ${row('มูลค่างาน', `${baht(amount)} บาท`)}`,
      ctaLabel: 'ดูรายการจองของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  bookingAutoAccepted: ({ familyName, date, startTime, hours, amount }) => ({
    subject: `🤖 AI ตอบรับงานให้คุณอัตโนมัติแล้ว`,
    html: wrap({
      heading: 'AI ตอบรับงานให้คุณอัตโนมัติ',
      bodyHtml: `
        <p>เนื่องจากบัญชีของคุณผ่านการยืนยันตัวตนแล้ว และตารางเวลาช่วงนี้ยังว่าง
        ระบบจึงตอบรับงานนี้ให้คุณโดยอัตโนมัติ ไม่ต้องกดตอบรับเอง</p>
        ${row('ครอบครัว', familyName)}
        ${row('วันที่', thaiDate(date))}
        ${row('เวลาเริ่ม', startTime)}
        ${row('จำนวนชั่วโมง', `${hours} ชั่วโมง`)}
        ${row('มูลค่างาน', `${baht(amount)} บาท`)}
        <p style="margin-top:16px;">หากมีเหตุขัดข้องไม่สามารถให้บริการได้ กรุณาติดต่อครอบครัวหรือทีมงานโดยเร็ว</p>`,
      ctaLabel: 'ดูรายการจองของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  bookingAccepted: ({ caregiverName, date, startTime, hours }) => ({
    subject: '✅ ผู้ดูแลตอบรับการจองของคุณแล้ว',
    html: wrap({
      heading: 'ผู้ดูแลตอบรับการจองแล้ว',
      bodyHtml: `
        <p>ผู้ดูแลยืนยันการให้บริการตามที่คุณจองไว้เรียบร้อยแล้ว</p>
        ${row('ผู้ดูแล', caregiverName)}
        ${row('วันที่', thaiDate(date))}
        ${row('เวลาเริ่ม', startTime)}
        ${row('จำนวนชั่วโมง', `${hours} ชั่วโมง`)}`,
      ctaLabel: 'ดูรายการจองของฉัน',
      ctaPath: '/family',
    }),
  }),

  bookingDeclined: ({ caregiverName, date, reason }) => ({
    subject: '⚠️ ผู้ดูแลไม่สามารถรับงานนี้ได้',
    html: wrap({
      heading: 'ผู้ดูแลปฏิเสธการจอง',
      bodyHtml: `
        <p>ผู้ดูแล <strong>${caregiverName}</strong> ไม่สามารถรับงานวันที่ ${thaiDate(date)} ได้</p>
        ${reason ? row('เหตุผล', reason) : ''}
        <p>คุณสามารถค้นหาผู้ดูแลท่านอื่นที่ว่างในช่วงเวลาเดียวกันได้ทันที</p>`,
      ctaLabel: 'ค้นหาผู้ดูแลใหม่',
      ctaPath: '/search',
    }),
  }),

  bookingCancelled: ({ familyName, date, reason }) => ({
    subject: '❌ ครอบครัวยกเลิกการจอง',
    html: wrap({
      heading: 'การจองถูกยกเลิก',
      bodyHtml: `
        <p>ครอบครัว <strong>${familyName}</strong> ยกเลิกการจองวันที่ ${thaiDate(date)}</p>
        ${reason ? row('เหตุผล', reason) : ''}`,
      ctaLabel: 'ดูรายการจองของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  bookingCompleted: ({ caregiverName, date, amount }) => ({
    subject: '🎉 บริการเสร็จสิ้นแล้ว พร้อมชำระเงิน',
    html: wrap({
      heading: 'ให้บริการเสร็จสิ้นแล้ว',
      bodyHtml: `
        <p>ผู้ดูแล <strong>${caregiverName}</strong> ทำเครื่องหมายว่าให้บริการวันที่ ${thaiDate(date)} เสร็จสิ้นแล้ว</p>
        ${row('ยอดที่ต้องชำระ', `${baht(amount)} บาท`)}
        <p>กรุณาเข้าสู่ระบบเพื่อยืนยันการชำระเงิน</p>`,
      ctaLabel: 'ชำระเงิน',
      ctaPath: '/family',
    }),
  }),

  paymentReceived: ({ familyName, date, payout }) => ({
    subject: '💰 ได้รับการชำระเงินแล้ว',
    html: wrap({
      heading: 'ครอบครัวชำระเงินเรียบร้อยแล้ว',
      bodyHtml: `
        <p>ครอบครัว <strong>${familyName}</strong> ชำระเงินสำหรับงานวันที่ ${thaiDate(date)} แล้ว</p>
        ${row('ยอดที่คุณจะได้รับ (หลังหักค่าธรรมเนียม)', `${baht(payout)} บาท`)}`,
      ctaLabel: 'ดูรายรับของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  reviewReceived: ({ familyName, rating, comment }) => ({
    subject: `⭐ ได้รับรีวิวใหม่ (${rating}/5)`,
    html: wrap({
      heading: 'คุณได้รับรีวิวใหม่',
      bodyHtml: `
        ${row('จาก', familyName)}
        ${row('คะแนน', `<span style="color:#f59e0b;letter-spacing:2px;">${stars(rating)}</span> (${rating}/5)`)}
        ${row('ความคิดเห็น', `“${comment}”`)}`,
      ctaLabel: 'ดูโปรไฟล์ของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  verificationApproved: () => ({
    subject: '🎉 บัญชีของคุณผ่านการยืนยันตัวตนแล้ว',
    html: wrap({
      heading: 'ยืนยันตัวตนสำเร็จ',
      bodyHtml: `<p>บัญชีของคุณผ่านการตรวจสอบประวัติเรียบร้อยแล้ว ตอนนี้คุณสามารถรับงานจากครอบครัวต่าง ๆ ได้ทันที</p>`,
      ctaLabel: 'ไปที่แดชบอร์ดของฉัน',
      ctaPath: '/caregiver',
    }),
  }),

  verificationRejected: ({ reason }) => ({
    subject: '⚠️ การยืนยันตัวตนไม่ผ่าน กรุณาส่งใหม่',
    html: wrap({
      heading: 'การยืนยันตัวตนไม่ผ่าน',
      bodyHtml: `
        ${row('เหตุผล', reason || 'ไม่ระบุ')}
        <p>กรุณาแก้ไขตามคำแนะนำแล้วส่งเอกสารเข้ามาใหม่อีกครั้ง</p>`,
      ctaLabel: 'ส่งเอกสารใหม่',
      ctaPath: '/caregiver',
    }),
  }),

  accountBanned: ({ reason, until }) => ({
    subject: '🚫 บัญชี CareLink ของคุณถูกระงับการใช้งาน',
    html: wrap({
      heading: 'บัญชีของคุณถูกระงับ',
      bodyHtml: `
        ${row('เหตุผล', reason || 'ไม่ระบุ')}
        ${until
          ? row('ระยะเวลา', `ระงับชั่วคราวถึงวันที่ ${thaiDate(until)} (จะปลดล็อกให้อัตโนมัติเมื่อถึงกำหนด)`)
          : row('ระยะเวลา', 'ระงับถาวร')}
        <p>คุณจะไม่สามารถเข้าสู่ระบบได้จนกว่าจะได้รับการปลดแบน หากคิดว่าเป็นความผิดพลาด กรุณาติดต่อทีมงาน CareLink</p>`,
    }),
  }),

  accountUnbanned: () => ({
    subject: '✅ บัญชี CareLink ของคุณกลับมาใช้งานได้แล้ว',
    html: wrap({
      heading: 'ปลดระงับบัญชีแล้ว',
      bodyHtml: `<p>บัญชีของคุณถูกปลดระงับแล้ว สามารถเข้าสู่ระบบและใช้งาน CareLink ได้ตามปกติ</p>`,
      ctaLabel: 'เข้าสู่ระบบ',
      ctaPath: '/login',
    }),
  }),
};

module.exports = templates;
