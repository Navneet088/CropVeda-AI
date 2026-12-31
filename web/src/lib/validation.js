import { t } from '../i18n/index.jsx';

export function validateNumber(value, { label, min, max }) {
  const text = String(value ?? '').trim();
  if (!text) return t('{label} is required.', { label });
  const num = Number(text);
  if (!Number.isFinite(num)) return t('Enter {label} as a number.', { label: label.toLowerCase() });
  if (num < min || num > max) return t('{label} must be between {min} and {max}.', { label, min, max });
  return '';
}

export function validateRequired(value, message) {
  return String(value ?? '').trim() ? '' : message;
}

export function hasErrors(errors) {
  return Object.values(errors).some(Boolean);
}

export function focusFirstError(fieldOrder) {
  requestAnimationFrame(() => {
    for (const name of fieldOrder) {
      const element = document.getElementById(name);
      if (element && element.getAttribute('aria-invalid') === 'true') {
        element.focus({ preventScroll: false });
        break;
      }
    }
  });
}

export function valuesFromInputs(inputs, keys, { exclude = [] } = {}) {
  const result = {};
  for (const key of keys) {
    if (exclude.includes(key)) continue;
    const value = inputs?.[key];
    result[key] = value === null || value === undefined ? '' : String(value);
  }
  return result;
}
