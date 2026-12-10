import { createAuthContext } from '@shared/context/createAuthContext';
import { api, getToken, setToken } from '../lib/api';

// เว็บนี้อนุญาตเฉพาะบทบาทแอดมินเท่านั้น
export const { AuthProvider, useAuth } = createAuthContext({
  api,
  getToken,
  setToken,
  allowedRoles: ['admin'],
  wrongRoleMessage: 'บัญชีนี้ไม่ใช่บัญชีผู้ดูแลระบบ กรุณาเข้าสู่ระบบที่เว็บผู้ใช้งานแทน',
});
