import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

/** โหลดสคริปต์ Google Identity Services ครั้งเดียว แล้วใช้ซ้ำได้ทุกที่ */
let gsiPromise = null;
function loadGsi() {
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('โหลดสคริปต์ของ Google ไม่สำเร็จ (ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต)'));
    document.head.appendChild(s);
  });
  return gsiPromise;
}

/**
 * ปุ่ม "เข้าสู่ระบบด้วย Google"
 * ซ่อนตัวเองอัตโนมัติถ้าเซิร์ฟเวอร์ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID
 *
 * @param {(payload:{token?:string,user?:object,needsProfile?:boolean,signupToken?:string,suggested?:object})=>void} onSuccess
 * @param {(msg:string)=>void} onError
 */
export default function GoogleSignIn({ onSuccess, onError, text = 'signin_with' }) {
  const holder = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | disabled | error
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      let config;
      try {
        config = await api.get('/auth/google/config');
      } catch {
        if (!cancelled) setState('disabled');
        return;
      }
      if (cancelled) return;

      if (!config.enabled || !config.clientId) {
        setState('disabled');
        return;
      }

      try {
        await loadGsi();
      } catch (err) {
        if (!cancelled) {
          setState('error');
          setMessage(err.message);
        }
        return;
      }
      if (cancelled || !holder.current) return;

      window.google.accounts.id.initialize({
        client_id: config.clientId,
        callback: async (response) => {
          try {
            const res = await api.post('/auth/google', { credential: response.credential });
            onSuccess(res);
          } catch (err) {
            onError?.(err.message);
          }
        },
      });

      window.google.accounts.id.renderButton(holder.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text,
        shape: 'rectangular',
        locale: 'th',
      });
      setState('ready');
    })();

    return () => { cancelled = true; };
  }, [onSuccess, onError, text]);

  // ไม่ได้ตั้งค่าไว้ ก็ไม่ต้องแสดงอะไรเลย เพื่อไม่ให้ผู้ใช้สับสน
  if (state === 'disabled') return null;

  return (
    <div className="google-signin">
      {state === 'loading' && <div className="google-signin-loading">กำลังเตรียมปุ่ม Google...</div>}
      {state === 'error' && <div className="google-signin-error">{message}</div>}
      <div ref={holder} className="google-signin-button" />
      {state === 'ready' && <div className="google-signin-divider"><span>หรือ</span></div>}
    </div>
  );
}
