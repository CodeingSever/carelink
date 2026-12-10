import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { createCardToken } from '../lib/omise';
import Banner from '@shared/components/Banner';

function formatCardNumber(value) {
  const digits = value.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(value) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

const QUICK_AMOUNTS = [100, 300, 500, 1000];

export default function TopupModal({ onClose, onDone }) {
  const [step, setStep] = useState('amount'); // amount | choose | card | promptpay | success
  const [amount, setAmount] = useState('');
  const [card, setCard] = useState({ number: '', expiry: '', cvv: '', holderName: '' });
  const [intent, setIntent] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  // โหมดชำระเงินจริง — ดึงมาจากเซิร์ฟเวอร์ตอนเปิด modal (mode:'mock' = ค่าเริ่มต้น ถ้ายังไม่ได้ตั้งค่า payment gateway จริง)
  const [paymentConfig, setPaymentConfig] = useState({ mode: 'mock', publicKey: null });

  useEffect(() => {
    api.get('/payment/config').then(setPaymentConfig).catch(() => {});
  }, []);
  const isRealMode = paymentConfig.mode !== 'mock' && !!paymentConfig.publicKey;

  const amountNum = Number(amount);
  const amountValid = Number.isFinite(amountNum) && amountNum >= 20 && amountNum <= 50000;

  const goChoose = (e) => {
    e.preventDefault();
    if (!amountValid) {
      setError('กรุณาระบุจำนวนเงินระหว่าง ฿20-฿50,000');
      return;
    }
    setError('');
    setStep('choose');
  };

  const startPromptPay = async () => {
    setError('');
    setSubmitting(true);
    try {
      const data = await api.post('/wallet/topup/promptpay-intent', { amount: amountNum });
      setIntent(data);
      setStep('promptpay');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitCard = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      // โหมดจริง: tokenize บัตรในเบราว์เซอร์ก่อนเสมอ (เลขบัตรดิบไม่ถูกส่งไปเซิร์ฟเวอร์ของเรา)
      // โหมดจำลอง (ค่าเริ่มต้น): ส่งข้อมูลบัตรตรง ๆ ให้เซิร์ฟเวอร์ตรวจแบบจำลองเหมือนเดิมทุกประการ
      const payload = isRealMode
        ? { amount: amountNum, method: 'card', card: { token: await createCardToken(paymentConfig.publicKey, card) } }
        : { amount: amountNum, method: 'card', card };
      const data = await api.post('/wallet/topup', payload);
      setResult(data);
      setStep('success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmPromptPay = async () => {
    setError('');
    setSubmitting(true);
    try {
      const data = await api.post('/wallet/topup', { amount: amountNum, method: 'promptpay', promptpayRef: intent.ref });
      setResult(data);
      setStep('success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <button type="button" className="modal-close" onClick={onClose} aria-label="ปิด">✕</button>

        {step !== 'success' && <h2 className="modal-title">เติมเงินเข้ากระเป๋า</h2>}

        <Banner type="error" onClose={() => setError('')}>{error}</Banner>

        {step === 'amount' && (
          <form onSubmit={goChoose} className="form">
            <div className="topup-quick-amounts">
              {QUICK_AMOUNTS.map((a) => (
                <button
                  type="button"
                  key={a}
                  className={amount === String(a) ? 'topup-amount-btn active' : 'topup-amount-btn'}
                  onClick={() => setAmount(String(a))}
                >
                  ฿{a.toLocaleString()}
                </button>
              ))}
            </div>
            <label className="form-field">
              <span>จำนวนเงิน (บาท)</span>
              <input
                type="number"
                min={20}
                max={50000}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="เช่น 500"
                required
              />
            </label>
            <button type="submit" className="btn btn-primary btn-block">ถัดไป</button>
          </form>
        )}

        {step === 'choose' && (
          <div className="payment-method-choice">
            <div className="modal-amount">฿{amountNum.toLocaleString()}</div>
            <button type="button" className="payment-method-btn" onClick={() => setStep('card')} disabled={submitting}>
              <span className="payment-method-icon">💳</span>
              <span>บัตรเครดิต/เดบิต</span>
            </button>
            <button type="button" className="payment-method-btn" onClick={startPromptPay} disabled={submitting}>
              <span className="payment-method-icon">📱</span>
              <span>{submitting ? 'กำลังสร้าง QR...' : 'พร้อมเพย์ (PromptPay)'}</span>
            </button>
            <p className="payment-mock-note">
              {isRealMode ? 'บัตรเครดิต/เดบิตตัดเงินจริง — พร้อมเพย์ยังเป็นระบบจำลอง' : 'ระบบจำลองการเติมเงิน — ไม่มีการตัดเงินจริง'}
            </p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setStep('amount')}>← ย้อนกลับ</button>
          </div>
        )}

        {step === 'card' && (
          <form onSubmit={submitCard} className="form payment-card-form">
            <div className="modal-amount">฿{amountNum.toLocaleString()}</div>
            <label className="form-field">
              <span>ชื่อผู้ถือบัตร</span>
              <input
                value={card.holderName}
                onChange={(e) => setCard({ ...card, holderName: e.target.value })}
                placeholder="SOMSRI JAIDEE"
                required
              />
            </label>
            <label className="form-field">
              <span>หมายเลขบัตร</span>
              <input
                inputMode="numeric"
                value={card.number}
                onChange={(e) => setCard({ ...card, number: formatCardNumber(e.target.value) })}
                placeholder="4242 4242 4242 4242"
                required
              />
            </label>
            <div className="form-grid-2">
              <label className="form-field">
                <span>วันหมดอายุ (MM/YY)</span>
                <input
                  inputMode="numeric"
                  value={card.expiry}
                  onChange={(e) => setCard({ ...card, expiry: formatExpiry(e.target.value) })}
                  placeholder="12/29"
                  required
                />
              </label>
              <label className="form-field">
                <span>CVV</span>
                <input
                  inputMode="numeric"
                  value={card.cvv}
                  onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  placeholder="123"
                  required
                />
              </label>
            </div>
            <p className="payment-mock-note">
              {isRealMode
                ? 'บัตรของคุณจะถูกตัดเงินจริง — ข้อมูลบัตรเข้ารหัสส่งตรงถึง Omise เท่านั้น เซิร์ฟเวอร์ CareLink ไม่เห็นเลขบัตรดิบ'
                : 'ระบบจำลอง — กรอกเลขบัตรใดก็ได้ที่ผ่านการตรวจสอบ checksum (เช่น 4242 4242 4242 4242)'}
            </p>
            <div className="payment-form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setStep('choose')} disabled={submitting}>
                ← ย้อนกลับ
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'กำลังเติมเงิน...' : `เติมเงิน ฿${amountNum.toLocaleString()}`}
              </button>
            </div>
          </form>
        )}

        {step === 'promptpay' && intent && (
          <div className="promptpay-box">
            <div className="promptpay-qr-mock" aria-label="QR พร้อมเพย์จำลอง">
              <span>📱</span>
              <span className="promptpay-ref">{intent.ref}</span>
            </div>
            <p className="payment-mock-note">โหมดจำลอง — ไม่ใช่ QR ที่สแกนได้จริง</p>
            <div className="receipt-row"><span>ยอดเติมเงิน</span><strong>฿{intent.amount.toLocaleString()}</strong></div>
            <div className="payment-form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setStep('choose')} disabled={submitting}>
                ← ย้อนกลับ
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmPromptPay} disabled={submitting}>
                {submitting ? 'กำลังยืนยัน...' : 'ฉันชำระเงินแล้ว (จำลอง)'}
              </button>
            </div>
          </div>
        )}

        {step === 'success' && result && (
          <div className="receipt-box">
            <div className="receipt-check">✅</div>
            <h3>เติมเงินสำเร็จ</h3>
            <p className="receipt-sub">ยอดคงเหลือใหม่: ฿{result.balance.toLocaleString()}</p>
            <button type="button" className="btn btn-primary btn-block" onClick={onDone}>เสร็จสิ้น</button>
          </div>
        )}
      </div>
    </div>
  );
}
