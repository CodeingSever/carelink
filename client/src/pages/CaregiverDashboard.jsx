import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '@shared/components/StatusBadge';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import PaymentModal from '../components/PaymentModal';
import LevelBadge from '@shared/components/LevelBadge';

export default function CaregiverDashboard() {
  const { profile, refreshMe } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [receiptTarget, setReceiptTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get('/bookings/mine');
      setBookings(data.bookings);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    refreshMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const runAction = async (id, message, requestFn) => {
    setBusyId(id);
    setError('');
    setSuccess('');
    try {
      await requestFn();
      setSuccess(message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = (b) => runAction(b.id, 'รับงานสำเร็จ', () => api.patch(`/bookings/${b.id}/accept`));
  const handleDecline = (b) => runAction(b.id, 'ปฏิเสธงานแล้ว', () => api.patch(`/bookings/${b.id}/decline`));
  const handleComplete = (b) =>
    runAction(b.id, 'ทำเครื่องหมายว่าให้บริการเสร็จสิ้นแล้ว รอครอบครัวชำระเงิน', () =>
      api.patch(`/bookings/${b.id}/complete`)
    );

  const pending = bookings.filter((b) => b.status === 'pending');
  const confirmed = bookings.filter((b) => ['accepted', 'completed'].includes(b.status));
  const history = bookings.filter((b) => ['paid', 'declined', 'cancelled'].includes(b.status));

  const totalEarnings = useMemo(
    () => bookings.filter((b) => b.status === 'paid').reduce((sum, b) => sum + b.caregiverPayout, 0),
    [bookings]
  );
  const totalHours = useMemo(
    () => bookings.filter((b) => b.status === 'paid').reduce((sum, b) => sum + b.hours, 0),
    [bookings]
  );

  const isApproved = profile?.verificationStatus === 'approved';

  return (
    <div className="container dashboard-page">
      <h1>แดชบอร์ดผู้ดูแล</h1>
      <p className="dashboard-subtitle">จัดการคำขอจอง งานที่ยืนยันแล้ว และดูรายได้สะสมของคุณ</p>
      <LevelBadge level={profile?.level} />

      {!isApproved && (
        <Banner type="warning">
          บัญชีของคุณยังไม่ผ่านการยืนยันตัวตน (สถานะ:{' '}
          {profile?.verificationStatus === 'rejected' ? 'ถูกปฏิเสธ' : 'รอตรวจสอบ'}) คุณจะยังไม่สามารถรับงานได้จนกว่าจะได้รับการอนุมัติ{' '}
          <Link to="/verification">ไปที่หน้ายืนยันตัวตนด้วยบัตรประชาชน →</Link>
        </Banner>
      )}

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      <div className="earnings-summary">
        <div className="earnings-card">
          <span>รายได้สะสม (หลังหักค่าคอมมิชชั่น)</span>
          <strong>฿{totalEarnings.toLocaleString()}</strong>
        </div>
        <div className="earnings-card">
          <span>ชั่วโมงให้บริการสะสม</span>
          <strong>{totalHours} ชม.</strong>
        </div>
        <div className="earnings-card">
          <span>ค่าบริการต่อชั่วโมง</span>
          <strong>฿{profile?.hourlyRate?.toLocaleString() ?? '-'}</strong>
        </div>
      </div>

      <p className="dashboard-wallet-link">
        รายได้เข้ากระเป๋าเงินให้อัตโนมัติทุกครั้งที่ลูกค้าชำระเงิน{' '}
        <Link to="/wallet">👛 ไปที่กระเป๋าเงินเพื่อถอนเงิน →</Link>
      </p>

      {loading ? (
        <div className="page-loading">กำลังโหลดรายการจอง...</div>
      ) : (
        <>
          <section className="booking-section">
            <h2>คำขอจองใหม่ที่รอตอบรับ</h2>
            {pending.length === 0 ? (
              <EmptyState icon="📭" title="ยังไม่มีคำขอจองใหม่" />
            ) : (
              <div className="booking-list">
                {pending.map((b) => (
                  <div key={b.id} className="booking-card card">
                    <div className="booking-card-header">
                      <div>
                        <h3>{b.familyName}</h3>
                        <p className="booking-meta">
                          {new Date(b.date).toLocaleDateString('th-TH')} เวลา {b.startTime} น. · {b.hours} ชม.
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                    {b.notes && <p className="booking-notes">หมายเหตุ: {b.notes}</p>}
                    <div className="booking-amount">
                      ยอดรวม ฿{b.amount.toLocaleString()} · คุณจะได้รับ ฿{b.caregiverPayout.toLocaleString()}
                    </div>
                    <div className="booking-actions">
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={busyId === b.id || !isApproved}
                        onClick={() => handleAccept(b)}
                        title={!isApproved ? 'บัญชียังไม่ผ่านการอนุมัติ' : undefined}
                      >
                        รับงาน
                      </button>
                      <button className="btn btn-outline btn-sm" disabled={busyId === b.id} onClick={() => handleDecline(b)}>
                        ปฏิเสธ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="booking-section">
            <h2>งานที่ยืนยันแล้ว</h2>
            {confirmed.length === 0 ? (
              <EmptyState icon="🗓️" title="ยังไม่มีงานที่ยืนยัน" />
            ) : (
              <div className="booking-list">
                {confirmed.map((b) => (
                  <div key={b.id} className="booking-card card">
                    <div className="booking-card-header">
                      <div>
                        <h3>{b.familyName}</h3>
                        <p className="booking-meta">
                          {new Date(b.date).toLocaleDateString('th-TH')} เวลา {b.startTime} น. · {b.hours} ชม.
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                    {b.autoAccepted && <span className="auto-accept-chip">🤖 AI ตอบรับให้อัตโนมัติ</span>}
                    <div className="booking-amount">คุณจะได้รับ ฿{b.caregiverPayout.toLocaleString()}</div>
                    {b.status === 'accepted' && (
                      <div className="booking-actions">
                        <button className="btn btn-primary btn-sm" disabled={busyId === b.id} onClick={() => handleComplete(b)}>
                          ✔ ทำเครื่องหมายว่าเสร็จแล้ว
                        </button>
                      </div>
                    )}
                    {b.status === 'completed' && <p className="form-hint">รอครอบครัวชำระเงิน</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="booking-section">
            <h2>ประวัติงาน</h2>
            {history.length === 0 ? (
              <EmptyState icon="🗂️" title="ยังไม่มีประวัติงาน" />
            ) : (
              <div className="booking-list">
                {history.map((b) => (
                  <div key={b.id} className="booking-card card">
                    <div className="booking-card-header">
                      <div>
                        <h3>{b.familyName}</h3>
                        <p className="booking-meta">
                          {new Date(b.date).toLocaleDateString('th-TH')} เวลา {b.startTime} น. · {b.hours} ชม.
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                    {b.autoAccepted && <span className="auto-accept-chip">🤖 AI ตอบรับให้อัตโนมัติ</span>}
                    {b.status === 'paid' && (
                      <>
                        <div className="booking-amount">คุณได้รับ ฿{b.caregiverPayout.toLocaleString()}</div>
                        {b.payment && (
                          <button className="btn btn-outline btn-sm" onClick={() => setReceiptTarget(b)}>
                            🧾 ดูใบเสร็จ
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {receiptTarget && (
        <PaymentModal booking={receiptTarget} mode="receipt" onClose={() => setReceiptTarget(null)} />
      )}
    </div>
  );
}
