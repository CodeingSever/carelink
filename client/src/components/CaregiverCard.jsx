import { Link } from 'react-router-dom';
import StarRating from './StarRating';
import LevelBadge from '@shared/components/LevelBadge';

export default function CaregiverCard({ caregiver }) {
  return (
    <Link to={`/caregivers/${caregiver.id}`} className="caregiver-card">
      <div className="caregiver-card-header">
        <div className="caregiver-avatar" aria-hidden="true">
          {caregiver.name.trim().charAt(0)}
        </div>
        <div className="caregiver-card-heading">
          <div className="caregiver-name-row">
            <h3>{caregiver.name}</h3>
            {caregiver.verified && <span className="verified-badge" title="ผ่านการตรวจสอบประวัติแล้ว">✔ ยืนยันตัวตน</span>}
          </div>
          <StarRating value={caregiver.ratingAvg} count={caregiver.ratingCount} size={14} />
          <LevelBadge level={caregiver.level} size="sm" />
        </div>
      </div>

      <div className="caregiver-skills">
        {caregiver.skills.slice(0, 3).map((skill) => (
          <span key={skill} className="skill-chip">{skill}</span>
        ))}
        {caregiver.skills.length > 3 && <span className="skill-chip skill-chip-more">+{caregiver.skills.length - 3}</span>}
      </div>

      <div className="caregiver-card-footer">
        <span className="caregiver-price">฿{caregiver.hourlyRate.toLocaleString()} / ชม.</span>
        {caregiver.distanceKm !== null && caregiver.distanceKm !== undefined && (
          <span className="caregiver-distance">📍 ห่างจากคุณ {caregiver.distanceKm} กม.</span>
        )}
      </div>
    </Link>
  );
}
