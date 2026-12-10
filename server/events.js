// ตัวกระจายเหตุการณ์การเปลี่ยนแปลงข้อมูล สำหรับส่งให้แดชบอร์ดแบบ real-time
//
// ทำงาน 2 ทาง:
//  1) repo.js เรียก emitChange() ทุกครั้งที่มีการเขียนข้อมูลผ่านแอป — ได้เหตุการณ์ทันทีพร้อมรายละเอียด
//  2) เฝ้าดู PRAGMA data_version ของ SQLite เพื่อจับการแก้ไขจาก "นอกแอป"
//     (เช่น แก้ผ่าน sqlite3 CLI หรือ npm run seed:reset) ซึ่งวิธีที่ 1 มองไม่เห็น

const { EventEmitter } = require('events');

const bus = new EventEmitter();
// แดชบอร์ดหลายหน้าต่อพร้อมกันได้ จึงต้องปลดลิมิต listener เริ่มต้นของ Node (10)
bus.setMaxListeners(0);

/**
 * แจ้งว่ามีการเปลี่ยนแปลงข้อมูล
 * @param {string} table ชื่อตารางที่เปลี่ยน
 * @param {'insert'|'update'|'delete'} action
 * @param {object} [detail] ข้อมูลประกอบสำหรับแสดงใน feed (ต้องไม่มีข้อมูลอ่อนไหว)
 */
function emitChange(table, action, detail = {}) {
  bus.emit('change', {
    table,
    action,
    detail,
    at: new Date().toISOString(),
  });
}

function onChange(listener) {
  bus.on('change', listener);
  return () => bus.off('change', listener);
}

// ---------- เฝ้าดูการแก้ไขจากนอกแอป ----------
let watchTimer = null;
let lastDataVersion = null;

/**
 * เริ่มเฝ้าดู data_version ของ SQLite
 * ค่านี้จะเพิ่มขึ้นเมื่อมี connection อื่นเขียนข้อมูล จึงใช้จับการแก้ไขจากภายนอกได้
 */
function startExternalWatch(rawDb, intervalMs = 2000) {
  if (watchTimer) return;
  const read = () => {
    try {
      return rawDb.prepare('PRAGMA data_version').get().data_version;
    } catch {
      return null;
    }
  };
  lastDataVersion = read();

  watchTimer = setInterval(() => {
    const v = read();
    if (v !== null && lastDataVersion !== null && v !== lastDataVersion) {
      lastDataVersion = v;
      bus.emit('change', {
        table: '*',
        action: 'external',
        detail: { note: 'ตรวจพบการแก้ไขข้อมูลจากนอกแอป' },
        at: new Date().toISOString(),
      });
    } else if (v !== null) {
      lastDataVersion = v;
    }
  }, intervalMs);
  // ไม่ให้ timer นี้กันไม่ให้ process ปิดตัว
  watchTimer.unref?.();
}

module.exports = { emitChange, onChange, startExternalWatch };
