import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import Banner from '@shared/components/Banner';

export default function BanModal({ user, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [rules, setRules] = useState([]);
  const [duration, setDuration] = useState('permanent'); // permanent | 7 | 30 | 90
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/rules').then((d) => setRules(d.rules)).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!reason.trim()) {
      setError('กรุณาระบุเหตุผลในการแบน');
      return;
    }
    setSubmitting(true);
    try {
      const days = duration === 'permanent' ? undefined : Number(duration);
      await api.post(`/admin/users/${user.userId}/ban`, { reason: reason.trim(), days });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <button type="button" className="modal-close" onClick={onClose} aria-label="ปิด">✕</button>
        <h2 className="modal-title">แบนบัญชี</h2>
        <p className="modal-sub">{user.name} · {user.phone}</p>

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        <form onSubmit={submit} className="form">
          <label className="form-field">
            <span>ระยะเวลาแบน</span>
            <select value={duration} onChange={(e) => setDuration(e.target.value)}>
              <option value="permanent">ถาวร</option>
              <option value="7">7 วัน</option>
              <option value="30">30 วัน</option>
              <option value="90">90 วัน</option>
            </select>
          </label>

          {rules.length > 0 && (
            <label className="form-field">
              <span>เลือกเหตุผลจากกฎ (ไม่บังคับ)</span>
              <select onChange={(e) => e.target.value && setReason(e.target.value)} defaultValue="">
                <option value="">— เลือก —</option>
                {rules.map((r) => (
                  <option key={r.id} value={r.title}>{r.title}</option>
                ))}
              </select>
            </label>
          )}

          <label className="form-field">
            <span>เหตุผล (แสดงให้ผู้ใช้เห็น)</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="เช่น ฝ่าฝืนกฎ: ห้ามเรียกเก็บเงินนอกระบบ"
              required
            />
          </label>

          <button type="submit" className="btn btn-danger-sm btn-block" disabled={submitting}>
            {submitting ? 'กำลังแบน...' : 'ยืนยันแบนบัญชี'}
          </button>
        </form>
      </div>
    </div>
  );
}
