import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import GoogleSignIn from '../components/GoogleSignIn';
import FacebookSignIn from '../components/FacebookSignIn';
import GoogleCompleteProfile from '../components/GoogleCompleteProfile';
import Banner from '@shared/components/Banner';

export default function Register() {
  const { register, adoptSession } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState('family');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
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
  const [submitting, setSubmitting] = useState(false);
  const [socialSignup, setSocialSignup] = useState(null);

  const goToDashboard = (u) => navigate(u.role === 'family' ? '/family' : '/caregiver');

  // สมัคร/เข้าสู่ระบบด้วยโซเชียล (Google/Facebook)
  // ผู้ใช้ใหม่ยังไม่ถูกสร้างบัญชีทันที ต้องเลือกบทบาท (ครอบครัว/ผู้ดูแล) ก่อน
  const makeSocialHandler = (completeEndpoint, providerName) => async (res) => {
    setError('');
    if (res.needsProfile) {
      setSocialSignup({ signupToken: res.signupToken, suggested: res.suggested, completeEndpoint, providerName });
      return;
    }
    // มีบัญชีอยู่แล้ว (หรือผูกอีเมลเดิมอัตโนมัติ) — เข้าสู่ระบบได้เลย
    try {
      goToDashboard(await adoptSession(res));
    } catch (err) {
      setError(err.message);
    }
  };
  const handleGoogle = makeSocialHandler('/auth/google/complete', 'Google');
  const handleFacebook = makeSocialHandler('/auth/facebook/complete', 'Facebook');

  useEffect(() => {
    api
      .get('/auth/skills')
      .then((data) => setSkillOptions(data.skills))
      .catch(() => setSkillOptions([]));
  }, []);

  const toggleSkill = (skill) => {
    setSkills((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]));
  };

  const handleUseLocation = async () => {
    setLocError('');
    setLocStatus('กำลังค้นหาตำแหน่งของคุณ...');
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
      setLocStatus(`ระบุตำแหน่งสำเร็จ (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`);
    } catch (err) {
      setLocStatus('');
      setLocError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (role === 'caregiver' && skills.length === 0) {
      setError('กรุณาเลือกทักษะอย่างน้อย 1 ข้อ');
      return;
    }
    if (role === 'caregiver' && (!hourlyRate || Number(hourlyRate) <= 0)) {
      setError('กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง');
      return;
    }
    if (role === 'caregiver' && !email.trim()) {
      setError('กรุณากรอกอีเมลสำหรับติดต่อและรับการแจ้งเตือน');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        role,
        name,
        phone,
        password,
        email,
        address,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
      };
      if (role === 'caregiver') {
        payload.skills = skills;
        payload.hourlyRate = Number(hourlyRate);
        payload.bio = bio;
        if (yearsExperience !== '') payload.yearsExperience = Number(yearsExperience);
      }
      const user = await register(payload);
      navigate(user.role === 'family' ? '/family' : '/caregiver');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (socialSignup) {
    return (
      <GoogleCompleteProfile
        signupToken={socialSignup.signupToken}
        suggested={socialSignup.suggested}
        completeEndpoint={socialSignup.completeEndpoint}
        providerName={socialSignup.providerName}
        onDone={async (res) => {
          try {
            goToDashboard(await adoptSession(res));
          } catch (err) {
            setError(err.message);
            setSocialSignup(null);
          }
        }}
        onCancel={() => setSocialSignup(null)}
      />
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card auth-card-wide">
        <img src="/logo-mark.png" alt="" className="auth-logo-mark" />
        <h1>สมัครสมาชิก CareLink</h1>
        <p className="auth-subtitle">เลือกบทบาทของคุณเพื่อเริ่มต้นใช้งาน</p>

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

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        <GoogleSignIn onSuccess={handleGoogle} onError={setError} text="signup_with" />
        <FacebookSignIn onSuccess={handleFacebook} onError={setError} label="สมัคร/เข้าสู่ระบบด้วย Facebook" />

        <form onSubmit={handleSubmit} className="form">
          <div className="form-grid-2">
            <label className="form-field">
              <span>ชื่อ-นามสกุล</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="เช่น สมศรี ใจดี" />
            </label>
            <label className="form-field">
              <span>เบอร์โทรศัพท์</span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="0812345678" />
            </label>
          </div>

          <label className="form-field">
            <span>รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </label>

          <label className="form-field">
            <span>
              {role === 'caregiver'
                ? 'อีเมล (จำเป็น — ใช้เป็นช่องทางติดต่อและรับอีเมลแจ้งเตือนความเคลื่อนไหวของบัญชี)'
                : 'อีเมล (ไม่บังคับ — ใช้รับอีเมลแจ้งเตือนความเคลื่อนไหวของบัญชี)'}
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required={role === 'caregiver'}
            />
          </label>

          <label className="form-field">
            <span>ที่อยู่ (ไม่บังคับ)</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ" />
          </label>

          <div className="location-block">
            <button type="button" className="btn btn-outline btn-sm" onClick={handleUseLocation}>
              📍 ใช้ตำแหน่งปัจจุบันของฉัน
            </button>
            {locStatus && <span className="location-status">{locStatus}</span>}
            {locError && <span className="location-error">{locError}</span>}
          </div>

          {role === 'caregiver' && (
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
                    placeholder="200"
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
                <span>ประวัติ/ประสบการณ์โดยย่อ (ไม่บังคับ)</span>
                <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} placeholder="เล่าประสบการณ์การดูแลของคุณ..." />
              </label>

              <Banner type="warning">
                หลังสมัครสมาชิก บัญชีของคุณจะอยู่ในสถานะ "รอตรวจสอบ" และต้องได้รับการอนุมัติจากแอดมินก่อนจึงจะรับงานได้
              </Banner>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังสมัครสมาชิก...' : 'สมัครสมาชิก'}
          </button>
        </form>

        <p className="auth-footer">
          มีบัญชีอยู่แล้ว? <Link to="/login">เข้าสู่ระบบ</Link>
        </p>
      </div>
    </div>
  );
}
