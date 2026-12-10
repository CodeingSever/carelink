const express = require('express');
const db = require('../db');
const repo = require('../repo');
const { requireAuth, requireRole } = require('../middleware/auth');
const { maskThaiId } = require('../utils/thaiId');
const { onChange, emitChange } = require('../events');
const path = require('path');
const fs = require('fs');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

// ---------- ชั้นเชื่อมฐานข้อมูลแบบรองรับทั้ง SQLite และ PostgreSQL ----------
//
// หน้านี้ query ตารางดิบโดยตรง (ไม่ผ่าน repo) จึงต้องมี adapter ของตัวเอง
// SQL ในไฟล์นี้ใช้ placeholder แบบ `?` เสมอ แล้ว adapter จะแปลงเป็น `$1,$2,...` ให้เองเมื่อรันบน PostgreSQL
const PG = process.env.DB_DRIVER === 'postgres';
const pg = PG ? require('../db.postgres') : null;

function toPgSql(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

// รัน SELECT แล้วคืนทุกแถว (executor = pool ของ pg, client ในทรานแซกชัน, หรือ db.raw ของ sqlite)
async function all(sql, params = [], exec) {
  if (PG) {
    const { rows } = await (exec || pg.pool).query(toPgSql(sql), params);
    return rows;
  }
  return db.raw.prepare(sql).all(...params);
}

async function one(sql, params = [], exec) {
  const rows = await all(sql, params, exec);
  return rows[0];
}

// รัน INSERT/UPDATE/DELETE
async function run(sql, params = [], exec) {
  if (PG) {
    await (exec || pg.pool).query(toPgSql(sql), params);
    return;
  }
  db.raw.prepare(sql).run(...params);
}

// คิวจัดลำดับทรานแซกชันการลบไม่ให้ทับกัน (กัน BEGIN ซ้อน BEGIN บน SQLite และลด lock contention บน PG)
let txChain = Promise.resolve();
function serialize(fn) {
  const next = txChain.then(fn, fn);
  // กันไม่ให้ error ของงานหนึ่งทำให้ทั้งคิวหยุด
  txChain = next.catch(() => {});
  return next;
}

// รายชื่อ/ชนิดคอลัมน์ของตาราง — คืนรูปแบบเดียวกันทั้งสองฐานข้อมูล: { name, type, notnull, pk }
async function columnsOf(table) {
  if (PG) {
    return all(
      `SELECT c.column_name AS name,
              upper(c.data_type) AS type,
              CASE WHEN c.is_nullable = 'NO' THEN 1 ELSE 0 END AS notnull,
              CASE WHEN pk.column_name IS NOT NULL THEN 1 ELSE 0 END AS pk
         FROM information_schema.columns c
         LEFT JOIN (
           SELECT kcu.column_name
             FROM information_schema.table_constraints tc
             JOIN information_schema.key_column_usage kcu
               ON kcu.constraint_name = tc.constraint_name
              AND kcu.table_schema = tc.table_schema
            WHERE tc.table_name = ? AND tc.constraint_type = 'PRIMARY KEY'
         ) pk ON pk.column_name = c.column_name
        WHERE c.table_name = ? AND c.table_schema = 'public'
        ORDER BY c.ordinal_position`,
      [table, table]
    );
  }
  // ชื่อตารางผ่าน allow-list แล้วจึงปลอดภัยที่จะใส่ใน PRAGMA
  return db.raw.prepare(`PRAGMA table_info(${table})`).all();
}

// รายชื่อตารางที่อนุญาตให้เปิดดูเท่านั้น (allow-list)
// ห้ามนำชื่อตารางจากผู้ใช้ไปต่อสตริง SQL ตรง ๆ เด็ดขาด — ต้องผ่านรายการนี้เสมอ
const TABLES = {
  users: { label: 'ผู้ใช้ทั้งหมด', icon: '👥', desc: 'บัญชีทุกบทบาท (ครอบครัว / ผู้ดูแล / แอดมิน)' },
  caregiver_profiles: { label: 'โปรไฟล์ผู้ดูแล', icon: '🧑‍⚕️', desc: 'ทักษะ ค่าบริการ คะแนน และสถานะยืนยันตัวตน' },
  bookings: { label: 'การจอง', icon: '📅', desc: 'ไมโครชิฟต์ ยอดเงิน ค่าคอมมิชชั่น และสถานะ' },
  payments: { label: 'การชำระเงิน', icon: '💳', desc: 'ธุรกรรมชำระเงิน (จำลอง) — เก็บแค่ยี่ห้อบัตร/เลข 4 หลักท้ายเท่านั้น' },
  wallet_transactions: { label: 'ธุรกรรมกระเป๋าเงิน', icon: '👛', desc: 'ประวัติเติมเงิน/จ่าย/รับรายได้/ถอนเงินของกระเป๋าเงินทุกบัญชี' },
  reviews: { label: 'รีวิว', icon: '⭐', desc: 'คะแนน 1-5 ดาว (1 การจอง = 1 รีวิว)' },
  verification_submissions: { label: 'คำขอยืนยันตัวตน', icon: '🪪', desc: 'คำขอยืนยันตัวตนด้วยบัตรประชาชน' },
  verification_files: { label: 'ไฟล์เอกสาร', icon: '📎', desc: 'ข้อมูลไฟล์ภาพเอกสาร (ตัวไฟล์เก็บบนดิสก์)' },
  counters: { label: 'ตัวนับเลขที่', icon: '🔢', desc: 'ตัวนับสำหรับออกรหัส id' },
};

// คอลัมน์ที่ห้ามส่งค่าจริงออกไป แม้ผู้เรียกจะเป็นแอดมินก็ตาม
const HIDDEN_COLUMNS = new Set(['password_hash']);
// คอลัมน์ที่ต้องปิดบังบางส่วน
const MASKED_COLUMNS = { id_number: maskThaiId };

const MAX_LIMIT = 100;

function maskRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (HIDDEN_COLUMNS.has(k)) {
      out[k] = v ? '••••••••' : null;
    } else if (MASKED_COLUMNS[k] && v) {
      out[k] = MASKED_COLUMNS[k](v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function currentCounts() {
  const counts = {};
  for (const name of Object.keys(TABLES)) {
    // ชื่อตารางมาจาก allow-list เท่านั้น
    const row = await one(`SELECT COUNT(*) AS n FROM ${name}`);
    counts[name] = Number(row.n);
  }
  return counts;
}

// GET /api/admin/db/tables - รายชื่อตารางพร้อมจำนวนแถว
router.get('/tables', async (req, res, next) => {
  try {
    const counts = await currentCounts();
    const tables = Object.entries(TABLES).map(([name, meta]) => ({
      name, ...meta, rowCount: counts[name],
    }));
    res.json({ tables });
  } catch (err) { next(err); }
});

// GET /api/admin/db/tables/:name - ดูข้อมูลในตาราง (แบ่งหน้า + ค้นหา + เรียงลำดับ)
router.get('/tables/:name', async (req, res, next) => {
  try {
    const table = req.params.name;
    if (!Object.prototype.hasOwnProperty.call(TABLES, table)) {
      return res.status(404).json({ error: 'ไม่พบตารางนี้ หรือไม่อนุญาตให้เปิดดู' });
    }

    const cols = await columnsOf(table);
    const colNames = cols.map((c) => c.name);

    // ตรวจคอลัมน์ที่ใช้เรียงลำดับกับรายชื่อจริงในตาราง กัน SQL injection
    const sort = colNames.includes(req.query.sort) ? req.query.sort : colNames[0];
    const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;

    // ค้นหาแบบ LIKE บนทุกคอลัมน์ที่ค้นได้ โดยส่งค่าผ่าน parameter เสมอ
    const q = (req.query.q || '').trim();
    let where = '';
    const params = [];
    if (q) {
      const searchable = cols.filter((c) => !HIDDEN_COLUMNS.has(c.name)).map((c) => c.name);
      where = 'WHERE ' + searchable.map((c) => `CAST(${c} AS TEXT) LIKE ?`).join(' OR ');
      for (let i = 0; i < searchable.length; i++) params.push(`%${q}%`);
    }

    const totalRow = await one(`SELECT COUNT(*) AS n FROM ${table} ${where}`, params);
    const rows = (await all(
      `SELECT * FROM ${table} ${where} ORDER BY ${sort} ${dir} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    )).map(maskRow);

    res.json({
      table,
      meta: TABLES[table],
      columns: cols.map((c) => ({
        name: c.name,
        type: c.type,
        notnull: !!c.notnull,
        pk: !!c.pk,
        hidden: HIDDEN_COLUMNS.has(c.name),
        masked: !!MASKED_COLUMNS[c.name],
      })),
      rows,
      total: Number(totalRow.n),
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(Number(totalRow.n) / limit)),
      sort,
      dir: dir.toLowerCase(),
    });
  } catch (err) { next(err); }
});

// GET /api/admin/db/stream - ส่งเหตุการณ์การเปลี่ยนแปลงข้อมูลแบบ real-time (SSE)
//
// ใช้ Server-Sent Events เพราะเป็นการส่งทางเดียว (เซิร์ฟเวอร์ -> เบราว์เซอร์)
// จึงไม่ต้องเพิ่ม dependency สำหรับ WebSocket
router.get('/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // กัน reverse proxy บางตัว buffer ข้อมูลจนไม่ไหลออกไป
    'X-Accel-Buffering': 'no',
  });

  const send = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // ส่งจำนวนแถวปัจจุบันทันทีที่เชื่อมต่อ เพื่อให้หน้าเว็บมีค่าเริ่มต้นที่ถูกต้อง
  currentCounts()
    .then((counts) => send('snapshot', { counts, at: new Date().toISOString() }))
    .catch(() => { /* ถ้าอ่านจำนวนแถวไม่ได้ ก็ยังเปิด stream ต่อไป */ });

  const off = onChange((evt) => {
    currentCounts()
      .then((counts) => send('change', { ...evt, counts }))
      .catch(() => send('change', { ...evt }));
  });

  // ping เป็นระยะเพื่อกันการตัดการเชื่อมต่อจาก idle timeout
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(ping);
    off();
    res.end();
  });
});

// ---------- ลบผู้ใช้ออกจากระบบ ----------
//
// การลบผู้ใช้กระทบหลายตาราง (มี foreign key ผูกอยู่) จึงต้องลบข้อมูลที่อ้างถึงกันตามลำดับ
// ในทรานแซกชันเดียว เพื่อไม่ให้เหลือข้อมูลกำพร้าหรือฐานข้อมูลค้างครึ่ง ๆ กลาง ๆ

async function getUserBrief(id, exec) {
  return one('SELECT id, role, name FROM users WHERE id = ?', [id], exec);
}
async function countAdmins(exec) {
  const row = await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'", [], exec);
  return Number(row.n);
}

// ตรวจว่าผู้ใช้รายนี้ลบได้ไหม — ใช้กฎเดียวกันทั้งลบเดี่ยวและลบหลายคน
async function checkDeletable(id, requesterId, adminCountAfterPlanned) {
  const user = await getUserBrief(id);
  if (!user) return { error: 'ไม่พบผู้ใช้รายนี้', code: 404 };
  if (id === requesterId) return { error: 'ไม่สามารถลบบัญชีของตัวเองได้', code: 400 };
  if (user.role === 'admin' && adminCountAfterPlanned < 1) {
    return { error: 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 บัญชีเสมอ', code: 400 };
  }
  return { user };
}

// รันงานลบภายในทรานแซกชันเดียว
// SQLite: BEGIN/COMMIT/ROLLBACK บน db.raw (คำสั่งย่อยทั้งหมดเป็น synchronous)
// PostgreSQL: จอง client เฉพาะจาก pool เพื่อคุมทรานแซกชันให้อยู่ connection เดียว
// การเรียกทั้งหมดผ่าน serialize() แล้ว จึงไม่มีทรานแซกชันการลบซ้อนกันเอง
async function runDeletion(work) {
  if (PG) {
    const client = await pg.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work((sql, params = []) =>
        client.query(toPgSql(sql), params).then((r) => r.rows));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ไม่มีทรานแซกชันค้าง */ }
      throw err;
    } finally {
      client.release();
    }
  }
  db.raw.exec('BEGIN');
  try {
    const result = await work((sql, params = []) => {
      const stmt = db.raw.prepare(sql);
      if (/^\s*(select|with|pragma)\b/i.test(sql)) return stmt.all(...params);
      stmt.run(...params);
      return [];
    });
    db.raw.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.raw.exec('ROLLBACK'); } catch { /* ไม่มีทรานแซกชันค้าง */ }
    throw err;
  }
}

// ลบผู้ใช้ 1 คนพร้อมข้อมูลที่ผูกอยู่ — ต้องเรียกภายใน runDeletion() เท่านั้น (q = executor ของทรานแซกชัน)
async function deleteUserRows(id, q) {
  const summary = { bookings: 0, verificationSubmissions: 0, files: [] };

  const verifSubs = await q('SELECT id FROM verification_submissions WHERE user_id = ?', [id]);
  for (const sub of verifSubs) {
    const files = await q('SELECT file_name FROM verification_files WHERE submission_id = ?', [sub.id]);
    for (const f of files) summary.files.push(f.file_name);
  }

  const bookings = await q(
    'SELECT id, caregiver_id FROM bookings WHERE family_id = ? OR caregiver_id = ?',
    [id, id]
  );
  summary.bookings = bookings.length;
  // ผู้ดูแลที่ยังอยู่ในระบบซึ่งมีการจอง/รีวิวถูกลบไปด้วย (เช่น ลบฝั่งครอบครัว) ต้องคำนวณคะแนน/เลเวลใหม่
  // ไม่งั้นค่า rating_avg/level ที่ cache ไว้ใน caregiver_profiles จะค้างผิดจากข้อมูลจริง
  const affectedCaregiverIds = new Set();
  for (const b of bookings) {
    if (b.caregiver_id && b.caregiver_id !== id) affectedCaregiverIds.add(b.caregiver_id);
    await q('DELETE FROM reviews WHERE booking_id = ?', [b.id]);
    await q('DELETE FROM payments WHERE booking_id = ?', [b.id]);
    await q('DELETE FROM wallet_transactions WHERE booking_id = ?', [b.id]);
    await q('DELETE FROM bookings WHERE id = ?', [b.id]);
  }
  await q('DELETE FROM reviews WHERE family_id = ? OR caregiver_id = ?', [id, id]);
  await q('DELETE FROM payments WHERE family_id = ? OR caregiver_id = ?', [id, id]);
  await q('DELETE FROM wallet_transactions WHERE user_id = ?', [id]);

  summary.verificationSubmissions = verifSubs.length;
  for (const sub of verifSubs) await q('DELETE FROM verification_files WHERE submission_id = ?', [sub.id]);
  await q('DELETE FROM verification_submissions WHERE user_id = ?', [id]);
  await q('UPDATE verification_submissions SET reviewed_by = NULL WHERE reviewed_by = ?', [id]);

  const licenseSubs = await q('SELECT id FROM license_submissions WHERE user_id = ?', [id]);
  summary.licenseSubmissions = licenseSubs.length;
  await q('DELETE FROM license_submissions WHERE user_id = ?', [id]);
  await q('UPDATE license_submissions SET reviewed_by = NULL WHERE reviewed_by = ?', [id]);

  await q('DELETE FROM flags WHERE user_id = ?', [id]);
  await q('UPDATE flags SET resolved_by = NULL WHERE resolved_by = ?', [id]);
  await q('DELETE FROM push_subscriptions WHERE user_id = ?', [id]);

  await q('DELETE FROM caregiver_profiles WHERE user_id = ?', [id]);
  await q('DELETE FROM users WHERE id = ?', [id]);
  summary.affectedCaregiverIds = [...affectedCaregiverIds];
  return summary;
}

// คำนวณ rating/เลเวล/ระดับความเสี่ยงใหม่ให้ผู้ดูแลที่ได้รับผลกระทบ — เรียกหลัง COMMIT เท่านั้น
// (recalc ใช้ repo.js ซึ่งเปิด/ปิดคำสั่งของตัวเอง เรียกตอนทรานแซกชันลบยังเปิดอยู่อาจชนกันได้)
async function recalcAffectedCaregivers(ids) {
  for (const caregiverId of ids) {
    try {
      await repo.recalcCaregiverRating(caregiverId);
      await repo.recalcLevel(caregiverId);
      await repo.recalcRiskLevel(caregiverId);
    } catch (err) {
      console.error(`คำนวณคะแนนใหม่ให้ผู้ดูแล ${caregiverId} ไม่สำเร็จ:`, err.message);
    }
  }
}

// ลบไฟล์ภาพเอกสารบนดิสก์ (ทำหลัง COMMIT — ไฟล์หายไปแล้วไม่ถือว่าผิดพลาด)
function removeUploadFiles(names) {
  const uploadDir = db.UPLOAD_DIR;
  for (const name of names) {
    try {
      const safe = path.basename(name);
      const full = path.join(uploadDir, safe);
      if (full.startsWith(uploadDir + path.sep) && fs.existsSync(full)) fs.unlinkSync(full);
    } catch { /* ลบไฟล์ไม่สำเร็จไม่กระทบข้อมูลที่ลบไปแล้ว */ }
  }
}

// DELETE /api/admin/db/users/:id - ลบผู้ใช้ 1 คน พร้อมข้อมูลที่เกี่ยวข้องทั้งหมด
router.delete('/users/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const target = await getUserBrief(id);
    const adminsLeft = (await countAdmins()) - (target?.role === 'admin' ? 1 : 0);
    const check = await checkDeletable(id, req.userId, adminsLeft);
    if (check.error) return res.status(check.code).json({ error: check.error });

    let summary;
    try {
      summary = await serialize(() => runDeletion((q) => deleteUserRows(id, q)));
    } catch (err) {
      console.error('ลบผู้ใช้ไม่สำเร็จ:', err.message);
      return res.status(500).json({ error: 'ลบผู้ใช้ไม่สำเร็จ: ' + err.message });
    }
    removeUploadFiles(summary.files);
    await recalcAffectedCaregivers(summary.affectedCaregiverIds);
    emitChange('users', 'delete', { id, name: check.user.name, role: check.user.role });
    res.json({
      ok: true,
      deleted: { id, name: check.user.name, role: check.user.role },
      alsoRemoved: { ...summary, files: summary.files.length },
    });
  } catch (err) { next(err); }
});

// POST /api/admin/db/users/bulk-delete - ลบหลายคนพร้อมกัน หรือลบทั้งหมด
//
// body: { ids: ["user_2", ...] }  หรือ  { all: true }  (all = ทุกคนยกเว้นที่ลบไม่ได้ตามกฎ)
// ทุกคนถูกลบในทรานแซกชันเดียว — ถ้าพลาดกลางทางจะย้อนกลับทั้งหมด ไม่ลบค้างครึ่ง ๆ กลาง ๆ
router.post('/users/bulk-delete', async (req, res, next) => {
  try {
    const { ids, all: allFlag } = req.body || {};

    let targets;
    if (allFlag === true) {
      targets = (await all('SELECT id FROM users')).map((r) => r.id);
    } else if (Array.isArray(ids)) {
      targets = ids.filter((x) => typeof x === 'string');
    } else {
      return res.status(400).json({ error: 'ต้องระบุ ids (อาเรย์) หรือ all: true' });
    }

    // คัดคนที่ลบไม่ได้ออกก่อน แล้วรายงานเหตุผลกลับไปให้หน้าเว็บแสดง
    const totalAdmins = await countAdmins();
    const targetUsers = new Map();
    for (const id of targets) {
      const u = await getUserBrief(id);
      if (u) targetUsers.set(id, u);
    }
    const adminsInTargets = [...targetUsers.values()].filter((u) => u.role === 'admin').length;

    const toDelete = [];
    const skipped = [];
    for (const id of targets) {
      const user = targetUsers.get(id);
      if (!user) { skipped.push({ id, reason: 'ไม่พบผู้ใช้' }); continue; }
      if (id === req.userId) { skipped.push({ id, name: user.name, reason: 'เป็นบัญชีของคุณเอง' }); continue; }
      if (user.role === 'admin' && totalAdmins - adminsInTargets < 1) {
        skipped.push({ id, name: user.name, reason: 'ต้องเหลือผู้ดูแลระบบอย่างน้อย 1 บัญชี' });
        continue;
      }
      toDelete.push(user);
    }

    if (toDelete.length === 0) {
      return res.status(400).json({ error: 'ไม่มีบัญชีที่ลบได้', skipped });
    }

    const totals = { users: 0, bookings: 0, verificationSubmissions: 0, files: 0 };
    const allFiles = [];
    const allAffectedCaregiverIds = new Set();
    try {
      await serialize(() => runDeletion(async (q) => {
        for (const u of toDelete) {
          const s = await deleteUserRows(u.id, q);
          totals.users += 1;
          totals.bookings += s.bookings;
          totals.verificationSubmissions += s.verificationSubmissions;
          allFiles.push(...s.files);
          for (const cid of s.affectedCaregiverIds) allAffectedCaregiverIds.add(cid);
        }
      }));
    } catch (err) {
      console.error('ลบผู้ใช้หลายคนไม่สำเร็จ:', err.message);
      return res.status(500).json({ error: 'ลบไม่สำเร็จ (ย้อนกลับข้อมูลทั้งหมดแล้ว): ' + err.message });
    }

    removeUploadFiles(allFiles);
    totals.files = allFiles.length;
    // ตัดคนที่ถูกลบไปพร้อมกันในชุดนี้ออก (โปรไฟล์เขาหายไปแล้ว ไม่ต้องคำนวณซ้ำ)
    const deletedIds = new Set(toDelete.map((u) => u.id));
    await recalcAffectedCaregivers([...allAffectedCaregiverIds].filter((cid) => !deletedIds.has(cid)));
    emitChange('users', 'delete', { bulk: true, count: totals.users });
    res.json({ ok: true, totals, deleted: toDelete.map((u) => ({ id: u.id, name: u.name, role: u.role })), skipped });
  } catch (err) { next(err); }
});

module.exports = router;
