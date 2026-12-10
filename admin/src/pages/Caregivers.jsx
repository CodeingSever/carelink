import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import StatusBadge from '@shared/components/StatusBadge';
import LevelBadge from '@shared/components/LevelBadge';
import BanModal from '../components/BanModal';

const RISK_LABEL = { low: 'ต่ำ', medium: 'ปานกลาง', high: 'สูง', unknown: 'ไม่ทราบ' };
const RISK_CLASS = { low: 'risk-chip risk-low', medium: 'risk-chip risk-medium', high: 'risk-chip risk-high', unknown: 'risk-chip' };

export default function Caregivers() {
  const [caregivers, setCaregivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [banTarget, setBanTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/admin/caregivers');
      setCaregivers(res.caregivers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleVerify = async (userId, decision) => {
    setBusyId(userId);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/admin/caregivers/${userId}/${decision}`);
      setSuccess(decision === 'approve' ? 'อนุมัติผู้ดูแลสำเร็จ' : 'ปฏิเสธผู้ดูแลแล้ว');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleUnban = async (userId) => {
    setBusyId(userId);
    setError('');
    setSuccess('');
    try {
      await api.post(`/admin/users/${userId}/unban`);
      setSuccess('ปลดแบนบัญชีแล้ว');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <h1>ผู้ดูแลทั้งหมด</h1>
      <p className="dashboard-subtitle">จัดการสถานะการยืนยันตัวตน เลเวล ความเสี่ยง และการแบนของผู้ดูแลในระบบ</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      {loading ? (
        <div className="page-loading">กำลังโหลดข้อมูล...</div>
      ) : caregivers.length === 0 ? (
        <EmptyState icon="🧑‍⚕️" title="ยังไม่มีผู้ดูแลในระบบ" />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>เบอร์โทร</th>
                <th>ทักษะ</th>
                <th>ราคา/ชม.</th>
                <th>คะแนน</th>
                <th>เลเวล</th>
                <th>ความเสี่ยง</th>
                <th>สถานะยืนยันตัวตน</th>
                <th>การดำเนินการ</th>
              </tr>
            </thead>
            <tbody>
              {caregivers.map((c) => (
                <tr key={c.userId} className={c.banned ? 'db-row-selected' : ''}>
                  <td>
                    {c.name}
                    {c.banned && <span className="verified-badge" style={{ marginLeft: 6, color: 'var(--color-error, #dc2626)' }}>🚫 ถูกแบน</span>}
                  </td>
                  <td>{c.phone}</td>
                  <td className="cell-skills">{c.skills.join(', ')}</td>
                  <td>฿{c.hourlyRate.toLocaleString()}</td>
                  <td>{c.ratingCount > 0 ? `${c.ratingAvg.toFixed(1)} ★ (${c.ratingCount})` : '-'}</td>
                  <td><LevelBadge level={c.level} size="sm" /></td>
                  <td><span className={RISK_CLASS[c.riskLevel] || 'risk-chip'}>{RISK_LABEL[c.riskLevel] || c.riskLevel}</span></td>
                  <td><StatusBadge status={c.verificationStatus} variant="verification" /></td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="btn btn-primary btn-xs"
                        disabled={busyId === c.userId || c.verificationStatus === 'approved'}
                        onClick={() => handleVerify(c.userId, 'approve')}
                      >
                        อนุมัติ
                      </button>
                      <button
                        className="btn btn-outline btn-xs"
                        disabled={busyId === c.userId || c.verificationStatus === 'rejected'}
                        onClick={() => handleVerify(c.userId, 'reject')}
                      >
                        ปฏิเสธ
                      </button>
                      {c.banned ? (
                        <button className="btn btn-outline btn-xs" disabled={busyId === c.userId} onClick={() => handleUnban(c.userId)}>
                          ปลดแบน
                        </button>
                      ) : (
                        <button className="btn btn-danger-sm" disabled={busyId === c.userId} onClick={() => setBanTarget(c)}>
                          🚫 แบน
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {banTarget && (
        <BanModal
          user={banTarget}
          onClose={() => setBanTarget(null)}
          onDone={() => {
            setBanTarget(null);
            setSuccess('แบนบัญชีแล้ว');
            load();
          }}
        />
      )}
    </div>
  );
}
