import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Banner from '@shared/components/Banner';

export default function Login() {
  const { login, user, loading } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <div className="page-loading">กำลังโหลด...</div>;
  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(phone, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page admin-login-page">
      <div className="auth-card">
        <div className="admin-login-head">
          <img src="/admin/logo-mark.png" alt="" className="admin-login-logo" />
          <h1>CareLink Admin</h1>
          <p className="auth-subtitle">แผงควบคุมสำหรับผู้ดูแลระบบเท่านั้น</p>
        </div>

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        <form onSubmit={handleSubmit} className="form">
          <label className="form-field">
            <span>เบอร์โทรศัพท์</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0800000000"
              autoComplete="username"
              required
            />
          </label>
          <label className="form-field">
            <span>รหัสผ่าน</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบผู้ดูแลระบบ'}
          </button>
        </form>

        <p className="auth-footer">
          ไม่ใช่ผู้ดูแลระบบ? <a href="/">ไปที่เว็บผู้ใช้งาน</a>
        </p>
      </div>
    </div>
  );
}
