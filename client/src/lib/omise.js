// โหลด Omise.js แบบ dynamic (เฉพาะตอนเปิดใช้ payment gateway จริงเท่านั้น — โหมดจำลองไม่โหลดสคริปต์นี้เลย)
// และ tokenize ข้อมูลบัตรในเบราว์เซอร์ก่อนส่งให้เซิร์ฟเวอร์เสมอ (มาตรฐาน PCI-DSS — เลขบัตรดิบไม่ผ่านเซิร์ฟเวอร์ของเรา)

let loadPromise = null;

function loadOmiseScript() {
  if (window.Omise) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.omise.co/omise.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('โหลด Omise.js ไม่สำเร็จ (เช็คการเชื่อมต่ออินเทอร์เน็ต)'));
    document.head.appendChild(script);
  });
  return loadPromise;
}

/**
 * Tokenize ข้อมูลบัตรผ่าน Omise.js — คืนค่า token string (เช่น "tokn_test_...")
 * @param {string} publicKey
 * @param {{holderName:string, number:string, expiry:string, cvv:string}} card
 */
export async function createCardToken(publicKey, card) {
  await loadOmiseScript();
  window.Omise.setPublicKey(publicKey);

  const [expMonth, expYear] = card.expiry.split('/').map((s) => s.trim());
  if (!expMonth || !expYear) throw new Error('รูปแบบวันหมดอายุบัตรไม่ถูกต้อง (MM/YY)');

  return new Promise((resolve, reject) => {
    window.Omise.createToken('card', {
      name: card.holderName,
      number: card.number.replace(/\s/g, ''),
      expiration_month: expMonth,
      expiration_year: `20${expYear.length === 2 ? expYear : expYear.slice(-2)}`,
      security_code: card.cvv,
    }, (statusCode, response) => {
      if (response.object === 'error') {
        reject(new Error(response.message || 'ตรวจสอบข้อมูลบัตรไม่สำเร็จ'));
      } else {
        resolve(response.id);
      }
    });
  });
}
