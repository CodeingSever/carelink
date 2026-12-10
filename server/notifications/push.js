// ส่ง Push notification จริงผ่านมาตรฐาน Web Push (W3C) — ฟรี ไม่ต้องมีบัญชีบุคคลที่สาม
// ใช้คู่กุญแจ VAPID (Voluntary Application Server Identification) ยืนยันตัวตนเซิร์ฟเวอร์กับ push service ของเบราว์เซอร์เอง
const webpush = require('web-push');
const repo = require('../repo');

function configured() {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

if (configured()) {
  webpush.setVapidDetails(
    `mailto:${process.env.EMAIL_USER || 'admin@carelink.local'}`,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

/**
 * ส่ง push ไปยังทุกอุปกรณ์ที่ผู้ใช้คนนี้เคยสมัครไว้ — "ห้ามโยน error เด็ดขาด" (เหมือน notify.js ฝั่งอีเมล)
 * เพราะเป็นแค่ผลข้างเคียง ต้องไม่ทำให้ request หลักล้มเหลว
 */
async function sendPush(userId, { title, body, url }) {
  if (!configured() || !userId) return;
  const subs = await repo.listPushSubscriptionsByUser(userId);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title, body, url: url || '/' })
        );
      } catch (err) {
        // 404/410 = เบราว์เซอร์ยกเลิกการสมัครรับไปแล้ว (ถอนการติดตั้ง/ล้างข้อมูล) — ลบทิ้งเงียบ ๆ ไม่ต้อง log เป็น error
        if (err.statusCode === 404 || err.statusCode === 410) {
          await repo.deletePushSubscriptionByEndpoint(sub.endpoint);
        } else {
          console.error('push: ส่งแจ้งเตือนล้มเหลว:', err.message);
        }
      }
    })
  );
}

module.exports = { sendPush, configured };
