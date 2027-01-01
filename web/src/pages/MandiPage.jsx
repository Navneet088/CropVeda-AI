import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Info,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBasket,
  Trash2,
  Wheat,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../i18n/index.jsx';
import {
  MANDI_CATEGORIES,
  MANDI_CATEGORY_LABELS,
  MANDI_MAX_QUINTALS,
  MANDI_STATES,
  addCalendarMonths,
  buildCalendarMonth,
  calendarWeekdays,
  dataAgeDays,
  formatCalendarDay,
  formatFeedDate,
  formatFeedDateShort,
  formatMonthYear,
  formatQuintals,
  formatRupees,
  loadBasket,
  monthOrdinal,
  parseIsoDateParts,
  sanitizeBasket,
  saveBasket,
  todayIsoDate,
} from '../lib/mandi.js';

// Commodity names arrive from the server in English; the local name is the
// romanised Indian name. Both are translated so Hindi never shows duplicates.
function useItemNames(item) {
  const { t } = useI18n();
  const name = t(item.name);
  const local = t(item.localName || '');
  return { name, local: local && local !== name ? local : '' };
}

// ---------------------------------------------------------------------------
// Quantity input + stepper
// ---------------------------------------------------------------------------

function QuantityInput({ value, onCommit, label, size }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit() {
    const trimmed = draft.trim();
    if (!/^\d+$/.test(trimmed)) {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (parsed < 1) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(MANDI_MAX_QUINTALS, parsed);
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  }

  return (
    <input
      className={`qty-stepper__input qty-stepper__input--${size}`}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label={label}
      value={draft}
      onChange={(event) => {
        const next = event.target.value.replace(/[^\d]/g, '').slice(0, 5);
        setDraft(next);
        if (/^\d+$/.test(next)) {
          const parsed = Number(next);
          if (parsed >= 1 && parsed <= MANDI_MAX_QUINTALS && parsed !== value) onCommit(parsed);
        }
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function QtyStepper({ name, value, onCommit, onStep, size = 'md' }) {
  const { t } = useI18n();
  const iconSize = size === 'sm' ? 13 : 15;
  const label = t(name);
  return (
    <div
      className={`qty-stepper qty-stepper--${size}`}
      role="group"
      aria-label={t('{name} quantity in quintals', { name: label })}
    >
      <button
        type="button"
        className="qty-stepper__btn"
        onClick={() => onStep(-1)}
        aria-label={value <= 1
          ? t('Remove {name} from basket', { name: label })
          : t('Reduce {name} by 1 quintal', { name: label })}
      >
        {value <= 1 ? <Trash2 size={iconSize} aria-hidden="true" /> : <Minus size={iconSize} aria-hidden="true" />}
      </button>
      <QuantityInput
        value={value}
        onCommit={onCommit}
        label={t('{name} quantity in quintals', { name: label })}
        size={size}
      />
      <span className="qty-stepper__unit" aria-hidden="true">qt</span>
      <button
        type="button"
        className="qty-stepper__btn"
        onClick={() => onStep(1)}
        aria-label={t('Add 1 quintal of {name}', { name: label })}
        disabled={value >= MANDI_MAX_QUINTALS}
      >
        <Plus size={iconSize} aria-hidden="true" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product card
// ---------------------------------------------------------------------------

function PriceCard({ item, quintals, onAdd, onSet, onStep, refreshing = false, selectedDate = null }) {
  const { t } = useI18n();
  const names = useItemNames(item);
  const price = item.price;
  const hasRate = item.status === 'ok' && Boolean(price);
  const categoryLabel = MANDI_CATEGORY_LABELS[item.category] || '';

  return (
    <li className={`mandi-card${hasRate ? '' : ' mandi-card--muted'}`}>
      <figure className="mandi-card__media">
        <img src={item.image} alt={t(item.imageAlt)} width="640" height="480" loading="lazy" decoding="async" />
        <figcaption className="mandi-card__tag">{t(categoryLabel)}</figcaption>
        {hasRate && item.stale ? <span className="badge badge--warn mandi-card__flag">{t('Saved rate')}</span> : null}
      </figure>
      <div className="mandi-card__body">
        <div className="mandi-card__heading">
          <h3 className="mandi-card__name">{names.name}</h3>
          {names.local ? <span className="mandi-card__local">{names.local}</span> : null}
        </div>

        {hasRate ? (
          <>
            <p className="mandi-card__price">
              <span className="mono mandi-card__amount">{formatRupees(price.modal)}</span>
              <span className="mandi-card__unit">{t('per quintal')}</span>
            </p>
            <p className="mandi-card__range small muted">
              {price.min !== null && price.max !== null ? (
                <>
                  {t('Min')} <span className="mono">{formatRupees(price.min)}</span>
                  {' · '}
                  {t('Max')} <span className="mono">{formatRupees(price.max)}</span>
                </>
              ) : (
                t('Min and max rates not reported')
              )}
            </p>
            <p className="mandi-card__meta tiny muted">
              <CalendarDays size={13} aria-hidden="true" />
              <span>{t('Rate of {date}', { date: formatFeedDate(price.date) })}</span>
            </p>
          </>
        ) : (
          <p className="mandi-card__noprice small muted">
            {item.status === 'empty'
              ? (selectedDate
                ? t('No trade reported for this state on {date}.', { date: formatFeedDate(selectedDate) })
                : t('No trade reported for this state in the latest data.gov.in feed.'))
              : refreshing
                ? (selectedDate
                  ? t('Fetching the rate for {date} from data.gov.in…', { date: formatFeedDate(selectedDate) })
                  : t('Fetching the latest rate from data.gov.in…'))
                : t('Rate not loaded yet. It will appear after the next refresh.')}
          </p>
        )}

        {hasRate ? (
          quintals > 0 ? (
            <div className="mandi-card__basket">
              <span className="tiny muted mandi-card__basket-label">{t('In your basket — quintals (100 kg)')}</span>
              <div className="mandi-card__basket-row">
                <QtyStepper
                  name={item.name}
                  value={quintals}
                  onCommit={onSet}
                  onStep={onStep}
                />
                <span
                  className="mandi-card__line-total mono"
                  aria-label={t('Estimated value for {count} quintals', { count: quintals })}
                >
                  {formatRupees(price.modal * quintals)}
                </span>
              </div>
            </div>
          ) : (
            <button type="button" className="btn mandi-add" onClick={onAdd}>
              <Plus size={17} aria-hidden="true" />
              {t('Add to basket')}
            </button>
          )
        ) : (
          <button type="button" className="btn btn--secondary mandi-add" disabled>
            {t('Rate not available')}
          </button>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Basket
// ---------------------------------------------------------------------------

function BasketLine({ item, quintals, onSet, onStep, onRemove }) {
  const { t } = useI18n();
  const names = useItemNames(item);
  return (
    <li className="basket-line">
      <img className="basket-line__thumb" src={item.image} alt="" width="48" height="48" loading="lazy" />
      <div className="basket-line__main">
        <div className="basket-line__top">
          <span className="basket-line__name">
            {names.name}
            {names.local ? <span className="basket-line__local"> · {names.local}</span> : null}
          </span>
          <button
            type="button"
            className="basket-line__remove"
            onClick={() => onRemove(item)}
            aria-label={t('Remove {name} from basket', { name: names.name })}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        <span className="basket-line__rate tiny muted">
          {item.price ? (
            <>
              {t('{price} per qt · {date}', {
                price: formatRupees(item.price.modal),
                date: formatFeedDateShort(item.price.date),
              })}
            </>
          ) : (
            t('No rate for this state')
          )}
        </span>
        <div className="basket-line__controls">
          <QtyStepper
            name={item.name}
            value={quintals}
            onCommit={(value) => onSet(item, value)}
            onStep={(delta) => onStep(item, delta)}
            size="sm"
          />
          <span className="basket-line__total mono">
            {item.price ? formatRupees(item.price.modal * quintals) : '—'}
          </span>
        </div>
      </div>
    </li>
  );
}

function BasketPanel({ lines, totals, onSet, onStep, onRemove, onClear, onClose = null }) {
  const { t } = useI18n();
  return (
    <div className="basket-panel__inner">
      <div className="basket-panel__head">
        <div className="basket-panel__title">
          <span className="eyebrow">{t('Sale basket')}</span>
          <h2>{t('Basket estimate')}</h2>
        </div>
        {onClose ? (
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close basket')}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : (
          <span
            className="basket-panel__count mono"
            aria-label={totals.count === 1
              ? t('{count} item in basket', { count: totals.count })
              : t('{count} items in basket', { count: totals.count })}
          >
            {totals.count}
          </span>
        )}
      </div>

      {lines.length === 0 ? (
        <div className="basket-empty">
          <span className="basket-empty__icon" aria-hidden="true">
            <ShoppingBasket size={24} />
          </span>
          <strong>{t('Your basket is empty')}</strong>
          <p className="small muted">
            {t('Add anaaj from the board to estimate what your produce could fetch at modal mandi rates.')}
          </p>
        </div>
      ) : (
        <>
          <ul className="basket-lines" aria-label={t('Basket items')}>
            {lines.map(({ item, quintals }) => (
              <BasketLine
                key={item.id}
                item={item}
                quintals={quintals}
                onSet={onSet}
                onStep={onStep}
                onRemove={onRemove}
              />
            ))}
          </ul>

          <div className="basket-summary">
            <div className="basket-summary__row">
              <span className="small muted">{t('Total quantity')}</span>
              <strong className="mono small">{formatQuintals(totals.totalQuintals)} qt</strong>
            </div>
            {totals.unpriced > 0 ? (
              <p className="basket-summary__warn tiny">
                <CircleAlert size={13} aria-hidden="true" />
                {totals.unpriced === 1
                  ? t('{count} item without a rate here is not included in the estimate.', { count: totals.unpriced })
                  : t('{count} items without a rate here are not included in the estimate.', { count: totals.unpriced })}
              </p>
            ) : null}
            <div className="basket-summary__total">
              <span>{t('Estimated value')}</span>
              <strong className="mono">{formatRupees(totals.value)}</strong>
            </div>
            <p className="basket-summary__note tiny muted">
              <Info size={13} aria-hidden="true" />
              <span>{t('Estimate only: modal rate × your quintals. No order is placed and no payment is taken.')}</span>
            </p>
            <button type="button" className="btn btn--secondary btn--sm btn--block" onClick={onClear}>
              <Trash2 size={15} aria-hidden="true" />
              {t('Clear basket')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Date calendar
// ---------------------------------------------------------------------------

function MandiCalendar({
  id,
  selectedDate,
  latestDate,
  availableDates = [],
  maxDate,
  minDate,
  onSelect,
  onClose,
  triggerRef,
}) {
  const { t } = useI18n();
  const popoverRef = useRef(null);
  const initialIso = selectedDate || latestDate || maxDate;
  const initialParts = parseIsoDateParts(initialIso) || parseIsoDateParts(todayIsoDate());
  const [view, setView] = useState({ year: initialParts.year, month: initialParts.month });
  const openableDates = useMemo(
    () => new Set([...availableDates, ...(latestDate ? [latestDate] : [])]),
    [availableDates, latestDate],
  );

  // If the feed anchor arrives (or moves) while the calendar is open, never
  // leave the view on a month after the latest available date.
  useEffect(() => {
    const maxParts = parseIsoDateParts(maxDate);
    if (!maxParts) return;
    if (monthOrdinal(view.year, view.month) > monthOrdinal(maxParts.year, maxParts.month)) {
      setView({ year: maxParts.year, month: maxParts.month });
    }
  }, [maxDate, view.year, view.month]);

  useEffect(() => {
    const root = popoverRef.current;
    if (!root) return;
    const preferred = selectedDate || latestDate;
    const preferredNode = preferred && /^\d{4}-\d{2}-\d{2}$/.test(preferred)
      ? root.querySelector(`[data-day="${preferred}"]:not(:disabled)`)
      : null;
    const target = preferredNode || root.querySelector('[data-day]:not(:disabled)');
    target?.focus();
  }, [selectedDate, latestDate]);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (popoverRef.current?.contains(event.target)) return;
      if (triggerRef.current?.contains(event.target)) return;
      onClose(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose(true);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, triggerRef]);

  const minParts = parseIsoDateParts(minDate) || { year: 2000, month: 0 };
  const maxParts = parseIsoDateParts(maxDate) || parseIsoDateParts(todayIsoDate());
  const viewOrdinal = monthOrdinal(view.year, view.month);
  const canPrev = viewOrdinal > monthOrdinal(minParts.year, minParts.month);
  const canNext = viewOrdinal < monthOrdinal(maxParts.year, maxParts.month);
  const weeks = buildCalendarMonth(view.year, view.month);
  const weekdays = calendarWeekdays();
  const monthLabel = formatMonthYear(view.year, view.month);

  function handleGridKeyDown(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    const buttons = Array.from(popoverRef.current?.querySelectorAll('[data-day]') || []);
    const current = buttons.indexOf(document.activeElement);
    if (current === -1) return;
    event.preventDefault();
    const target = buttons[current + step];
    if (target && !target.disabled) target.focus();
  }

  return (
    <div
      className="mandi-cal"
      id={id}
      ref={popoverRef}
      role="dialog"
      aria-label={t('Choose a mandi date')}
    >
      <div className="mandi-cal__head">
        <button
          type="button"
          className="icon-btn mandi-cal__nav"
          onClick={() => setView(addCalendarMonths(view.year, view.month, -1))}
          disabled={!canPrev}
          aria-label={t('Previous month')}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <strong className="mandi-cal__month" aria-live="polite">{monthLabel}</strong>
        <button
          type="button"
          className="icon-btn mandi-cal__nav"
          onClick={() => setView(addCalendarMonths(view.year, view.month, 1))}
          disabled={!canNext}
          aria-label={t('Next month')}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <table className="mandi-cal__grid" aria-label={monthLabel}>
        <thead>
          <tr>
            {weekdays.map((weekday, index) => (
              <th key={index} scope="col">
                <span aria-hidden="true">{weekday.short}</span>
                <span className="sr-only">{weekday.long}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody onKeyDown={handleGridKeyDown}>
          {weeks.map((week, weekIndex) => (
            <tr key={weekIndex}>
              {week.map((cell, cellIndex) => {
                if (!cell) return <td key={`blank-${cellIndex}`} className="mandi-cal__blank" aria-hidden="true" />;
                const isSelected = cell.iso === selectedDate;
                const isLatest = cell.iso === latestDate;
                const isAvailable = openableDates.has(cell.iso);
                const isDisabled = !isAvailable || cell.iso < minDate || cell.iso > maxDate;
                const isSaved = isAvailable && !isLatest && !isDisabled;
                const dayLabel = formatCalendarDay(cell.iso);
                let dayAriaLabel = dayLabel;
                if (isLatest) dayAriaLabel = t('{date} · latest feed date', { date: dayLabel });
                else if (isSaved) dayAriaLabel = t('{date} · saved day', { date: dayLabel });
                else if (isDisabled) dayAriaLabel = t('{date} · not saved', { date: dayLabel });
                return (
                  <td key={cell.iso}>
                    <button
                      type="button"
                      className={`mandi-cal__day${isSelected ? ' is-selected' : ''}${isLatest ? ' is-latest' : ''}${isSaved ? ' is-saved' : ''}`}
                      data-day={cell.iso}
                      disabled={isDisabled}
                      aria-pressed={isSelected}
                      aria-label={dayAriaLabel}
                      onClick={() => onSelect(cell.iso)}
                    >
                      <span className="mandi-cal__num">{cell.day}</span>
                      {isLatest ? <span className="mandi-cal__dot" aria-hidden="true" /> : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mandi-cal__foot">
        <p className="mandi-cal__note tiny muted">
          {latestDate ? (
            <>
              <span className="mandi-cal__dot" aria-hidden="true" />
              {t('Latest feed date: {date}', { date: formatFeedDate(latestDate) })}
            </>
          ) : (
            t('No feed day is loaded yet.')
          )}
        </p>
        <p className="mandi-cal__hint tiny muted">
          {t("data.gov.in shares only the current day's prices, so only the latest day and days already saved on this board can be opened.")}
        </p>
        <button
          type="button"
          className="btn btn--secondary btn--sm mandi-cal__reset"
          onClick={() => onSelect(null)}
          disabled={!selectedDate}
        >
          {t('Show latest available')}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Supporting blocks
// ---------------------------------------------------------------------------

function PhotoCredits({ items }) {
  const { t } = useI18n();
  if (!items.length) return null;
  return (
    <details className="mandi-credits">
      <summary>{t('Photo credits & data source')}</summary>
      <p className="small muted">
        {t('Anaaj photos are self-hosted WebP copies of Wikimedia Commons files (cropped and compressed) and are shown under their own licences. Rates come from data.gov.in (Agmarknet, Ministry of Agriculture and Farmers Welfare).')}
      </p>
      <ul className="mandi-credits__list">
        {items.map((item) => (
          <li key={item.id}>
            <strong>{t(item.name)}</strong>
            <span> · {item.credit.author} · </span>
            {item.credit.licenseUrl ? (
              <a href={item.credit.licenseUrl} target="_blank" rel="noopener noreferrer">{item.credit.license}</a>
            ) : (
              <span>{item.credit.license}</span>
            )}
            <span> · </span>
            <a href={item.credit.sourceUrl} target="_blank" rel="noopener noreferrer">{t('source photo')}</a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function MandiSkeleton() {
  const { t } = useI18n();
  return (
    <div aria-busy="true">
      <div className="mandi-skel-status" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <div>
          <strong>{t('Loading mandi rates…')}</strong>
          <p className="small">
            {t('The first load fetches the latest daily rates for 25 anaaj from data.gov.in. The board opens right away and cards fill in as rates arrive.')}
          </p>
        </div>
      </div>
      <div className="mandi-layout" aria-hidden="true">
        <div className="mandi-main">
          <div className="mandi-grid">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="mandi-card mandi-card--skeleton">
                <div className="mandi-skel mandi-skel--media" />
                <div className="mandi-card__body">
                  <div className="mandi-skel mandi-skel--line mandi-skel--w60" />
                  <div className="mandi-skel mandi-skel--line mandi-skel--w40 mandi-skel--tall" />
                  <div className="mandi-skel mandi-skel--line mandi-skel--w80" />
                  <div className="mandi-skel mandi-skel--btn" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <aside className="mandi-basket-col">
          <div className="basket-panel basket-panel--aside">
            <div className="basket-panel__inner">
              <div className="mandi-skel mandi-skel--line mandi-skel--w50" />
              <div className="mandi-skel mandi-skel--line mandi-skel--w80" />
              <div className="mandi-skel mandi-skel--box" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SetupCard({ onCheck, checking, error, stillOff }) {
  const { t, localize } = useI18n();
  return (
    <section className="card gate-card" aria-labelledby="mandi-setup-title">
      <span className="gate-card__icon" aria-hidden="true">
        <Wheat size={26} />
      </span>
      <div className="stack-8">
        <span className="eyebrow eyebrow--accent">{t('Setup needed')}</span>
        <h2 id="mandi-setup-title" className="card__title">{t('Mandi Bhav is not connected yet')}</h2>
        <p className="muted">
          {t("Add DATA_GOV_API_KEY to the server's .env file, run npm run db:setup once to create the price cache table, then restart the server. The key stays on the server and is never sent to the browser.")}
        </p>
      </div>
      {error ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>{localize(error)}</span>
        </div>
      ) : null}
      {stillOff ? (
        <div className="alert alert--info" role="note">
          <Info size={17} aria-hidden="true" />
          <span>
            {t('Still not detected. Check that DATA_GOV_API_KEY is set in the server environment and restart the Node server.')}
          </span>
        </div>
      ) : null}
      <div className="row">
        <button type="button" className="btn" onClick={onCheck} disabled={checking}>
          {checking ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t('Checking…')}
            </>
          ) : (
            <>
              <RefreshCw size={16} aria-hidden="true" />
              {t('Check again')}
            </>
          )}
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

function MandiBoard({
  data,
  category,
  onCategory,
  query,
  onQuery,
  filtered,
  items,
  counts,
  basket,
  totals,
  lines,
  onAdd,
  onSet,
  onStep,
  onRemove,
  onClear,
  sheetOpen,
  onOpenSheet,
  onCloseSheet,
  sheetRef,
  barRef,
  onReload,
}) {
  const { t, localize } = useI18n();
  const selectedDate = data.selectedDate || null;
  const isDated = Boolean(selectedDate);
  const ageDays = dataAgeDays(data.dataAsOf);
  const snapshotFresh = ageDays !== null && ageDays <= 2;
  const refreshing = Boolean(data.refreshing);
  const basketProps = { lines, totals, onSet, onStep, onRemove, onClear };
  const ageText = ageDays === null
    ? ''
    : ageDays === 1
      ? t('{count} day before today', { count: ageDays })
      : t('{count} days before today', { count: ageDays });

  return (
    <>
      <div className="mandi-banners">
        <div
          className={`mandi-snapshot${!isDated && data.dataAsOf ? (snapshotFresh ? '' : ' mandi-snapshot--lag') : ''}`}
          role="note"
        >
          <span className="mandi-snapshot__icon" aria-hidden="true">
            {refreshing && !data.dataAsOf ? (
              <span className="spinner" aria-hidden="true" />
            ) : (
              <CalendarDays size={19} aria-hidden="true" />
            )}
          </span>
          <div className="grow">
            <strong>
              {data.dataAsOf
                ? (isDated
                  ? t('Mandi rates for {date}', { date: formatFeedDate(data.dataAsOf) })
                  : t('Latest available rates: {date}', { date: formatFeedDate(data.dataAsOf) }))
                : refreshing
                  ? (isDated
                    ? t('Fetching mandi rates for {date}', { date: formatFeedDate(selectedDate) })
                    : t('Fetching latest mandi rates'))
                  : (isDated
                    ? t('No trade reported for {date}', { date: formatFeedDate(selectedDate) })
                    : t('Rates are not available for this state yet'))}
              {data.state?.name ? <span className="mandi-snapshot__state"> · {t(data.state.name)}</span> : null}
            </strong>
            <p className="small">
              {data.dataAsOf
                ? (isDated
                  ? t('Modal (most common) mandi rate per quintal (100 kg) for {date}, from data.gov.in.', {
                    date: formatFeedDate(selectedDate || data.dataAsOf),
                  })
                  : snapshotFresh
                    ? t('Modal (most common) mandi rate per quintal (100 kg) from data.gov.in.')
                    : t('Feed snapshot from data.gov.in{age}. Newer daily rates are not in the feed yet, so these are the latest available. Modal rate per quintal (100 kg).', {
                      age: ageText ? `, ${ageText}` : '',
                    }))
                : refreshing
                  ? (isDated
                    ? t('Rates for {date} from data.gov.in are loading. This board updates on its own as each anaaj arrives.', {
                      date: formatFeedDate(selectedDate),
                    })
                    : t('Rates from data.gov.in are loading. This board updates on its own as each anaaj arrives.'))
                  : (isDated
                    ? t('This day has no reported trade in the data.gov.in feed. Try another date or choose another state.')
                    : t('Choose another state from the picker or try again shortly.'))}
            </p>
          </div>
        </div>
        {data.notice ? (
          <div className="alert alert--info mandi-notice" role="status">
            <Info size={17} aria-hidden="true" />
            <span className="grow">{localize(data.notice)}</span>
            {!refreshing ? (
              <button type="button" className="btn btn--ghost btn--sm mandi-notice__retry" onClick={onReload}>
                <RefreshCw size={15} aria-hidden="true" />
                {t('Refresh')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mandi-layout">
        <div className="mandi-main">
          <div className="mandi-toolbar">
            <div className="mandi-tabs" role="group" aria-label={t('Filter by anaaj category')}>
              {MANDI_CATEGORIES.map((tab) => {
                const count = tab.id === 'all' ? items.length : counts[tab.id] || 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`mandi-tab${category === tab.id ? ' is-active' : ''}`}
                    aria-pressed={category === tab.id}
                    onClick={() => onCategory(tab.id)}
                  >
                    {t(tab.label)}
                    <span className="mandi-tab__count mono">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="mandi-search">
              <Search size={16} aria-hidden="true" className="mandi-search__icon" />
              <label htmlFor="mandi-search" className="sr-only">{t('Search anaaj by name')}</label>
              <input
                id="mandi-search"
                type="search"
                className="input mandi-search__input"
                placeholder={t('Search wheat, dhan, sarson…')}
                value={query}
                onChange={(event) => onQuery(event.target.value)}
                autoComplete="off"
              />
              {query ? (
                <button type="button" className="mandi-search__clear" aria-label={t('Clear search')} onClick={() => onQuery('')}>
                  <X size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {filtered.length ? (
            <ul className="mandi-grid" aria-label={t('Anaaj price board')}>
              {filtered.map((item) => (
                <PriceCard
                  key={item.id}
                  item={item}
                  quintals={basket[item.id] || 0}
                  onAdd={() => onAdd(item)}
                  onSet={(value) => onSet(item, value)}
                  onStep={(delta) => onStep(item, delta)}
                  refreshing={refreshing}
                  selectedDate={selectedDate}
                />
              ))}
            </ul>
          ) : (
            <div className="card mandi-empty">
              <span className="mandi-empty__icon" aria-hidden="true">
                <Search size={20} />
              </span>
              <h2 className="card__title">{t('No anaaj matches that filter')}</h2>
              <p className="small muted">{t('Try another name, or clear the search and category filter.')}</p>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  onQuery('');
                  onCategory('all');
                }}
              >
                {t('Clear filters')}
              </button>
            </div>
          )}

          <PhotoCredits items={items} />
        </div>

        <aside className="mandi-basket-col" aria-label={t('Sale basket')}>
          <div className="basket-panel basket-panel--aside">
            <BasketPanel {...basketProps} />
          </div>
        </aside>
      </div>

      {totals.count > 0 ? (
        <div className="mandi-mobile-bar">
          <div className="mandi-mobile-bar__text">
            <span className="eyebrow eyebrow--light">{t('Sale basket')}</span>
            <strong>
              {totals.count === 1
                ? t('{count} item · {value}', { count: totals.count, value: formatRupees(totals.value) })
                : t('{count} items · {value}', { count: totals.count, value: formatRupees(totals.value) })}
            </strong>
          </div>
          <button
            type="button"
            className="btn btn--cream"
            onClick={onOpenSheet}
            ref={barRef}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
          >
            <ShoppingBasket size={17} aria-hidden="true" />
            {t('View basket')}
          </button>
        </div>
      ) : null}

      {sheetOpen ? (
        <>
          <button type="button" className="basket-scrim" aria-label={t('Close basket')} onClick={onCloseSheet} />
          <div
            className="basket-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t('Sale basket')}
            tabIndex={-1}
            ref={sheetRef}
          >
            <BasketPanel {...basketProps} onClose={onCloseSheet} />
          </div>
        </>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function MandiPage() {
  const { config, refreshSession } = useAuth();
  const { t, localize } = useI18n();
  const mandiEnabled = Boolean(config?.mandiEnabled);

  const [stateId, setStateId] = useState(0);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState(mandiEnabled ? 'loading' : 'idle');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [basket, setBasket] = useState(loadBasket);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [checkingSetup, setCheckingSetup] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [setupStillOff, setSetupStillOff] = useState(false);

  const sheetRef = useRef(null);
  const barRef = useRef(null);
  const dateTriggerRef = useRef(null);

  useEffect(() => {
    if (!mandiEnabled) {
      setPhase('idle');
      setData(null);
      setError(null);
      return undefined;
    }
    const controller = new AbortController();
    let pollTimer = null;
    let active = true;
    let hasLoaded = false;
    let pollFailures = 0;
    setPhase('loading');
    setError(null);
    setData(null);

    async function loadOverview() {
      try {
        const dateQuery = selectedDate ? `&date=${encodeURIComponent(selectedDate)}` : '';
        const response = await apiRequest(`/mandi/overview?state=${stateId}${dateQuery}`, { signal: controller.signal });
        if (!active) return;
        hasLoaded = true;
        pollFailures = 0;
        setData(response);
        setPhase('ready');
        // A slow data.gov.in refresh keeps running on the server; poll so rates
        // fill in progressively without blocking the page.
        if (response?.refreshing) {
          pollTimer = window.setTimeout(loadOverview, 3000);
        }
      } catch (err) {
        if (!active || err?.name === 'AbortError') return;
        if (hasLoaded && pollFailures < 4) {
          // Keep the board visible through a blip while a refresh is running.
          pollFailures += 1;
          pollTimer = window.setTimeout(loadOverview, 4000);
          return;
        }
        setError(err);
        setPhase('error');
      }
    }

    loadOverview();
    return () => {
      active = false;
      controller.abort();
      if (pollTimer) window.clearTimeout(pollTimer);
    };
  }, [mandiEnabled, stateId, selectedDate, reloadKey]);

  useEffect(() => {
    setSheetOpen(false);
    setCalendarOpen(false);
  }, [stateId]);

  const closeCalendar = useCallback((restoreFocus = false) => {
    setCalendarOpen(false);
    if (restoreFocus) window.requestAnimationFrame(() => dateTriggerRef.current?.focus());
  }, []);

  const selectDate = useCallback((nextDate) => {
    if (nextDate !== null && !parseIsoDateParts(nextDate)) return;
    setSelectedDate(nextDate);
    setCalendarOpen(false);
    window.requestAnimationFrame(() => dateTriggerRef.current?.focus());
  }, []);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    window.requestAnimationFrame(() => barRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!sheetOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (event.key !== 'Tab') return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(sheet.querySelectorAll(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.getClientRects().length > 0);
      if (!focusables.length) {
        event.preventDefault();
        sheet.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === sheet)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || active === sheet)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheetRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [sheetOpen, closeSheet]);

  const items = useMemo(() => data?.items || [], [data]);

  const counts = useMemo(() => {
    const result = {};
    for (const item of items) {
      result[item.category] = (result[item.category] || 0) + 1;
    }
    return result;
  }, [items]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!needle) return true;
    return `${item.name} ${item.localName}`.toLowerCase().includes(needle);
  }), [items, category, needle]);

  const lines = useMemo(
    () => items.filter((item) => basket[item.id]).map((item) => ({ item, quintals: basket[item.id] })),
    [items, basket],
  );

  const totals = useMemo(() => {
    let value = 0;
    let totalQuintals = 0;
    let unpriced = 0;
    for (const { item, quintals } of lines) {
      totalQuintals += quintals;
      if (item.price) value += item.price.modal * quintals;
      else unpriced += 1;
    }
    return {
      count: lines.length,
      totalQuintals,
      unpriced,
      value: Math.round(value * 100) / 100,
    };
  }, [lines]);

  function commitBasket(next) {
    const clean = sanitizeBasket(next);
    setBasket(clean);
    saveBasket(clean);
  }

  function addToBasket(item) {
    if (basket[item.id]) return;
    commitBasket({ ...basket, [item.id]: 1 });
    setAnnouncement(t('{name} added to basket, 1 quintal.', { name: t(item.name) }));
  }

  function setQuantity(item, value) {
    if (!Number.isFinite(value) || value < 1) {
      removeFromBasket(item);
      return;
    }
    const clamped = Math.min(MANDI_MAX_QUINTALS, Math.round(value));
    commitBasket({ ...basket, [item.id]: clamped });
  }

  function stepQuantity(item, delta) {
    const current = basket[item.id] || 0;
    const next = current + delta;
    if (next <= 0) {
      removeFromBasket(item);
      return;
    }
    const clamped = Math.min(MANDI_MAX_QUINTALS, next);
    if (clamped === current) return;
    if (current === 0) {
      addToBasket(item);
      return;
    }
    commitBasket({ ...basket, [item.id]: clamped });
  }

  function removeFromBasket(item) {
    if (!basket[item.id]) return;
    const next = { ...basket };
    delete next[item.id];
    commitBasket(next);
    setAnnouncement(t('{name} removed from basket.', { name: t(item.name) }));
  }

  function clearBasket() {
    commitBasket({});
    setAnnouncement(t('Basket cleared.'));
  }

  function handleStateChange(event) {
    const nextId = Number(event.target.value);
    if (!Number.isInteger(nextId) || nextId === stateId) return;
    setStateId(nextId);
  }

  const feedAnchorDate = parseIsoDateParts(data?.feedAnchorDate) ? data.feedAnchorDate : null;
  const availableDates = useMemo(() => (
    Array.isArray(data?.availableDates)
      ? data.availableDates.filter((date) => parseIsoDateParts(date))
      : []
  ), [data]);
  const latestFeedDate = feedAnchorDate
    || availableDates[availableDates.length - 1]
    || (data?.selectedDate ? null : data?.dataAsOf)
    || null;
  const calendarMinDate = availableDates[0] || latestFeedDate || todayIsoDate();
  const calendarMaxDate = latestFeedDate || todayIsoDate();
  const resettableDateError = Boolean(
    selectedDate && ['MANDI_DATE_NOT_ARCHIVED', 'MANDI_DATE_AFTER_FEED'].includes(error?.code),
  );

  async function handleCheckSetup() {
    if (checkingSetup) return;
    setCheckingSetup(true);
    setSetupError('');
    setSetupStillOff(false);
    try {
      const session = await refreshSession();
      if (!session?.config?.mandiEnabled) setSetupStillOff(true);
    } catch (err) {
      setSetupError(err.message || 'Could not reach the server. Check your connection and try again.');
    } finally {
      setCheckingSetup(false);
    }
  }

  return (
    <div className="page mandi-page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Mandi Bhav · Anaaj price board')}</span>
          <h1 className="page-title">{t('Mandi Bhav')}</h1>
          <p className="lede">
            {t("Wholesale mandi rates for 25 anaaj — cereals, pulses and oilseeds — in rupees per quintal from data.gov.in. Pick a state and a day from the calendar to see that date's rates, and add what you plan to sell to the basket to estimate what your produce could fetch.")}
          </p>
        </div>
        {mandiEnabled ? (
          <div className="page-head__actions">
            <div className="mandi-picker">
              <label htmlFor="mandi-state" className="mandi-picker__label">
                {t('Mandi state')}
              </label>
              <div className="mandi-picker__control">
                <MapPin size={16} aria-hidden="true" />
                <select
                  id="mandi-state"
                  className="select mandi-picker__select"
                  value={stateId}
                  onChange={handleStateChange}
                  aria-busy={phase === 'loading'}
                >
                  {MANDI_STATES.map((state) => (
                    <option key={state.id} value={state.id}>
                      {t(state.name)}
                    </option>
                  ))}
                </select>
                {phase === 'loading' ? <span className="spinner mandi-picker__spinner" aria-hidden="true" /> : null}
              </div>
            </div>
            <div className="mandi-picker mandi-date">
              <span id="mandi-date-label" className="mandi-picker__label">
                {t('Mandi date')}
              </span>
              <button
                type="button"
                className={`mandi-date__trigger${calendarOpen ? ' is-open' : ''}`}
                aria-haspopup="dialog"
                aria-expanded={calendarOpen}
                aria-controls={calendarOpen ? 'mandi-calendar' : undefined}
                aria-labelledby="mandi-date-label mandi-date-value"
                onClick={() => setCalendarOpen((open) => !open)}
                ref={dateTriggerRef}
              >
                <CalendarDays size={16} aria-hidden="true" />
                <span id="mandi-date-value" className="mandi-date__value">
                  {selectedDate ? formatFeedDate(selectedDate) : t('Latest available')}
                </span>
                <ChevronDown size={15} aria-hidden="true" className="mandi-date__chevron" />
              </button>
              {calendarOpen ? (
                <MandiCalendar
                  id="mandi-calendar"
                  selectedDate={selectedDate}
                  latestDate={latestFeedDate}
                  availableDates={availableDates}
                  maxDate={calendarMaxDate}
                  minDate={calendarMinDate}
                  onSelect={selectDate}
                  onClose={closeCalendar}
                  triggerRef={dateTriggerRef}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      {!mandiEnabled ? (
        <SetupCard
          onCheck={handleCheckSetup}
          checking={checkingSetup}
          error={setupError}
          stillOff={setupStillOff}
        />
      ) : phase === 'loading' ? (
        <MandiSkeleton />
      ) : phase === 'error' ? (
        <div className="card mandi-error">
          <div className="alert alert--error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />
            <span className="grow">
              {localize(error?.message || 'Mandi rates could not be loaded right now.')}
            </span>
            {resettableDateError ? (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  setError(null);
                  setPhase('loading');
                  setSelectedDate(null);
                  setReloadKey((key) => key + 1);
                }}
              >
                {t('Show latest available')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                {t('Try again')}
              </button>
            )}
          </div>
          <p className="small muted mandi-error__hint">
            {t('Prices are cached on the server and shared across users. You can also pick another state or date above — the latest day and saved days load straight from the cache.')}
          </p>
        </div>
      ) : data ? (
        <MandiBoard
          data={data}
          category={category}
          onCategory={setCategory}
          query={query}
          onQuery={setQuery}
          filtered={filtered}
          items={items}
          counts={counts}
          basket={basket}
          totals={totals}
          lines={lines}
          onAdd={addToBasket}
          onSet={setQuantity}
          onStep={stepQuantity}
          onRemove={removeFromBasket}
          onClear={clearBasket}
          sheetOpen={sheetOpen}
          onOpenSheet={() => setSheetOpen(true)}
          onCloseSheet={closeSheet}
          sheetRef={sheetRef}
          barRef={barRef}
          onReload={() => setReloadKey((key) => key + 1)}
        />
      ) : null}

      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
