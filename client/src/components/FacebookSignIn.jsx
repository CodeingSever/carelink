import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const FB_SDK_SRC = 'https://connect.facebook.net/en_US/sdk.js';
const FB_VERSION = 'v21.0';

let fbPromise = null;
function loadFbSdk(appId) {
  if (fbPromise) return fbPromise;
  fbPromise = new Promise((resolve, reject) => {
    if (window.FB) {
      resolve();
      return;
    }
    window.fbAsyncInit = function () {
      window.FB.init({ appId, version: FB_VERSION, cookie: false, xfbml: false });
      resolve();
    };
    const s = document.createElement('script');
    s.src = FB_SDK_SRC;
    s.async = true;
    s.defer = true;
    s.crossOrigin = 'anonymous';
    s.onerror = () => reject(new Error('โหลดสคริปต์ของ Facebook ไม่สำเร็จ (ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต)'));
    document.head.appendChild(s);
  });
  return fbPromise;
}

/**
 * ปุ่ม "เข้าสู่ระบบด้วย Facebook"
 * ซ่อนตัวเองอัตโนมัติถ้าเซิร์ฟเวอร์ยังไม่ได้ตั้งค่า FACEBOOK_APP_ID / FACEBOOK_APP_SECRET
 *
 * @param {(payload:{token?:string,user?:object,needsProfile?:boolean,signupToken?:string,suggested?:object})=>void} onSuccess
 * @param {(msg:string)=>void} onError
 * @param {string} label ข้อความบนปุ่ม
 */
export default function FacebookSignIn({ onSuccess, onError, label = 'เข้าสู่ระบบด้วย Facebook' }) {
  const [state, setState] = useState('loading'); // loading | ready | disabled | error | working
  const [message, setMessage] = useState('');
  const appIdRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let config;
      try {
        config = await api.get('/auth/facebook/config');
      } catch {
        if (!cancelled) setState('disabled');
        return;
      }
      if (cancelled) return;
      if (!config.enabled || !config.appId) {
        setState('disabled');
        return;
      }
      appIdRef.current = config.appId;
      try {
        await loadFbSdk(config.appId);
        if (!cancelled) setState('ready');
      } catch (err) {
        if (!cancelled) {
          setState('error');
          setMessage(err.message);
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleClick = () => {
    if (!window.FB) return;
    onError?.('');
    setState('working');
    window.FB.login(
      async (response) => {
        if (response.status !== 'connected' || !response.authResponse?.accessToken) {
          setState('ready');
          if (response.status !== 'unknown') onError?.('ยกเลิกการเข้าสู่ระบบด้วย Facebook');
          return;
        }
        try {
          const res = await api.post('/auth/facebook', { accessToken: response.authResponse.accessToken });
          onSuccess(res);
        } catch (err) {
          onError?.(err.message);
        } finally {
          setState('ready');
        }
      },
      { scope: 'public_profile,email' }
    );
  };

  if (state === 'disabled') return null;

  return (
    <div className="facebook-signin">
      {state === 'loading' && <div className="facebook-signin-loading">กำลังเตรียมปุ่ม Facebook...</div>}
      {state === 'error' && <div className="facebook-signin-error">{message}</div>}
      {(state === 'ready' || state === 'working') && (
        <button
          type="button"
          className="btn btn-facebook btn-block"
          onClick={handleClick}
          disabled={state === 'working'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z" />
          </svg>
          <span>{state === 'working' ? 'กำลังเชื่อมต่อ Facebook...' : label}</span>
        </button>
      )}
    </div>
  );
}
