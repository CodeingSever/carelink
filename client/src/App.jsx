import { Routes, Route, Link } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Search from './pages/Search';
import CaregiverProfile from './pages/CaregiverProfile';
import FamilyDashboard from './pages/FamilyDashboard';
import CaregiverDashboard from './pages/CaregiverDashboard';
import Profile from './pages/Profile';
import Verification from './pages/Verification';
import Wallet from './pages/Wallet';
import Rules from './pages/Rules';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <div className="app-shell">
      <Navbar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/search" element={<Search />} />
          <Route path="/caregivers/:id" element={<CaregiverProfile />} />
          <Route
            path="/family"
            element={
              <ProtectedRoute role="family">
                <FamilyDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/caregiver"
            element={
              <ProtectedRoute role="caregiver">
                <CaregiverDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/verification"
            element={
              <ProtectedRoute role="caregiver">
                <Verification />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wallet"
            element={
              <ProtectedRoute>
                <Wallet />
              </ProtectedRoute>
            }
          />
          <Route path="/rules" element={<Rules />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="app-footer">
        <p>CareLink · แพลตฟอร์มจับคู่ผู้ดูแลผู้สูงอายุระดับชุมชน · MVP เพื่อการศึกษา</p>
        <p className="app-footer-links">
          <Link to="/rules">กฎการใช้งาน</Link>
        </p>
        <p className="app-footer-copyright">© {new Date().getFullYear()} Dev Nine. สงวนลิขสิทธิ์ทั้งหมด</p>
      </footer>
    </div>
  );
}
