const jwt = require('jsonwebtoken');
const repo = require('../repo');

const JWT_SECRET = process.env.JWT_SECRET || 'carelink-dev-secret-change-in-production';

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

// ข้อความแจ้งเหตุผล/กำหนดเวลาที่ถูกระงับบัญชี ใช้ร่วมกันทั้งตอนล็อกอินและตอนเรียก API ด้วย token เดิม
function banMessage(user) {
  const parts = ['บัญชีนี้ถูกระงับการใช้งาน'];
  if (user.banReason) parts.push(`เหตุผล: ${user.banReason}`);
  if (user.bannedUntil) parts.push(`จนถึง ${new Date(user.bannedUntil).toLocaleString('th-TH')}`);
  else parts.push('(ถาวร)');
  return parts.join(' ');
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    // เช็คสถานะแบนทุกคำขอ (ไม่ใช่แค่ตอนล็อกอิน) — ถ้าเป็นแบนชั่วคราวที่หมดเวลาแล้วจะปลดแบนให้อัตโนมัติ
    const user = await repo.checkAndClearExpiredBan(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้นี้แล้ว กรุณาเข้าสู่ระบบใหม่' });
    }
    if (repo.isBanActive(user)) {
      return res.status(403).json({ error: banMessage(user), banned: true });
    }
    req.userId = payload.sub;
    req.userRole = payload.role;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.userRole)) {
      return res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้' });
    }
    next();
  };
}

module.exports = { signToken, requireAuth, requireRole, JWT_SECRET, banMessage };
