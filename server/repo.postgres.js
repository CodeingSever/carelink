// Repository layer (PostgreSQL) — มิเรอร์ 1:1 ของ server/repo.js (SQLite) ทุกฟังก์ชัน ทุก signature
// ต่างกันแค่ภายใน: ใช้ pg (async/await) แทน better-sqlite3 (sync) และ SQL syntax เฉพาะของ Postgres ($1,$2.. / RETURNING / ON CONFLICT)
//
// ไฟล์นี้ไม่ได้ถูกเรียกใช้งานจริงในแอปตอนนี้ (server/repo.js ของ SQLite ยังเป็นค่าเริ่มต้นเพียงหนึ่งเดียว)
// เป็นโครงสร้างที่สร้างไว้ล่วงหน้า+ทดสอบแล้วผ่าน server/tools/test-postgres-repo.js
// เพื่อให้พร้อมสลับใช้งานจริงในขั้นตอนย้ายฐานข้อมูล (ดู server/tools/migrate-to-postgres.js และ docs/postgres-migration.md)

const { pool, nextId } = require('./db.postgres');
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

function isBanActive(user) {
  if (!user || !user.banned) return false;
  if (!user.bannedUntil) return true;
  return new Date(user.bannedUntil).getTime() > Date.now();
}

async function insertUser(user) {
  const now = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO users (id, role, name, phone, password_hash, email, google_sub, facebook_id, avatar_url, address, lat, lng, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [user.id, user.role, user.name, user.phone, user.passwordHash ?? null, user.email || '',
     user.googleSub ?? null, user.facebookId ?? null, user.avatarUrl || '', user.address || '', user.lat ?? null, user.lng ?? null, now, now]
  );
  emitChange('users', 'insert', { id: user.id, role: user.role, name: user.name });
  return rowToUser(rows[0]);
}

async function getUserById(id) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
  return rowToUser(rows[0]);
}

async function banUser(id, { reason, until, bannedBy }) {
  const bannedAt = nowIso();
  await pool.query(
    `UPDATE users SET banned = TRUE, ban_reason = $2, banned_until = $3, banned_at = $4, banned_by = $5, updated_at = $4 WHERE id = $1`,
    [id, reason || null, until || null, bannedAt, bannedBy || null]
  );
  emitChange('users', 'update', { id, banned: true });
  return getUserById(id);
}

async function unbanUser(id) {
  await pool.query(
    `UPDATE users SET banned = FALSE, ban_reason = NULL, banned_until = NULL, banned_at = NULL, banned_by = NULL, updated_at = $2 WHERE id = $1`,
    [id, nowIso()]
  );
  emitChange('users', 'update', { id, banned: false });
  return getUserById(id);
}

async function checkAndClearExpiredBan(id) {
  const user = await getUserById(id);
  if (user && user.banned && user.bannedUntil && new Date(user.bannedUntil).getTime() <= Date.now()) {
    return unbanUser(id);
  }
  return user;
}

async function getUserByPhone(phone) {
  const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  return rowToUser(rows[0]);
}

async function getUserByGoogleSub(sub) {
  const { rows } = await pool.query('SELECT * FROM users WHERE google_sub = $1', [sub]);
  return rowToUser(rows[0]);
}

async function getUserByFacebookId(fbId) {
  const { rows } = await pool.query('SELECT * FROM users WHERE facebook_id = $1', [fbId]);
  return rowToUser(rows[0]);
}

async function getUserByEmail(email) {
  if (!email) return null;
  const { rows } = await pool.query("SELECT * FROM users WHERE email = $1 AND email != ''", [email]);
  return rowToUser(rows[0]);
}

async function linkGoogleAccount(id, { googleSub, email, avatarUrl }) {
  await pool.query(
    `UPDATE users SET google_sub = $2, email = $3, avatar_url = $4, updated_at = $5 WHERE id = $1`,
    [id, googleSub, email || '', avatarUrl || '', nowIso()]
  );
  emitChange('users', 'update', { id, linked: 'google' });
  return getUserById(id);
}

async function linkFacebookAccount(id, { facebookId, email, avatarUrl }) {
  await pool.query(
    `UPDATE users SET facebook_id = $2,
       email = CASE WHEN $3 <> '' THEN $3 ELSE email END,
       avatar_url = $4, updated_at = $5 WHERE id = $1`,
    [id, facebookId, email || '', avatarUrl || '', nowIso()]
  );
  emitChange('users', 'update', { id, linked: 'facebook' });
  return getUserById(id);
}

async function listFamilies() {
  const { rows } = await pool.query("SELECT * FROM users WHERE role = 'family' ORDER BY created_at DESC");
  return rows.map(rowToUser);
}

async function countFamilies() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM users WHERE role = 'family'");
  return rows[0].n;
}

async function updateUser(id, fields) {
  const existing = await getUserById(id);
  if (!existing) return null;
  const merged = { ...existing, ...fields, id, updatedAt: nowIso() };
  await pool.query(
    `UPDATE users SET name = $2, email = $3, address = $4, lat = $5, lng = $6, updated_at = $7 WHERE id = $1`,
    [id, merged.name, merged.email || '', merged.address, merged.lat, merged.lng, merged.updatedAt]
  );
  emitChange('users', 'update', { id, name: merged.name });
  return getUserById(id);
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

async function insertCaregiverProfile(profile) {
  const now = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO caregiver_profiles
      (user_id, skills, hourly_rate, bio, years_experience, verified, verification_status, rating_avg, rating_count, risk_level, level, level_score, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [profile.userId, JSON.stringify(profile.skills || []), profile.hourlyRate, profile.bio || '',
     profile.yearsExperience ?? null, !!profile.verified, profile.verificationStatus || 'pending',
     profile.ratingAvg || 0, profile.ratingCount || 0, profile.riskLevel || 'unknown',
     profile.level ?? 1, profile.levelScore ?? 0, now, now]
  );
  emitChange('caregiver_profiles', 'insert', { userId: profile.userId });
  return rowToProfile(rows[0]);
}

async function getCaregiverProfile(userId) {
  const { rows } = await pool.query('SELECT * FROM caregiver_profiles WHERE user_id = $1', [userId]);
  return rowToProfile(rows[0]);
}

async function listCaregiverProfiles({ approvedOnly = false } = {}) {
  const { rows } = await pool.query(
    approvedOnly ? "SELECT * FROM caregiver_profiles WHERE verification_status = 'approved'" : 'SELECT * FROM caregiver_profiles'
  );
  return rows.map(rowToProfile);
}

async function updateCaregiverProfile(userId, fields) {
  const existing = await getCaregiverProfile(userId);
  if (!existing) return null;
  const merged = { ...existing, ...fields, userId, updatedAt: nowIso() };
  await pool.query(
    `UPDATE caregiver_profiles SET skills=$2, hourly_rate=$3, bio=$4, years_experience=$5, verified=$6,
       verification_status=$7, rating_avg=$8, rating_count=$9, risk_level=$10, level=$11, level_score=$12, updated_at=$13
     WHERE user_id = $1`,
    [userId, JSON.stringify(merged.skills || []), merged.hourlyRate, merged.bio || '', merged.yearsExperience ?? null,
     !!merged.verified, merged.verificationStatus, merged.ratingAvg, merged.ratingCount, merged.riskLevel || 'unknown',
     merged.level ?? 1, merged.levelScore ?? 0, merged.updatedAt]
  );
  emitChange('caregiver_profiles', 'update', { userId, verificationStatus: merged.verificationStatus });
  return getCaregiverProfile(userId);
}

async function caregiverStatusCounts() {
  const counts = { pending: 0, approved: 0, rejected: 0 };
  const { rows } = await pool.query('SELECT verification_status AS status, COUNT(*)::int AS n FROM caregiver_profiles GROUP BY verification_status');
  for (const row of rows) counts[row.status] = row.n;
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

async function insertBooking(booking) {
  const now = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO bookings
      (id, family_id, caregiver_id, date, start_time, hours, notes, amount, commission, caregiver_payout,
       status, decline_reason, cancel_reason, payment_method, paid_at, auto_accepted, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
    [booking.id, booking.familyId, booking.caregiverId, booking.date, booking.startTime, booking.hours,
     booking.notes || '', booking.amount, booking.commission, booking.caregiverPayout, booking.status || 'pending',
     booking.declineReason ?? null, booking.cancelReason ?? null, booking.paymentMethod ?? null, booking.paidAt ?? null,
     !!booking.autoAccepted, booking.createdAt || now, booking.updatedAt || now]
  );
  emitChange('bookings', 'insert', { id: booking.id, amount: booking.amount, status: rows[0].status });
  return rowToBooking(rows[0]);
}

async function getBookingById(id) {
  const { rows } = await pool.query('SELECT * FROM bookings WHERE id = $1', [id]);
  return rowToBooking(rows[0]);
}

async function listBookingsByFamily(familyId) {
  const { rows } = await pool.query('SELECT * FROM bookings WHERE family_id = $1 ORDER BY created_at DESC', [familyId]);
  return rows.map(rowToBooking);
}

async function listBookingsByCaregiver(caregiverId) {
  const { rows } = await pool.query('SELECT * FROM bookings WHERE caregiver_id = $1 ORDER BY created_at DESC', [caregiverId]);
  return rows.map(rowToBooking);
}

async function listAllBookings() {
  const { rows } = await pool.query('SELECT * FROM bookings ORDER BY created_at DESC');
  return rows.map(rowToBooking);
}

async function listAcceptedBookingsForCaregiverOnDate(caregiverId, date) {
  const { rows } = await pool.query(
    "SELECT * FROM bookings WHERE caregiver_id = $1 AND date = $2 AND status = 'accepted'",
    [caregiverId, date]
  );
  return rows.map(rowToBooking);
}

async function updateBooking(id, fields) {
  const existing = await getBookingById(id);
  if (!existing) return null;
  const merged = { ...existing, ...fields, id, updatedAt: nowIso() };
  await pool.query(
    `UPDATE bookings SET status=$2, decline_reason=$3, cancel_reason=$4, payment_method=$5, paid_at=$6, auto_accepted=$7, updated_at=$8
     WHERE id = $1`,
    [id, merged.status, merged.declineReason ?? null, merged.cancelReason ?? null, merged.paymentMethod ?? null,
     merged.paidAt ?? null, !!merged.autoAccepted, merged.updatedAt]
  );
  emitChange('bookings', 'update', { id, status: merged.status });
  return getBookingById(id);
}

async function bookingStats() {
  const [{ rows: c }, { rows: h }, { rows: cm }] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS n FROM bookings'),
    pool.query("SELECT COALESCE(SUM(hours),0) AS h FROM bookings WHERE status IN ('completed','paid')"),
    pool.query("SELECT COALESCE(SUM(commission),0) AS c FROM bookings WHERE status = 'paid'"),
  ]);
  return { totalBookings: c[0].n, totalHours: Number(h[0].h), totalCommission: Number(cm[0].c) };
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

async function insertPayment(payment) {
  await pool.query(
    `INSERT INTO payments (id, booking_id, family_id, caregiver_id, method, amount, commission, caregiver_payout, card_brand, card_last4, promptpay_ref, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [payment.id, payment.bookingId, payment.familyId, payment.caregiverId, payment.method, payment.amount,
     payment.commission, payment.caregiverPayout, payment.cardBrand ?? null, payment.cardLast4 ?? null,
     payment.promptpayRef ?? null, nowIso()]
  );
  emitChange('payments', 'insert', { id: payment.id, bookingId: payment.bookingId, method: payment.method });
  return getPaymentByBooking(payment.bookingId);
}

async function getPaymentByBooking(bookingId) {
  const { rows } = await pool.query('SELECT * FROM payments WHERE booking_id = $1', [bookingId]);
  return rowToPayment(rows[0]);
}

async function listPaymentsByFamily(familyId) {
  const { rows } = await pool.query('SELECT * FROM payments WHERE family_id = $1 ORDER BY created_at DESC', [familyId]);
  return rows.map(rowToPayment);
}

async function listPaymentsByCaregiver(caregiverId) {
  const { rows } = await pool.query('SELECT * FROM payments WHERE caregiver_id = $1 ORDER BY created_at DESC', [caregiverId]);
  return rows.map(rowToPayment);
}

// ---------- wallet ----------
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

async function getWalletBalance(userId) {
  const { rows } = await pool.query('SELECT wallet_balance FROM users WHERE id = $1', [userId]);
  return rows[0] ? rows[0].wallet_balance : 0;
}

async function listWalletTransactions(userId, limit = 50) {
  const { rows } = await pool.query(
    'SELECT * FROM wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [userId, limit]
  );
  return rows.map(rowToWalletTx);
}

async function getWalletSummary(userId, limit = 50) {
  const [balance, transactions] = await Promise.all([getWalletBalance(userId), listWalletTransactions(userId, limit)]);
  return { balance, transactions };
}

// ปรับยอดเงินคงเหลือแบบอะตอมิกด้วยทรานแซกชันจริงของ Postgres (client เดียวกันตลอด BEGIN...COMMIT)
async function applyWalletDelta(userId, delta, { type, bookingId = null, method = null, reference = null, note = null }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT wallet_balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!rows[0]) throw new Error('ไม่พบบัญชีผู้ใช้');
    const balanceAfter = rows[0].wallet_balance + delta;
    if (balanceAfter < -0.0001) throw new Error('ยอดเงินในกระเป๋าไม่เพียงพอ');
    const now = nowIso();
    await client.query('UPDATE users SET wallet_balance = wallet_balance + $2, updated_at = $3 WHERE id = $1', [userId, delta, now]);
    const txId = await nextId('wtx');
    const txRow = { id: txId, userId, type, amount: delta, balanceAfter, bookingId, method, reference, note, createdAt: now };
    await client.query(
      `INSERT INTO wallet_transactions (id, user_id, type, amount, balance_after, booking_id, method, reference, note, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [txRow.id, txRow.userId, txRow.type, txRow.amount, txRow.balanceAfter, txRow.bookingId, txRow.method, txRow.reference, txRow.note, txRow.createdAt]
    );
    await client.query('COMMIT');
    emitChange('wallet_transactions', 'insert', { id: txRow.id, userId, type, amount: delta });
    return { balance: balanceAfter, transaction: txRow };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ไม่มีทรานแซกชันค้าง */ }
    throw err;
  } finally {
    client.release();
  }
}

async function walletTopup(userId, amount, { method, reference = null, note = null } = {}) {
  return applyWalletDelta(userId, Math.abs(amount), { type: 'topup', method, reference, note });
}

async function walletWithdraw(userId, amount, { reference = null, note = null } = {}) {
  return applyWalletDelta(userId, -Math.abs(amount), { type: 'withdrawal', reference, note });
}

async function walletDebitForBooking(userId, amount, bookingId) {
  return applyWalletDelta(userId, -Math.abs(amount), { type: 'payment', bookingId, note: 'ชำระค่าบริการด้วยกระเป๋าเงิน' });
}

async function walletCreditPayout(userId, amount, bookingId) {
  return applyWalletDelta(userId, Math.abs(amount), { type: 'payout', bookingId, note: 'รายได้จากงานที่ชำระเงินแล้ว' });
}

// ---------- flags ----------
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

async function insertFlag({ userId, type, severity, detail, source = 'auto' }) {
  const id = await nextId('flag');
  const createdAt = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO flags (id, user_id, type, severity, detail, source, status, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,'open',$7) RETURNING *`,
    [id, userId, type, severity, detail, source, createdAt]
  );
  emitChange('flags', 'insert', { id, userId, type, severity });
  return rowToFlag(rows[0]);
}

async function listFlagsByUser(userId) {
  const { rows } = await pool.query('SELECT * FROM flags WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
  return rows.map(rowToFlag);
}

async function listOpenFlagsByUser(userId) {
  const { rows } = await pool.query("SELECT * FROM flags WHERE user_id = $1 AND status = 'open' ORDER BY created_at DESC", [userId]);
  return rows.map(rowToFlag);
}

async function listOpenFlags() {
  const { rows } = await pool.query("SELECT * FROM flags WHERE status = 'open' ORDER BY created_at DESC");
  return rows.map(rowToFlag);
}

async function resolveFlag(id, { status, resolvedBy }) {
  await pool.query(
    'UPDATE flags SET status = $2, resolved_at = $3, resolved_by = $4 WHERE id = $1',
    [id, status, nowIso(), resolvedBy || null]
  );
  emitChange('flags', 'update', { id, status });
  const { rows } = await pool.query('SELECT * FROM flags WHERE id = $1', [id]);
  return rowToFlag(rows[0]);
}

// ---------- risk level ----------
async function computeRiskLevel(userId) {
  let points = 0;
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

async function recalcRiskLevel(userId) {
  const profile = await getCaregiverProfile(userId);
  if (!profile) return null;
  const riskLevel = await computeRiskLevel(userId);
  return updateCaregiverProfile(userId, { riskLevel });
}

// ---------- caregiver level ----------
async function computeLevel(userId) {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM bookings WHERE caregiver_id = $1 AND status = 'paid'", [userId]);
  const completedJobs = rows[0].n;
  const profile = await getCaregiverProfile(userId);
  const jobsScore = Math.min(completedJobs, 50) / 50;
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

async function recalcLevel(userId) {
  const profile = await getCaregiverProfile(userId);
  if (!profile) return null;
  const { level, score } = await computeLevel(userId);
  return updateCaregiverProfile(userId, { level, levelScore: score });
}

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

async function insertReview(review) {
  const createdAt = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO reviews (id, booking_id, caregiver_id, family_id, rating, comment, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [review.id, review.bookingId, review.caregiverId, review.familyId, review.rating, review.comment, createdAt]
  );
  emitChange('reviews', 'insert', { id: review.id, rating: review.rating, caregiverId: review.caregiverId });
  return rowToReview(rows[0]);
}

async function reviewExistsForBooking(bookingId) {
  const { rows } = await pool.query('SELECT 1 AS found FROM reviews WHERE booking_id = $1', [bookingId]);
  return !!rows[0];
}

async function listReviewsByCaregiver(caregiverId) {
  const { rows } = await pool.query('SELECT * FROM reviews WHERE caregiver_id = $1 ORDER BY created_at DESC', [caregiverId]);
  return rows.map(rowToReview);
}

async function recalcCaregiverRating(caregiverId) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS n, COALESCE(AVG(rating),0) AS avg FROM reviews WHERE caregiver_id = $1',
    [caregiverId]
  );
  const agg = rows[0];
  const profile = await getCaregiverProfile(caregiverId);
  if (!profile) return;
  await updateCaregiverProfile(caregiverId, {
    ratingAvg: agg.n > 0 ? Math.round(Number(agg.avg) * 10) / 10 : 0,
    ratingCount: agg.n,
  });
}

// ---------- verification_submissions / verification_files ----------
function rowToSubmission(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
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

async function insertSubmission(sub) {
  const submittedAt = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO verification_submissions
      (id, user_id, id_number, id_number_hash, full_name_on_card, birth_date, status, reject_reason, submitted_at, reviewed_at, reviewed_by)
     VALUES ($1,$2,$3,$4,$5,$6,'pending',NULL,$7,NULL,NULL) RETURNING *`,
    [sub.id, sub.userId, pdpaCrypto.encrypt(sub.idNumber), pdpaCrypto.hashForLookup(sub.idNumber),
     sub.fullNameOnCard, sub.birthDate ?? null, submittedAt]
  );
  emitChange('verification_submissions', 'insert', { id: sub.id, userId: sub.userId });
  return rowToSubmission(rows[0]);
}

async function getSubmissionById(id) {
  const { rows } = await pool.query('SELECT * FROM verification_submissions WHERE id = $1', [id]);
  return rowToSubmission(rows[0]);
}

async function getLatestSubmissionByUser(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM verification_submissions WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT 1', [userId]
  );
  return rowToSubmission(rows[0]);
}

async function listSubmissionsByStatus(status) {
  const { rows } = await pool.query('SELECT * FROM verification_submissions WHERE status = $1 ORDER BY submitted_at ASC', [status]);
  return rows.map(rowToSubmission);
}

async function listAllSubmissions() {
  const { rows } = await pool.query('SELECT * FROM verification_submissions ORDER BY submitted_at DESC');
  return rows.map(rowToSubmission);
}

async function listSubmissionsByUser(userId) {
  const { rows } = await pool.query('SELECT * FROM verification_submissions WHERE user_id = $1 ORDER BY submitted_at DESC', [userId]);
  return rows.map(rowToSubmission);
}

async function reviewSubmission(id, { status, rejectReason, reviewedBy }) {
  await pool.query(
    `UPDATE verification_submissions SET status=$2, reject_reason=$3, reviewed_at=$4, reviewed_by=$5 WHERE id = $1`,
    [id, status, rejectReason ?? null, nowIso(), reviewedBy ?? null]
  );
  emitChange('verification_submissions', 'update', { id, status });
  return getSubmissionById(id);
}

async function saveAiResult(id, { verdict, score, reasons, model }) {
  await pool.query(
    `UPDATE verification_submissions SET ai_verdict=$2, ai_score=$3, ai_reasons=$4, ai_model=$5, ai_checked_at=$6 WHERE id = $1`,
    [id, verdict, score ?? null, JSON.stringify(reasons || []), model || null, nowIso()]
  );
  emitChange('verification_submissions', 'update', { id, aiVerdict: verdict });
  return getSubmissionById(id);
}

async function countPendingSubmissions() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM verification_submissions WHERE status = 'pending'");
  return rows[0].n;
}

async function isIdNumberTaken(idNumber, exceptUserId) {
  const { rows } = await pool.query(
    `SELECT user_id FROM verification_submissions WHERE id_number_hash = $1 AND user_id != $2 AND status IN ('pending','approved') LIMIT 1`,
    [pdpaCrypto.hashForLookup(idNumber), exceptUserId]
  );
  return !!rows[0];
}

async function insertVerificationFile(file) {
  emitChange('verification_files', 'insert', { submissionId: file.submissionId, kind: file.kind });
  const { rows } = await pool.query(
    `INSERT INTO verification_files (id, submission_id, kind, file_name, mime_type, size_bytes, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [file.id, file.submissionId, file.kind, file.fileName, file.mimeType, file.sizeBytes, nowIso()]
  );
  return rowToFile(rows[0]);
}

async function listFilesBySubmission(submissionId) {
  const { rows } = await pool.query('SELECT * FROM verification_files WHERE submission_id = $1 ORDER BY kind', [submissionId]);
  return rows.map(rowToFile);
}

async function getVerificationFile(id) {
  const { rows } = await pool.query('SELECT * FROM verification_files WHERE id = $1', [id]);
  return rowToFile(rows[0]);
}

async function encryptLegacyIdNumbers() {
  if (!process.env.PDPA_ENCRYPTION_KEY) return { migrated: 0, skipped: true };
  let migrated = 0;
  const { rows } = await pool.query('SELECT id, id_number FROM verification_submissions');
  for (const row of rows) {
    if (typeof row.id_number === 'string' && row.id_number.split(':').length === 3) continue;
    await pool.query(
      'UPDATE verification_submissions SET id_number = $2, id_number_hash = $3 WHERE id = $1',
      [row.id, pdpaCrypto.encrypt(row.id_number), pdpaCrypto.hashForLookup(row.id_number)]
    );
    migrated += 1;
  }
  return { migrated, skipped: false };
}

// ---------- license_submissions ----------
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

async function insertLicenseSubmission(sub) {
  const submittedAt = nowIso();
  const { rows } = await pool.query(
    `INSERT INTO license_submissions
      (id, user_id, license_number, issuer, issued_date, expiry_date, status, file_name, mime_type, size_bytes, submitted_at)
     VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10) RETURNING *`,
    [sub.id, sub.userId, sub.licenseNumber, sub.issuer || '', sub.issuedDate ?? null, sub.expiryDate ?? null,
     sub.fileName ?? null, sub.mimeType ?? null, sub.sizeBytes ?? null, submittedAt]
  );
  emitChange('license_submissions', 'insert', { id: sub.id, userId: sub.userId });
  return rowToLicense(rows[0]);
}

async function getLicenseSubmissionById(id) {
  const { rows } = await pool.query('SELECT * FROM license_submissions WHERE id = $1', [id]);
  return rowToLicense(rows[0]);
}

async function getLatestLicenseSubmissionByUser(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM license_submissions WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT 1', [userId]
  );
  return rowToLicense(rows[0]);
}

async function listLicenseSubmissionsByUser(userId) {
  const { rows } = await pool.query('SELECT * FROM license_submissions WHERE user_id = $1 ORDER BY submitted_at DESC', [userId]);
  return rows.map(rowToLicense);
}

async function listLicenseSubmissionsByStatus(status) {
  const { rows } = await pool.query('SELECT * FROM license_submissions WHERE status = $1 ORDER BY submitted_at ASC', [status]);
  return rows.map(rowToLicense);
}

async function listAllLicenseSubmissions() {
  const { rows } = await pool.query('SELECT * FROM license_submissions ORDER BY submitted_at DESC');
  return rows.map(rowToLicense);
}

async function reviewLicenseSubmission(id, { status, rejectReason, reviewedBy }) {
  await pool.query(
    `UPDATE license_submissions SET status=$2, reject_reason=$3, reviewed_at=$4, reviewed_by=$5 WHERE id = $1`,
    [id, status, rejectReason ?? null, nowIso(), reviewedBy ?? null]
  );
  emitChange('license_submissions', 'update', { id, status });
  return getLicenseSubmissionById(id);
}

async function countPendingLicenseSubmissions() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM license_submissions WHERE status = 'pending'");
  return rows[0].n;
}

// ---------- push_subscriptions ----------
function rowToPushSub(row) {
  if (!row) return null;
  return { id: row.id, userId: row.user_id, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth };
}

async function upsertPushSubscription(sub) {
  await pool.query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = $2, p256dh = $4, auth = $5`,
    [sub.id, sub.userId, sub.endpoint, sub.p256dh, sub.auth, nowIso()]
  );
}

async function listPushSubscriptionsByUser(userId) {
  const { rows } = await pool.query('SELECT * FROM push_subscriptions WHERE user_id = $1', [userId]);
  return rows.map(rowToPushSub);
}

async function deletePushSubscriptionByEndpoint(endpoint) {
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

module.exports = {
  nowIso,
  nextId,
  insertUser, getUserById, getUserByPhone, getUserByGoogleSub, getUserByFacebookId, getUserByEmail, linkGoogleAccount, linkFacebookAccount,
  listFamilies, countFamilies, updateUser, banUser, unbanUser, isBanActive, checkAndClearExpiredBan,
  insertCaregiverProfile, getCaregiverProfile, listCaregiverProfiles, updateCaregiverProfile, caregiverStatusCounts,
  insertFlag, listFlagsByUser, listOpenFlagsByUser, listOpenFlags, resolveFlag,
  computeRiskLevel, recalcRiskLevel, computeLevel, recalcLevel, backfillCaregiverScores,
  insertBooking, getBookingById, listBookingsByFamily, listBookingsByCaregiver, listAllBookings,
  listAcceptedBookingsForCaregiverOnDate, updateBooking, bookingStats,
  insertPayment, getPaymentByBooking, listPaymentsByFamily, listPaymentsByCaregiver,
  getWalletBalance, listWalletTransactions, getWalletSummary, walletTopup, walletWithdraw, walletDebitForBooking, walletCreditPayout,
  insertReview, reviewExistsForBooking, listReviewsByCaregiver, recalcCaregiverRating,
  insertSubmission, getSubmissionById, getLatestSubmissionByUser, listSubmissionsByStatus, listAllSubmissions,
  reviewSubmission, countPendingSubmissions, saveAiResult, isIdNumberTaken, insertVerificationFile,
  listFilesBySubmission, getVerificationFile, encryptLegacyIdNumbers,
  insertLicenseSubmission, getLicenseSubmissionById, getLatestLicenseSubmissionByUser, listLicenseSubmissionsByUser,
  listLicenseSubmissionsByStatus, listAllLicenseSubmissions, reviewLicenseSubmission, countPendingLicenseSubmissions,
  upsertPushSubscription, listPushSubscriptionsByUser, deletePushSubscriptionByEndpoint,
};
