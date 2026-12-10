// ตรวจสอบ access token ของ Facebook (Login with Facebook)
//
// หน้าเว็บใช้ Facebook JS SDK (FB.login) ซึ่งคืน access token ของผู้ใช้กลับมา
// เราส่ง token นั้นมาตรวจที่เซิร์ฟเวอร์ 2 ขั้น:
//   1) debug_token — ยืนยันว่า token นี้ออกให้ "แอปเรา" จริง และยังไม่หมดอายุ (ใช้ app secret)
//   2) /me — ดึง id/ชื่อ/อีเมล/รูป ของผู้ใช้
//
// ต้องตั้งค่า FACEBOOK_APP_ID + FACEBOOK_APP_SECRET จึงจะเปิดใช้งาน (ไม่ตั้ง = ปุ่มไม่ขึ้น)

const GRAPH = 'https://graph.facebook.com/v21.0';

function getAppId() {
  return (process.env.FACEBOOK_APP_ID || '').trim();
}
function getAppSecret() {
  return (process.env.FACEBOOK_APP_SECRET || '').trim();
}
function isEnabled() {
  return getAppId().length > 0 && getAppSecret().length > 0;
}

/**
 * ตรวจสอบ access token จาก Facebook แล้วคืนข้อมูลผู้ใช้
 * @param {string} accessToken  token ของผู้ใช้จาก FB.login
 * @returns {Promise<{id:string, email:string, name:string, picture:string}>}
 */
async function verifyFacebookAccessToken(accessToken) {
  const appId = getAppId();
  const appSecret = getAppSecret();
  if (!appId || !appSecret) {
    throw new Error('ยังไม่ได้ตั้งค่า FACEBOOK_APP_ID / FACEBOOK_APP_SECRET บนเซิร์ฟเวอร์');
  }
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('ไม่พบ token จาก Facebook');
  }

  const appToken = `${appId}|${appSecret}`;

  // 1) ตรวจว่า token ถูกต้องและเป็นของแอปเรา
  let dbg;
  try {
    const res = await fetch(
      `${GRAPH}/debug_token?input_token=${encodeURIComponent(accessToken)}&access_token=${encodeURIComponent(appToken)}`
    );
    dbg = await res.json();
  } catch {
    throw new Error('เชื่อมต่อ Facebook เพื่อตรวจสอบ token ไม่สำเร็จ');
  }
  const d = dbg && dbg.data;
  if (!d || d.is_valid !== true) {
    throw new Error('token จาก Facebook ไม่ถูกต้องหรือหมดอายุแล้ว');
  }
  if (String(d.app_id) !== appId) {
    throw new Error('token นี้ไม่ได้ออกให้แอปนี้');
  }
  if (d.type && d.type !== 'USER') {
    throw new Error('ต้องเป็น token ของผู้ใช้เท่านั้น');
  }

  // 2) ดึงข้อมูลผู้ใช้
  let me;
  try {
    const res = await fetch(
      `${GRAPH}/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(accessToken)}`
    );
    me = await res.json();
  } catch {
    throw new Error('ดึงข้อมูลผู้ใช้จาก Facebook ไม่สำเร็จ');
  }
  if (!me || me.error || !me.id) {
    throw new Error('ดึงข้อมูลผู้ใช้จาก Facebook ไม่สำเร็จ');
  }
  if (String(me.id) !== String(d.user_id)) {
    throw new Error('ข้อมูลผู้ใช้จาก Facebook ไม่สอดคล้องกับ token');
  }

  return {
    id: String(me.id),
    // Facebook อาจไม่คืนอีเมล (ผู้ใช้สมัครด้วยเบอร์โทร หรือไม่อนุญาต) — ไม่ถือว่าผิดพลาด
    email: typeof me.email === 'string' ? me.email.trim() : '',
    name: me.name || 'ผู้ใช้ Facebook',
    picture: me.picture && me.picture.data && me.picture.data.url ? me.picture.data.url : '',
  };
}

module.exports = { verifyFacebookAccessToken, isEnabled, getAppId };
