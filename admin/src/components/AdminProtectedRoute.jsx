import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AdminProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">กำลังตรวจสอบสิทธิ์...</div>;
  if (!user || user.role !== 'admin') return <Navigate to="/login" replace />;
  return children;
}
