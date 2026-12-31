import { CircleAlert } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function Field({ id, label, unit, hint, error, className = '', children }) {
  return (
    <div className={`field ${className}`}>
      <label className="field__label" htmlFor={id}>
        <span>{label}</span>
        {unit ? <span className="field__unit">{unit}</span> : null}
      </label>
      {children}
      {hint && !error ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={`${id}-error`} role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id, error, hint) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  unit,
  className,
  type = 'text',
  autoComplete,
  placeholder,
  disabled,
  inputMode,
  maxLength,
  children,
}) {
  return (
    <Field id={id} label={label} unit={unit} hint={hint} error={error} className={className}>
      <div className="field__control">
        <input
          id={id}
          name={id}
          className={`input${children ? ' input--with-icon' : ''}`}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy(id, error, hint)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          inputMode={inputMode}
          maxLength={maxLength}
        />
        {children}
      </div>
    </Field>
  );
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  unit,
  className,
  placeholder,
  disabled,
  min,
  max,
  step = 'any',
}) {
  return (
    <Field id={id} label={label} unit={unit} hint={hint} error={error} className={className}>
      <input
        id={id}
        name={id}
        className="input mono"
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        placeholder={placeholder}
        disabled={disabled}
      />
    </Field>
  );
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  error,
  hint,
  unit,
  className,
  placeholder = null,
  disabled,
}) {
  const { t } = useI18n();
  const placeholderText = placeholder ?? t('Select…');
  return (
    <Field id={id} label={label} unit={unit} hint={hint} error={error} className={className}>
      <select
        id={id}
        name={id}
        className="select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        disabled={disabled}
      >
        <option value="">{placeholderText}</option>
        {options.map((option) => {
          const item = typeof option === 'string' ? { value: option, label: t(option) } : option;
          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
    </Field>
  );
}
