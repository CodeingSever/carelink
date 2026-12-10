import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import StatusBadge from '@shared/components/StatusBadge';

export default function Bookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    api.get('/admin/bookings')
      .then((res) => setBookings(res.bookings))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = filter === 'all' ? bookings : bookings.filter((b) => b.status === filter);

  const FILTERS = [
    { key: 'all', label: 'ทั้งหมด' },
    { key: 'pending', label: 'รอตอบรับ' },
    { key: 'accepted', label: 'ยืนยันแล้ว' },
    { key: 'completed', label: 'เสร็จสิ้น' },
    { key: 'paid', label: 'ชำระเงินแล้ว' },
  ];

  return (
    <div>
      <h1>การจองทั้งหมด</h1>
      <p className="dashboard-subtitle">รายการจองทุกรายการในระบบ</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>

      <div className="verif-filter">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={filter === f.key ? 'chip-filter active' : 'chip-filter'}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            {f.key !== 'all' && ` (${bookings.filter((b) => b.status === f.key).length})`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="page-loading">กำลังโหลดข้อมูล...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon="📅" title="ไม่มีการจองในหมวดนี้" />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ครอบครัว</th>
                <th>ผู้ดูแล</th>
                <th>วันที่</th>
                <th>ชั่วโมง</th>
                <th>ยอดรวม</th>
                <th>ค่าคอมมิชชั่น</th>
                <th>สถานะ</th>
                <th>ตอบรับโดย</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => (
                <tr key={b.id}>
                  <td>{b.familyName}</td>
                  <td>{b.caregiverName}</td>
                  <td>{new Date(b.date).toLocaleDateString('th-TH')}</td>
                  <td>{b.hours} ชม.</td>
                  <td>฿{b.amount.toLocaleString()}</td>
                  <td>฿{b.commission.toLocaleString()}</td>
                  <td><StatusBadge status={b.status} /></td>
                  <td>{b.autoAccepted ? '🤖 AI อัตโนมัติ' : (b.status === 'pending' ? '—' : 'ผู้ดูแล (manual)')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
