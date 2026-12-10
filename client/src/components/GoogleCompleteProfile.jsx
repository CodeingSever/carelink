import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import Banner from '@shared/components/Banner';

/**
 * หน้าจอเลือกบทบาทสำหรับผู้ใช้ที่เพิ่งเข้าสู่ระบบด้วยโซเชียล (Google/Facebook) ครั้งแรก
 * เราไม่สร้างบัญชีทันทีที่ล็อกอิน เพราะยังไม่รู้ว่าเป็นครอบครัวหรือผู้ดูแล
 */
export default function GoogleCompleteProfile({
  signupToken,
  suggested,
  onDone,
  onCancel,
  completeEndpoint = '/auth/google/complete',
  providerName = 'Google',
}) {
  const [role, setRole] = useState('family');
  const [name, setName] = useState(suggested?.name || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(null);
  const [locStatus, setLocStatus] = useState('');

  const [skillOptions, setSkillOptions] = useState([]);
  const [skills, setSkills] = useState([]);
  const [hourlyRate, setHourlyRate] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [bio, setBio] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/auth/skills').then((d) => setSkillOptions(d.skills)).catch(() => setSkillOptions([]));
  }, []);

  const toggleSkill = (s) =>
    setSkills((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const useLocation = async () => {
    setLocStatus('กำลังค้นหาตำแหน่ง...');
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
      setLocStatus(`ระบุตำแหน่งสำเร็จ (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`);
    } catch (err) {
      setLocStatus('');
      setError(err.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (role === 'caregiver') {
      if (skills.length === 0) return setError('กรุณาเลือกทักษะอย่างน้อย 1 ข้อ');
      if (!hourlyRate || Number(hourlyRate) <= 0) return setError('กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง');
      if (!phone.trim()) return setError('กรุณากรอกเบอร์โทรศัพท์สำหรับติดต่อ');
    }

    setSubmitting(true);
    try {
      const payload = {
        signupToken, role, name, address,
        phone: phone.trim() || undefined,
        lat: coords?.lat, lng: coords?.lng,
      };
      if (role === 'caregiver') {
        payload.skills = skills;
        payload.hourlyRate = Number(hourlyRate);
        payload.bio = bio;
        if (yearsExperience !== '') payload.yearsExperience = Number(yearsExperience);
      }
      const res = await api.post(completeEndpoint, payload);
      onDone(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card auth-card-wide">
        <div className="google-welcome">
          {suggested?.avatarUrl && (
            <img src={suggested.avatarUrl} alt="" className="google-avatar" referrerPolicy="no-referrer" />
          )}
          <div>
            <h1>ยินดีต้อนรับ {suggested?.name || ''}</h1>
            <p className="auth-subtitle">
              เข้าสู่ระบบด้วย {providerName} สำเร็จแล้ว อีกขั้นตอนเดียว — เลือกว่าคุณใช้งานในบทบาทใด
            </p>
            {suggested?.email && <p className="google-email">{suggested.email}</p>}
          </div>
        </div>

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        <div className="role-toggle">
          <button
            type="button"
            className={role === 'family' ? 'role-toggle-btn active' : 'role-toggle-btn'}
            onClick={() => setRole('family')}
          >
            👨‍👩‍👧 ครอบครัว — ต้องการหาผู้ดูแล
          </button>
          <button
            type="button"
            className={role === 'caregiver' ? 'role-toggle-btn active' : 'role-toggle-btn'}
            onClick={() => setRole('caregiver')}
          >
            🧑‍⚕️ ผู้ดูแล — ต้องการรับงาน
          </button>
        </div>

        <form onSubmit={submit} className="form">
          <label className="form-field">
            <span>ชื่อ-นามสกุล</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </label>

          <label className="form-field">
            <span>
              {role === 'caregiver'
                ? 'เบอร์โทรศัพท์ (จำเป็น — ใช้เป็นช่องทางติดต่อ)'
                : 'เบอร์โทรศัพท์ (ไม่บังคับ — ใช้ให้ครอบครัวติดต่อได้)'}
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812345678"
              required={role === 'caregiver'}
            />
          </label>

          <label className="form-field">
            <span>ที่อยู่ (ไม่บังคับ)</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>

          <div className="location-block">
            <button type="button" className="btn btn-outline btn-sm" onClick={useLocation}>
              📍 ใช้ตำแหน่งปัจจุบันของฉัน
            </button>
            {locStatus && <span className="location-status">{locStatus}</span>}
          </div>

          {role === 'caregiver' && (
            <div className="caregiver-fields">
              <div className="form-field">
                <span>ทักษะการดูแล (เลือกได้หลายข้อ)</span>
                <div className="skill-options">
                  {skillOptions.map((s) => (
                    <button
                      type="button"
                      key={s}
                      className={skills.includes(s) ? 'skill-option active' : 'skill-option'}
                      onClick={() => toggleSkill(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-grid-2">
                <label className="form-field">
                  <span>ค่าบริการต่อชั่วโมง (บาท)</span>
                  <input type="number" min={1} value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)} placeholder="200" required />
                </label>
                <label className="form-field">
                  <span>ประสบการณ์ (ปี)</span>
                  <input type="number" min={0} value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)} placeholder="เช่น 5" />
                </label>
              </div>

              <label className="form-field">
                <span>ประวัติโดยย่อ (ไม่บังคับ)</span>
                <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />
              </label>

              <Banner type="warning">
                หลังสมัคร บัญชีจะอยู่ในสถานะ "รอตรวจสอบ" ต้องยืนยันตัวตนด้วยบัตรประชาชนก่อนจึงจะรับงานได้
              </Banner>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังสร้างบัญชี...' : 'เริ่มใช้งาน'}
          </button>
          <button type="button" className="btn btn-outline btn-block" onClick={onCancel}>
            ยกเลิก
          </button>
        </form>
      </div>
    </div>
  );
}
