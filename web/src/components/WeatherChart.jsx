import { useId } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { formatDecimal, isNum } from '../lib/weather.js';

const WIDTH = 720;
const HEIGHT = 236;
const PAD = { top: 24, right: 18, bottom: 30, left: 42 };

/**
 * Compact temperature line + rain bar chart drawn inline as SVG.
 * points: [{ key, label, tempC, rainMm, rainProb, condition }]
 * Readable without the chart: the hourly tiles below repeat every value.
 */
export function TempRainChart({ points = [], ariaLabel = 'Temperature and rain chart', tone = 'forecast' }) {
  const { t } = useI18n();
  const rawId = useId();
  const gradientId = `wx-area-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const rows = (Array.isArray(points) ? points : []).slice(0, 24);
  const temps = rows.map((point) => point.tempC).filter(isNum);

  if (!rows.length || !temps.length) {
    return <p className="wx-chart-empty small muted">{t('The hourly chart is not available for this period right now.')}</p>;
  }

  const minTemp = Math.min(...temps);
  const maxTemp = Math.max(...temps);
  const lo = Math.floor(minTemp - 1.5);
  const hi = Math.ceil(maxTemp + 1.5);
  const span = Math.max(hi - lo, 4);
  const rainValues = rows.map((point) => (isNum(point.rainMm) && point.rainMm > 0 ? point.rainMm : 0));
  const rainMax = Math.max(...rainValues, 0.5);

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const baseY = PAD.top + innerH;

  const xAt = (index) => {
    if (rows.length === 1) return PAD.left + innerW / 2;
    return PAD.left + (index / (rows.length - 1)) * innerW;
  };
  const yTemp = (temp) => PAD.top + ((hi - temp) / span) * innerH;
  const rainHeight = (mm) => {
    if (!(mm > 0)) return 0;
    return Math.max(3, (Math.min(mm, rainMax) / rainMax) * innerH * 0.42);
  };
  const barWidth = Math.max(4, Math.min(13, (innerW / rows.length) * 0.48));

  const ticks = [0, 1, 2, 3].map((step) => hi - (span / 3) * step);
  const tempRows = rows
    .map((point, index) => ({ point, index }))
    .filter(({ point }) => isNum(point.tempC));
  const linePath = tempRows
    .map(({ point, index }, order) => `${order === 0 ? 'M' : 'L'}${xAt(index).toFixed(1)},${yTemp(point.tempC).toFixed(1)}`)
    .join(' ');
  const areaPath = tempRows.length > 1
    ? `${linePath} L${xAt(tempRows[tempRows.length - 1].index).toFixed(1)},${baseY} L${xAt(tempRows[0].index).toFixed(1)},${baseY} Z`
    : '';

  const labelEvery = rows.length > 16 ? 3 : rows.length > 8 ? 2 : 1;
  const tempLabelEvery = rows.length > 12 ? 4 : rows.length > 6 ? 2 : 1;
  const showTempLabel = (index) => {
    if (!isNum(rows[index]?.tempC)) return false;
    if (index === 0 || index === rows.length - 1) return true;
    return index % tempLabelEvery === 0;
  };

  return (
    <svg
      className={`wx-chart wx-chart--${tone}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={t(ariaLabel)}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#234d36" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#234d36" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {ticks.map((tick) => {
        const y = yTemp(tick);
        return (
          <g key={tick}>
            <line className="wx-chart__grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y} y2={y} />
            <text x={PAD.left - 8} y={y + 3.5} textAnchor="end">
              {Math.round(tick)}°
            </text>
          </g>
        );
      })}
      <line className="wx-chart__base" x1={PAD.left} x2={WIDTH - PAD.right} y1={baseY} y2={baseY} />

      {rows.map((point, index) => {
        const mm = isNum(point.rainMm) ? point.rainMm : 0;
        const height = rainHeight(mm);
        if (!height) return null;
        const x = xAt(index) - barWidth / 2;
        const probText = isNum(point.rainProb)
          ? t(', {pct}% chance', { pct: Math.round(point.rainProb) })
          : '';
        return (
          <rect
            key={`rain-${point.key ?? index}`}
            className="wx-chart__bar"
            x={x}
            y={baseY - height}
            width={barWidth}
            height={height}
            rx={Math.min(3, barWidth / 2)}
          >
            <title>
              {t('{label}: {mm} mm rain{prob}', {
                label: point.label || '',
                mm: formatDecimal(mm, 1),
                prob: probText,
              })}
            </title>
          </rect>
        );
      })}

      {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}
      {tempRows.length > 1 ? <path className="wx-chart__line" d={linePath} /> : null}

      {tempRows.map(({ point, index }) => {
        const x = xAt(index);
        const y = yTemp(point.tempC);
        const rainText = isNum(point.rainMm) && point.rainMm > 0
          ? t(', rain {mm} mm', { mm: formatDecimal(point.rainMm, 1) })
          : '';
        const probText = isNum(point.rainProb)
          ? t(', {pct}% chance of rain', { pct: Math.round(point.rainProb) })
          : '';
        return (
          <g key={`temp-${point.key ?? index}`}>
            <circle className="wx-chart__dot" cx={x} cy={y} r={3.1}>
              <title>
                {t('{label}: {temp}°C{prob}{rain}', {
                  label: point.label || '',
                  temp: Math.round(point.tempC),
                  prob: probText,
                  rain: rainText,
                })}
              </title>
            </circle>
            {showTempLabel(index) ? (
              <text
                className="wx-chart__temp-label"
                x={x}
                y={Math.max(PAD.top - 8, y - 9)}
                textAnchor={index === 0 ? 'start' : index === rows.length - 1 ? 'end' : 'middle'}
              >
                {Math.round(point.tempC)}°
              </text>
            ) : null}
          </g>
        );
      })}

      {rows.map((point, index) => {
        if (index !== 0 && index !== rows.length - 1 && index % labelEvery !== 0) return null;
        const anchor = index === 0 ? 'start' : index === rows.length - 1 ? 'end' : 'middle';
        return (
          <text key={`xlabel-${point.key ?? index}`} x={xAt(index)} y={HEIGHT - 8} textAnchor={anchor}>
            {point.label || ''}
          </text>
        );
      })}
    </svg>
  );
}
