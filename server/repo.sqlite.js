// Repository layer — แปลงระหว่างแถวข้อมูล SQLite (snake_case) กับ object ฝั่งแอป (camelCase)
// เพื่อให้ routes/*.js ไม่ต้องยุ่งกับ SQL โดยตรง

const { raw, nextId } = require('./db');
const { emitChange } = require('./events');
const pdpaCrypto = require('./utils/crypto');

function nowIso() {
  return new Date().toISOString();
}

// ---------- users ----------
function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    phone: row.phone,
    passwordHash: row.password_hash,
    email: row.email || '',
    googleSub: row.google_sub || null,
    facebookId: row.facebook_id || null,
    avatarUrl: row.avatar_url || '',
    address: row.address || '',
    lat: row.lat,
    lng: row.lng,
    walletBalance: row.wallet_balance ?? 0,
    banned: !!row.banned,
    banReason: row.ban_reason || null,
    bannedUntil: row.banned_until || null,
    bannedAt: row.banned_at || null,
    bannedBy: row.banned_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// true = ผู้ใช้ถูกระงับบัญชีอยู่ ณ ตอนนี้จริง ๆ (แบนถาวร หรือแบนชั่วคราวที่ยังไม่หมดเวลา)
function isBanActive(user) {
  if (!user || !user.banned) return false;
  if (!user.bannedUntil) return true; // ไม่มีวันหมดอายุ = แบนถาวร
  return new Date(user.bannedUntil).getTime() > Date.now();
}

const stmts = {
  insertUser: raw.prepare(`
    INSERT INTO users (id, role, name, phone, password_hash, email, google_sub, facebook_id, avatar_url,
                       address, lat, lng, created_at, updated_at)
    VALUES (@id, @role, @name, @phone, @passwordHash, @email, @googleSub, @facebookId, @avatarUrl,
            @address, @lat, @lng, @createdAt, @updatedAt)
  `),
  getUserByGoogleSub: raw.prepare('SELECT * FROM users WHERE google_sub = ?'),
  getUserByFacebookId: raw.prepare('SELECT * FROM users WHERE facebook_id = ?'),
  getUserByEmail: raw.prepare('SELECT * FROM users WHERE email = ? AND email != \'\''),
  linkGoogle: raw.prepare(`
    UPDATE users SET google_sub = @googleSub, email = @email, avatar_url = @avatarUrl, updated_at = @updatedAt
    WHERE id = @id
  `),
  linkFacebook: raw.prepare(`
    UPDATE users SET facebook_id = @facebookId, email = CASE WHEN @email != '' THEN @email ELSE email END,
      avatar_url = @avatarUrl, updated_at = @updatedAt
    WHERE id = @id
  `),
  getUserById: raw.prepare('SELECT * FROM users WHERE id = ?'),
  getUserByPhone: raw.prepare('SELECT * FROM users WHERE phone = ?'),
  listFamilies: raw.prepare("SELECT * FROM users WHERE role = 'family' ORDER BY created_at DESC"),
  countFamilies: raw.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'family'"),
  updateUser: raw.prepare(`
    UPDATE users SET name = @name, email = @email, address = @address, lat = @lat, lng = @lng, updated_at = @updatedAt
    WHERE id = @id
  `),
  banUser: raw.prepare(`
    UPDATE users SET banned = 1, ban_reason = @reason, banned_until = @bannedUntil,
      banned_at = @bannedAt, banned_by = @bannedBy, updated_at = @bannedAt
    WHERE id = @id
  `),
  unbanUser: raw.prepare(`
    UPDATE users SET banned = 0, ban_reason = NULL, banned_until = NULL, banned_at = NULL, banned_by = NULL, updated_at = @updatedAt
    WHERE id = @id
  `),
};

async function insertUser(user) {
  const now = nowIso();
  const row = {
    id: user.id,
    role: user.role,
    name: user.name,
    phone: user.phone,
    passwordHash: user.passwordHash ?? null,
    email: user.email || '',
    googleSub: user.googleSub ?? null,
    facebookId: user.facebookId ?? null,
    avatarUrl: user.avatarUrl || '',
    address: user.address || '',
    lat: user.lat ?? null,
    lng: user.lng ?? null,
    createdAt: now,
    updatedAt: now,
  };
  stmts.insertUser.run(row);
  emitChange('users', 'insert', { id: user.id, role: user.role, name: user.name });
  return rowToUser(stmts.getUserById.get(user.id));
}

async function getUserById(id) {
  return rowToUser(stmts.getUserById.get(id));
}

// ระงับบัญชี (แบน) — แอดมินกดเอง ไม่มีการแบนอัตโนมัติ token เดิมของผู้ใช้จะใช้ไม่ได้ทันทีในคำขอถัดไป
// until: ISO date string = แบนชั่วคราวถึงวันนั้น (ปลดให้อัตโนมัติเมื่อถึงเวลา), ไม่ใส่/null = แบนถาวร
async function banUser(id, { reason, until, bannedBy }) {
  const bannedAt = nowIso();
  stmts.banUser.run({ id, reason: reason || null, bannedUntil: until || null, bannedAt, bannedBy: bannedBy || null });
  emitChange('users', 'update', { id, banned: true });
  return await getUserById(id);
}

async function unbanUser(id) {
  stmts.unbanUser.run({ id, updatedAt: nowIso() });
  emitChange('users', 'update', { id, banned: false });
  return await getUserById(id);
}

// เรียกทุกครั้งที่เช็คสิทธิ์ผู้ใช้ (requireAuth/login) — ถ้าเป็นแบนชั่วคราวที่หมดเวลาแล้ว ปลดแบนให้อัตโนมัติ
// คืนค่า user ล่าสุดเสมอ (ปลดแบนแล้วถ้าหมดเวลา) เพื่อให้ผู้เรียกเช็ค isBanActive() ต่อได้ถูกต้อง
async function checkAndClearExpiredBan(id) {
  const user = await getUserById(id);
  if (user && user.banned && user.bannedUntil && new Date(user.bannedUntil).getTime() <= Date.now()) {
    return await unbanUser(id);
  }
  return user;
}

async function getUserByPhone(phone) {
  return rowToUser(stmts.getUserByPhone.get(phone));
}

async function getUserByGoogleSub(sub) {
  return rowToUser(stmts.getUserByGoogleSub.get(sub));
}

async function getUserByFacebookId(fbId) {
  return rowToUser(stmts.getUserByFacebookId.get(fbId));
}

async function getUserByEmail(email) {
  if (!email) return null;
  return rowToUser(stmts.getUserByEmail.get(email));
}

/** ผูกบัญชี Google เข้ากับผู้ใช้เดิมที่สมัครด้วยเบอร์โทร */
async function linkGoogleAccount(id, { googleSub, email, avatarUrl }) {
  stmts.linkGoogle.run({ id, googleSub, email: email || '', avatarUrl: avatarUrl || '', updatedAt: nowIso() });
  emitChange('users', 'update', { id, linked: 'google' });
  return await getUserById(id);
}

/** ผูกบัญชี Facebook เข้ากับผู้ใช้เดิม (Facebook อาจไม่คืนอีเมล จึงไม่ทับของเดิมถ้าว่าง) */
async function linkFacebookAccount(id, { facebookId, email, avatarUrl }) {
  stmts.linkFacebook.run({ id, facebookId, email: email || '', avatarUrl: avatarUrl || '', updatedAt: nowIso() });
  emitChange('users', 'update', { id, linked: 'facebook' });
  return await getUserById(id);
}

async function listFamilies() {
  return stmts.listFamilies.all().map(rowToUser);
}

async function countFamilies() {
  return stmts.countFamilies.get().n;
}

async function updateUser(id, fields) {
  const existing = await getUserById(id);
  if (!existing) return null;
  const merged = { ...existing, ...fields, id, updatedAt: nowIso() };
  // node:sqlite ผูกพารามิเตอร์แบบเข้มงวด (strict) — ห้ามส่ง property เกินกว่าที่ SQL ต้องการ (@name/@email/@address/@lat/@lng/@updatedAt/@id)
  // ต่างจาก better-sqlite3 ที่ยอมรับ object ที่มี key เกินได้เฉย ๆ ต้องกรองให้เหลือเฉพาะคีย์ที่ statement นี้ใช้จริงเท่านั้น
  stmts.updateUser.run({
    id,
    name: merged.name,
    email: merged.email || '',
    address: merged.address,
    lat: merged.lat,
    lng: merged.lng,
    updatedAt: merged.updatedAt,
  });
  emitChange('users', 'update', { id, name: merged.name });
  return await getUserById(id);
}

// ---------- caregiver_profiles ----------
function rowToProfile(row) {
  if (!row) return null;
  return {
    userId: row.user_id,
    skills: JSON.parse(row.skills || '[]'),
    hourlyRate: row.hourly_rate,
    bio: row.bio || '',
    yearsExperience: row.years_experience,
    verified: !!row.verified,
    verificationStatus: row.verification_status,
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
    riskLevel: row.risk_level || 'unknown',
    level: row.level ?? 1,
    levelScore: row.level_score ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const profileStmts = {
  insert: raw.prepare(`
    INSERT INTO caregiver_profiles
      (user_id, skills, hourly_rate, bio, years_experience, verified, verification_status, rating_avg, rating_count, risk_level, level, level_score, created_at, updated_at)
    VALUES
      (@userId, @skills, @hourlyRate, @bio, @yearsExperience, @verified, @verificationStatus, @ratingAvg, @ratingCount, @riskLevel, @level, @levelScore, @createdAt, @updatedAt)
  `),
  getByUserId: raw.prepare('SELECT * FROM caregiver_profiles WHERE user_id = ?'),
  listAll: raw.prepare('SELECT * FROM caregiver_profiles'),
  listApproved: raw.prepare("SELECT * FROM caregiver_profiles WHERE verification_status = 'approved'"),
  update: raw.prepare(`
    UPDATE caregiver_profiles SET
      skills = @skills, hourly_rate = @hourlyRate, bio = @bio, years_experience = @yearsExperience,
      verified = @verified, verification_status = @verificationStatus,
      rating_avg = @ratingAvg, rating_count = @ratingCount, risk_level = @riskLevel,
      level = @level, level_score = @levelScore, updated_at = @updatedAt
    WHERE user_id = @userId
  `),
  countByStatus: raw.prepare('SELECT verification_status AS status, COUNT(*) AS n FROM caregiver_profiles GROUP BY verification_status'),
};

async function insertCaregiverProfile(profile) {
  const now = nowIso();
  const row = {
    userId: profile.userId,
    skills: JSON.stringify(profile.skills || []),
    hourlyRate: profile.hourlyRate,
    bio: profile.bio || '',
    yearsExperience: profile.yearsExperience ?? null,
    verified: profile.verified ? 1 : 0,
    verificationStatus: profile.verificationStatus || 'pending',
    ratingAvg: profile.ratingAvg || 0,
    ratingCount: profile.ratingCount || 0,
    riskLevel: profile.riskLevel || 'unknown',
    level: profile.level ?? 1,
    levelScore: profile.levelScore ?? 0,
    createdAt: now,
    updatedAt: now,
  };
  profileStmts.insert.run(row);
  emitChange('caregiver_profiles', 'insert', { userId: profile.userId });
  return rowToProfile(profileStmts.getByUserId.get(profile.userId));
}

async function getCaregiverProfile(userId) {
  return rowToProfile(profileStmts.getByUserId.get(userId));
}

async function listCaregiverProfiles({ approvedOnly = false } = {}) {
  const rows = approvedOnly ? profileStmts.listApproved.all() : profileStmts.listAll.all();
  return rows.map(rowToProfile);
}

async function updateCaregiverProfile(userId, fields) {
  const existing = await getCaregiverProfile(userId);
  if (!existing) return null;
  const merged = { ...existing, ...fields, userId, updatedAt: nowIso() };
  profileStmts.update.run({
    userId,
    skills: JSON.stringify(merged.skills || []),
    hourlyRate: merged.hourlyRate,
    bio: merged.bio || '',
    yearsExperience: merged.yearsExperience ?? null,
    verified: merged.verified ? 1 : 0,
    verificationStatus: merged.verificationStatus,
    ratingAvg: merged.ratingAvg,
    ratingCount: merged.ratingCount,
    riskLevel: merged.riskLevel || 'unknown',
    level: merged.level ?? 1,
    levelScore: merged.levelScore ?? 0,
    updatedAt: merged.updatedAt,
  });
  emitChange('caregiver_profiles', 'update', { userId, verificationStatus: merged.verificationStatus });
  return await getCaregiverProfile(userId);
}

async function caregiverStatusCounts() {
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const row of profileStmts.countByStatus.all()) {
    counts[row.status] = row.n;
  }
  return counts;
}

// ---------- bookings ----------
function rowToBooking(row) {
  if (!row) return null;
  return {
    id: row.id,
    familyId: row.family_id,
    caregiverId: row.caregiver_id,
    date: row.date,
    startTime: row.start_time,
    hours: row.hours,
    notes: row.notes || '',
    amount: row.amount,
    commission: row.commission,
    caregiverPayout: row.caregiver_payout,
    status: row.status,
    declineReason: row.decline_reason,
    cancelReason: row.cancel_reason,
    paymentMethod: row.payment_method,
    paidAt: row.paid_at,
    autoAccepted: !!row.auto_accepted,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const bookingStmts = {
  insert: raw.prepare(`
    INSERT INTO bookings
      (id, family_id, caregiver_id, date, start_time, hours, notes, amount, commission, caregiver_payout,
       status, decline_reason, cancel_reason, payment_method, paid_at, auto_accepted, created_at, updated_at)
    VALUES
      (@id, @familyId, @caregiverId, @date, @startTime, @hours, @notes, @amount, @commission, @caregiverPayout,
       @status, @declineReason, @cancelReason, @paymentMethod, @paidAt, @autoAccepted, @createdAt, @updatedAt)
  `),
  getById: raw.prepare('SELECT * FROM bookings WHERE id = ?'),
  listByFamily: raw.prepare('SELECT * FROM bookings WHERE family_id = ? ORDER BY created_at DESC'),
  listByCaregiver: raw.prepare('SELECT * FROM bookings WHERE caregiver_id = ? ORDER BY created_at DESC'),
  listAll: raw.prepare('SELECT * FROM bookings ORDER BY created_at DESC'),
  // ใช้หาว่าตารางเวลาของผู้ดูแลชนกันไหมก่อนให้ AI ตอบรับงานอัตโนมัติ (ดู server/ai/autoAccept.js)
  listAcceptedByCaregiverDate: raw.prepare(
    "SELECT * FROM bookings WHERE caregiver_id = ? AND date = ? AND status = 'accepted'"
  ),
  update: raw.prepare(`
    UPDATE bookings SET
      status = @status, decline_reason = @declineReason, cancel_reason = @cancelReason,
      payment_method = @paymentMethod, paid_at = @paidAt, auto_accepted = @autoAccepted, updated_at = @updatedAt
    WHERE id = @id
  `),
  countAll: raw.prepare('SELECT COUNT(*) AS n FROM bookings'),
  sumHoursDone: raw.prepare("SELECT COALESCE(SUM(hours),0) AS h FROM bookings WHERE status IN ('completed','paid')"),
  sumCommissionPaid: raw.prepare("SELECT COALESCE(SUM(commission),0) AS c FROM bookings WHERE status = 'paid'"),
  countPaidByCaregiver: raw.prepare("SELECT COUNT(*) AS n FROM bookings WHERE caregiver_id = ? AND status = 'paid'"),
};

async function insertBooking(booking) {
  const now = nowIso();
  const row = {
    id: booking.id,
    familyId: booking.familyId,
    caregiverId: booking.caregiverId,
    date: booking.date,
    startTime: booking.startTime,
    hours: booking.hours,
    notes: booking.notes || '',
    amount: booking.amount,
    commission: booking.commission,
    caregiverPayout: booking.caregiverPayout,
    status: booking.status || 'pending',
    declineReason: booking.declineReason ?? null,
    cancelReason: booking.cancelReason ?? null,
    paymentMethod: booking.paymentMethod ?? null,
    paidAt: booking.paidAt ?? null,
    autoAccepted: booking.autoAccepted ? 1 : 0,
    createdAt: booking.createdAt || now,
    updatedAt: booking.updatedAt || now,
  };
  bookingStmts.insert.run(row);
  emitChange('bookings', 'insert', { id: booking.id, amount: booking.amount, status: row.status });
  return rowToBooking(bookingStmts.getById.get(booking.id));
}

async function getBookingById(id) {
  return rowToBooking(bookingStmts.getById.get(id));
}

async function listBookingsByFamily(familyId) {
  return bookingStmts.listByFamily.all(familyId).map(rowToBooking);
}

async function listBookingsByCaregiver(caregiverId) {
  return bookingStmts.listByCaregiver.all(caregiverId).map(rowToBooking);
}

async function listAllBookings() {
  return bookingStmts.listAll.all().map(rowToBooking);
}

// รายการงานที่ผู้ดูแลรับไว้แล้ว (accepted) ในวันนั้น — ใช้ตรวจว่าตารางเวลาชนกันไหมก่อน AI ตอบรับอัตโนมัติ
async function listAcceptedBookingsForCaregiverOnDate(caregiverId, date) {
  return bookingStmts.listAcceptedByCaregiverDate.all(caregiverId, date).map(rowToBooking);
}

async function updateBooking(id, fields) {
  const existing = await getBookingById(id);
  if (!existing) return null;
  const merged = { ...existing, ...fields, id, updatedAt: nowIso() };
  bookingStmts.update.run({
    id,
    status: merged.status,
    declineReason: merged.declineReason ?? null,
    cancelReason: merged.cancelReason ?? null,
    paymentMethod: merged.paymentMethod ?? null,
    paidAt: merged.paidAt ?? null,
    autoAccepted: merged.autoAccepted ? 1 : 0,
    updatedAt: merged.updatedAt,
  });
  emitChange('bookings', 'update', { id, status: merged.status });
  return await getBookingById(id);
}

async function bookingStats() {
  return {
    totalBookings: bookingStmts.countAll.get().n,
    totalHours: bookingStmts.sumHoursDone.get().h,
    totalCommission: bookingStmts.sumCommissionPaid.get().c,
  };
}

// ---------- payments ----------
function rowToPayment(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingId: row.booking_id,
    familyId: row.family_id,
    caregiverId: row.caregiver_id,
    method: row.method,
    amount: row.amount,
    commission: row.commission,
    caregiverPayout: row.caregiver_payout,
    cardBrand: row.card_brand,
    cardLast4: row.card_last4,
    promptpayRef: row.promptpay_ref,
    createdAt: row.created_at,
  };
}

const paymentStmts = {
  insert: raw.prepare(`
    INSERT INTO payments
      (id, booking_id, family_id, caregiver_id, method, amount, commission, caregiver_payout,
       card_brand, card_last4, promptpay_ref, created_at)
    VALUES
      (@id, @bookingId, @familyId, @caregiverId, @method, @amount, @commission, @caregiverPayout,
       @cardBrand, @cardLast4, @promptpayRef, @createdAt)
  `),
  getByBooking: raw.prepare('SELECT * FROM payments WHERE booking_id = ?'),
  listByFamily: raw.prepare('SELECT * FROM payments WHERE family_id = ? ORDER BY created_at DESC'),
  listByCaregiver: raw.prepare('SELECT * FROM payments WHERE caregiver_id = ? ORDER BY created_at DESC'),
};

async function insertPayment(payment) {
  const row = {
    id: payment.id,
    bookingId: payment.bookingId,
    familyId: payment.familyId,
    caregiverId: payment.caregiverId,
    method: payment.method,
    amount: payment.amount,
    commission: payment.commission,
    caregiverPayout: payment.caregiverPayout,
    cardBrand: payment.cardBrand ?? null,
    cardLast4: payment.cardLast4 ?? null,
    promptpayRef: payment.promptpayRef ?? null,
    createdAt: nowIso(),
  };
  paymentStmts.insert.run(row);
  emitChange('payments', 'insert', { id: row.id, bookingId: row.bookingId, method: row.method });
  return rowToPayment(paymentStmts.getByBooking.get(payment.bookingId));
}

async function getPaymentByBooking(bookingId) {
  return rowToPayment(paymentStmts.getByBooking.get(bookingId));
}

async function listPaymentsByFamily(familyId) {
  return paymentStmts.listByFamily.all(familyId).map(rowToPayment);
}

async function listPaymentsByCaregiver(caregiverId) {
  return paymentStmts.listByCaregiver.all(caregiverId).map(rowToPayment);
}

// ---------- wallet ----------
// กระเป๋าเงิน CareLink (จำลอง) — ยอดคงเหลืออยู่ที่ users.wallet_balance
// ทุกการเปลี่ยนแปลงยอด (เติมเงิน/จ่าย/รับรายได้/ถอน/คืนเงิน) บันทึกเป็นแถวใน wallet_transactions เสมอ
function rowToWalletTx(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amount: row.amount,
    balanceAfter: row.balance_after,
    bookingId: row.booking_id,
    method: row.method,
    reference: row.reference,
    note: row.note,
    createdAt: row.created_at,
  };
}

const walletStmts = {
  getBalance: raw.prepare('SELECT wallet_balance FROM users WHERE id = ?'),
  addToBalance: raw.prepare('UPDATE users SET wallet_balance = wallet_balance + ?, updated_at = ? WHERE id = ?'),
  insertTx: raw.prepare(`
    INSERT INTO wallet_transactions
      (id, user_id, type, amount, balance_after, booking_id, method, reference, note, created_at)
    VALUES
      (@id, @userId, @type, @amount, @balanceAfter, @bookingId, @method, @reference, @note, @createdAt)
  `),
  listByUser: raw.prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'),
};

async function getWalletBalance(userId) {
  const row = walletStmts.getBalance.get(userId);
  return row ? row.wallet_balance : 0;
}

async function listWalletTransactions(userId, limit = 50) {
  return walletStmts.listByUser.all(userId, limit).map(rowToWalletTx);
}

async function getWalletSummary(userId, limit = 50) {
  return { balance: await getWalletBalance(userId), transactions: await listWalletTransactions(userId, limit) };
}

// ปรับยอดเงินคงเหลือแบบอะตอมิก (BEGIN/COMMIT ในทรานแซกชันเดียว) พร้อมบันทึกประวัติ
// delta เป็นบวก = เงินเข้า, ลบ = เงินออก — ถ้ายอดจะติดลบ จะ throw แล้วไม่มีอะไรถูกบันทึก
function applyWalletDelta(userId, delta, { type, bookingId = null, method = null, reference = null, note = null }) {
  raw.exec('BEGIN');
  try {
    const current = walletStmts.getBalance.get(userId);
    if (!current) throw new Error('ไม่พบบัญชีผู้ใช้');
    const balanceAfter = current.wallet_balance + delta;
    if (balanceAfter < -0.0001) {
      throw new Error('ยอดเงินในกระเป๋าไม่เพียงพอ');
    }
    walletStmts.addToBalance.run(delta, nowIso(), userId);
    const txRow = {
      id: nextId('wtx'),
      userId,
      type,
      amount: delta,
      balanceAfter,
      bookingId,
      method,
      reference,
      note,
      createdAt: nowIso(),
    };
    walletStmts.insertTx.run(txRow);
    raw.exec('COMMIT');
    emitChange('wallet_transactions', 'insert', { id: txRow.id, userId, type, amount: delta });
    return { balance: balanceAfter, transaction: txRow };
  } catch (err) {
    try { raw.exec('ROLLBACK'); } catch { /* ไม่มีทรานแซกชันค้าง */ }
    throw err;
  }
}

// เติมเงินเข้ากระเป๋า (ครอบครัว) — จำลองผ่านบัตร/พร้อมเพย์ เหมือนหน้าชำระค่าบริการ
async function walletTopup(userId, amount, { method, reference = null, note = null } = {}) {
  return applyWalletDelta(userId, Math.abs(amount), { type: 'topup', method, reference, note });
}

// ถอนเงินออกจากกระเป๋าไปยังบัญชีธนาคาร (ผู้ดูแล) — จำลอง ไม่มีการโอนเงินจริง
async function walletWithdraw(userId, amount, { reference = null, note = null } = {}) {
  return applyWalletDelta(userId, -Math.abs(amount), { type: 'withdrawal', reference, note });
}

// หักเงินจากกระเป๋าครอบครัวตอนจ่ายค่าบริการด้วยยอดคงเหลือ (แทนบัตร/พร้อมเพย์)
async function walletDebitForBooking(userId, amount, bookingId) {
  return applyWalletDelta(userId, -Math.abs(amount), {
    type: 'payment',
    bookingId,
    note: 'ชำระค่าบริการด้วยกระเป๋าเงิน',
  });
}

// เติมรายได้เข้ากระเป๋าผู้ดูแลอัตโนมัติทุกครั้งที่การจองถูกชำระเงินสำเร็จ ไม่ว่าครอบครัวจะจ่ายด้วยวิธีใด
async function walletCreditPayout(userId, amount, bookingId) {
  return applyWalletDelta(userId, Math.abs(amount), {
    type: 'payout',
    bookingId,
    note: 'รายได้จากงานที่ชำระเงินแล้ว',
  });
}

// ---------- flags (ธงจากระบบตรวจจับการทำผิดอัตโนมัติ) ----------
function rowToFlag(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    severity: row.severity,
    detail: row.detail,
    source: row.source,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    resolvedBy: row.resolved_by,
  };
}

const flagStmts = {
  insert: raw.prepare(`
    INSERT INTO flags (id, user_id, type, severity, detail, source, status, created_at)
    VALUES (@id, @userId, @type, @severity, @detail, @source, 'open', @createdAt)
  `),
  listByUser: raw.prepare('SELECT * FROM flags WHERE user_id = ? ORDER BY created_at DESC'),
  listOpenByUser: raw.prepare("SELECT * FROM flags WHERE user_id = ? AND status = 'open' ORDER BY created_at DESC"),
  listOpen: raw.prepare("SELECT * FROM flags WHERE status = 'open' ORDER BY created_at DESC"),
  getById: raw.prepare('SELECT * FROM flags WHERE id = ?'),
  resolve: raw.prepare(`
    UPDATE flags SET status = @status, resolved_at = @resolvedAt, resolved_by = @resolvedBy WHERE id = @id
  `),
};

// ปักธงใหม่ — เรียกจาก server/rules/violations.js เมื่อระบบตรวจจับความผิดปกติอัตโนมัติ
// (ไม่ได้แบนทันที แค่ทำให้ระดับความเสี่ยงของผู้ใช้สูงขึ้น แอดมินเป็นคนตัดสินใจแบนเอง)
async function insertFlag({ userId, type, severity, detail, source = 'auto' }) {
  const flag = {
    id: nextId('flag'),
    userId,
    type,
    severity,
    detail,
    source,
    createdAt: nowIso(),
  };
  flagStmts.insert.run(flag);
  emitChange('flags', 'insert', { id: flag.id, userId, type, severity });
  return rowToFlag(flagStmts.getById.get(flag.id));
}

async function listFlagsByUser(userId) {
  return flagStmts.listByUser.all(userId).map(rowToFlag);
}

async function listOpenFlagsByUser(userId) {
  return flagStmts.listOpenByUser.all(userId).map(rowToFlag);
}

async function listOpenFlags() {
  return flagStmts.listOpen.all().map(rowToFlag);
}

async function resolveFlag(id, { status, resolvedBy }) {
  flagStmts.resolve.run({ id, status, resolvedAt: nowIso(), resolvedBy: resolvedBy || null });
  emitChange('flags', 'update', { id, status });
  return rowToFlag(flagStmts.getById.get(id));
}

// ---------- ระดับความเสี่ยง (risk level) ----------
// คำนวณจาก 3 อย่าง: คะแนน AI ตรวจตัวตนล่าสุด + ธงเปิดอยู่ (น้ำหนักตาม severity) + มีที่อยู่ครบถ้วนหรือไม่
// ผลลัพธ์เก็บไว้ที่ caregiver_profiles.risk_level เพื่อให้แอดมินดูได้ทันทีโดยไม่ต้องคำนวณสดทุกครั้ง
async function computeRiskLevel(userId) {
  let points = 0; // ยิ่งมาก ยิ่งเสี่ยง

  const latestSubmission = await getLatestSubmissionByUser(userId);
  if (latestSubmission?.aiScore != null) {
    if (latestSubmission.aiScore < 0.4) points += 2;
    else if (latestSubmission.aiScore < 0.7) points += 1;
  }

  for (const f of await listOpenFlagsByUser(userId)) {
    if (f.severity === 'high') points += 3;
    else if (f.severity === 'medium') points += 2;
    else points += 1;
  }

  const user = await getUserById(userId);
  if (user && !user.address?.trim()) points += 1;

  if (points >= 4) return 'high';
  if (points >= 2) return 'medium';
  return 'low';
}

// เรียกหลังเหตุการณ์ที่อาจกระทบความเสี่ยง (ตรวจตัวตนเสร็จ / ปักธงใหม่ / ธงถูกแก้)
// ใช้ได้เฉพาะผู้ใช้ที่เป็นผู้ดูแล (มี caregiver_profiles) — ผู้ใช้อื่นไม่มีที่เก็บระดับความเสี่ยง
async function recalcRiskLevel(userId) {
  const profile = await getCaregiverProfile(userId);
  if (!profile) return null;
  const riskLevel = await computeRiskLevel(userId);
  return await updateCaregiverProfile(userId, { riskLevel });
}

// ---------- เลเวลผู้ดูแล (caregiver level) ----------
// คำนวณอัตโนมัติจาก 3 อย่าง: จำนวนงานที่ชำระเงินสำเร็จ (50%) + คะแนนรีวิวเฉลี่ย (35%) + มีใบรับรองผู้ดูแลผู้สูงอายุที่อนุมัติแล้ว (15%)
// เลเวล 1 = เริ่มต้น, 2 = มีประสบการณ์, 3 = มืออาชีพ, 4 = ผู้เชี่ยวชาญ (badge พิเศษ) — ไม่บังคับมีใบรับรองเพื่อรับงาน แค่ช่วยดันเลเวล
async function computeLevel(userId) {
  const completedJobs = bookingStmts.countPaidByCaregiver.get(userId).n;
  const profile = await getCaregiverProfile(userId);
  const jobsScore = Math.min(completedJobs, 50) / 50; // แตะเต็ม 1.0 ที่ 50 งานขึ้นไป
  const ratingScore = profile && profile.ratingCount > 0 ? profile.ratingAvg / 5 : 0;
  const latestLicense = await getLatestLicenseSubmissionByUser(userId);
  const licenseBonus = latestLicense?.status === 'approved' ? 1 : 0;

  const score = jobsScore * 0.5 + ratingScore * 0.35 + licenseBonus * 0.15;

  let level = 1;
  if (score >= 0.75) level = 4;
  else if (score >= 0.5) level = 3;
  else if (score >= 0.25) level = 2;

  return { level, score };
}

// เรียกหลังเหตุการณ์ที่อาจกระทบเลเวล (งานถูกชำระเงิน / มีรีวิวใหม่ / ใบรับรองถูกตรวจสอบ)
async function recalcLevel(userId) {
  const profile = await getCaregiverProfile(userId);
  if (!profile) return null;
  const { level, score } = await computeLevel(userId);
  return await updateCaregiverProfile(userId, { level, levelScore: score });
}

// คำนวณเลเวล+ระดับความเสี่ยงย้อนหลังให้ผู้ดูแลทุกคนที่มีอยู่แล้ว — เรียกครั้งเดียวตอนเซิร์ฟเวอร์เริ่มทำงาน
// (ผู้ดูแลเก่าที่มีงาน/รีวิวอยู่ก่อนฟีเจอร์นี้จะได้ค่าไม่ใช่ 0 ตั้งแต่แรก โดยไม่ต้องรอ event ใหม่)
async function backfillCaregiverScores() {
  for (const profile of await listCaregiverProfiles()) {
    await recalcLevel(profile.userId);
    await recalcRiskLevel(profile.userId);
  }
}

// ---------- reviews ----------
function rowToReview(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingId: row.booking_id,
    caregiverId: row.caregiver_id,
    familyId: row.family_id,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
  };
}

const reviewStmts = {
  insert: raw.prepare(`
    INSERT INTO reviews (id, booking_id, caregiver_id, family_id, rating, comment, created_at)
    VALUES (@id, @bookingId, @caregiverId, @familyId, @rating, @comment, @createdAt)
  `),
  existsForBooking: raw.prepare('SELECT 1 AS found FROM reviews WHERE booking_id = ?'),
  listByCaregiver: raw.prepare('SELECT * FROM reviews WHERE caregiver_id = ? ORDER BY created_at DESC'),
  aggForCaregiver: raw.prepare('SELECT COUNT(*) AS n, COALESCE(AVG(rating),0) AS avg FROM reviews WHERE caregiver_id = ?'),
};

async function insertReview(review) {
  const row = { ...review, createdAt: nowIso() };
  reviewStmts.insert.run(row);
  emitChange('reviews', 'insert', { id: row.id, rating: row.rating, caregiverId: row.caregiverId });
  return rowToReview({
    id: row.id,
    booking_id: row.bookingId,
    caregiver_id: row.caregiverId,
    family_id: row.familyId,
    rating: row.rating,
    comment: row.comment,
    created_at: row.createdAt,
  });
}

async function reviewExistsForBooking(bookingId) {
  return !!reviewStmts.existsForBooking.get(bookingId);
}

async function listReviewsByCaregiver(caregiverId) {
  return reviewStmts.listByCaregiver.all(caregiverId).map(rowToReview);
}

async function recalcCaregiverRating(caregiverId) {
  const agg = reviewStmts.aggForCaregiver.get(caregiverId);
  const profile = await getCaregiverProfile(caregiverId);
  if (!profile) return;
  await updateCaregiverProfile(caregiverId, {
    ratingAvg: agg.n > 0 ? Math.round(agg.avg * 10) / 10 : 0,
    ratingCount: agg.n,
  });
}

// ---------- verification_submissions / verification_files ----------
function rowToSubmission(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    // เก็บแบบเข้ารหัสไว้ในดิสก์ (PDPA) — ถอดรหัสกลับเป็นเลขจริงตอนอ่านเสมอ
    idNumber: pdpaCrypto.decrypt(row.id_number),
    fullNameOnCard: row.full_name_on_card,
    birthDate: row.birth_date,
    status: row.status,
    rejectReason: row.reject_reason,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    aiVerdict: row.ai_verdict,
    aiScore: row.ai_score,
    aiReasons: row.ai_reasons ? JSON.parse(row.ai_reasons) : null,
    aiModel: row.ai_model,
    aiCheckedAt: row.ai_checked_at,
  };
}

function rowToFile(row) {
  if (!row) return null;
  return {
    id: row.id,
    submissionId: row.submission_id,
    kind: row.kind,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  };
}

const verifStmts = {
  insertSubmission: raw.prepare(`
    INSERT INTO verification_submissions
      (id, user_id, id_number, id_number_hash, full_name_on_card, birth_date, status, reject_reason, submitted_at, reviewed_at, reviewed_by)
    VALUES
      (@id, @userId, @idNumber, @idNumberHash, @fullNameOnCard, @birthDate, 'pending', NULL, @submittedAt, NULL, NULL)
  `),
  getSubmissionById: raw.prepare('SELECT * FROM verification_submissions WHERE id = ?'),
  latestByUser: raw.prepare(
    'SELECT * FROM verification_submissions WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1'
  ),
  listByStatus: raw.prepare(
    'SELECT * FROM verification_submissions WHERE status = ? ORDER BY submitted_at ASC'
  ),
  listAllSubmissions: raw.prepare('SELECT * FROM verification_submissions ORDER BY submitted_at DESC'),
  listByUser: raw.prepare('SELECT * FROM verification_submissions WHERE user_id = ? ORDER BY submitted_at DESC'),
  review: raw.prepare(`
    UPDATE verification_submissions
    SET status = @status, reject_reason = @rejectReason, reviewed_at = @reviewedAt, reviewed_by = @reviewedBy
    WHERE id = @id
  `),
  countPending: raw.prepare("SELECT COUNT(*) AS n FROM verification_submissions WHERE status = 'pending'"),
  saveAi: raw.prepare(`
    UPDATE verification_submissions
    SET ai_verdict = @aiVerdict, ai_score = @aiScore, ai_reasons = @aiReasons,
        ai_model = @aiModel, ai_checked_at = @aiCheckedAt
    WHERE id = @id
  `),
  // ผู้ใช้อื่นที่ใช้เลขบัตรเดียวกันและได้รับอนุมัติหรือรอตรวจอยู่ (กันสวมรอย/สมัครซ้ำ)
  // เทียบด้วย hash (deterministic) ไม่ใช่ค่าที่เข้ารหัสตรง ๆ เพราะเข้ารหัสแล้วค่าจะไม่เหมือนกันทุกครั้ง
  idNumberTaken: raw.prepare(`
    SELECT user_id FROM verification_submissions
    WHERE id_number_hash = ? AND user_id != ? AND status IN ('pending','approved') LIMIT 1
  `),
  insertFile: raw.prepare(`
    INSERT INTO verification_files (id, submission_id, kind, file_name, mime_type, size_bytes, created_at)
    VALUES (@id, @submissionId, @kind, @fileName, @mimeType, @sizeBytes, @createdAt)
  `),
  filesBySubmission: raw.prepare('SELECT * FROM verification_files WHERE submission_id = ? ORDER BY kind'),
  getFileById: raw.prepare('SELECT * FROM verification_files WHERE id = ?'),
  // ใช้เฉพาะตอน migrate ข้อมูลเก่าที่ยังไม่เข้ารหัสเท่านั้น (encryptLegacyIdNumbers)
  listRawIdNumbers: raw.prepare('SELECT id, id_number FROM verification_submissions'),
  updateEncryptedId: raw.prepare(
    'UPDATE verification_submissions SET id_number = @idNumber, id_number_hash = @idNumberHash WHERE id = @id'
  ),
};

async function insertSubmission(sub) {
  verifStmts.insertSubmission.run({
    id: sub.id,
    userId: sub.userId,
    idNumber: pdpaCrypto.encrypt(sub.idNumber),
    idNumberHash: pdpaCrypto.hashForLookup(sub.idNumber),
    fullNameOnCard: sub.fullNameOnCard,
    birthDate: sub.birthDate ?? null,
    submittedAt: nowIso(),
  });
  emitChange('verification_submissions', 'insert', { id: sub.id, userId: sub.userId });
  return rowToSubmission(verifStmts.getSubmissionById.get(sub.id));
}

async function getSubmissionById(id) {
  return rowToSubmission(verifStmts.getSubmissionById.get(id));
}

async function getLatestSubmissionByUser(userId) {
  return rowToSubmission(verifStmts.latestByUser.get(userId));
}

async function listSubmissionsByStatus(status) {
  return verifStmts.listByStatus.all(status).map(rowToSubmission);
}

async function listAllSubmissions() {
  return verifStmts.listAllSubmissions.all().map(rowToSubmission);
}

async function listSubmissionsByUser(userId) {
  return verifStmts.listByUser.all(userId).map(rowToSubmission);
}

async function reviewSubmission(id, { status, rejectReason, reviewedBy }) {
  verifStmts.review.run({
    id,
    status,
    rejectReason: rejectReason ?? null,
    reviewedAt: nowIso(),
    reviewedBy: reviewedBy ?? null,
  });
  emitChange('verification_submissions', 'update', { id, status });
  return await getSubmissionById(id);
}

async function saveAiResult(id, { verdict, score, reasons, model }) {
  verifStmts.saveAi.run({
    id,
    aiVerdict: verdict,
    aiScore: score ?? null,
    aiReasons: JSON.stringify(reasons || []),
    aiModel: model || null,
    aiCheckedAt: nowIso(),
  });
  emitChange('verification_submissions', 'update', { id, aiVerdict: verdict });
  return await getSubmissionById(id);
}

async function countPendingSubmissions() {
  return verifStmts.countPending.get().n;
}

async function isIdNumberTaken(idNumber, exceptUserId) {
  return !!verifStmts.idNumberTaken.get(pdpaCrypto.hashForLookup(idNumber), exceptUserId);
}

async function insertVerificationFile(file) {
  emitChange('verification_files', 'insert', { submissionId: file.submissionId, kind: file.kind });
  verifStmts.insertFile.run({
    id: file.id,
    submissionId: file.submissionId,
    kind: file.kind,
    fileName: file.fileName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    createdAt: nowIso(),
  });
  return rowToFile(verifStmts.getFileById.get(file.id));
}

async function listFilesBySubmission(submissionId) {
  return verifStmts.filesBySubmission.all(submissionId).map(rowToFile);
}

async function getVerificationFile(id) {
  return rowToFile(verifStmts.getFileById.get(id));
}

// เข้ารหัสเลขบัตรประชาชนของคำขอเก่าที่ยังเป็นข้อความดิบ (ก่อนเปิดใช้ฟีเจอร์เข้ารหัส PDPA)
// ตรวจแบบง่าย: ค่าที่เข้ารหัสแล้วจะมีรูปแบบ "iv:authTag:ciphertext" (3 ส่วนคั่นด้วย :) เลขบัตรดิบไม่มี ':'
// เรียกครั้งเดียวตอนเซิร์ฟเวอร์เริ่มทำงาน — ถ้าไม่ได้ตั้ง PDPA_ENCRYPTION_KEY จะข้ามไปเงียบ ๆ (ไม่ทำให้เซิร์ฟเวอร์พังตอนบูต)
async function encryptLegacyIdNumbers() {
  if (!process.env.PDPA_ENCRYPTION_KEY) return { migrated: 0, skipped: true };
  let migrated = 0;
  for (const row of verifStmts.listRawIdNumbers.all()) {
    if (typeof row.id_number === 'string' && row.id_number.split(':').length === 3) continue; // เข้ารหัสแล้ว
    verifStmts.updateEncryptedId.run({
      id: row.id,
      idNumber: pdpaCrypto.encrypt(row.id_number),
      idNumberHash: pdpaCrypto.hashForLookup(row.id_number),
    });
    migrated += 1;
  }
  return { migrated, skipped: false };
}

// ---------- license_submissions (ใบรับรองผู้ดูแลผู้สูงอายุ — ไม่บังคับ) ----------
function rowToLicense(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    licenseNumber: row.license_number,
    issuer: row.issuer || '',
    issuedDate: row.issued_date,
    expiryDate: row.expiry_date,
    status: row.status,
    rejectReason: row.reject_reason,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
  };
}

const licenseStmts = {
  insert: raw.prepare(`
    INSERT INTO license_submissions
      (id, user_id, license_number, issuer, issued_date, expiry_date, status, file_name, mime_type, size_bytes, submitted_at)
    VALUES
      (@id, @userId, @licenseNumber, @issuer, @issuedDate, @expiryDate, 'pending', @fileName, @mimeType, @sizeBytes, @submittedAt)
  `),
  getById: raw.prepare('SELECT * FROM license_submissions WHERE id = ?'),
  latestByUser: raw.prepare('SELECT * FROM license_submissions WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1'),
  listByUser: raw.prepare('SELECT * FROM license_submissions WHERE user_id = ? ORDER BY submitted_at DESC'),
  listByStatus: raw.prepare('SELECT * FROM license_submissions WHERE status = ? ORDER BY submitted_at ASC'),
  listAll: raw.prepare('SELECT * FROM license_submissions ORDER BY submitted_at DESC'),
  review: raw.prepare(`
    UPDATE license_submissions
    SET status = @status, reject_reason = @rejectReason, reviewed_at = @reviewedAt, reviewed_by = @reviewedBy
    WHERE id = @id
  `),
  countPending: raw.prepare("SELECT COUNT(*) AS n FROM license_submissions WHERE status = 'pending'"),
};

async function insertLicenseSubmission(sub) {
  licenseStmts.insert.run({
    id: sub.id,
    userId: sub.userId,
    licenseNumber: sub.licenseNumber,
    issuer: sub.issuer || '',
    issuedDate: sub.issuedDate ?? null,
    expiryDate: sub.expiryDate ?? null,
    fileName: sub.fileName ?? null,
    mimeType: sub.mimeType ?? null,
    sizeBytes: sub.sizeBytes ?? null,
    submittedAt: nowIso(),
  });
  emitChange('license_submissions', 'insert', { id: sub.id, userId: sub.userId });
  return rowToLicense(licenseStmts.getById.get(sub.id));
}

async function getLicenseSubmissionById(id) {
  return rowToLicense(licenseStmts.getById.get(id));
}

async function getLatestLicenseSubmissionByUser(userId) {
  return rowToLicense(licenseStmts.latestByUser.get(userId));
}

async function listLicenseSubmissionsByUser(userId) {
  return licenseStmts.listByUser.all(userId).map(rowToLicense);
}

async function listLicenseSubmissionsByStatus(status) {
  return licenseStmts.listByStatus.all(status).map(rowToLicense);
}

async function listAllLicenseSubmissions() {
  return licenseStmts.listAll.all().map(rowToLicense);
}

async function reviewLicenseSubmission(id, { status, rejectReason, reviewedBy }) {
  licenseStmts.review.run({
    id,
    status,
    rejectReason: rejectReason ?? null,
    reviewedAt: nowIso(),
    reviewedBy: reviewedBy ?? null,
  });
  emitChange('license_submissions', 'update', { id, status });
  return await getLicenseSubmissionById(id);
}

async function countPendingLicenseSubmissions() {
  return licenseStmts.countPending.get().n;
}

// ---------- push_subscriptions (Web Push) ----------
function rowToPushSub(row) {
  if (!row) return null;
  return { id: row.id, userId: row.user_id, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth };
}

const pushStmts = {
  // ผู้ใช้คนเดิมสมัครใหม่จากอุปกรณ์/เบราว์เซอร์เดิม -> endpoint จะซ้ำ ให้อัปเดตคีย์แทนการเพิ่มแถวใหม่
  upsert: raw.prepare(`
    INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
    VALUES (@id, @userId, @endpoint, @p256dh, @auth, @createdAt)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = @userId, p256dh = @p256dh, auth = @auth
  `),
  listByUser: raw.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?'),
  deleteByEndpoint: raw.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?'),
};

async function upsertPushSubscription(sub) {
  pushStmts.upsert.run({
    id: sub.id,
    userId: sub.userId,
    endpoint: sub.endpoint,
    p256dh: sub.p256dh,
    auth: sub.auth,
    createdAt: nowIso(),
  });
}

async function listPushSubscriptionsByUser(userId) {
  return pushStmts.listByUser.all(userId).map(rowToPushSub);
}

async function deletePushSubscriptionByEndpoint(endpoint) {
  pushStmts.deleteByEndpoint.run(endpoint);
}

module.exports = {
  nowIso,
  nextId,
  // users
  insertUser,
  getUserById,
  getUserByPhone,
  getUserByGoogleSub,
  getUserByFacebookId,
  getUserByEmail,
  linkGoogleAccount,
  linkFacebookAccount,
  listFamilies,
  countFamilies,
  updateUser,
  banUser,
  unbanUser,
  isBanActive,
  checkAndClearExpiredBan,
  // caregiver profiles
  insertCaregiverProfile,
  getCaregiverProfile,
  listCaregiverProfiles,
  updateCaregiverProfile,
  caregiverStatusCounts,
  // ธง / ความเสี่ยง / เลเวล
  insertFlag,
  listFlagsByUser,
  listOpenFlagsByUser,
  listOpenFlags,
  resolveFlag,
  computeRiskLevel,
  recalcRiskLevel,
  computeLevel,
  recalcLevel,
  backfillCaregiverScores,
  // bookings
  insertBooking,
  getBookingById,
  listBookingsByFamily,
  listBookingsByCaregiver,
  listAllBookings,
  listAcceptedBookingsForCaregiverOnDate,
  updateBooking,
  bookingStats,
  // payments
  insertPayment,
  getPaymentByBooking,
  listPaymentsByFamily,
  listPaymentsByCaregiver,
  // wallet
  getWalletBalance,
  listWalletTransactions,
  getWalletSummary,
  walletTopup,
  walletWithdraw,
  walletDebitForBooking,
  walletCreditPayout,
  // reviews
  insertReview,
  reviewExistsForBooking,
  listReviewsByCaregiver,
  recalcCaregiverRating,
  // verification
  insertSubmission,
  getSubmissionById,
  getLatestSubmissionByUser,
  listSubmissionsByStatus,
  listAllSubmissions,
  reviewSubmission,
  countPendingSubmissions,
  saveAiResult,
  isIdNumberTaken,
  insertVerificationFile,
  listFilesBySubmission,
  getVerificationFile,
  encryptLegacyIdNumbers,
  // license (ใบรับรองผู้ดูแลผู้สูงอายุ — ไม่บังคับ)
  insertLicenseSubmission,
  getLicenseSubmissionById,
  getLatestLicenseSubmissionByUser,
  listLicenseSubmissionsByUser,
  listLicenseSubmissionsByStatus,
  listAllLicenseSubmissions,
  reviewLicenseSubmission,
  countPendingLicenseSubmissions,
  // push notifications
  upsertPushSubscription,
  listPushSubscriptionsByUser,
  deletePushSubscriptionByEndpoint,
};

// หมายเหตุ: ทุกฟังก์ชันข้างบน (ยกเว้น nowIso/isBanActive ที่เป็น pure function ไม่แตะฐานข้อมูลเลย) เป็น
// `async function` จริง ๆ ไม่ใช่ wrapper — เพื่อให้ signature ตรงกับ server/repo.postgres.js ทุกฟังก์ชัน
// (pg เป็น async-only driver) และเรียกใช้แบบเดียวกันได้ไม่ว่าจะเลือก driver ไหนผ่าน server/repo.js (ตัวสลับ)
