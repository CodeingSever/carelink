import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import Banner from '@shared/components/Banner';

const methodLabel = { card: 'บัตรเครดิต/เดบิต', promptpay: 'พร้อมเพย์ (PromptPay)', wallet: 'กระเป๋าเงิน CareLink' };

function formatCardNumber(value) {
  const digits = value.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(value) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function Receipt({ payment, booking, footer }) {
  return (
    <div className="receipt-box">
      <div className="receipt-check">✅</div>
      <h3>ชำระเงินสำเร็จ</h3>
      <p className="receipt-sub">ใบเสร็จรับเงิน CareLink</p>
      <div className="receipt-rows">
        <div className="receipt-row"><span>เลขที่ธุรกรรม</span><strong>{payment.id}</strong></div>
        <div className="receipt-row"><span>วันที่/เวลา</span><strong>{new Date(payment.createdAt).toLocaleString('th-TH')}</strong></div>
        <div className="receipt-row"><span>ผู้ดูแล</span><strong>{booking.caregiverName}</strong></div>
        <div className="receipt-row"><span>วันที่ให้บริการ</span><strong>{new Date(booking.date).toLocaleDateString('th-TH')} · {booking.startTime} น. · {booking.hours} ชม.</strong></div>
        <div className="receipt-row"><span>วิธีชำระเงิน</span>
          <strong>
            {methodLabel[payment.method]}
            {payment.method === 'card' && payment.cardBrand ? ` · ${payment.cardBrand} •••• ${payment.cardLast4}` : ''}
            {payment.method === 'promptpay' && payment.promptpayRef ? ` · ${payment.promptpayRef}` : ''}
          </strong>
        </div>
        <div className="receipt-divider" />
        <div className="receipt-row"><span>ยอดค่าบริการ</span><strong>฿{payment.amount.toLocaleString()}</strong></div>
      </div>
      {footer}
    </div>
  );
}

export default function PaymentModal({ booking, mode = 'pay', onClose, onPaid }) {
  const [step, setStep] = useState('choose'); // choose | card | promptpay | success
  const [card, setCard] = useState({ number: '', expiry: '', cvv: '', holderName: '' });
  const [intent, setIntent] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // { booking, payment }
  const [walletBalance, setWalletBalance] = useState(null);

  useEffect(() => {
    if (mode !== 'pay') return;
    api.get('/wallet').then((d) => setWalletBalance(d.balance)).catch(() => {});
  }, [mode]);

  const startCard = () => {
    setError('');
    setStep('card');
  };

  const payWithWallet = async () => {
    setError('');
    setSubmitting(true);
    try {
      const data = await api.post(`/bookings/${booking.id}/pay`, { method: 'wallet' });
      setResult(data);
      setStep('success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const startPromptPay = async () => {
    setError('');
    setSubmitting(true);
    try {
      const data = await api.post(`/bookings/${booking.id}/pay/promptpay-intent`);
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
      const data = await api.post(`/bookings/${booking.id}/pay`, { method: 'card', card });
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
      const data = await api.post(`/bookings/${booking.id}/pay`, { method: 'promptpay', promptpayRef: intent.ref });
      setResult(data);
      setStep('success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const finish = () => {
    if (result) onPaid?.(result.booking);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <button type="button" className="modal-close" onClick={onClose} aria-label="ปิด">✕</button>

        {mode === 'receipt' ? (
          <Receipt
            payment={booking.payment}
            booking={booking}
            footer={<button type="button" className="btn btn-primary btn-block" onClick={onClose}>ปิด</button>}
          />
        ) : (
          <>
            {step !== 'success' && (
              <>
                <h2 className="modal-title">ชำระเงิน</h2>
                <p className="modal-sub">
                  {booking.caregiverName} · {new Date(booking.date).toLocaleDateString('th-TH')} {booking.startTime} น. · {booking.hours} ชม.
                </p>
                <div className="modal-amount">฿{booking.amount.toLocaleString()}</div>
              </>
            )}

            <Banner type="error" onClose={() => setError('')}>{error}</Banner>

            {step === 'choose' && (
              <div className="payment-method-choice">
                <button
                  type="button"
                  className="payment-method-btn"
                  onClick={payWithWallet}
                  disabled={submitting || walletBalance === null || walletBalance < booking.amount}
                >
                  <span className="payment-method-icon">👛</span>
                  <span>
                    กระเป๋าเงิน CareLink
                    {walletBalance !== null && ` (฿${walletBalance.toLocaleString()})`}
                    {walletBalance !== null && walletBalance < booking.amount && ' — ยอดไม่พอ'}
                  </span>
                </button>
                <button type="button" className="payment-method-btn" onClick={startCard} disabled={submitting}>
                  <span className="payment-method-icon">💳</span>
                  <span>บัตรเครดิต/เดบิต</span>
                </button>
                <button type="button" className="payment-method-btn" onClick={startPromptPay} disabled={submitting}>
                  <span className="payment-method-icon">📱</span>
                  <span>{submitting ? 'กำลังสร้าง QR...' : 'พร้อมเพย์ (PromptPay)'}</span>
                </button>
                <p className="payment-mock-note">ระบบจำลองการชำระเงิน — ไม่มีการตัดเงินจริง</p>
              </div>
            )}

            {step === 'card' && (
              <form onSubmit={submitCard} className="form payment-card-form">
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
                <p className="payment-mock-note">ระบบจำลอง — กรอกเลขบัตรใดก็ได้ที่ผ่านการตรวจสอบ checksum (เช่น 4242 4242 4242 4242) ไม่มีการเก็บเลขบัตรหรือ CVV จริง</p>
                <div className="payment-form-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setStep('choose')} disabled={submitting}>
                    ← ย้อนกลับ
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'กำลังชำระเงิน...' : `ชำระเงิน ฿${booking.amount.toLocaleString()}`}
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
                <div className="receipt-row"><span>ยอดชำระ</span><strong>฿{intent.amount.toLocaleString()}</strong></div>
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
              <Receipt
                payment={result.payment}
                booking={booking}
                footer={<button type="button" className="btn btn-primary btn-block" onClick={finish}>เสร็จสิ้น</button>}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
