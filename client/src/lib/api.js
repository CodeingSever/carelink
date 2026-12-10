import { createApi } from '@shared/lib/api';

// เว็บผู้ใช้ใช้คีย์ token แยกจากเว็บแอดมิน
export const { api, getToken, setToken } = createApi('carelink_token');
