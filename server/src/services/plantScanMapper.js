import { plantDiseaseGuide } from './plantDiseaseKnowledge.js';

function iso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export const SCAN_COLUMNS = `
  id, user_id, label, crop, condition, healthy, confidence, predictions,
  explanation, created_at, updated_at
`;

function predictionDto(item) {
  return {
    label: item.label,
    crop: item.crop,
    condition: item.condition,
    healthy: Boolean(item.healthy),
    probability: Number(item.probability),
  };
}

/**
 * Full scan DTO. The leaf photo itself is never stored in the database: only
 * whether it is still present in the runtime cache, plus when it expires.
 */
export function plantScanDto(row, cache) {
  const photo = cache?.fileStatus(row.id, 'leaf') || {
    available: false,
    expiresAt: null,
    remainingSeconds: 0,
  };
  const predictions = Array.isArray(row.predictions) ? row.predictions.map(predictionDto) : [];
  return {
    id: row.id,
    label: row.label,
    crop: row.crop,
    condition: row.condition,
    healthy: Boolean(row.healthy),
    confidence: Number(row.confidence),
    predictions,
    guide: plantDiseaseGuide(row.label),
    explanation: row.explanation || null,
    photo: {
      available: Boolean(photo.available),
      expiresAt: photo.expiresAt,
      remainingSeconds: photo.remainingSeconds,
    },
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function plantScanSummaryDto(row) {
  return {
    id: row.id,
    label: row.label,
    crop: row.crop,
    condition: row.condition,
    healthy: Boolean(row.healthy),
    confidence: Number(row.confidence),
    createdAt: iso(row.created_at),
  };
}
