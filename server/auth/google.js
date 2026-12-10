// ตรวจสอบ ID token ของ Google (Sign in with Google)
//
// ใช้ Google Identity Services ซึ่งส่ง ID token เป็น JWT ลงนามด้วย RS256 มาให้
// เราตรวจลายเซ็นเองด้วยกุญแจสาธารณะจาก Google โดย **ไม่ต้องใช้ client secret**
// จึงตั้งค่าได้ง่ายและปลอดภัยกว่า flow ที่ต้องเก็บ secret ไว้ในเซิร์ฟเวอร์
//
// Node รองรับ JWK โดยตรงผ่าน crypto.createPublicKey จึงไม่ต้องเพิ่ม dependency ใด ๆ

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

let jwksCache = { keys: null, expiresAt: 0 };

function getClientId() {
  return (process.env.GOOGLE_CLIENT_ID || '').trim();
}

// แอป iOS ใช้ OAuth client คนละตัวจากเว็บ (ต้องสร้างเป็นชนิด "iOS" แยกต่างหาก
// เพราะ Google ผูก client กับ Bundle ID ไม่ใช่ URL) แต่ยังยืนยันตัวตนกับ
// ผู้ใช้ชุดเดียวกัน — จึงต้องรับ token ที่ aud เป็นได้ทั้งสอง client id นี้
function getIosClientId() {
  return (process.env.GOOGLE_IOS_CLIENT_ID || '').trim();
}

function isEnabled() {
  return getClientId().length > 0;
}

/** ดึงกุญแจสาธารณะของ Google พร้อม cache ตาม Cache-Control ที่ Google ส่งมา */
async function fetchJwks() {
  const now = Date.now();
  if (jwksCache.keys && now < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  const res = await fetch(JWKS_URL);
  if (!res.ok) {
    throw new Error(`ดึงกุญแจสาธารณะจาก Google ไม่สำเร็จ (${res.status})`);
  }
  const body = await res.json();

  // เคารพ max-age ที่ Google กำหนด แต่ไม่ cache สั้นกว่า 5 นาทีหรือนานกว่า 24 ชม.
  const cc = res.headers.get('cache-control') || '';
  const maxAge = Number((cc.match(/max-age=(\d+)/) || [])[1]) || 3600;
  const ttl = Math.min(Math.max(maxAge, 300), 86400) * 1000;

  jwksCache = { keys: body.keys || [], expiresAt: now + ttl };
  return jwksCache.keys;
}

/**
 * ตรวจสอบ ID token จาก Google แล้วคืนข้อมูลผู้ใช้
 * @param {string} idToken
 * @returns {Promise<{sub:string, email:string, emailVerified:boolean, name:string, picture:string}>}
 */
async function verifyGoogleIdToken(idToken) {
  const clientId = getClientId();
  if (!clientId) {
    throw new Error('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID บนเซิร์ฟเวอร์');
  }
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('ไม่พบ token จาก Google');
  }

  // อ่าน header เพื่อหา kid ว่าใช้กุญแจดอกไหนลงนาม
  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded || !decoded.header || !decoded.header.kid) {
    throw new Error('รูปแบบ token จาก Google ไม่ถูกต้อง');
  }

  let keys = await fetchJwks();
  let jwk = keys.find((k) => k.kid === decoded.header.kid);

  // ถ้าไม่เจอ อาจเป็นเพราะ Google หมุนกุญแจแล้ว — ล้าง cache แล้วลองใหม่หนึ่งครั้ง
  if (!jwk) {
    jwksCache = { keys: null, expiresAt: 0 };
    keys = await fetchJwks();
    jwk = keys.find((k) => k.kid === decoded.header.kid);
  }
  if (!jwk) {
    throw new Error('ไม่พบกุญแจสาธารณะที่ตรงกับ token นี้');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });

  let payload;
  try {
    payload = jwt.verify(idToken, publicKey, {
      algorithms: ['RS256'],
      // ต้องเป็น token ที่ออกให้แอปเราเท่านั้น (เว็บหรือแอป iOS อย่างใดอย่างหนึ่ง)
      audience: getIosClientId() ? [clientId, getIosClientId()] : clientId,
      issuer: VALID_ISSUERS,
      clockTolerance: 10,
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new Error('token จาก Google หมดอายุแล้ว กรุณาลองเข้าสู่ระบบใหม่');
    }
    throw new Error('ตรวจสอบ token จาก Google ไม่ผ่าน');
  }

  if (!payload.sub) {
    throw new Error('token จาก Google ไม่มีรหัสผู้ใช้');
  }
  // อีเมลที่ยังไม่ยืนยันใช้ระบุตัวตนไม่ได้
  if (payload.email && payload.email_verified === false) {
    throw new Error('อีเมล Google นี้ยังไม่ได้รับการยืนยัน');
  }

  return {
    sub: payload.sub,
    email: payload.email || '',
    emailVerified: payload.email_verified !== false,
    name: payload.name || payload.email || 'ผู้ใช้ Google',
    picture: payload.picture || '',
  };
}

module.exports = { verifyGoogleIdToken, isEnabled, getClientId, getIosClientId };
