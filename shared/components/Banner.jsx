export default function Banner({ type = 'info', children, onClose }) {
  if (!children) return null;
  return (
    <div className={`banner banner-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="banner-icon" aria-hidden="true">
        {type === 'error' ? '⚠️' : type === 'success' ? '✅' : type === 'warning' ? '🔔' : 'ℹ️'}
      </span>
      <span className="banner-text">{children}</span>
      {onClose && (
        <button type="button" className="banner-close" onClick={onClose} aria-label="ปิดข้อความ">
          ✕
        </button>
      )}
    </div>
  );
}
