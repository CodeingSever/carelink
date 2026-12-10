import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '@shared/context/ThemeContext';
import { api } from '../lib/api';

const NAV = [
  { to: '/', label: 'ภาพรวมระบบ', icon: '📊', end: true },
  { to: '/verification', label: 'ยืนยันตัวตน', icon: '🪪', badgeKey: 'pendingVerificationDocs' },
  { to: '/caregivers', label: 'ผู้ดูแลทั้งหมด', icon: '🧑‍⚕️' },
  { to: '/bookings', label: 'การจองทั้งหมด', icon: '📅' },
  { to: '/database', label: 'ฐานข้อมูล', icon: '🗄️' },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [counts, setCounts] = useState({});
  const [menuOpen, setMenuOpen] = useState(false);

  // ดึงตัวเลขแจ้งเตือนบนเมนู และรีเฟรชเมื่อกลับมาโฟกัสหน้าต่าง
  useEffect(() => {
    const load = () => api.get('/admin/overview').then(setCounts).catch(() => {});
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="admin-brand">
          <span className="brand-icon" aria-hidden="true">🛡️</span>
          <div>
            <strong>CareLink</strong>
            <span className="admin-brand-sub">แผงควบคุมผู้ดูแลระบบ</span>
          </div>
        </div>

        <nav className="admin-nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) => (isActive ? 'admin-nav-link active' : 'admin-nav-link')}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span className="admin-nav-label">{item.label}</span>
              {item.badgeKey && counts[item.badgeKey] > 0 && (
                <span className="tab-badge">{counts[item.badgeKey]}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <a href="/" className="admin-nav-link admin-nav-external">
            <span aria-hidden="true">↗</span>
            <span className="admin-nav-label">ไปเว็บผู้ใช้งาน</span>
          </a>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button
            className="navbar-toggle admin-menu-toggle"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="เปิดเมนู"
          >
            ☰
          </button>
          <span className="admin-topbar-title">แผงควบคุมผู้ดูแลระบบ</span>
          <div className="admin-topbar-right">
            <span className="navbar-role-chip">{user?.name}</span>
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleLogout}>ออกจากระบบ</button>
          </div>
        </header>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
