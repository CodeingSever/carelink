import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '@shared/context/ThemeContext';
import { useState } from 'react';

const ROLE_LABEL = { family: 'ครอบครัว', caregiver: 'ผู้ดูแล' };

export default function Navbar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const dashboardPath = user?.role === 'family' ? '/family' : '/caregiver';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand" onClick={() => setMenuOpen(false)}>
          <img src="/logo-mark.png" alt="" className="brand-logo" width="32" height="32" />
          <span>CareLink</span>
        </Link>

        <button
          className="navbar-toggle"
          aria-label="เปิดเมนู"
          onClick={() => setMenuOpen((v) => !v)}
        >
          ☰
        </button>

        <nav className={`navbar-links ${menuOpen ? 'navbar-links-open' : ''}`}>
          {!user && (
            <>
              <NavLink to="/search" onClick={() => setMenuOpen(false)}>ค้นหาผู้ดูแล</NavLink>
              <NavLink to="/login" onClick={() => setMenuOpen(false)}>เข้าสู่ระบบ</NavLink>
              <Link to="/register" className="btn btn-primary btn-sm" onClick={() => setMenuOpen(false)}>
                สมัครสมาชิก
              </Link>
            </>
          )}
          {user && (
            <>
              {user.role === 'family' && (
                <NavLink to="/search" onClick={() => setMenuOpen(false)}>ค้นหาผู้ดูแล</NavLink>
              )}
              <NavLink to={dashboardPath} onClick={() => setMenuOpen(false)}>แดชบอร์ดของฉัน</NavLink>
              {user.role === 'caregiver' && (
                <NavLink to="/verification" onClick={() => setMenuOpen(false)}>ยืนยันตัวตน</NavLink>
              )}
              <NavLink to="/wallet" onClick={() => setMenuOpen(false)}>👛 กระเป๋าเงิน</NavLink>
              <NavLink to="/profile" onClick={() => setMenuOpen(false)}>โปรไฟล์</NavLink>
              <span className="navbar-role-chip">{ROLE_LABEL[user.role]}: {user.name}</span>
              <button className="btn btn-outline btn-sm" onClick={handleLogout}>ออกจากระบบ</button>
            </>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            title={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </nav>
      </div>
    </header>
  );
}
