// ระบบ AI ตรวจสอบเอกสารยืนยันตัวตน แบ่งเป็น 3 ชั้น
//
//   ชั้นที่ 1 "กฎ" (ทำงานเสมอ ไม่ต้องมี API key)
//     ตรวจสิ่งที่ยืนยันได้แน่นอนจากข้อมูล เช่น checksum เลขบัตร คุณภาพไฟล์ภาพ
//     (ไม่เทียบ "ชื่อบัญชี" กับชื่อบนบัตร เพราะชื่อบัญชี เช่น ชื่อจาก Google มักไม่ตรงกับชื่อจริงบนบัตร)
//     ชั้นนี้ "ปฏิเสธ" อัตโนมัติได้ แต่ "อนุมัติ" อัตโนมัติไม่ได้
//     เพราะมองภาพไม่ออกว่าใบหน้าตรงกับบัตรจริงหรือไม่
//
//   ชั้นที่ 2 "vision AI" (ทำงานเมื่อมี GEMINI_API_KEY — ใช้ Google Gemini เพราะมี free tier ไม่ต้องผูกบัตร)
//     ส่งภาพให้ AI ดูว่ามีใบหน้าคนจริง มีบัตรประชาชนจริง ถืออยู่ในภาพเดียวกัน
//     และข้อความบนบัตรตรงกับที่กรอกมาหรือไม่
//     ชั้นนี้เท่านั้นที่ทำให้ "อนุมัติอัตโนมัติ" ได้
//
//   ชั้นที่ 3 "หน่วยงานรัฐ" (ทำงานเมื่อตั้งค่า IDENTITY_PROVIDER=dopa / CRIMINAL_CHECK_PROVIDER=police)
//     เทียบเลขบัตร+ใบหน้ากับฐานข้อมูลทะเบียนราษฎร์ (DOPA) และตรวจประวัติอาชญากรรม
//     ค่าเริ่มต้นเป็นโหมดจำลอง (mock) เพราะ 2 หน่วยงานนี้ไม่มี API สาธารณะ ต้องขอเข้าถึงอย่างเป็นทางการ
//     ดู server/providers/identityProvider.js และ criminalCheckProvider.js
//
// ทุกผลลัพธ์ถูกบันทึกพร้อมเหตุผล และแอดมินแก้ผลได้เสมอ

const { inspectImage } = require('./imageInspect');
const { normalizeThaiId, isValidThaiId, formatThaiId } = require('../utils/thaiId');
const identityProvider = require('../providers/identityProvider');
const criminalCheckProvider = require('../providers/criminalCheckProvider');

// ---------- การตั้งค่า ----------
const CONFIG = {
  get enabled() {
    return process.env.AI_VERIFY_ENABLED !== 'false';
  },
  // เปิดให้ AI อนุมัติเองหรือไม่ (ค่าเริ่มต้น: เปิด แต่ต้องผ่าน vision AI เท่านั้น)
  get autoApprove() {
    return process.env.AI_AUTO_APPROVE !== 'false';
  },
  // เปิดให้ AI ปฏิเสธเองหรือไม่ (เฉพาะกรณีที่ผิดชัดเจน)
  get autoReject() {
    return process.env.AI_AUTO_REJECT !== 'false';
  },
  get approveThreshold() {
    return clampScore(parseFloat(process.env.AI_APPROVE_THRESHOLD || '0.90'));
  },
  // ปกติ ถ้า AI อ่านชื่อ/เลขบนบัตรไม่ออก (เบลอ) จะส่งให้แอดมินตรวจ
  // ตั้ง AI_APPROVE_ALLOW_UNREADABLE=true เพื่อให้อนุมัติเองได้ ถ้าการตรวจภาพข้ออื่นผ่านครบ
  // (เห็นหน้า + เห็นบัตร + ถือคู่กัน + เป็นภาพจริง + ชื่อ/เลขไม่ "ขัดแย้ง")
  get approveAllowUnreadable() {
    return process.env.AI_APPROVE_ALLOW_UNREADABLE === 'true';
  },
  get rejectThreshold() {
    return clampScore(parseFloat(process.env.AI_REJECT_THRESHOLD || '0.25'));
  },
  get model() {
    return this.models[0];
  },
  // ลอง model หลายตัวตามลำดับ ถ้าตัวแรกโดน 503 (คนใช้เยอะ) จะสลับไปตัวถัดไป
  // ตั้ง AI_VERIFY_MODEL เป็นรายชื่อคั่นด้วย comma เพื่อกำหนดเอง
  get models() {
    const custom = (process.env.AI_VERIFY_MODEL || '').split(',').map((s) => s.trim()).filter(Boolean);
    // gemini-flash-latest เป็น alias ที่ชี้ไปยัง Flash รุ่นปัจจุบันเสมอ จึงไม่ 404 เมื่อรุ่นเก่าถูกปลดระวาง
    // ตัวถัดไปเป็นรุ่นระบุเวอร์ชันไว้สำรอง เผื่อ alias มีปัญหาชั่วคราว
    const defaults = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];
    const list = custom.length ? [...custom, ...defaults] : defaults;
    return [...new Set(list)];
  },
  get hasVision() {
    return !!process.env.GEMINI_API_KEY;
  },
};

function clampScore(n) {
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(1, Math.max(0, n));
}

// ---------- ชั้นที่ 1: กฎ ----------

/** ตัดคำนำหน้าชื่อและช่องว่างซ้ำ เพื่อเทียบชื่อได้ยืดหยุ่นขึ้น */
function normalizeName(name) {
  return String(name || '')
    .replace(/^(นาย|นาง|นางสาว|น\.ส\.|ด\.ช\.|ด\.ญ\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function runRuleChecks({ submission, accountName, images }) {
  const checks = [];
  // credit เป็นคะแนนที่ได้จริง 0..1 ส่วน weight คือ "น้ำหนักเต็ม" ของข้อนั้น
  // weight ต้องคงที่เสมอไม่ว่าจะผ่านหรือไม่ มิฉะนั้นข้อที่ตกจะหายไปจากตัวหารและคะแนนจะสูงเกินจริง
  const add = (id, label, credit, weight, detail, blocker = false) =>
    checks.push({ id, label, credit, pass: credit >= 1, weight, detail, blocker });

  // 1) เลขบัตรถูกต้องตามสูตร checksum
  const idOk = isValidThaiId(normalizeThaiId(submission.idNumber));
  add('id_checksum', 'เลขบัตรประชาชนถูกต้องตามสูตร', idOk ? 1 : 0, 3,
    idOk ? `เลข ${formatThaiId(submission.idNumber)} ผ่านการตรวจ checksum` : 'เลขบัตรไม่ผ่าน checksum',
    !idOk);

  // หมายเหตุ: เคยมีข้อ "ชื่อบนบัตรตรงกับชื่อบัญชี" เทียบ accountName (ชื่อในระบบ เช่น ชื่อจาก Google)
  // กับ fullNameOnCard (ชื่อที่กรอกว่าอยู่บนบัตร) ตรงนี้ — เอาออกแล้ว เพราะชื่อบัญชี Google หลายคน
  // ไม่ตรงกับชื่อจริงบนบัตร (เช่น ใช้ชื่อเล่น/สะกดอังกฤษ) ทำให้คนจริงถูกปฏิเสธ/ค้างรอตรวจสอบทั้งที่หน้า+บัตรตรงกันจริง
  // การยืนยันตัวตนตอนนี้จึงดูแค่ "หน้ากับบัตร" ผ่าน vision AI เท่านั้น (เห็นใบหน้า+เห็นบัตร+ถือบัตรอยู่ในภาพเดียวกัน
  // + ชื่อบนบัตรตรงกับที่กรอกในฟอร์ม fullNameOnCard — ดู name_on_card_matches ในชั้น vision AI ด้านล่าง)

  // 2) คุณภาพภาพทุกไฟล์
  for (const img of images) {
    const q = inspectImage(img.buffer);
    add(`image_quality_${img.kind}`, 'คุณภาพภาพเพียงพอต่อการตรวจสอบ', q.ok ? 1 : 0, 2,
      q.ok ? `ภาพ ${q.width}×${q.height} ขนาด ${Math.round(q.bytes / 1024)} KB ใช้ตรวจสอบได้`
           : q.problems.map((p) => p.message).join(' / '),
      // ปัญหาที่ทำให้ตรวจไม่ได้เลย (ภาพเสียหาย/เปล่า/เล็กเกินไป) ถือเป็นตัวปิดกั้น
      q.fatal);
  }

  // 3) มีภาพครบตามที่กำหนด — ต้องมีภาพบัตร, เซลฟี่ และใบจบการศึกษา (ถ่ายแยกกัน)
  const hasIdCard = images.some((i) => i.kind === 'id_card');
  const hasSelfie = images.some((i) => i.kind === 'selfie');
  const hasEducationCert = images.some((i) => i.kind === 'education_cert');
  add('has_id_card', 'มีภาพบัตรประชาชน', hasIdCard ? 1 : 0, 2,
    hasIdCard ? 'แนบภาพบัตรแล้ว' : 'ไม่พบภาพบัตรประชาชน', !hasIdCard);
  add('has_selfie', 'มีภาพถ่ายใบหน้า (เซลฟี่)', hasSelfie ? 1 : 0, 2,
    hasSelfie ? 'แนบภาพใบหน้าแล้ว' : 'ไม่พบภาพถ่ายใบหน้า', !hasSelfie);
  add('has_education_cert', 'มีภาพใบจบการศึกษา / วุฒิการศึกษา', hasEducationCert ? 1 : 0, 2,
    hasEducationCert ? 'แนบภาพใบจบการศึกษาแล้ว' : 'ไม่พบภาพใบจบการศึกษา', !hasEducationCert);

  const totalWeight = checks.reduce((s, c) => s + c.weight, 0) || 1;
  const gained = checks.reduce((s, c) => s + c.credit * c.weight, 0);
  const blockers = checks.filter((c) => c.blocker && !c.pass);

  return { checks, score: gained / totalWeight, blockers };
}

// ---------- ชั้นที่ 2: vision AI ----------

// รูปแบบ schema ของ Gemini เป็น subset ของ OpenAPI 3.0 (ไม่รองรับ additionalProperties)
// ชื่อฟิลด์ต้องเหมือนเดิมทุกตัวอักษร เพราะ decide() อ่านผลลัพธ์จาก key พวกนี้ตรง ๆ
const VISION_SCHEMA = {
  type: 'OBJECT',
  required: ['id_card_visible', 'id_card_authentic', 'name_on_card_matches',
             'id_number_on_card_matches', 'selfie_is_live_person', 'face_match',
             'education_cert_visible', 'education_cert_authentic', 'name_on_cert_matches',
             'confidence', 'summary', 'concerns'],
  properties: {
    id_card_visible: { type: 'BOOLEAN', description: 'ภาพแรกเป็นบัตรประชาชนไทยที่เห็นข้อความและรูปถ่ายชัดเจนหรือไม่' },
    id_card_authentic: { type: 'BOOLEAN', description: 'บัตรในภาพเป็นบัตรจริง ไม่ใช่ภาพถ่ายจากหน้าจอ ภาพพิมพ์ซ้ำ หรือภาพตัดต่อ' },
    name_on_card_matches: {
      type: 'STRING', enum: ['match', 'mismatch', 'unreadable'],
      description: 'ชื่อบนบัตรตรงกับชื่อที่ผู้สมัครกรอกหรือไม่',
    },
    id_number_on_card_matches: {
      type: 'STRING', enum: ['match', 'mismatch', 'unreadable'],
      description: 'เลขบัตรบนบัตรตรงกับเลขที่กรอกหรือไม่',
    },
    selfie_is_live_person: { type: 'BOOLEAN', description: 'ภาพที่สองเป็นภาพถ่ายใบหน้าคนจริง ไม่ใช่ภาพถ่ายจากหน้าจอ/รูปพิมพ์/ภาพตัดต่อ' },
    face_match: {
      type: 'STRING', enum: ['match', 'mismatch', 'uncertain'],
      description: 'บุคคลในภาพเซลฟี่ดูเหมือนเป็นคนเดียวกับรูปถ่ายบนบัตรประชาชนหรือไม่',
    },
    education_cert_visible: {
      type: 'BOOLEAN',
      description: 'ภาพที่สามเป็นใบประกาศนียบัตร/วุฒิบัตร/ใบรับรองการศึกษาที่เห็นข้อความชัดเจนหรือไม่',
    },
    education_cert_authentic: {
      type: 'BOOLEAN',
      description: 'ใบจบการศึกษาในภาพดูเป็นเอกสารจริง มีรูปแบบเหมือนวุฒิบัตร/ประกาศนียบัตรทั่วไป ไม่ใช่ภาพตัดต่อหรือเอกสารปลอมที่ทำขึ้นเอง',
    },
    name_on_cert_matches: {
      type: 'STRING', enum: ['match', 'mismatch', 'unreadable', 'not_applicable'],
      description: 'ชื่อ-นามสกุลบนใบจบการศึกษา ตรงกับชื่อที่ผู้สมัครกรอกหรือไม่ (ตอบ not_applicable ถ้าเอกสารไม่มีชื่อระบุ)',
    },
    confidence: { type: 'NUMBER', description: 'ความมั่นใจโดยรวม 0 ถึง 1' },
    summary: { type: 'STRING', description: 'สรุปผลการตรวจเป็นภาษาไทย 1-2 ประโยค' },
    concerns: { type: 'ARRAY', items: { type: 'STRING' }, description: 'ข้อสังเกตหรือจุดที่น่ากังวล (ภาษาไทย)' },
  },
};

const VISION_PROMPT = `คุณคือผู้ตรวจสอบเอกสารยืนยันตัวตนของแพลตฟอร์มจัดหาผู้ดูแลผู้สูงอายุ
ผู้สมัครส่งภาพมา 3 ภาพ พร้อมข้อมูลที่กรอกไว้:
- ภาพที่ 1 = บัตรประชาชนไทย (ด้านหน้า)
- ภาพที่ 2 = ภาพถ่ายใบหน้าตนเอง (เซลฟี่)
- ภาพที่ 3 = ใบจบการศึกษา / วุฒิการศึกษา

หน้าที่ของคุณคือตรวจเอกสารว่าใช้ยืนยันตัวตนได้จริงหรือไม่ โดยดูว่า:
1. ภาพที่ 1 เป็นบัตรประชาชนไทยจริง เห็นข้อความและรูปถ่ายบนบัตรชัดเจนหรือไม่
2. บัตรในภาพเป็นบัตรจริง ไม่ใช่ภาพจากหน้าจอ ภาพพิมพ์ หรือภาพตัดต่อ
3. ชื่อ-นามสกุลบนบัตร ตรงกับที่ผู้สมัครกรอกหรือไม่
4. เลขบัตร 13 หลักบนบัตร ตรงกับที่กรอกหรือไม่
5. ภาพที่ 2 เป็นภาพถ่ายใบหน้าคนจริง ไม่ใช่ภาพจากหน้าจอ/รูปพิมพ์/ภาพตัดต่อ
6. เปรียบเทียบลักษณะใบหน้า: บุคคลในภาพเซลฟี่ "ดูเหมือนเป็นคนเดียวกัน" กับรูปถ่ายบนบัตรหรือไม่
   (นี่เป็นการตรวจเอกสารเพื่อยืนยันว่าเจ้าของบัตรเป็นผู้ส่งเอง ไม่ใช่การระบุตัวบุคคลจากฐานข้อมูล)
7. ภาพที่ 3 เป็นใบประกาศนียบัตร/วุฒิบัตร/ใบรับรองการศึกษาที่เห็นข้อความชัดเจนหรือไม่
8. เอกสารในภาพที่ 3 ดูเป็นของจริง มีรูปแบบเหมือนวุฒิบัตร/ประกาศนียบัตรทั่วไป (ตราสถาบัน/ลายเซ็น/ข้อความทางการ)
   ไม่ใช่ภาพตัดต่อหรือเอกสารที่ทำขึ้นเองอย่างหยาบ
9. ชื่อ-นามสกุลบนใบจบการศึกษา (ถ้ามีระบุ) ตรงกับที่ผู้สมัครกรอกหรือไม่ — ถ้าเอกสารไม่มีชื่อบุคคลระบุไว้ชัดเจน
   ให้ตอบ "not_applicable"

สำคัญมาก: งานนี้เกี่ยวข้องกับความปลอดภัยของผู้สูงอายุ
หากมีจุดใดที่ไม่ชัดเจนหรือน่าสงสัย ให้ตอบตามที่เห็นจริงและลด confidence ลง
อย่าเดาว่าผ่านเมื่อมองไม่ชัด — ใช้ค่า "unreadable" (ข้อความ) หรือ "uncertain" (ใบหน้า) และระบุใน concerns`;

// เรียก Google Gemini API ตรง ๆ ผ่าน fetch (Node 22+ มี fetch ในตัว) — ไม่ต้องติดตั้ง SDK เพิ่ม
// เลือกใช้ Gemini เพราะมี free tier ที่ไม่ต้องผูกบัตรเครดิต ต่างจาก Anthropic/OpenAI API
async function runVisionCheck({ submission, accountName, images }) {
  if (!CONFIG.hasVision) {
    return { available: false, reason: 'ไม่ได้ตั้งค่า GEMINI_API_KEY จึงข้ามการตรวจด้วย vision AI' };
  }

  const idCard = images.find((i) => i.kind === 'id_card');
  const selfie = images.find((i) => i.kind === 'selfie');
  const educationCert = images.find((i) => i.kind === 'education_cert');
  if (!idCard || !selfie || !educationCert) {
    return { available: false, reason: 'ต้องมีภาพบัตร ภาพใบหน้า และภาพใบจบการศึกษาครบ จึงจะตรวจด้วย AI ได้' };
  }

  const userText = `ข้อมูลที่ผู้สมัครกรอกไว้:
- ชื่อ-นามสกุลที่แจ้งว่าอยู่บนบัตร: ${submission.fullNameOnCard}
- เลขบัตรประชาชนที่กรอก: ${formatThaiId(submission.idNumber)}
- วันเกิดที่กรอก: ${submission.birthDate || 'ไม่ได้ระบุ'}

ภาพถัดไป: ภาพที่ 1 = บัตรประชาชน, ภาพที่ 2 = เซลฟี่ใบหน้า, ภาพที่ 3 = ใบจบการศึกษา
กรุณาตรวจตามเกณฑ์ทั้ง 9 ข้อ`;

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: VISION_PROMPT }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: userText },
          { text: '--- ภาพที่ 1: บัตรประชาชน ---' },
          { inlineData: { mimeType: idCard.mimeType, data: idCard.buffer.toString('base64') } },
          { text: '--- ภาพที่ 2: เซลฟี่ใบหน้า ---' },
          { inlineData: { mimeType: selfie.mimeType, data: selfie.buffer.toString('base64') } },
          { text: '--- ภาพที่ 3: ใบจบการศึกษา ---' },
          { inlineData: { mimeType: educationCert.mimeType, data: educationCert.buffer.toString('base64') } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: VISION_SCHEMA,
    },
  });

  // 503/429/500 = ระบบปลายทางล้นชั่วคราว -> ลองใหม่ได้ (retryable)
  const RETRYABLE = new Set([429, 500, 502, 503, 504]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // กันค้าง: ถ้า Gemini ไม่ตอบใน 18 วิ ตัดทิ้ง (fetch ไม่มี timeout ในตัว)
  const FETCH_TIMEOUT_MS = Number(process.env.AI_VERIFY_TIMEOUT_MS) || 18000;
  // เพดานเวลารวมทั้งหมด — เกินนี้ยอมแพ้ ส่งให้แอดมิน (กันไม่ให้ผู้ใช้รอนานเกินไป)
  const TOTAL_BUDGET_MS = Number(process.env.AI_VERIFY_BUDGET_MS) || 45000;
  const startedAt = Date.now();
  const MAX_ATTEMPTS = 2;
  let lastReason = 'ไม่ทราบสาเหตุ';

  for (const model of CONFIG.models) {
    if (Date.now() - startedAt > TOTAL_BUDGET_MS) break;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${process.env.GEMINI_API_KEY}`;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS) { lastReason = `หมดเวลารวม ${TOTAL_BUDGET_MS / 1000}s`; break; }
      let res;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: ac.signal,
        });
      } catch (err) {
        const msg = err.name === 'AbortError' ? `หมดเวลารอ ${FETCH_TIMEOUT_MS / 1000}s` : err.message;
        lastReason = `เรียก vision AI ไม่สำเร็จ (${model}): ${msg}`;
        if (attempt < MAX_ATTEMPTS) { await sleep(400 * attempt + Math.random() * 300); continue; }
        break; // ลอง model ถัดไป
      } finally {
        clearTimeout(timer);
      }

      if (RETRYABLE.has(res.status)) {
        const body = await res.text().catch(() => '');
        lastReason = `เรียก vision AI ไม่สำเร็จ (${model} HTTP ${res.status}): ${body.slice(0, 200)}`;
        if (attempt < MAX_ATTEMPTS) { await sleep(500 * 2 ** (attempt - 1) + Math.random() * 400); continue; }
        break; // model นี้ล้นตลอด -> ลอง model ถัดไป
      }

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        // 400/404 (เช่น model ไม่มีจริง) -> ลอง model ถัดไปเลย ไม่ต้อง retry
        lastReason = `เรียก vision AI ไม่สำเร็จ (${model} HTTP ${res.status}): ${body.slice(0, 200)}`;
        break;
      }

      const data = await res.json();

      if (data.promptFeedback?.blockReason) {
        return { available: false, reason: `โมเดลปฏิเสธการตรวจภาพนี้ (${data.promptFeedback.blockReason}) ให้แอดมินตรวจเอง` };
      }
      const candidate = data.candidates?.[0];
      if (!candidate) { lastReason = `โมเดลไม่ได้ส่งผลลัพธ์กลับมา (${model})`; break; }
      if (candidate.finishReason === 'SAFETY' || candidate.finishReason === 'RECITATION') {
        return { available: false, reason: `โมเดลปฏิเสธการตรวจภาพนี้ (${candidate.finishReason}) ให้แอดมินตรวจเอง` };
      }
      const text = candidate.content?.parts?.map((p) => p.text || '').join('');
      if (!text) { lastReason = `โมเดลไม่ได้ส่งผลลัพธ์กลับมา (${model})`; break; }

      try {
        const result = JSON.parse(text);
        return { available: true, result, model, usage: data.usageMetadata };
      } catch {
        lastReason = `แปลงผลลัพธ์จากโมเดลไม่สำเร็จ (${model})`;
        break;
      }
    }
  }

  return { available: false, reason: `${lastReason} — ลองครบทุกโมเดลแล้ว ส่งให้แอดมินตรวจแทน` };
}

// ---------- รวมผล + ตัดสินใจ ----------

function decide({ ruleResult, vision }) {
  const reasons = [];
  let score = ruleResult.score;

  for (const c of ruleResult.checks) {
    reasons.push(`${c.pass ? '✓' : '✗'} ${c.label}: ${c.detail}`);
  }

  // มีตัวปิดกั้น = ปฏิเสธทันที ไม่ต้องดูอย่างอื่น
  if (ruleResult.blockers.length > 0) {
    return {
      verdict: CONFIG.autoReject ? 'rejected' : 'review',
      score: Math.min(score, 0.2),
      reasons,
      rejectReason: ruleResult.blockers.map((b) => b.detail).join(' / '),
      layer: 'rules',
    };
  }

  if (!vision.available) {
    // ไม่มี vision AI: ตรวจได้แค่ข้อมูล ไม่เห็นภาพ จึง "อนุมัติเองไม่ได้"
    reasons.push(`ℹ️ ${vision.reason}`);
    reasons.push('ℹ️ ไม่มีการตรวจภาพด้วย AI จึงส่งให้แอดมินตรวจสอบด้วยตนเอง');
    return { verdict: 'review', score, reasons, layer: 'rules' };
  }

  const v = vision.result;
  const visionReasons = [
    `${v.id_card_visible ? '✓' : '✗'} ภาพบัตร: เห็นบัตรประชาชนไทยชัดเจน`,
    `${v.id_card_authentic ? '✓' : '✗'} ภาพบัตร: เป็นบัตรจริง (ไม่ใช่ภาพหน้าจอ/พิมพ์ซ้ำ/ตัดต่อ)`,
    `${v.name_on_card_matches === 'match' ? '✓' : '✗'} ชื่อบนบัตรตรงกับที่กรอก (${v.name_on_card_matches})`,
    `${v.id_number_on_card_matches === 'match' ? '✓' : '✗'} เลขบัตรตรงกับที่กรอก (${v.id_number_on_card_matches})`,
    `${v.selfie_is_live_person ? '✓' : '✗'} ภาพเซลฟี่: เป็นภาพถ่ายใบหน้าคนจริง`,
    `${v.face_match === 'match' ? '✓' : '✗'} ใบหน้าในเซลฟี่ตรงกับรูปบนบัตร (${v.face_match})`,
    `${v.education_cert_visible ? '✓' : '✗'} ภาพใบจบการศึกษา: เห็นข้อความชัดเจน`,
    `${v.education_cert_authentic ? '✓' : '✗'} ใบจบการศึกษา: ดูเป็นเอกสารจริง (ไม่ใช่ภาพตัดต่อ/ทำขึ้นเอง)`,
    `${v.name_on_cert_matches === 'match' || v.name_on_cert_matches === 'not_applicable' ? '✓' : '✗'} ชื่อบนใบจบการศึกษาตรงกับที่กรอก (${v.name_on_cert_matches})`,
  ];
  reasons.push(...visionReasons);
  if (v.summary) reasons.push(`🤖 สรุปจาก AI: ${v.summary}`);
  for (const c of v.concerns || []) reasons.push(`⚠️ ${c}`);

  // บันทึกไว้ให้แอดมินเห็น (เผื่อ verdict เป็น review) แต่ "ไม่ใช้บล็อกการอนุมัติอัตโนมัติ" อีกต่อไป
  // ตามที่ตั้งใจ: ตัดสินจากคะแนนความมั่นใจโดยรวมของ AI (v.confidence) อย่างเดียว
  const concernFlags = [];
  if (!v.id_card_visible) concernFlags.push('ภาพบัตรไม่ชัดหรือไม่ใช่บัตรประชาชนไทย');
  if (!v.id_card_authentic) concernFlags.push('บัตรในภาพอาจไม่ใช่บัตรจริง (ภาพหน้าจอ/พิมพ์ซ้ำ/ตัดต่อ)');
  if (!v.selfie_is_live_person) concernFlags.push('ภาพเซลฟี่อาจไม่ใช่ภาพถ่ายใบหน้าคนจริง');
  if (v.face_match !== 'match') concernFlags.push(`ใบหน้าในเซลฟี่กับรูปบนบัตร: ${v.face_match}`);
  if (v.name_on_card_matches !== 'match') concernFlags.push(`ชื่อบนบัตร: ${v.name_on_card_matches}`);
  if (v.id_number_on_card_matches !== 'match') concernFlags.push(`เลขบัตรบนบัตร: ${v.id_number_on_card_matches}`);
  if (!v.education_cert_visible) concernFlags.push('ภาพใบจบการศึกษาไม่ชัดหรือไม่ใช่เอกสารวุฒิการศึกษา');
  if (!v.education_cert_authentic) concernFlags.push('ใบจบการศึกษาอาจไม่ใช่เอกสารจริง (ภาพตัดต่อ/ทำขึ้นเอง)');
  if (v.name_on_cert_matches !== 'match' && v.name_on_cert_matches !== 'not_applicable') {
    concernFlags.push(`ชื่อบนใบจบการศึกษา: ${v.name_on_cert_matches}`);
  }
  if (concernFlags.length) reasons.push('ℹ️ ข้อสังเกต (ไม่บล็อกการอนุมัติ): ' + concernFlags.join(' / '));

  // ตัดสินจาก "คะแนนความมั่นใจโดยรวมของ AI" (v.confidence) ล้วน ๆ — ไม่เอาคะแนนกฎมาผสม และไม่เอา
  // เงื่อนไขข้างต้นมาบล็อก ตามที่ตั้งใจให้ไว
  score = clampScore(v.confidence);

  if (CONFIG.autoApprove && score >= CONFIG.approveThreshold) {
    return { verdict: 'approved', score, reasons, layer: 'vision' };
  }

  if (score <= CONFIG.rejectThreshold) {
    return {
      verdict: CONFIG.autoReject ? 'rejected' : 'review',
      score,
      reasons,
      rejectReason: 'AI ไม่มั่นใจในภาพที่ส่งมา คะแนนความน่าเชื่อถือต่ำเกินเกณฑ์ กรุณาถ่ายภาพใหม่ให้ชัดเจนขึ้น',
      layer: 'vision',
    };
  }

  return { verdict: 'review', score, reasons, layer: 'vision' };
}

/**
 * ตรวจคำขอยืนยันตัวตนด้วย AI
 * @returns {Promise<{verdict:'approved'|'rejected'|'review'|'skipped', score:number,
 *                    reasons:string[], rejectReason?:string, model:string, layer:string}>}
 */
async function analyzeSubmission({ submission, accountName, images }) {
  if (!CONFIG.enabled) {
    return { verdict: 'skipped', score: 0, reasons: ['ปิดการใช้งาน AI ตรวจสอบ (AI_VERIFY_ENABLED=false)'], model: 'disabled', layer: 'none' };
  }

  const ruleResult = runRuleChecks({ submission, accountName, images });

  // เรียก vision AI เฉพาะเมื่อผ่านกฎพื้นฐานแล้ว (ประหยัดค่าเรียก API)
  const vision = ruleResult.blockers.length > 0
    ? { available: false, reason: 'ไม่ผ่านการตรวจเบื้องต้น จึงไม่ต้องเรียก vision AI' }
    : await runVisionCheck({ submission, accountName, images });

  const decision = decide({ ruleResult, vision });

  // ---------- ชั้นที่ 3: หน่วยงานรัฐ (DOPA + ตรวจประวัติอาชญากรรม) ----------
  // เรียกเฉพาะเมื่อผ่านชั้นก่อนหน้ามาแล้ว (ไม่ต้องเสียเวลาเช็คถ้าถูกปฏิเสธไปแล้วอยู่ดี)
  // ค่าเริ่มต้นทั้งคู่เป็นโหมดจำลอง (available:false) จึงไม่กระทบผลลัพธ์เดิมเลยถ้ายังไม่ได้ตั้งค่า credential จริง
  if (decision.verdict !== 'rejected') {
    const selfie = images.find((i) => i.kind === 'selfie') || images.find((i) => i.kind === 'id_card');
    const faceImageBase64 = selfie ? selfie.buffer.toString('base64') : null;

    const [dopa, criminal] = await Promise.all([
      identityProvider.verifyIdCard({
        idNumber: submission.idNumber,
        fullName: submission.fullNameOnCard,
        birthDate: submission.birthDate,
        faceImageBase64,
      }),
      criminalCheckProvider.checkCriminalRecord({
        idNumber: submission.idNumber,
        fullName: submission.fullNameOnCard,
      }),
    ]);

    if (dopa.available) {
      if (dopa.match === false) {
        decision.verdict = CONFIG.autoReject ? 'rejected' : 'review';
        decision.rejectReason = 'ข้อมูลไม่ตรงกับฐานข้อมูลทะเบียนราษฎร์ (DOPA)';
        decision.reasons.push('✗ ตรวจสอบกับ DOPA: ข้อมูลไม่ตรงกับทะเบียนราษฎร์');
      } else {
        decision.reasons.push(
          `✓ ตรวจสอบกับ DOPA: ข้อมูลตรงกัน${dopa.faceMatchScore != null ? ` (คะแนนใบหน้าตรงกัน ${Math.round(dopa.faceMatchScore * 100)}%)` : ''}`
        );
      }
    } else {
      decision.reasons.push(`ℹ️ DOPA: ${dopa.reason}`);
    }

    if (criminal.available) {
      if (criminal.hasRecord) {
        // มีประวัติ = ส่งให้แอดมินตัดสินใจเสมอ ไม่ auto-reject อัตโนมัติ (เป็นเรื่องละเอียดอ่อนที่ต้องใช้ดุลยพินิจคน)
        decision.verdict = 'review';
        decision.reasons.push('⚠️ พบประวัติอาชญากรรม — ส่งให้แอดมินพิจารณาโดยละเอียด');
      } else {
        decision.reasons.push('✓ ตรวจสอบประวัติอาชญากรรม: ไม่พบประวัติ');
      }
    } else {
      decision.reasons.push(`ℹ️ ตรวจประวัติอาชญากรรม: ${criminal.reason}`);
    }
  }

  return {
    ...decision,
    model: vision.available ? (vision.model || CONFIG.model) : 'rules-only',
  };
}

module.exports = { analyzeSubmission, CONFIG, runRuleChecks, normalizeName };
