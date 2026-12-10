import { createContext, useContext, useEffect, useState, useCallback } from 'react';

// สร้าง AuthContext ที่ผูกกับ API client ของแต่ละเว็บ (ผู้ใช้ / แอดมิน)
// allowedRoles ใช้กันไม่ให้บทบาทที่ไม่เกี่ยวข้องล็อกอินผิดเว็บ
export function createAuthContext({ api, getToken, setToken, allowedRoles, wrongRoleMessage }) {
  const AuthContext = createContext(null);

  function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);

    const refreshMe = useCallback(async () => {
      if (!getToken()) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      try {
        const data = await api.get('/auth/me');
        if (allowedRoles && !allowedRoles.includes(data.user.role)) {
          setToken(null);
          setUser(null);
          setProfile(null);
        } else {
          setUser(data.user);
          setProfile(data.profile);
        }
      } catch {
        setToken(null);
        setUser(null);
        setProfile(null);
      } finally {
        setLoading(false);
      }
    }, []);

    useEffect(() => {
      refreshMe();
    }, [refreshMe]);

    const login = async (phone, password) => {
      const data = await api.post('/auth/login', { phone, password });
      if (allowedRoles && !allowedRoles.includes(data.user.role)) {
        // ไม่เก็บ token ที่ใช้ผิดเว็บ เพื่อไม่ให้ session ค้าง
        throw new Error(wrongRoleMessage || 'บัญชีนี้ไม่สามารถเข้าใช้งานส่วนนี้ได้');
      }
      setToken(data.token);
      setUser(data.user);
      if (data.user.role === 'caregiver') {
        await refreshMe();
      }
      return data.user;
    };

    const register = async (payload) => {
      const data = await api.post('/auth/register', payload);
      setToken(data.token);
      setUser(data.user);
      if (data.user.role === 'caregiver') {
        await refreshMe();
      }
      return data.user;
    };

    /** ตั้ง session จากผลลัพธ์ของ Google login (token + user มาแล้ว) */
    const adoptSession = async (data) => {
      if (allowedRoles && !allowedRoles.includes(data.user.role)) {
        throw new Error(wrongRoleMessage || 'บัญชีนี้ไม่สามารถเข้าใช้งานส่วนนี้ได้');
      }
      setToken(data.token);
      setUser(data.user);
      if (data.user.role === 'caregiver') {
        await refreshMe();
      }
      return data.user;
    };

    const logout = () => {
      setToken(null);
      setUser(null);
      setProfile(null);
    };

    return (
      <AuthContext.Provider value={{ user, profile, loading, login, register, adoptSession, logout, refreshMe }}>
        {children}
      </AuthContext.Provider>
    );
  }

  function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth ต้องใช้ภายใน AuthProvider เท่านั้น');
    return ctx;
  }

  return { AuthProvider, useAuth };
}
