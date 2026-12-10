import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import Banner from '@shared/components/Banner';

const BANKS = ['กสิกรไทย', 'ไทยพาณิชย์', 'กรุงเทพ', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต', 'ออมสิน'];

export default function WithdrawModal({ balance, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState(BANKS[0]);
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [paymentMode, setPaymentMode] = useState('mock');

  useEffect(() => {
    api.get('/payment/config').then((c) => setPaymentMode(c.mode)).catch(() => {});
  }, []);
  const isRealMode = paymentMode !== 'mock';

  const amountNum = Number(amount);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(amountNum) || amountNum < 100) {
      setError('ยอดถอนขั้นต่ำ ฿100');
      return;
    }
    if (amountNum > balance) {
      setError(`ยอดเงินในกระเป๋าไม่พอ (คงเหลือ ฿${balance.toLocaleString()})`);
      return;
    }
    setSubmitting(true);
    try {
      const data = await api.post('/wallet/withdraw', {
        amount: amountNum,
        bankAccount: { bankName, accountName, accountNumber },
      });
      setResult(data);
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

        {!result ? (
          <>
            <h2 className="modal-title">ถอนเงิน</h2>
            <p className="modal-sub">ยอดคงเหลือ ฿{balance.toLocaleString()}</p>

            <Banner type="error" onClose={() => setError('')}>{error}</Banner>

            <form onSubmit={submit} className="form">
              <label className="form-field">
                <span>จำนวนเงินที่ต้องการถอน (บาท)</span>
                <input
                  type="number"
                  min={100}
                  max={balance}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="เช่น 500"
                  required
                />
              </label>
              <label className="form-field">
                <span>ธนาคาร</span>
                <select value={bankName} onChange={(e) => setBankName(e.target.value)}>
                  {BANKS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>ชื่อบัญชี</span>
                <input
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="ชื่อ-นามสกุลเจ้าของบัญชี"
                  required
                />
              </label>
              <label className="form-field">
                <span>เลขบัญชี</span>
                <input
                  inputMode="numeric"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 15))}
                  placeholder="1234567890"
                  required
                />
              </label>
              <p className="payment-mock-note">
                {isRealMode ? 'เงินจะถูกโอนเข้าบัญชีธนาคารที่ระบุจริง กรุณาตรวจสอบเลขบัญชีให้ถูกต้อง' : 'ระบบจำลอง — ไม่มีการโอนเงินจริงเข้าบัญชีธนาคาร'}
              </p>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'กำลังถอนเงิน...' : 'ยืนยันการถอนเงิน'}
              </button>
            </form>
          </>
        ) : (
          <div className="receipt-box">
            <div className="receipt-check">✅</div>
            <h3>ถอนเงินสำเร็จ</h3>
            <p className="receipt-sub">ยอดคงเหลือใหม่: ฿{result.balance.toLocaleString()}</p>
            <button type="button" className="btn btn-primary btn-block" onClick={onDone}>เสร็จสิ้น</button>
          </div>
        )}
      </div>
    </div>
  );
}
