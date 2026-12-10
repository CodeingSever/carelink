// สร้าง API client ที่ผูกกับ localStorage คนละคีย์
//
// เว็บผู้ใช้และเว็บแอดมินอยู่บนโดเมนเดียวกันจึงใช้ localStorage ร่วมกัน
// การแยกคีย์ทำให้ session ของสองระบบไม่ทับกัน (ล็อกอินแอดมินไม่เตะผู้ใช้ออก และกลับกัน)

export function createApi(tokenKey) {
  function getToken() {
    return localStorage.getItem(tokenKey);
  }

  function setToken(token) {
    if (token) localStorage.setItem(tokenKey, token);
    else localStorage.removeItem(tokenKey);
  }

  async function request(path, { method = 'GET', body, auth = true } = {}) {
    // ข้ามหน้าเตือนของ ngrok free (interstitial) สำหรับ request แบบ fetch — ไม่กระทบตอนรันผ่านโดเมนอื่น
    const headers = { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' };
    if (auth) {
      const token = getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    let res;
    try {
      res = await fetch(`/api${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่อและลองใหม่อีกครั้ง');
    }

    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      throw new Error((data && data.error) || `เกิดข้อผิดพลาด (${res.status})`);
    }
    return data;
  }

  return {
    getToken,
    setToken,
    api: {
      get: (path) => request(path, { method: 'GET' }),
      post: (path, body) => request(path, { method: 'POST', body }),
      patch: (path, body) => request(path, { method: 'PATCH', body }),
      del: (path) => request(path, { method: 'DELETE' }),
    },
  };
}
