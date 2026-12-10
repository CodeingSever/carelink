const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const repo = require('../repo');
const jwt = require('jsonwebtoken');
const { signToken, requireAuth, JWT_SECRET, banMessage } = require('../middleware/auth');
const { publicUser } = require('../utils/serialize');
const { verifyGoogleIdToken, isEnabled: googleEnabled, getClientId } = require('../auth/google');
const { verifyFacebookAccessToken, isEnabled: facebookEnabled, getAppId: getFacebookAppId } = require('../auth/facebook');

const router = express.Router();
const SALT_ROUNDS = 10;

const SKILL_OPTIONS = [
  'ดูแลผู้สูงอายุติดเตียง',
  'ทำแผล/พลิกตัว',
  'ทำกายภาพเบื้องต้น',
  'ทำอาหารเพื่อสุขภาพ',
  'ทำความสะอาดบ้าน',
  'พาไปหาหมอ',
  'ดูแลผู้ป่วยอัลไซเมอร์',
  'พูดคุยเป็นเพื่อน',
];

router.get('/skills', (req, res) => {
  res.json({ skills: SKILL_OPTIONS });
});

function isValidPhone(phone) {
  return typeof phone === 'string' && /^0\d{8,9}$/.test(phone.trim());
}

// อีเมล: บังคับสำหรับผู้ดูแล (ใช้เป็นช่องทางติดต่อหลัก) ไม่บังคับสำหรับครอบครัว
// ใช้รับ "อีเมลแจ้งเตือน" เท่านั้น ไม่ใช่ช่องทางเข้าสู่ระบบ (เข้าสู่ระบบด้วยเบอร์โทร+รหัสผ่าน หรือ Google เท่านั้น)
function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

router.post('/register', async (req, res) => {
  const { role, name, phone, password, email, address, lat, lng, skills, hourlyRate, bio, yearsExperience } = req.body || {};

  if (!['family', 'caregiver'].includes(role)) {
    return res.status(400).json({ error: 'บทบาทต้องเป็นครอบครัวหรือผู้ดูแลเท่านั้น' });
  }
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง' });
  }
  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (เช่น 0812345678)' });
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
  }
  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  if (role === 'caregiver' && !trimmedEmail) {
    return res.status(400).json({ error: 'กรุณากรอกอีเมลสำหรับติดต่อและรับการแจ้งเตือน' });
  }
  if (trimmedEmail && !isValidEmail(trimmedEmail)) {
    return res.status(400).json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' });
  }
  if (trimmedEmail && await repo.getUserByEmail(trimmedEmail)) {
    return res.status(409).json({ error: 'อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว' });
  }

  const existing = await repo.getUserByPhone(phone.trim());
  if (existing) {
    return res.status(409).json({ error: 'เบอร์โทรศัพท์นี้มีการสมัครสมาชิกแล้ว' });
  }

  if (role === 'caregiver') {
    if (!Array.isArray(skills) || skills.length === 0) {
      return res.status(400).json({ error: 'กรุณาเลือกทักษะอย่างน้อย 1 ข้อ' });
    }
    const rate = Number(hourlyRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      return res.status(400).json({ error: 'กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง' });
    }
  }

  const user = await repo.insertUser({
    id: db.nextId('user'),
    role,
    name: name.trim(),
    phone: phone.trim(),
    passwordHash: bcrypt.hashSync(password, SALT_ROUNDS),
    email: trimmedEmail,
    address: (address || '').trim(),
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null,
  });

  if (role === 'caregiver') {
    const yearsNum = Number(yearsExperience);
    await repo.insertCaregiverProfile({
      userId: user.id,
      skills: skills.filter((s) => typeof s === 'string'),
      hourlyRate: Number(hourlyRate),
      bio: (bio || '').trim(),
      yearsExperience: Number.isFinite(yearsNum) && yearsNum >= 0 ? yearsNum : null,
      verified: false,
      verificationStatus: 'pending',
    });
  }

  const token = signToken(user);
  res.status(201).json({ token, user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const { phone, password } = req.body || {};
  if (!phone || !password) {
    return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์และรหัสผ่าน' });
  }
  const user = await repo.getUserByPhone(phone.trim());
  // บัญชีที่สมัครผ่าน Google/Facebook ไม่มีรหัสผ่าน จึงต้องแจ้งให้ไปใช้ปุ่มโซเชียลแทน
  // (ถ้าไม่ดักไว้ bcrypt.compareSync จะโยน error เพราะ passwordHash เป็น null)
  if (user && !user.passwordHash) {
    const via = user.facebookId ? 'Facebook' : 'Google';
    return res.status(401).json({
      error: `บัญชีนี้เข้าสู่ระบบด้วย ${via} กรุณากดปุ่ม "เข้าสู่ระบบด้วย ${via}"`,
    });
  }
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'เบอร์โทรศัพท์หรือรหัสผ่านไม่ถูกต้อง' });
  }
  const current = await repo.checkAndClearExpiredBan(user.id); // ปลดแบนชั่วคราวที่หมดเวลาแล้วให้อัตโนมัติ
  if (repo.isBanActive(current)) {
    return res.status(403).json({ error: banMessage(current), banned: true });
  }
  const token = signToken(current);
  res.json({ token, user: publicUser(current) });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await repo.getUserById(req.userId);
  if (!user) return res.status(404).json({ error: 'ไม่พบผู้ใช้งาน' });
  let profile = null;
  if (user.role === 'caregiver') {
    profile = await repo.getCaregiverProfile(user.id);
  }
  res.json({ user: publicUser(user), profile });
});

// PATCH /api/auth/me - แก้ไขข้อมูลโปรไฟล์ของตนเอง
router.patch('/me', requireAuth, async (req, res) => {
  const { name, email, address, lat, lng, skills, hourlyRate, bio, yearsExperience } = req.body || {};
  const user = await repo.getUserById(req.userId);
  if (!user) return res.status(404).json({ error: 'ไม่พบผู้ใช้งาน' });

  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2)) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง' });
  }
  let trimmedEmail;
  if (email !== undefined) {
    trimmedEmail = typeof email === 'string' ? email.trim() : '';
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      return res.status(400).json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' });
    }
    if (trimmedEmail) {
      const owner = await repo.getUserByEmail(trimmedEmail);
      if (owner && owner.id !== user.id) {
        return res.status(409).json({ error: 'อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว' });
      }
    }
  }

  const updatedUser = await repo.updateUser(user.id, {
    name: name !== undefined ? name.trim() : user.name,
    email: email !== undefined ? trimmedEmail : user.email,
    address: address !== undefined ? address.trim() : user.address,
    lat: lat !== undefined ? lat : user.lat,
    lng: lng !== undefined ? lng : user.lng,
  });

  let profile = null;
  if (user.role === 'caregiver') {
    const existingProfile = await repo.getCaregiverProfile(user.id);
    if (existingProfile) {
      if (skills !== undefined && (!Array.isArray(skills) || skills.length === 0)) {
        return res.status(400).json({ error: 'กรุณาเลือกทักษะอย่างน้อย 1 ข้อ' });
      }
      if (hourlyRate !== undefined && (!Number.isFinite(Number(hourlyRate)) || Number(hourlyRate) <= 0)) {
        return res.status(400).json({ error: 'กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง' });
      }
      const yearsNum = Number(yearsExperience);
      profile = await repo.updateCaregiverProfile(user.id, {
        skills: skills !== undefined ? skills : existingProfile.skills,
        hourlyRate: hourlyRate !== undefined ? Number(hourlyRate) : existingProfile.hourlyRate,
        bio: bio !== undefined ? bio.trim() : existingProfile.bio,
        yearsExperience:
          yearsExperience !== undefined
            ? (Number.isFinite(yearsNum) && yearsNum >= 0 ? yearsNum : existingProfile.yearsExperience)
            : existingProfile.yearsExperience,
      });
    }
  }

  res.json({ user: publicUser(updatedUser), profile });
});

// ---------- เข้าสู่ระบบด้วย Google ----------

// GET /api/auth/google/config - บอกหน้าเว็บว่าเปิดใช้ Google login ไหม และใช้ client id ตัวไหน
// client id ไม่ใช่ความลับ (ฝังอยู่ในหน้าเว็บอยู่แล้ว) จึงส่งให้ได้
router.get('/google/config', (req, res) => {
  res.json({ enabled: googleEnabled(), clientId: getClientId() });
});

// POST /api/auth/google - แลก ID token ของ Google เป็น token ของระบบเรา
//
// ผู้ใช้ใหม่จะยังไม่ถูกสร้างบัญชีทันที เพราะต้องเลือกก่อนว่าเป็นครอบครัวหรือผู้ดูแล
// จึงส่ง signupToken อายุสั้นกลับไปให้หน้าเว็บใช้ยืนยันตอนเลือกบทบาท
router.post('/google', async (req, res) => {
  if (!googleEnabled()) {
    return res.status(503).json({ error: 'ระบบยังไม่ได้เปิดใช้การเข้าสู่ระบบด้วย Google' });
  }

  let profile;
  try {
    profile = await verifyGoogleIdToken(req.body?.credential);
  } catch (err) {
    return res.status(401).json({ error: err.message });
  }

  // 1) เคยผูกบัญชี Google ไว้แล้ว -> เข้าสู่ระบบได้เลย
  let user = await repo.getUserByGoogleSub(profile.sub);

  // 2) ยังไม่เคยผูก แต่มีบัญชีเดิมที่ใช้อีเมลเดียวกัน -> ผูกให้อัตโนมัติ
  //    ปลอดภัยเพราะ Google ยืนยันอีเมลนี้แล้ว (ตรวจ email_verified ตอน verify token)
  if (!user && profile.email) {
    const existing = await repo.getUserByEmail(profile.email);
    if (existing) {
      user = await repo.linkGoogleAccount(existing.id, {
        googleSub: profile.sub,
        email: profile.email,
        avatarUrl: profile.picture,
      });
    }
  }

  if (user) {
    const current = await repo.checkAndClearExpiredBan(user.id);
    if (repo.isBanActive(current)) {
      return res.status(403).json({ error: banMessage(current), banned: true });
    }
    const token = signToken(current);
    return res.json({ token, user: publicUser(current), isNewUser: false });
  }

  // 3) ผู้ใช้ใหม่ -> ยังไม่สร้างบัญชี ให้ไปเลือกบทบาทก่อน
  const signupToken = jwt.sign(
    { googleSub: profile.sub, email: profile.email, name: profile.name, picture: profile.picture, purpose: 'google_signup' },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
  res.json({
    needsProfile: true,
    signupToken,
    suggested: { name: profile.name, email: profile.email, avatarUrl: profile.picture },
  });
});

// POST /api/auth/google/complete - สร้างบัญชีจริงหลังผู้ใช้เลือกบทบาทแล้ว
router.post('/google/complete', async (req, res) => {
  const { signupToken, role, name, phone, address, lat, lng, skills, hourlyRate, bio, yearsExperience } = req.body || {};

  let claims;
  try {
    claims = jwt.verify(signupToken, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'เซสชันการสมัครหมดอายุ กรุณาเข้าสู่ระบบด้วย Google อีกครั้ง' });
  }
  if (claims.purpose !== 'google_signup' || !claims.googleSub) {
    return res.status(400).json({ error: 'ข้อมูลการสมัครไม่ถูกต้อง' });
  }

  // กันสมัครซ้ำ กรณีกดหลายครั้งหรือมีคนสมัครไปแล้วระหว่างนี้
  if (await repo.getUserByGoogleSub(claims.googleSub)) {
    return res.status(409).json({ error: 'บัญชี Google นี้สมัครสมาชิกแล้ว กรุณาเข้าสู่ระบบ' });
  }
  if (!['family', 'caregiver'].includes(role)) {
    return res.status(400).json({ error: 'บทบาทต้องเป็นครอบครัวหรือผู้ดูแลเท่านั้น' });
  }

  const finalName = (name || claims.name || '').trim();
  if (finalName.length < 2) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง' });
  }

  // เบอร์โทร: บังคับสำหรับผู้ดูแล (ใช้เป็นช่องทางติดต่อ) ไม่บังคับสำหรับครอบครัว
  // ถ้ากรอกมาต้องถูกต้องและไม่ซ้ำเสมอไม่ว่าบทบาทใด
  let finalPhone = null;
  if (phone && phone.trim()) {
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (เช่น 0812345678)' });
    }
    if (await repo.getUserByPhone(phone.trim())) {
      return res.status(409).json({ error: 'เบอร์โทรศัพท์นี้มีการสมัครสมาชิกแล้ว' });
    }
    finalPhone = phone.trim();
  } else if (role === 'caregiver') {
    return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์สำหรับติดต่อ' });
  }

  if (role === 'caregiver') {
    if (!Array.isArray(skills) || skills.length === 0) {
      return res.status(400).json({ error: 'กรุณาเลือกทักษะอย่างน้อย 1 ข้อ' });
    }
    if (!Number.isFinite(Number(hourlyRate)) || Number(hourlyRate) <= 0) {
      return res.status(400).json({ error: 'กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง' });
    }
  }

  const user = await repo.insertUser({
    id: db.nextId('user'),
    role,
    name: finalName,
    phone: finalPhone,
    passwordHash: null,           // เข้าสู่ระบบผ่าน Google เท่านั้น
    email: claims.email || '',
    googleSub: claims.googleSub,
    avatarUrl: claims.picture || '',
    address: (address || '').trim(),
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null,
  });

  if (role === 'caregiver') {
    const yearsNum = Number(yearsExperience);
    await repo.insertCaregiverProfile({
      userId: user.id,
      skills: skills.filter((s) => typeof s === 'string'),
      hourlyRate: Number(hourlyRate),
      bio: (bio || '').trim(),
      yearsExperience: Number.isFinite(yearsNum) && yearsNum >= 0 ? yearsNum : null,
      verified: false,
      verificationStatus: 'pending',
    });
  }

  res.status(201).json({ token: signToken(user), user: publicUser(user), isNewUser: true });
});

// ---------- เข้าสู่ระบบด้วย Facebook ----------

// GET /api/auth/facebook/config - บอกหน้าเว็บว่าเปิดใช้ Facebook login ไหม และ App ID ตัวไหน
// App ID ไม่ใช่ความลับ (ฝังในหน้าเว็บอยู่แล้ว) จึงส่งให้ได้ — App Secret ไม่ส่งเด็ดขาด
router.get('/facebook/config', (req, res) => {
  res.json({ enabled: facebookEnabled(), appId: getFacebookAppId() });
});

// POST /api/auth/facebook - แลก access token ของ Facebook เป็น token ของระบบเรา
router.post('/facebook', async (req, res) => {
  if (!facebookEnabled()) {
    return res.status(503).json({ error: 'ระบบยังไม่ได้เปิดใช้การเข้าสู่ระบบด้วย Facebook' });
  }

  let profile;
  try {
    profile = await verifyFacebookAccessToken(req.body?.accessToken);
  } catch (err) {
    return res.status(401).json({ error: err.message });
  }

  // 1) เคยผูกบัญชี Facebook ไว้แล้ว -> เข้าสู่ระบบได้เลย
  let user = await repo.getUserByFacebookId(profile.id);

  // 2) ยังไม่เคยผูก แต่มีบัญชีเดิมที่ใช้อีเมลเดียวกัน -> ผูกให้อัตโนมัติ
  //    Facebook ยืนยันอีเมลที่คืนมาแล้ว (บัญชีต้องยืนยันอีเมลก่อนถึงจะแชร์)
  if (!user && profile.email) {
    const existing = await repo.getUserByEmail(profile.email);
    if (existing) {
      user = await repo.linkFacebookAccount(existing.id, {
        facebookId: profile.id,
        email: profile.email,
        avatarUrl: profile.picture,
      });
    }
  }

  if (user) {
    const current = await repo.checkAndClearExpiredBan(user.id);
    if (repo.isBanActive(current)) {
      return res.status(403).json({ error: banMessage(current), banned: true });
    }
    const token = signToken(current);
    return res.json({ token, user: publicUser(current), isNewUser: false });
  }

  // 3) ผู้ใช้ใหม่ -> ยังไม่สร้างบัญชี ให้ไปเลือกบทบาทก่อน
  const signupToken = jwt.sign(
    { facebookId: profile.id, email: profile.email, name: profile.name, picture: profile.picture, purpose: 'facebook_signup' },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
  res.json({
    needsProfile: true,
    signupToken,
    suggested: { name: profile.name, email: profile.email, avatarUrl: profile.picture },
  });
});

// POST /api/auth/facebook/complete - สร้างบัญชีจริงหลังผู้ใช้เลือกบทบาทแล้ว
router.post('/facebook/complete', async (req, res) => {
  const { signupToken, role, name, phone, address, lat, lng, skills, hourlyRate, bio, yearsExperience } = req.body || {};

  let claims;
  try {
    claims = jwt.verify(signupToken, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'เซสชันการสมัครหมดอายุ กรุณาเข้าสู่ระบบด้วย Facebook อีกครั้ง' });
  }
  if (claims.purpose !== 'facebook_signup' || !claims.facebookId) {
    return res.status(400).json({ error: 'ข้อมูลการสมัครไม่ถูกต้อง' });
  }

  if (await repo.getUserByFacebookId(claims.facebookId)) {
    return res.status(409).json({ error: 'บัญชี Facebook นี้สมัครสมาชิกแล้ว กรุณาเข้าสู่ระบบ' });
  }
  if (!['family', 'caregiver'].includes(role)) {
    return res.status(400).json({ error: 'บทบาทต้องเป็นครอบครัวหรือผู้ดูแลเท่านั้น' });
  }

  const finalName = (name || claims.name || '').trim();
  if (finalName.length < 2) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง' });
  }

  let finalPhone = null;
  if (phone && phone.trim()) {
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (เช่น 0812345678)' });
    }
    if (await repo.getUserByPhone(phone.trim())) {
      return res.status(409).json({ error: 'เบอร์โทรศัพท์นี้มีการสมัครสมาชิกแล้ว' });
    }
    finalPhone = phone.trim();
  } else if (role === 'caregiver') {
    return res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์สำหรับติดต่อ' });
  }

  if (role === 'caregiver') {
    if (!Array.isArray(skills) || skills.length === 0) {
      return res.status(400).json({ error: 'กรุณาเลือกทักษะอย่างน้อย 1 ข้อ' });
    }
    if (!Number.isFinite(Number(hourlyRate)) || Number(hourlyRate) <= 0) {
      return res.status(400).json({ error: 'กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง' });
    }
    // Facebook อาจไม่ส่งอีเมลมาถ้าผู้ใช้ปฏิเสธสิทธิ์ — ผู้ดูแลต้องมีอีเมลติดต่อเสมอ
    if (!claims.email) {
      return res.status(400).json({ error: 'บัญชี Facebook นี้ไม่มีอีเมล กรุณาอนุญาตสิทธิ์อีเมลก่อนสมัครเป็นผู้ดูแล หรือสมัครด้วยเบอร์โทรแทน' });
    }
  }

  const user = await repo.insertUser({
    id: db.nextId('user'),
    role,
    name: finalName,
    phone: finalPhone,
    passwordHash: null,           // เข้าสู่ระบบผ่าน Facebook เท่านั้น
    email: claims.email || '',
    facebookId: claims.facebookId,
    avatarUrl: claims.picture || '',
    address: (address || '').trim(),
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null,
  });

  if (role === 'caregiver') {
    const yearsNum = Number(yearsExperience);
    await repo.insertCaregiverProfile({
      userId: user.id,
      skills: skills.filter((s) => typeof s === 'string'),
      hourlyRate: Number(hourlyRate),
      bio: (bio || '').trim(),
      yearsExperience: Number.isFinite(yearsNum) && yearsNum >= 0 ? yearsNum : null,
      verified: false,
      verificationStatus: 'pending',
    });
  }

  res.status(201).json({ token: signToken(user), user: publicUser(user), isNewUser: true });
});

module.exports = router;
