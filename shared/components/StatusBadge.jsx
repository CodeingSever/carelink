// ป้ายสถานะใช้ร่วมกันหลายบริบท คำว่า pending/approved มีความหมายต่างกัน
// จึงต้องระบุ variant เพื่อให้ข้อความตรงกับเรื่องที่กำลังแสดง
const BOOKING_MAP = {
  pending: { label: 'รอผู้ดูแลตอบรับ', className: 'badge-pending' },
  accepted: { label: 'ยืนยันแล้ว', className: 'badge-accepted' },
  completed: { label: 'ให้บริการเสร็จสิ้น', className: 'badge-completed' },
  paid: { label: 'ชำระเงินแล้ว', className: 'badge-paid' },
  declined: { label: 'ผู้ดูแลปฏิเสธ', className: 'badge-declined' },
  cancelled: { label: 'ยกเลิกแล้ว', className: 'badge-cancelled' },
  approved: { label: 'ยืนยันตัวตนแล้ว', className: 'badge-accepted' },
  rejected: { label: 'ถูกปฏิเสธ', className: 'badge-declined' },
};

const VERIFICATION_MAP = {
  pending: { label: 'รอตรวจสอบเอกสาร', className: 'badge-pending' },
  approved: { label: 'ยืนยันตัวตนแล้ว', className: 'badge-paid' },
  rejected: { label: 'ไม่ผ่านการตรวจสอบ', className: 'badge-declined' },
};

const LICENSE_MAP = {
  pending: { label: 'รอตรวจสอบ', className: 'badge-pending' },
  approved: { label: 'อนุมัติแล้ว', className: 'badge-paid' },
  rejected: { label: 'ไม่ผ่านการตรวจสอบ', className: 'badge-declined' },
};

const MAPS = { booking: BOOKING_MAP, verification: VERIFICATION_MAP, license: LICENSE_MAP };

export default function StatusBadge({ status, variant = 'booking' }) {
  const map = MAPS[variant] || BOOKING_MAP;
  const info = map[status] || { label: status, className: '' };
  return <span className={`badge ${info.className}`}>{info.label}</span>;
}
