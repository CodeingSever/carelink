import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import StatusBadge from '@shared/components/StatusBadge';
import StarRating from '../components/StarRating';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import PaymentModal from '../components/PaymentModal';
import { Link } from 'react-router-dom';

function ReviewForm({ booking, onDone }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/reviews', { bookingId: booking.id, rating, comment });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="inline-review-form">
      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <StarRating value={rating} interactive onChange={setRating} size={22} />
      <textarea
        rows={2}
        placeholder="เล่าประสบการณ์การใช้บริการของคุณ..."
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        required
        minLength={2}
      />
      <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
        {submitting ? 'กำลังส่งรีวิว...' : 'ส่งรีวิว'}
      </button>
    </form>
  );
}

export default function FamilyDashboard() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [reviewOpenId, setReviewOpenId] = useState(null);
  const [payTarget, setPayTarget] = useState(null); // booking ที่กำลังจะชำระเงิน
  const [receiptTarget, setReceiptTarget] = useState(null); // booking ที่กำลังดูใบเสร็จ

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
  }, [load]);

  const runAction = async (id, action, requestFn) => {
    setBusyId(id);
    setError('');
    setSuccess('');
    try {
      await requestFn();
      setSuccess(action);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = (b) =>
    runAction(b.id, 'ยกเลิกการจองแล้ว', () => api.patch(`/bookings/${b.id}/cancel`));

  const grouped = {
    active: bookings.filter((b) => ['pending', 'accepted', 'completed'].includes(b.status)),
    history: bookings.filter((b) => ['paid', 'declined', 'cancelled'].includes(b.status)),
  };

  return (
    <div className="container dashboard-page">
      <h1>แดชบอร์ดครอบครัว</h1>
      <p className="dashboard-subtitle">ติดตามสถานะการจอง ชำระเงิน และรีวิวผู้ดูแลของคุณ</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      {loading ? (
        <div className="page-loading">กำลังโหลดรายการจอง...</div>
      ) : bookings.length === 0 ? (
        <EmptyState
          icon="📅"
          title="คุณยังไม่มีการจอง"
          description="เริ่มค้นหาผู้ดูแลใกล้บ้านคุณและจองไมโครชิฟต์แรกได้เลย"
          action={<Link to="/search" className="btn btn-primary">ค้นหาผู้ดูแล</Link>}
        />
      ) : (
        <>
          <section className="booking-section">
            <h2>กำลังดำเนินการ</h2>
            {grouped.active.length === 0 ? (
              <EmptyState icon="✅" title="ไม่มีรายการที่กำลังดำเนินการ" />
            ) : (
              <div className="booking-list">
                {grouped.active.map((b) => (
                  <div key={b.id} className="booking-card card">
                    <div className="booking-card-header">
                      <div>
                        <h3>{b.caregiverName}</h3>
                        <p className="booking-meta">
                          {new Date(b.date).toLocaleDateString('th-TH')} เวลา {b.startTime} น. · {b.hours} ชม.
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                    {b.autoAccepted && <span className="auto-accept-chip">🤖 AI ตอบรับให้อัตโนมัติ</span>}
                    {b.notes && <p className="booking-notes">หมายเหตุ: {b.notes}</p>}
                    <div className="booking-amount">ยอดรวม ฿{b.amount.toLocaleString()}</div>
                    <div className="booking-actions">
                      {b.status === 'pending' && (
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={busyId === b.id}
                          onClick={() => handleCancel(b)}
                        >
                          ยกเลิกการจอง
                        </button>
                      )}
                      {b.status === 'accepted' && (
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={busyId === b.id}
                          onClick={() => handleCancel(b)}
                        >
                          ยกเลิกการจอง
                        </button>
                      )}
                      {b.status === 'completed' && (
                        <button className="btn btn-primary btn-sm" onClick={() => setPayTarget(b)}>
                          💳 ชำระเงิน
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="booking-section">
            <h2>ประวัติการจอง</h2>
            {grouped.history.length === 0 ? (
              <EmptyState icon="🗂️" title="ยังไม่มีประวัติการจอง" />
            ) : (
              <div className="booking-list">
                {grouped.history.map((b) => (
                  <div key={b.id} className="booking-card card">
                    <div className="booking-card-header">
                      <div>
                        <h3>{b.caregiverName}</h3>
                        <p className="booking-meta">
                          {new Date(b.date).toLocaleDateString('th-TH')} เวลา {b.startTime} น. · {b.hours} ชม.
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                    <div className="booking-amount">ยอดรวม ฿{b.amount.toLocaleString()}</div>
                    {b.status === 'paid' && b.payment && (
                      <button className="btn btn-outline btn-sm" onClick={() => setReceiptTarget(b)}>
                        🧾 ดูใบเสร็จ
                      </button>
                    )}
                    {b.status === 'paid' && !b.alreadyReviewed && reviewOpenId !== b.id && (
                      <button className="btn btn-outline btn-sm" onClick={() => setReviewOpenId(b.id)}>
                        ⭐ ให้คะแนนบริการ
                      </button>
                    )}
                    {b.status === 'paid' && b.alreadyReviewed && (
                      <p className="review-done-note">คุณได้รีวิวการจองนี้แล้ว ขอบคุณค่ะ/ครับ</p>
                    )}
                    {reviewOpenId === b.id && (
                      <ReviewForm
                        booking={b}
                        onDone={() => {
                          setReviewOpenId(null);
                          setSuccess('ขอบคุณสำหรับรีวิว!');
                          load();
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {payTarget && (
        <PaymentModal
          booking={payTarget}
          mode="pay"
          onClose={() => setPayTarget(null)}
          onPaid={() => {
            setSuccess('ชำระเงินสำเร็จ ขอบคุณที่ใช้บริการ CareLink');
            load();
          }}
        />
      )}

      {receiptTarget && (
        <PaymentModal booking={receiptTarget} mode="receipt" onClose={() => setReceiptTarget(null)} />
      )}
    </div>
  );
}
