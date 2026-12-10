import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import Banner from '@shared/components/Banner';
import StatusBadge from '@shared/components/StatusBadge';
import NotificationToggle from '../components/NotificationToggle';

export default function Profile() {
  const { user, profile, refreshMe } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(null);
  const [locStatus, setLocStatus] = useState('');
  const [locError, setLocError] = useState('');

  const [skillOptions, setSkillOptions] = useState([]);
  const [skills, setSkills] = useState([]);
  const [hourlyRate, setHourlyRate] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [bio, setBio] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
      setAddress(user.address || '');
      if (typeof user.lat === 'number' && typeof user.lng === 'number') {
        setCoords({ lat: user.lat, lng: user.lng });
      }
    }
  }, [user]);

  useEffect(() => {
    if (profile) {
      setSkills(profile.skills || []);
      setHourlyRate(profile.hourlyRate ?? '');
      setYearsExperience(profile.yearsExperience ?? '');
      setBio(profile.bio || '');
    }
  }, [profile]);

  useEffect(() => {
    if (user?.role === 'caregiver') {
      api
        .get('/auth/skills')
        .then((data) => setSkillOptions(data.skills))
        .catch(() => setSkillOptions([]));
    }
  }, [user?.role]);

  const toggleSkill = (skill) => {
    setSkills((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]));
  };

  const handleUseLocation = async () => {
    setLocError('');
    setLocStatus('กำลังค้นหาตำแหน่งของคุณ...');
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
      setLocStatus(`อัปเดตตำแหน่งสำเร็จ (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`);
    } catch (err) {
      setLocStatus('');
      setLocError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (user.role === 'caregiver') {
      if (skills.length === 0) {
        setError('กรุณาเลือกทักษะอย่างน้อย 1 ข้อ');
        return;
      }
      if (!hourlyRate || Number(hourlyRate) <= 0) {
        setError('กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = { name, email, address };
      if (coords) {
        payload.lat = coords.lat;
        payload.lng = coords.lng;
      }
      if (user.role === 'caregiver') {
        payload.skills = skills;
        payload.hourlyRate = Number(hourlyRate);
        payload.bio = bio;
        if (yearsExperience !== '') payload.yearsExperience = Number(yearsExperience);
      }
      await api.patch('/auth/me', payload);
      await refreshMe();
      setSuccess('บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) return <div className="page-loading">กำลังโหลด...</div>;

  return (
    <div className="container profile-edit-page">
      <h1>โปรไฟล์ของฉัน</h1>
      <p className="dashboard-subtitle">แก้ไขข้อมูลส่วนตัวและข้อมูลการให้บริการของคุณ</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      <div className="card">
        <div className="profile-readonly">
          เบอร์โทรศัพท์ (ใช้เข้าสู่ระบบ): <strong>{user.phone}</strong>
          {user.role === 'caregiver' && profile && (
            <>
              {' · '}สถานะตรวจสอบประวัติ: <StatusBadge status={profile.verificationStatus} variant="verification" />
            </>
          )}
        </div>

        <form onSubmit={handleSubmit} className="form profile-section">
          <label className="form-field">
            <span>ชื่อ-นามสกุล</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </label>

          <label className="form-field">
            <span>อีเมล (ไม่บังคับ — ใช้รับอีเมลแจ้งเตือน เช่น มีคนจอง/ตอบรับ/ชำระเงิน)</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>

          <label className="form-field">
            <span>ที่อยู่</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ"
            />
          </label>

          <div className="location-block">
            <button type="button" className="btn btn-outline btn-sm" onClick={handleUseLocation}>
              📍 อัปเดตตำแหน่งปัจจุบันของฉัน
            </button>
            {locStatus && <span className="location-status">{locStatus}</span>}
            {locError && <span className="location-error">{locError}</span>}
          </div>

          {user.role === 'caregiver' && (
            <div className="caregiver-fields">
              <div className="form-field">
                <span>ทักษะการดูแล (เลือกได้หลายข้อ)</span>
                <div className="skill-options">
                  {skillOptions.map((skill) => (
                    <button
                      type="button"
                      key={skill}
                      className={skills.includes(skill) ? 'skill-option active' : 'skill-option'}
                      onClick={() => toggleSkill(skill)}
                    >
                      {skill}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-grid-2">
                <label className="form-field">
                  <span>ค่าบริการต่อชั่วโมง (บาท)</span>
                  <input
                    type="number"
                    min={1}
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span>ประสบการณ์ (ปี)</span>
                  <input
                    type="number"
                    min={0}
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)}
                    placeholder="เช่น 5"
                  />
                </label>
              </div>

              <label className="form-field">
                <span>ประวัติ/ประสบการณ์โดยย่อ</span>
                <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={4} />
              </label>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
          </button>
        </form>
      </div>

      <NotificationToggle />
    </div>
  );
}
