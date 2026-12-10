import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Banner from '@shared/components/Banner';
import GoogleSignIn from '../components/GoogleSignIn';
import FacebookSignIn from '../components/FacebookSignIn';
import GoogleCompleteProfile from '../components/GoogleCompleteProfile';

export default function Login() {
  const { login, adoptSession } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [socialSignup, setSocialSignup] = useState(null);

  const goToDashboard = (user) => navigate(user.role === 'family' ? '/family' : '/caregiver');

  // ใช้ร่วมกันทั้ง Google และ Facebook
  const makeSocialHandler = (completeEndpoint, providerName) => async (res) => {
    setError('');
    // ผู้ใช้ใหม่ต้องเลือกบทบาทก่อนจึงจะสร้างบัญชี
    if (res.needsProfile) {
      setSocialSignup({ signupToken: res.signupToken, suggested: res.suggested, completeEndpoint, providerName });
      return;
    }
    try {
      goToDashboard(await adoptSession(res));
    } catch (err) {
      setError(err.message);
    }
  };
  const handleGoogle = makeSocialHandler('/auth/google/complete', 'Google');
  const handleFacebook = makeSocialHandler('/auth/facebook/complete', 'Facebook');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(phone, password);
      navigate(user.role === 'family' ? '/family' : '/caregiver');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (p, pw) => {
    setPhone(p);
    setPassword(pw);
    setError('');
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
      <div className="auth-card">
        <img src="/logo.png" alt="CareLink" className="auth-logo" />
        <h1>เข้าสู่ระบบ</h1>
        <p className="auth-subtitle">เข้าสู่ระบบเพื่อจอง ให้บริการ หรือจัดการระบบ CareLink</p>

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        <GoogleSignIn onSuccess={handleGoogle} onError={setError} />
        <FacebookSignIn onSuccess={handleFacebook} onError={setError} />

        <form onSubmit={handleSubmit} className="form">
          <label className="form-field">
            <span>เบอร์โทรศัพท์</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812345678"
              required
            />
          </label>
          <label className="form-field">
            <span>รหัสผ่าน</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
          </button>
        </form>

        <div className="demo-quickfill">
          <p>ทดลองใช้อย่างรวดเร็ว:</p>
          <div className="demo-quickfill-buttons">
            <button type="button" onClick={() => fillDemo('0811111111', 'family123')}>ครอบครัว</button>
            <button type="button" onClick={() => fillDemo('0822222222', 'care123')}>ผู้ดูแล</button>
          </div>
        </div>

        <p className="auth-footer">
          ยังไม่มีบัญชี? <Link to="/register">สมัครสมาชิก</Link>
        </p>
      </div>
    </div>
  );
}
