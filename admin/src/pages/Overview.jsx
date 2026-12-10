import { useCallback, useEffect, useState } from 'react';
import { api, getToken } from '../lib/api';
import Banner from '@shared/components/Banner';
import { LineChart, DonutChart, BarChart } from '@shared/components/Charts';

const STATUS_LABELS = {
  pending: 'รอตอบรับ',
  accepted: 'ยืนยันแล้ว',
  completed: 'เสร็จสิ้น',
  paid: 'ชำระเงินแล้ว',
  declined: 'ปฏิเสธ',
  cancelled: 'ยกเลิก',
};

export default function Overview() {
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, an] = await Promise.all([api.get('/admin/overview'), api.get('/admin/analytics')]);
      setOverview(ov);
      setAnalytics(an);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (kind) => {
    setError('');
    try {
      const res = await fetch(`/api/admin/export/${kind}.csv`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('ดาวน์โหลดไฟล์ไม่สำเร็จ');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `carelink-${kind}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setSuccess('ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleBackup = async () => {
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/admin/backup');
      setSuccess(`สำรองฐานข้อมูลสำเร็จ: ${res.file}`);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading || !overview) return <div className="page-loading">กำลังโหลดข้อมูล...</div>;

  return (
    <div>
      <h1>ภาพรวมระบบ</h1>
      <p className="dashboard-subtitle">สรุปตัวเลขสำคัญและแนวโน้มของแพลตฟอร์ม</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      <div className="admin-overview-grid">
        <div className="overview-card">
          <span>การจองทั้งหมด</span>
          <strong>{overview.totalBookings}</strong>
        </div>
        <div className="overview-card">
          <span>ผู้ดูแลที่ยืนยันตัวตนแล้ว</span>
          <strong>{overview.verifiedCaregivers}</strong>
        </div>
        <div className="overview-card overview-card-warning">
          <span>รอตรวจสอบประวัติ</span>
          <strong>{overview.pendingCaregivers}</strong>
        </div>
        <div className="overview-card">
          <span>ชั่วโมงดูแลสะสม</span>
          <strong>{overview.totalHours} ชม.</strong>
        </div>
        <div className="overview-card">
          <span>รายได้ค่าคอมมิชชั่นสะสม</span>
          <strong>฿{overview.totalCommission.toLocaleString()}</strong>
        </div>
        <div className="overview-card">
          <span>ครอบครัวที่สมัคร</span>
          <strong>{overview.totalFamilies}</strong>
        </div>
        <div className="overview-card overview-card-warning">
          <span>เอกสารยืนยันตัวตนรอตรวจ</span>
          <strong>{overview.pendingVerificationDocs ?? 0}</strong>
        </div>
      </div>

      {analytics && (
        <div className="chart-grid">
          <div className="chart-grid-full">
            <LineChart
              data={analytics.daily}
              valueKey="commission"
              label="รายได้ค่าคอมมิชชั่นรายวัน (14 วันล่าสุด)"
              formatValue={(v) => `฿${Math.round(v).toLocaleString()}`}
            />
          </div>
          <DonutChart
            label="สัดส่วนการจองตามสถานะ"
            data={Object.entries(analytics.byStatus).map(([k, v]) => ({
              label: STATUS_LABELS[k] || k,
              value: v,
            }))}
          />
          <BarChart
            label="ผู้ดูแล 5 อันดับแรก (ยอดขายสะสม)"
            money
            data={analytics.topCaregivers.map((c) => ({ label: c.name, value: c.revenue }))}
          />
          <div className="chart-grid-full">
            <BarChart
              label="การกระจายค่าบริการต่อชั่วโมง (ผู้ดูแลที่อนุมัติแล้ว)"
              data={analytics.rateBuckets.map((b) => ({ label: b.label, value: b.count }))}
              formatValue={(v) => `${v} คน`}
            />
          </div>
        </div>
      )}

      <div className="admin-toolbar">
        <button className="btn btn-outline btn-sm" onClick={() => handleExport('bookings')}>
          ⬇️ Export การจอง (CSV)
        </button>
        <button className="btn btn-outline btn-sm" onClick={() => handleExport('caregivers')}>
          ⬇️ Export ผู้ดูแล (CSV)
        </button>
        <button className="btn btn-outline btn-sm" onClick={handleBackup}>
          💾 สำรองฐานข้อมูล
        </button>
      </div>
    </div>
  );
}
