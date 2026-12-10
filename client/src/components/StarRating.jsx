export default function StarRating({ value = 0, count, size = 16, interactive = false, onChange }) {
  const stars = [1, 2, 3, 4, 5];
  return (
    <span className="star-rating" style={{ fontSize: size }}>
      {stars.map((s) => (
        <span
          key={s}
          className={`star ${s <= Math.round(value) ? 'star-filled' : 'star-empty'} ${interactive ? 'star-interactive' : ''}`}
          onClick={interactive ? () => onChange(s) : undefined}
          role={interactive ? 'button' : undefined}
          aria-label={interactive ? `ให้ ${s} ดาว` : undefined}
        >
          ★
        </span>
      ))}
      {typeof count === 'number' && (
        <span className="star-count">
          {value > 0 ? value.toFixed(1) : 'ยังไม่มีรีวิว'} {count > 0 ? `(${count} รีวิว)` : ''}
        </span>
      )}
    </span>
  );
}
