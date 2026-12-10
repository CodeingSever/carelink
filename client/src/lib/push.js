// จัดการสมัคร/ยกเลิกรับ Web Push notification ฝั่งเบราว์เซอร์

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function isPushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function getCurrentSubscription() {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function subscribeToPush(api) {
  if (!isPushSupported()) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนแบบ Push');
  }
  const { publicKey, enabled } = await api.get('/push/vapid-public-key');
  if (!enabled || !publicKey) {
    throw new Error('ระบบแจ้งเตือน Push ยังไม่ได้เปิดใช้งานบนเซิร์ฟเวอร์');
  }

  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('คุณไม่ได้อนุญาตการแจ้งเตือน กรุณาอนุญาตในตั้งค่าเบราว์เซอร์');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  await api.post('/push/subscribe', { subscription: sub.toJSON() });
  return sub;
}

export async function unsubscribeFromPush(api) {
  const sub = await getCurrentSubscription();
  if (!sub) return;
  try {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint });
  } finally {
    await sub.unsubscribe();
  }
}
