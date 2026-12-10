import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import TopupModal from '../components/TopupModal';
import WithdrawModal from '../components/WithdrawModal';

const TYPE_LABEL = {
  topup: 'เติมเงิน',
  payment: 'ชำระค่าบริการ',
  payout: 'รายได้จากงาน',
  withdrawal: 'ถอนเงิน',
  refund: 'คืนเงิน',
};

const TYPE_ICON = {
  topup: '⬆️',
  payment: '💸',
  payout: '💰',
  withdrawal: '🏦',
  refund: '↩️',
};

export default function Wallet() {
  const { user, refreshMe } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // 'topup' | 'withdraw'

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get('/wallet');
      setSummary(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDone = () => {
    setModal(null);
    load();
    refreshMe();
  };

  const isFamily = user?.role === 'family';

  return (
    <div className="container dashboard-page">
      <h1>กระเป๋าเงิน CareLink</h1>
      <p className="dashboard-subtitle">
        {isFamily
          ? 'เติมเงินไว้ล่วงหน้าเพื่อจ่ายค่าบริการได้เร็วขึ้น ไม่ต้องกรอกบัตรทุกครั้ง'
          : 'รายได้จากงานที่ครอบครัวชำระเงินแล้วจะเข้ากระเป๋านี้ให้อัตโนมัติ ถอนออกได้ทุกเมื่อ'}
      </p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>

      <div className="wallet-balance-card">
        <span>ยอดคงเหลือ</span>
        <strong>฿{(summary?.balance ?? 0).toLocaleString()}</strong>
        <div className="wallet-balance-actions">
          {isFamily ? (
            <button type="button" className="btn btn-primary" onClick={() => setModal('topup')}>
              ⬆️ เติมเงิน
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setModal('withdraw')}
              disabled={!summary?.balance}
            >
              🏦 ถอนเงิน
            </button>
          )}
        </div>
        <p className="payment-mock-note">ระบบจำลอง — ไม่มีการตัดเงิน/โอนเงินจริง</p>
      </div>

      <h2 className="wallet-history-title">ประวัติธุรกรรม</h2>

      {loading ? (
        <div className="page-loading">กำลังโหลด...</div>
      ) : summary?.transactions?.length ? (
        <div className="wallet-tx-list">
          {summary.transactions.map((tx) => (
            <div className="wallet-tx-row" key={tx.id}>
              <span className="wallet-tx-icon" aria-hidden="true">{TYPE_ICON[tx.type] ?? '•'}</span>
              <div className="wallet-tx-info">
                <strong>{TYPE_LABEL[tx.type] ?? tx.type}</strong>
                <span>{new Date(tx.createdAt).toLocaleString('th-TH')}</span>
                {tx.reference && <span className="wallet-tx-ref">{tx.reference}</span>}
                {tx.note && !tx.reference && <span className="wallet-tx-ref">{tx.note}</span>}
              </div>
              <div className={tx.amount >= 0 ? 'wallet-tx-amount positive' : 'wallet-tx-amount negative'}>
                {tx.amount >= 0 ? '+' : ''}฿{tx.amount.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="👛"
          title="ยังไม่มีธุรกรรม"
          description={isFamily ? 'เติมเงินเข้ากระเป๋าเพื่อเริ่มใช้งาน' : 'รายได้จากงานจะขึ้นที่นี่หลังชำระเงินสำเร็จ'}
        />
      )}

      {modal === 'topup' && <TopupModal onClose={() => setModal(null)} onDone={handleDone} />}
      {modal === 'withdraw' && (
        <WithdrawModal balance={summary?.balance ?? 0} onClose={() => setModal(null)} onDone={handleDone} />
      )}
    </div>
  );
}
