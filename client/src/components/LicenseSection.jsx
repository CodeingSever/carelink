import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { readImageAsDataUrl } from '../lib/imageUpload';
import Banner from '@shared/components/Banner';
import StatusBadge from '@shared/components/StatusBadge';

// ใบรับรอง/ใบประกอบวิชาชีพผู้ดูแลผู้สูงอายุ (Elderly Care License) — ไม่บังคับ
// ไม่มีก็รับงานได้ตามปกติ แต่ถ้ามีและผ่านอนุมัติจะช่วยดันเลเวลของผู้ดูแลขึ้น
export default function LicenseSection() {
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [licenseNumber, setLicenseNumber] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issuedDate, setIssuedDate] = useState('');
  const [fileImage, setFileImage] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/license/mine');
      setSub(res.submission);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setFileImage(await readImageAsDataUrl(file));
    } catch (err) {
      setError(err.message);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await api.post('/license/submit', {
        licenseNumber,
        issuer: issuer || undefined,
        issuedDate: issuedDate || undefined,
        fileImage: fileImage || undefined,
      });
      setSuccess('ส่งใบรับรองเรียบร้อยแล้ว ทีมงานจะตรวจสอบและแจ้งผล');
      setLicenseNumber('');
      setIssuer('');
      setIssuedDate('');
      setFileImage(null);
      if (inputRef.current) inputRef.current.value = '';
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return null;

  const canSubmit = !sub || sub.status === 'rejected';

  return (
    <div className="card profile-section">
      <h2>🎓 ใบรับรองผู้ดูแลผู้สูงอายุ (ไม่บังคับ)</h2>
      <p className="dashboard-subtitle">
        มีใบรับรอง/ใบประกอบวิชาชีพผู้ดูแลผู้สูงอายุไหม? ส่งไว้เพื่อเพิ่มความน่าเชื่อถือ
        ผ่านการอนุมัติแล้วจะช่วยดันเลเวลของคุณขึ้นและแสดง badge พิเศษให้ครอบครัวเห็น
        — ไม่มีก็ยังรับงานได้ตามปกติ
      </p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      {sub && (
        <div className="verif-status-head" style={{ marginBottom: 12 }}>
          <span>สถานะปัจจุบัน</span>
          <StatusBadge status={sub.status} variant="license" />
        </div>
      )}
      {sub?.status === 'rejected' && (
        <Banner type="warning">เหตุผลที่ไม่ผ่าน: {sub.rejectReason}</Banner>
      )}
      {sub?.status === 'approved' && (
        <Banner type="success">ใบรับรองของคุณผ่านการอนุมัติแล้ว 🎉</Banner>
      )}

      {canSubmit && (
        <form onSubmit={handleSubmit} className="form">
          <label className="form-field">
            <span>เลขที่ใบรับรอง</span>
            <input
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
              placeholder="เช่น ECL-2026-001234"
              required
              minLength={3}
            />
          </label>
          <label className="form-field">
            <span>หน่วยงานที่ออกใบรับรอง (ไม่บังคับ)</span>
            <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="เช่น กระทรวงสาธารณสุข" />
          </label>
          <label className="form-field">
            <span>วันที่ออกใบรับรอง (ไม่บังคับ)</span>
            <input type="date" value={issuedDate} onChange={(e) => setIssuedDate(e.target.value)} />
          </label>
          <label className="form-field">
            <span>ภาพถ่ายใบรับรอง (ไม่บังคับ แต่แนะนำให้แนบเพื่อยืนยันเร็วขึ้น)</span>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} />
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังส่ง...' : 'ส่งใบรับรอง'}
          </button>
        </form>
      )}
    </div>
  );
}
