import { createApi } from '@shared/lib/api';

// ใช้คีย์ token คนละตัวกับเว็บผู้ใช้ เพื่อให้ทั้งสองระบบล็อกอินพร้อมกันได้โดยไม่ทับกัน
export const { api, getToken, setToken } = createApi('carelink_admin_token');
