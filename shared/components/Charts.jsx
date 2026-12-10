// กราฟทั้งหมดวาดด้วย SVG ล้วน ไม่ต้องพึ่งไลบรารีภายนอก
// ใช้ CSS variable ของธีมเพื่อให้แสดงผลถูกต้องทั้งโหมดสว่างและมืด

const SERIES_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];

function formatBaht(n) {
  return `฿${Math.round(n).toLocaleString()}`;
}

/** กราฟเส้น: แนวโน้มรายวัน */
export function LineChart({ data, valueKey, label, formatValue = (v) => v.toLocaleString() }) {
  const width = 640;
  const height = 200;
  const padX = 40;
  const padY = 24;

  const values = data.map((d) => d[valueKey]);
  const max = Math.max(...values, 1);
  const stepX = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;
  const scaleY = (v) => height - padY - (v / max) * (height - padY * 2);

  const points = data.map((d, i) => [padX + i * stepX, scaleY(d[valueKey])]);
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${height - padY} L${points[0][0].toFixed(1)},${height - padY} Z`;

  const total = values.reduce((a, b) => a + b, 0);

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>{label}</h3>
        <span className="chart-total">รวม {formatValue(total)}</span>
      </div>
      {total === 0 ? (
        <p className="chart-empty">ยังไม่มีข้อมูลในช่วง 14 วันที่ผ่านมา</p>
      ) : (
        <div className="chart-scroll">
          <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label={label}>
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={padX}
                x2={width - padX}
                y1={scaleY(max * f)}
                y2={scaleY(max * f)}
                className="chart-gridline"
              />
            ))}
            <text x={padX - 6} y={scaleY(max) + 4} className="chart-axis-label" textAnchor="end">
              {formatValue(max)}
            </text>
            <text x={padX - 6} y={height - padY + 4} className="chart-axis-label" textAnchor="end">
              0
            </text>
            <path d={areaPath} className="chart-area" />
            <path d={linePath} className="chart-line" />
            {points.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="3" className="chart-dot">
                <title>{`${new Date(data[i].date).toLocaleDateString('th-TH')}: ${formatValue(data[i][valueKey])}`}</title>
              </circle>
            ))}
            {data.map((d, i) =>
              i % 3 === 0 || i === data.length - 1 ? (
                <text key={d.date} x={padX + i * stepX} y={height - 6} className="chart-axis-label" textAnchor="middle">
                  {d.date.slice(8)}/{d.date.slice(5, 7)}
                </text>
              ) : null
            )}
          </svg>
        </div>
      )}
    </div>
  );
}

/** กราฟโดนัท: สัดส่วนตามหมวดหมู่ */
export function DonutChart({ data, label }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const size = 180;
  const radius = 70;
  const stroke = 26;
  const circumference = 2 * Math.PI * radius;

  let offsetAcc = 0;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>{label}</h3>
      </div>
      {total === 0 ? (
        <p className="chart-empty">ยังไม่มีข้อมูล</p>
      ) : (
        <div className="donut-wrap">
          <svg viewBox={`0 0 ${size} ${size}`} className="donut-svg" role="img" aria-label={label}>
            <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
              {data.map((d, i) => {
                const fraction = d.value / total;
                const dash = fraction * circumference;
                const el = (
                  <circle
                    key={d.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-offsetAcc}
                  >
                    <title>{`${d.label}: ${d.value} (${Math.round(fraction * 100)}%)`}</title>
                  </circle>
                );
                offsetAcc += dash;
                return el;
              })}
            </g>
            <text x={size / 2} y={size / 2 - 4} textAnchor="middle" className="donut-center-value">
              {total}
            </text>
            <text x={size / 2} y={size / 2 + 16} textAnchor="middle" className="donut-center-label">
              รายการ
            </text>
          </svg>
          <ul className="chart-legend">
            {data.map((d, i) => (
              <li key={d.label}>
                <span className="legend-swatch" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                <span className="legend-label">{d.label}</span>
                <span className="legend-value">{d.value}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** กราฟแท่งแนวนอน: จัดอันดับ */
export function BarChart({ data, label, formatValue = (v) => v.toLocaleString(), money = false }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const fmt = money ? formatBaht : formatValue;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>{label}</h3>
      </div>
      {data.length === 0 || max === 0 ? (
        <p className="chart-empty">ยังไม่มีข้อมูล</p>
      ) : (
        <ul className="bar-list">
          {data.map((d, i) => (
            <li key={d.label} className="bar-row">
              <span className="bar-label" title={d.label}>{d.label}</span>
              <span className="bar-track">
                <span
                  className="bar-fill"
                  style={{
                    width: `${Math.max((d.value / max) * 100, 2)}%`,
                    background: SERIES_COLORS[i % SERIES_COLORS.length],
                  }}
                />
              </span>
              <span className="bar-value">{fmt(d.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
