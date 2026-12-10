import { Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/AdminLayout';
import AdminProtectedRoute from './components/AdminProtectedRoute';
import Login from './pages/Login';
import Overview from './pages/Overview';
import Caregivers from './pages/Caregivers';
import Bookings from './pages/Bookings';
import VerificationQueue from './pages/VerificationQueue';
import Database from './pages/Database';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <AdminProtectedRoute>
            <AdminLayout />
          </AdminProtectedRoute>
        }
      >
        <Route index element={<Overview />} />
        <Route path="caregivers" element={<Caregivers />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="verification" element={<VerificationQueue />} />
        <Route path="database" element={<Database />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
