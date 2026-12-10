import { createAuthContext } from '@shared/context/createAuthContext';
import { api, getToken, setToken } from '../lib/api';

// เว็บนี้สำหรับครอบครัวและผู้ดูแลเท่านั้น บัญชีแอดมินต้องใช้เว็บแยกที่ /admin
export const { AuthProvider, useAuth } = createAuthContext({
  api,
  getToken,
  setToken,
  allowedRoles: ['family', 'caregiver'],
  wrongRoleMessage: 'บัญชีผู้ดูแลระบบต้องเข้าสู่ระบบที่หน้าแผงควบคุมแอดมิน (/admin)',
});
