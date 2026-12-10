import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="page-loading">กำลังโหลด...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (role && user.role !== role) {
    const fallback = user.role === 'family' ? '/family' : '/caregiver';
    return <Navigate to={fallback} replace />;
  }
  return children;
}
