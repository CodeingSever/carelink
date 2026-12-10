// ระบบป้องกันการโจมตีเว็บ — เขียนเองทั้งหมด ไม่พึ่ง dependency ภายนอก
// (แนวทางเดียวกับที่โปรเจกต์เลือกใช้ node:sqlite แทน better-sqlite3)
//
// ครอบคลุม:
//   1. Rate limiting รายไอพี (กันยิงถล่ม / DoS ระดับแอป)
//   2. ล็อกชั่วคราวเมื่อล็อกอินผิดซ้ำ ๆ (กัน brute force เดารหัสผ่าน)
//   3. Security headers (กัน XSS / clickjacking / MIME sniffing)
//   4. จำกัดขนาด body และกัน payload แปลก ๆ

// ---------- เก็บสถิติในหน่วยความจำ ----------
// พอสำหรับเซิร์ฟเวอร์เครื่องเดียว ถ้าขยายเป็นหลายเครื่องให้ย้ายไป Redis
const hits = new Map();      // key -> { count, resetAt }
const failures = new Map();  // key -> { count, blockedUntil }

// ล้างรายการที่หมดอายุเป็นระยะ กันหน่วยความจำบวมจาก IP ที่ไม่กลับมาอีก
const CLEANUP_MS = 60_000;
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  for (const [k, v] of failures) if ((v.blockedUntil || 0) <= now && v.count === 0) failures.delete(k);
}, CLEANUP_MS).unref();

/**
 * หา IP จริงของผู้เรียก
 * เว็บรันหลัง Cloudflare Tunnel จึงต้องอ่านจาก header ที่ proxy ใส่มา
 * ไม่งั้นทุกคนจะกลายเป็น IP เดียวกันแล้วโดนลิมิตร่วมกันหมด
 */
function clientIp(req) {
  return (
    req.headers['cf-connecting-ip'] ||
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

/**
 * Rate limiter แบบ fixed window
 * @param {{windowMs:number, max:number, name:string, message?:string}} opts
 */
function rateLimit({ windowMs, max, name, message }) {
  return (req, res, next) => {
    const key = `${name}:${clientIp(req)}`;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: message || `คุณส่งคำขอถี่เกินไป กรุณารออีก ${retryAfter} วินาทีแล้วลองใหม่`,
      });
    }
    next();
  };
}

/**
 * กัน brute force: ถ้าล็อกอินผิดเกินจำนวนที่กำหนด จะบล็อกชั่วคราว
 * นับแยกตาม IP + เบอร์โทรที่พยายามเข้า เพื่อไม่ให้คนหนึ่งไปล็อกบัญชีคนอื่นได้ง่าย ๆ
 */
function loginGuard({ maxFails = 5, blockMs = 15 * 60_000 } = {}) {
  return (req, res, next) => {
    const key = `${clientIp(req)}|${(req.body?.phone || '').trim()}`;
    const rec = failures.get(key);
    const now = Date.now();

    if (rec?.blockedUntil > now) {
      const mins = Math.ceil((rec.blockedUntil - now) / 60000);
      return res.status(429).json({
        error: `พยายามเข้าสู่ระบบผิดหลายครั้งเกินไป บัญชีนี้ถูกล็อกชั่วคราว กรุณารออีก ${mins} นาที`,
      });
    }

    // ดักผลลัพธ์ตอนตอบกลับ เพื่อรู้ว่าล็อกอินสำเร็จหรือไม่
    const origJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 401) {
        const cur = failures.get(key) || { count: 0, blockedUntil: 0 };
        cur.count += 1;
        if (cur.count >= maxFails) {
          cur.blockedUntil = Date.now() + blockMs;
          cur.count = 0;
          console.warn(`[security] ล็อกชั่วคราวหลังล็อกอินผิด ${maxFails} ครั้ง: ${key}`);
        }
        failures.set(key, cur);
      } else if (res.statusCode >= 200 && res.statusCode < 300) {
        failures.delete(key); // สำเร็จแล้วล้างประวัติ
      }
      return origJson(body);
    };
    next();
  };
}

/**
 * Security headers
 * ตั้งค่าเองแทนการใช้ helmet เพื่อไม่ต้องเพิ่ม dependency
 */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');                       // กันเว็บอื่นเอาไปฝัง iframe (clickjacking)
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');                         // ปิดตัวกรองเก่าที่มีบั๊ก ใช้ CSP แทน
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups'); // ให้ Google Sign-In popup ทำงานได้
  // บังคับ HTTPS เมื่อเข้าผ่านโดเมนจริง (ข้ามตอนรันในเครื่อง)
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      // Google Sign-In + Google Maps ต้องโหลดสคริปต์จากโดเมนของ Google
      "script-src 'self' 'unsafe-inline' https://accounts.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://accounts.google.com",
      "frame-src https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
}

/** ปฏิเสธ request ที่ Content-Type ไม่ใช่ JSON บน endpoint ที่รับ body */
function requireJson(req, res, next) {
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    const ct = req.headers['content-type'] || '';
    if (!ct.includes('application/json')) {
      return res.status(415).json({ error: 'ต้องส่งข้อมูลเป็น JSON (Content-Type: application/json)' });
    }
  }
  next();
}

module.exports = { rateLimit, loginGuard, securityHeaders, requireJson, clientIp };
