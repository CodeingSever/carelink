// อ่านคุณสมบัติของไฟล์ภาพจาก header โดยตรง (ไม่ต้องใช้ library ภายนอก)
//
// ใช้คัดกรองภาพที่ใช้ยืนยันตัวตนไม่ได้ตั้งแต่ต้นทาง เช่น ภาพเล็กเกินไป
// หรือภาพเปล่า/สีพื้น ซึ่งเป็นสัญญาณว่าไม่ใช่ภาพถ่ายจริง

function readPngSize(buf) {
  // PNG: 8 byte signature + IHDR chunk (length 4 + type 4) แล้วตามด้วย width/height อย่างละ 4 byte
  if (buf.length < 24) return null;
  if (buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readJpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset < buf.length - 9) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    // SOF0-SOF15 ยกเว้น DHT(c4) DNL(c8) DAC(cc) คือ frame header ที่มีขนาดภาพ
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    const segLen = buf.readUInt16BE(offset + 2);
    if (segLen < 2) return null;
    offset += 2 + segLen;
  }
  return null;
}

function readWebpSize(buf) {
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const format = buf.toString('ascii', 12, 16);
  if (format === 'VP8X') {
    return {
      width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
    };
  }
  if (format === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (format === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function imageSize(buf) {
  return readPngSize(buf) || readJpegSize(buf) || readWebpSize(buf);
}

/**
 * ตรวจคุณสมบัติภาพเพื่อคัดกรองเบื้องต้น
 * @param {Buffer} buf ข้อมูลไฟล์ภาพ
 * @returns {{ok:boolean, width:number|null, height:number|null, bytes:number,
 *            bytesPerPixel:number|null, problems:string[]}}
 */
// ขนาดขั้นต่ำที่ยังพออ่านข้อความบนบัตรได้
const MIN_USABLE_PX = 400;
// ต่ำกว่านี้ถือว่าใช้ตรวจสอบไม่ได้เลย ไม่ใช่แค่ "คุณภาพต่ำ"
const MIN_ANY_PX = 200;

/**
 * ตรวจคุณสมบัติภาพเพื่อคัดกรองเบื้องต้น
 *
 * problems แต่ละข้อมี `code` ให้ผู้เรียกตัดสินใจได้โดยไม่ต้อง match ข้อความ
 * (การ match ข้อความเปราะมาก แก้ข้อความเมื่อไรตรรกะก็พังทันที)
 *
 * @param {Buffer} buf ข้อมูลไฟล์ภาพ
 * @returns {{ok:boolean, width:number|null, height:number|null, bytes:number,
 *            bytesPerPixel:number|null, problems:Array<{code:string,message:string,fatal:boolean}>,
 *            fatal:boolean}}
 */
function inspectImage(buf) {
  const problems = [];
  const add = (code, message, fatal = false) => problems.push({ code, message, fatal });

  const size = imageSize(buf);
  const bytes = buf.length;

  if (!size) {
    add('unreadable', 'อ่านขนาดภาพไม่ได้ ไฟล์อาจเสียหายหรือไม่ใช่ภาพที่รองรับ', true);
    return { ok: false, fatal: true, width: null, height: null, bytes, bytesPerPixel: null, problems };
  }

  const { width, height } = size;
  const pixels = width * height;
  const bytesPerPixel = pixels > 0 ? bytes / pixels : null;
  const minSide = Math.min(width, height);

  // ภาพถ่ายบัตรต้องใหญ่พอให้อ่านตัวอักษรบนบัตรได้
  if (minSide < MIN_ANY_PX) {
    add('too_small_fatal', `ภาพเล็กเกินกว่าจะใช้ตรวจสอบได้ (${width}×${height})`, true);
  } else if (minSide < MIN_USABLE_PX) {
    add('too_small', `ภาพมีความละเอียดต่ำเกินไป (${width}×${height}) อาจอ่านข้อความบนบัตรไม่ออก`);
  }

  // ภาพถ่ายจริงจากกล้องมีรายละเอียดสูง จึงบีบอัดได้ไม่มาก
  // ถ้าอัตราส่วน byte ต่อ pixel ต่ำมาก แปลว่าเป็นภาพสีพื้น/ภาพเปล่า
  if (bytesPerPixel !== null && bytesPerPixel < 0.02) {
    add('blank', 'ภาพแทบไม่มีรายละเอียด (อาจเป็นภาพเปล่าหรือสีพื้น) ไม่ใช่ภาพถ่ายจริง', true);
  }

  if (bytes < 15000) {
    add('tiny_file', 'ไฟล์ภาพมีขนาดเล็กผิดปกติสำหรับภาพถ่ายจากกล้อง');
  }

  return {
    ok: problems.length === 0,
    fatal: problems.some((p) => p.fatal),
    width, height, bytes, bytesPerPixel, problems,
  };
}

module.exports = { inspectImage, imageSize };
