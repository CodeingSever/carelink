import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { isPushSupported, getCurrentSubscription, subscribeToPush, unsubscribeFromPush } from '../lib/push';
import Banner from '@shared/components/Banner';

export default function NotificationToggle() {
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!isPushSupported()) {
      setChecked(true);
      return;
    }
    getCurrentSubscription()
      .then((sub) => setSubscribed(!!sub))
      .finally(() => setChecked(true));
  }, []);

  const toggle = async () => {
    setError('');
    setBusy(true);
    try {
      if (subscribed) {
        await unsubscribeFromPush(api);
        setSubscribed(false);
      } else {
        await subscribeToPush(api);
        setSubscribed(true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!checked) return null;

  return (
    <div className="card profile-section">
      <h2>🔔 แจ้งเตือนแบบ Push</h2>
      <p className="dashboard-subtitle">
        รับการแจ้งเตือนทันทีเมื่อมีคำขอจอง ผู้ดูแลตอบรับ ชำระเงินสำเร็จ ฯลฯ — แม้ไม่ได้เปิดหน้าเว็บอยู่
      </p>

      {!isPushSupported() ? (
        <Banner type="warning">เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนแบบ Push</Banner>
      ) : (
        <>
          <Banner type="error" onClose={() => setError('')}>{error}</Banner>
          <button type="button" className="btn btn-primary btn-block" onClick={toggle} disabled={busy}>
            {busy ? 'กำลังดำเนินการ...' : subscribed ? '🔕 ปิดการแจ้งเตือน' : '🔔 เปิดการแจ้งเตือน'}
          </button>
        </>
      )}
    </div>
  );
}
