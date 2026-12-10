import { Link } from 'react-router-dom';
import EmptyState from '@shared/components/EmptyState';

export default function NotFound() {
  return (
    <div className="container">
      <EmptyState
        icon="🧭"
        title="ไม่พบหน้านี้"
        description="หน้าที่คุณค้นหาอาจถูกย้ายหรือไม่มีอยู่จริง"
        action={<Link to="/" className="btn btn-primary">กลับสู่หน้าแรก</Link>}
      />
    </div>
  );
}
