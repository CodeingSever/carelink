// ป้ายเลเวลผู้ดูแล คำนวณอัตโนมัติจากงานที่สำเร็จ + คะแนนรีวิว + ใบรับรองผู้ดูแลผู้สูงอายุ (ดู server/repo.js: computeLevel)
const LEVELS = {
  1: { label: 'มือใหม่', icon: '🌱', className: 'level-badge-1' },
  2: { label: 'มีประสบการณ์', icon: '⭐', className: 'level-badge-2' },
  3: { label: 'มืออาชีพ', icon: '🏅', className: 'level-badge-3' },
  4: { label: 'ผู้เชี่ยวชาญ', icon: '💎', className: 'level-badge-4' },
};

export default function LevelBadge({ level, size = 'md' }) {
  const info = LEVELS[level] || LEVELS[1];
  return (
    <span className={`level-badge ${info.className} level-badge-${size}`}>
      <span aria-hidden="true">{info.icon}</span> เลเวล {level ?? 1} · {info.label}
    </span>
  );
}
