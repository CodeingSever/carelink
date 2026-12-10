// ---------- Payment Gateway Adapter ----------
// สลับผู้ให้บริการได้ผ่าน PAYMENT_PROVIDER=mock|omise (ค่าเริ่มต้น mock — จำลอง ไม่ตัดเงินจริง)
// ต้องการใช้จริงกับ Omise: ตั้ง PAYMENT_PROVIDER=omise + OMISE_SECRET_KEY
// (เชื่อม Stripe/2C2P ได้ในรูปแบบเดียวกัน — เพิ่มฟังก์ชัน chargeStripe/charge2c2p แล้วสลับใน charge() ด้านล่าง)
//
// สำคัญ: การใช้งานจริงต้องมีบัญชี merchant ที่ผ่าน KYC กับผู้ให้บริการเองก่อนเสมอ
// โค้ดนี้เป็นแค่ "ท่อเชื่อมต่อ" ที่พร้อมใช้ทันทีที่มี credential จริง

const MODE = process.env.PAYMENT_PROVIDER || 'mock';

/**
 * เรียกเก็บเงิน
 * @param {{amount:number, currency?:string, description?:string, cardToken?:string, metadata?:object}} params
 * @returns {Promise<{success:boolean, transactionId?:string, provider:string, error?:string, raw?:object}>}
 */
async function charge({ amount, currency = 'thb', description, cardToken, metadata }) {
  if (MODE === 'omise') return chargeOmise({ amount, currency, description, cardToken, metadata });
  return chargeMock({ amount, currency, description });
}

function chargeMock({ amount, currency, description }) {
  return {
    success: true,
    transactionId: `mock_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    provider: 'mock',
    amount,
    currency,
    description,
  };
}

// Omise REST API ตรง ๆ ผ่าน fetch (ไม่ต้องติดตั้ง SDK เพิ่ม) — https://www.omise.co/api
// cardToken ต้องมาจาก Omise.js ฝั่งไคลเอนต์ (tokenize บัตรในเบราว์เซอร์ก่อนส่งมาเซิร์ฟเวอร์ ตามมาตรฐาน PCI-DSS
// ห้ามส่งเลขบัตรดิบมาที่เซิร์ฟเวอร์เด็ดขาด)
async function chargeOmise({ amount, currency, description, cardToken, metadata }) {
  const secretKey = process.env.OMISE_SECRET_KEY;
  if (!secretKey) return { success: false, provider: 'omise', error: 'ยังไม่ได้ตั้งค่า OMISE_SECRET_KEY' };
  if (!cardToken) return { success: false, provider: 'omise', error: 'ไม่มี card token (ต้อง tokenize บัตรด้วย Omise.js ฝั่งไคลเอนต์ก่อน)' };

  try {
    const res = await fetch('https://api.omise.co/charges', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        amount: String(Math.round(amount * 100)), // Omise รับหน่วยสตางค์
        currency,
        card: cardToken,
        description: description || '',
        ...(metadata ? { 'metadata[booking_id]': metadata.bookingId || '' } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok || data.object === 'error') {
      return { success: false, provider: 'omise', error: data.message || 'เรียก Omise ไม่สำเร็จ', raw: data };
    }
    return {
      success: !!data.paid,
      provider: 'omise',
      transactionId: data.id,
      cardBrand: data.card?.brand,
      cardLast4: data.card?.last_digits,
      raw: data,
    };
  } catch (err) {
    return { success: false, provider: 'omise', error: `เชื่อมต่อ Omise ไม่สำเร็จ: ${err.message}` };
  }
}

// แปลงชื่อธนาคารไทย (แสดงในฟอร์มถอนเงิน) เป็นรหัส bank_account[brand] ที่ Omise ใช้
const OMISE_BANK_CODES = {
  'กสิกรไทย': 'kbank',
  'ไทยพาณิชย์': 'scb',
  'กรุงเทพ': 'bbl',
  'กรุงไทย': 'ktb',
  'กรุงศรีอยุธยา': 'bay',
  'ทหารไทยธนชาต': 'ttb',
  'ออมสิน': 'gsb',
};

/**
 * โอนเงินออกจากแพลตฟอร์มไปยังบัญชีธนาคารของผู้ดูแล (ถอนเงินจริง)
 * @param {{amount:number, bankName:string, accountName:string, accountNumber:string, description?:string}} params
 * @returns {Promise<{success:boolean, transferId?:string, provider:string, error?:string, raw?:object}>}
 *
 * ⚠️ ข้อควรรู้ก่อนใช้จริง (ไม่ใช่แค่เรื่องเทคนิค):
 * 1) บัญชี Omise มาตรฐานที่ผ่าน KYC เฉย ๆ "โอนเงินไปบัญชีคนอื่นไม่ได้" — ต้องขอเปิดใช้ฟีเจอร์
 *    "Transfer/Recipients" ซึ่งเป็นการสมัครแยกต่างหากสำหรับแพลตฟอร์มที่จ่ายเงินให้บุคคลที่สาม (marketplace payout)
 * 2) การถือเงินลูกค้าไว้ในกระเป๋า (wallet) แล้วโอนต่อให้บุคคลที่สาม เข้าข่ายกิจกรรม e-Money ตาม
 *    พ.ร.บ. ระบบการชำระเงิน พ.ศ. 2560 ของธนาคารแห่งประเทศไทย — เมื่อมีธุรกรรมจริงในระดับที่มีนัยสำคัญ
 *    ควรปรึกษาที่ปรึกษากฎหมาย/ขอใบอนุญาตให้ถูกต้องก่อนเปิดใช้งานจริงกับผู้ใช้จำนวนมาก
 */
async function payout({ amount, bankName, accountName, accountNumber, description }) {
  if (MODE === 'omise') return payoutOmise({ amount, bankName, accountName, accountNumber, description });
  return payoutMock({ amount, bankName, accountName, accountNumber });
}

function payoutMock({ amount, bankName, accountName, accountNumber }) {
  return {
    success: true,
    transferId: `mock_transfer_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    provider: 'mock',
    amount,
    bankName,
    accountName,
    accountNumber,
  };
}

async function payoutOmise({ amount, bankName, accountName, accountNumber, description }) {
  const secretKey = process.env.OMISE_SECRET_KEY;
  if (!secretKey) return { success: false, provider: 'omise', error: 'ยังไม่ได้ตั้งค่า OMISE_SECRET_KEY' };
  const brand = OMISE_BANK_CODES[bankName];
  if (!brand) return { success: false, provider: 'omise', error: `ไม่รองรับธนาคาร "${bankName}" สำหรับโอนเงินจริง` };

  const authHeader = `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`;
  try {
    // ขั้นที่ 1: สร้าง Recipient (ผู้รับเงิน) ผูกกับบัญชีธนาคารของผู้ดูแลคนนี้
    const recipientRes = await fetch('https://api.omise.co/recipients', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: accountName,
        type: 'individual',
        'bank_account[brand]': brand,
        'bank_account[number]': accountNumber,
        'bank_account[name]': accountName,
      }),
    });
    const recipient = await recipientRes.json();
    if (!recipientRes.ok || recipient.object === 'error') {
      return { success: false, provider: 'omise', error: recipient.message || 'สร้าง recipient ไม่สำเร็จ', raw: recipient };
    }

    // ขั้นที่ 2: โอนเงินไปยัง Recipient ที่สร้างไว้
    const transferRes = await fetch('https://api.omise.co/transfers', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        amount: String(Math.round(amount * 100)), // Omise รับหน่วยสตางค์
        recipient: recipient.id,
        ...(description ? { metadata: description } : {}),
      }),
    });
    const transfer = await transferRes.json();
    if (!transferRes.ok || transfer.object === 'error') {
      return { success: false, provider: 'omise', error: transfer.message || 'โอนเงินไม่สำเร็จ', raw: transfer };
    }
    return { success: true, provider: 'omise', transferId: transfer.id, raw: transfer };
  } catch (err) {
    return { success: false, provider: 'omise', error: `เชื่อมต่อ Omise ไม่สำเร็จ: ${err.message}` };
  }
}

// ให้ฝั่งไคลเอนต์รู้ว่าตอนนี้อยู่โหมดจริงหรือจำลอง + คีย์สาธารณะสำหรับ tokenize บัตร (Omise.js)
// publicKey ปลอดภัยที่จะส่งให้ไคลเอนต์เห็นได้ (ตรงข้ามกับ secretKey ที่ต้องเก็บไว้บนเซิร์ฟเวอร์เท่านั้น)
function getPublicConfig() {
  return {
    mode: MODE,
    publicKey: MODE === 'omise' ? (process.env.OMISE_PUBLIC_KEY || null) : null,
  };
}

module.exports = { charge, payout, getPublicConfig, mode: MODE };
