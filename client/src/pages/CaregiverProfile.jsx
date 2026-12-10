import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import { useAuth } from '../context/AuthContext';
import StarRating from '../components/StarRating';
import LevelBadge from '@shared/components/LevelBadge';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function CaregiverProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [caregiver, setCaregiver] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [date, setDate] = useState(todayStr());
  const [startTime, setStartTime] = useState('09:00');
  const [hours, setHours] = useState(2);
  const [notes, setNotes] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      let url = `/caregivers/${id}`;
      try {
        const pos = await getCurrentPosition();
        url += `?lat=${pos.lat}&lng=${pos.lng}`;
      } catch {
        // ไม่บังคับ ใช้ต่อได้แม้ไม่อนุญาตตำแหน่ง
      }
      const data = await api.get(url);
      setCaregiver(data.caregiver);
      setReviews(data.reviews);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBook = async (e) => {
    e.preventDefault();
    setBookingError('');
    setBookingSuccess('');
    setSubmitting(true);
    try {
      await api.post('/bookings', {
        caregiverId: id,
        date,
        startTime,
        hours: Number(hours),
        notes,
      });
      setBookingSuccess('จองสำเร็จ! รอผู้ดูแลตอบรับ ตรวจสอบสถานะได้ที่แดชบอร์ดของคุณ');
      setNotes('');
    } catch (err) {
      setBookingError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="page-loading">กำลังโหลดข้อมูลผู้ดูแล...</div>;

  if (loadError || !caregiver) {
    return (
      <div className="container">
        <EmptyState icon="😕" title="ไม่พบผู้ดูแลรายนี้" description={loadError || 'อาจถูกลบหรือยังไม่ผ่านการตรวจสอบ'} />
      </div>
    );
  }

  const amount = Number(hours) > 0 ? Math.round(Number(hours) * caregiver.hourlyRate) : 0;

  return (
    <div className="container caregiver-profile-page">
      <div className="profile-grid">
        <div className="profile-main card">
          <div className="profile-header">
            <div className="caregiver-avatar caregiver-avatar-lg" aria-hidden="true">
              {caregiver.name.trim().charAt(0)}
            </div>
            <div>
              <div className="caregiver-name-row">
                <h1>{caregiver.name}</h1>
                {caregiver.verified && <span className="verified-badge">✔ ยืนยันตัวตนแล้ว</span>}
              </div>
              <StarRating value={caregiver.ratingAvg} count={caregiver.ratingCount} size={18} />
              <LevelBadge level={caregiver.level} />
              {caregiver.distanceKm !== null && caregiver.distanceKm !== undefined && (
                <p className="caregiver-distance">📍 ห่างจากคุณประมาณ {caregiver.distanceKm} กม.</p>
              )}
            </div>
          </div>

          {caregiver.yearsExperience != null && (
            <p className="caregiver-experience">🎓 ประสบการณ์ดูแลผู้สูงอายุ {caregiver.yearsExperience} ปี</p>
          )}

          <p className="caregiver-bio">{caregiver.bio || 'ผู้ดูแลรายนี้ยังไม่ได้เพิ่มประวัติโดยย่อ'}</p>


          <h3>ทักษะ</h3>
          <div className="caregiver-skills">
            {caregiver.skills.map((skill) => (
              <span key={skill} className="skill-chip">{skill}</span>
            ))}
          </div>

          <div className="price-highlight">฿{caregiver.hourlyRate.toLocaleString()} / ชั่วโมง</div>

          <h3>รีวิวจากครอบครัว ({reviews.length})</h3>
          {reviews.length === 0 ? (
            <EmptyState icon="📝" title="ยังไม่มีรีวิว" description="ผู้ดูแลรายนี้ยังไม่มีรีวิวจากการจองที่ชำระเงินแล้ว" />
          ) : (
            <ul className="review-list">
              {reviews.map((r) => (
                <li key={r.id} className="review-item">
                  <div className="review-item-header">
                    <StarRating value={r.rating} size={14} />
                    <span className="review-author">{r.familyName}</span>
                  </div>
                  <p>{r.comment}</p>
                  <span className="review-date">{new Date(r.createdAt).toLocaleDateString('th-TH')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="profile-booking card">
          <h2>จองไมโครชิฟต์</h2>

          {!user && (
            <Banner type="info">
              กรุณา <Link to="/login">เข้าสู่ระบบ</Link> ในฐานะครอบครัวเพื่อทำการจอง
            </Banner>
          )}

          {user && user.role !== 'family' && (
            <Banner type="warning">เฉพาะบัญชีครอบครัวเท่านั้นที่สามารถจองบริการได้</Banner>
          )}

          {user && user.role === 'family' && (
            <form onSubmit={handleBook} className="form">
              <Banner type="error" onClose={() => setBookingError('')}>{bookingError}</Banner>
              <Banner type="success" onClose={() => setBookingSuccess('')}>{bookingSuccess}</Banner>

              <label className="form-field">
                <span>วันที่ต้องการใช้บริการ</span>
                <input type="date" min={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>

              <label className="form-field">
                <span>เวลาเริ่ม</span>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
              </label>

              <label className="form-field">
                <span>จำนวนชั่วโมง (ไมโครชิฟต์ 2–4 ชม.)</span>
                <select value={hours} onChange={(e) => setHours(e.target.value)}>
                  <option value={2}>2 ชั่วโมง</option>
                  <option value={3}>3 ชั่วโมง</option>
                  <option value={4}>4 ชั่วโมง</option>
                </select>
              </label>

              <label className="form-field">
                <span>หมายเหตุความต้องการเฉพาะ (ไม่บังคับ)</span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="เช่น ผู้สูงอายุมีอาการเบาหวาน ต้องดูแลเรื่องอาหาร"
                />
              </label>

              <div className="amount-preview">
                <span>ยอดชำระโดยประมาณ</span>
                <strong>฿{amount.toLocaleString()}</strong>
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'กำลังส่งคำขอจอง...' : 'ยืนยันการจอง'}
              </button>
              <p className="form-hint">การจองจะอยู่ในสถานะ "รอผู้ดูแลตอบรับ" หลังส่งคำขอ</p>
            </form>
          )}

          <button type="button" className="btn btn-outline btn-block" onClick={() => navigate(-1)}>
            ← กลับไปหน้าค้นหา
          </button>
        </div>
      </div>
    </div>
  );
}
