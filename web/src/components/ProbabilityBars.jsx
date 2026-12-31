import { formatPct } from '../lib/format.js';

/**
 * Horizontal probability bars. Bar lengths are scaled to the highest value so
 * small differences stay readable; the printed number is the true probability.
 */
export function ProbabilityBars({ items, highlightTop = true, ranked = false }) {
  if (!items?.length) return null;
  const peak = Math.max(...items.map((item) => Number(item.value) || 0), 0.0001);

  return (
    <ol className={`prob-list${ranked ? ' prob-list--ranked' : ''}`}>
      {items.map((item, index) => {
        const value = Number(item.value) || 0;
        const width = Math.max(2, Math.min(100, (value / peak) * 100));
        const isTop = index === 0 && highlightTop;
        return (
          <li key={item.key ?? item.label} className={`prob${isTop ? ' prob--top' : ''}`}>
            {ranked ? <span className="prob__rank mono">{String(index + 1).padStart(2, '0')}</span> : null}
            <span className="prob__name">{item.label}</span>
            <span className="prob__pct mono">{formatPct(value)}</span>
            <span className="prob__track" aria-hidden="true">
              <span className="prob__fill" style={{ '--w': `${width}%` }} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
