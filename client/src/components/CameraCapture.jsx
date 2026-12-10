import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * ถ่ายภาพจากกล้องของอุปกรณ์โดยตรงบนหน้าเว็บ (ไม่ต้องเลือกไฟล์)
 *
 * ใช้ getUserMedia ซึ่งเบราว์เซอร์บังคับว่าต้องเป็น HTTPS หรือ localhost เท่านั้น
 * (เว็บนี้เปิดผ่าน Cloudflare Tunnel ที่เป็น https อยู่แล้ว จึงใช้งานได้)
 *
 * @param {(dataUrl:string)=>void} onCapture ส่งภาพกลับเป็น data URL (image/jpeg)
 * @param {()=>void} onCancel
 * @param {'user'|'environment'} defaultFacing กล้องหน้า/กล้องหลัง
 */
export default function CameraCapture({ onCapture, onCancel, defaultFacing = 'user' }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState(defaultFacing);
  const [state, setState] = useState('starting'); // starting | ready | error
  const [error, setError] = useState('');
  const [shot, setShot] = useState(null);
  const [hasMultipleCams, setHasMultipleCams] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async (mode) => {
    stop();
    setState('starting');
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('error');
      setError('เบราว์เซอร์นี้ไม่รองรับการใช้กล้อง กรุณาเลือกไฟล์ภาพแทน');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setState('ready');
      // ตรวจว่ามีกล้องมากกว่า 1 ตัวไหม เพื่อแสดงปุ่มสลับกล้อง
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        setHasMultipleCams(devices.filter((d) => d.kind === 'videoinput').length > 1);
      } catch { /* ไม่สำคัญ ถ้าอ่านไม่ได้ก็ซ่อนปุ่มสลับ */ }
    } catch (err) {
      setState('error');
      // แปลง error ของเบราว์เซอร์เป็นข้อความที่ผู้ใช้เข้าใจได้
      const map = {
        NotAllowedError: 'คุณไม่ได้อนุญาตให้ใช้กล้อง กรุณากดอนุญาตในเบราว์เซอร์แล้วลองใหม่',
        NotFoundError: 'ไม่พบกล้องบนอุปกรณ์นี้',
        NotReadableError: 'กล้องถูกใช้งานโดยแอปอื่นอยู่ กรุณาปิดแอปนั้นแล้วลองใหม่',
        OverconstrainedError: 'กล้องนี้ไม่รองรับความละเอียดที่ขอ กรุณาลองสลับกล้อง',
        SecurityError: 'ต้องเปิดเว็บผ่าน HTTPS จึงจะใช้กล้องได้',
      };
      setError(map[err.name] || `เปิดกล้องไม่สำเร็จ: ${err.message}`);
    }
  }, [stop]);

  useEffect(() => {
    start(facing);
    return stop;
  }, [facing, start, stop]);

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    // กล้องหน้าแสดงภาพกลับด้านเหมือนกระจก จึงต้องพลิกกลับตอนบันทึกให้ตรงกับความจริง
    if (facing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setShot(canvas.toDataURL('image/jpeg', 0.9));
  };

  const usePhoto = () => {
    stop();
    onCapture(shot);
  };

  const cancel = () => {
    stop();
    onCancel();
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && cancel()}>
      <div className="modal camera-modal">
        <button type="button" className="modal-close" onClick={cancel} aria-label="ปิด">✕</button>
        <h2 className="modal-title">📷 ถ่ายภาพ</h2>

        {state === 'error' ? (
          <>
            <div className="camera-error">{error}</div>
            <div className="payment-form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={cancel}>ปิด</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => start(facing)}>ลองใหม่</button>
            </div>
          </>
        ) : shot ? (
          <>
            <div className="camera-frame">
              <img src={shot} alt="ภาพที่ถ่าย" />
            </div>
            <p className="payment-mock-note">ตรวจดูว่าเห็นใบหน้าและบัตรชัดเจนทั้งคู่ก่อนใช้ภาพนี้</p>
            <div className="payment-form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShot(null)}>ถ่ายใหม่</button>
              <button type="button" className="btn btn-primary" onClick={usePhoto}>ใช้ภาพนี้</button>
            </div>
          </>
        ) : (
          <>
            <div className="camera-frame">
              <video
                ref={videoRef}
                playsInline
                muted
                className={facing === 'user' ? 'mirrored' : ''}
              />
              {state === 'starting' && <div className="camera-loading">กำลังเปิดกล้อง...</div>}
            </div>
            <div className="payment-form-actions camera-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={cancel}>ยกเลิก</button>
              {hasMultipleCams && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
                >
                  🔄 สลับกล้อง
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={state !== 'ready'}
                onClick={takePhoto}
              >
                📸 ถ่ายภาพ
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
