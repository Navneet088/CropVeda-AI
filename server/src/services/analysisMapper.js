function iso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function artifactStatus(cache, id) {
  const status = cache?.status(id) || {
    artifacts: { image: false, gradcam: false, shap: false, report: false },
    expiresAt: null,
    remainingSeconds: 0,
  };
  return {
    image: Boolean(status.artifacts?.image),
    gradcam: Boolean(status.artifacts?.gradcam),
    shap: Boolean(status.artifacts?.shap),
    report: Boolean(status.artifacts?.report),
    expiresAt: status.expiresAt,
    remainingSeconds: status.remainingSeconds,
  };
}

export function analysisDto(row, cache) {
  const artifacts = artifactStatus(cache, row.id);
  const soilResult = row.soil_result || null;
  const cropResult = row.crop_result || null;
  const fertilizerResult = row.fertilizer_result || null;
  const health = fertilizerResult?.health || null;

  return {
    id: row.id,
    status: row.status,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    completedAt: iso(row.completed_at),
    progress: {
      soil: Boolean(soilResult),
      crop: Boolean(cropResult),
      fertilizer: Boolean(fertilizerResult),
    },
    soil: soilResult ? {
      result: soilResult,
      explanation: row.soil_explanation || null,
      artifacts: { image: artifacts.image, gradcam: artifacts.gradcam },
    } : null,
    crop: cropResult ? {
      inputs: row.crop_inputs || null,
      result: cropResult,
      explanation: row.crop_explanation || null,
    } : null,
    fertilizer: fertilizerResult ? {
      inputs: row.fertilizer_inputs || null,
      result: fertilizerResult,
      explanation: row.fertilizer_explanation || null,
      artifacts: { shap: artifacts.shap },
    } : null,
    health,
    artifacts: {
      gradcam: artifacts.gradcam,
      shap: artifacts.shap,
      report: artifacts.report,
      image: artifacts.image,
      expiresAt: artifacts.expiresAt,
      remainingSeconds: artifacts.remainingSeconds,
    },
  };
}

export function analysisSummaryDto(row) {
  return {
    id: row.id,
    status: row.status,
    soilType: row.soil_type || null,
    soilConfidence: row.soil_confidence === null || row.soil_confidence === undefined ? null : Number(row.soil_confidence),
    recommendedCrop: row.recommended_crop || null,
    recommendedCropLabel: row.recommended_crop_label || null,
    recommendedCropConfidence: row.recommended_crop_confidence === null || row.recommended_crop_confidence === undefined
      ? null
      : Number(row.recommended_crop_confidence),
    recommendedFertilizer: row.recommended_fertilizer || null,
    recommendedFertilizerConfidence: row.recommended_fertilizer_confidence === null || row.recommended_fertilizer_confidence === undefined
      ? null
      : Number(row.recommended_fertilizer_confidence),
    healthScore: row.health_score === null || row.health_score === undefined ? null : Number(row.health_score),
    healthStatus: row.health_status || null,
    hasCrop: Boolean(row.has_crop),
    hasFertilizer: Boolean(row.has_fertilizer),
    createdAt: iso(row.created_at),
    completedAt: iso(row.completed_at),
  };
}

export const ANALYSIS_COLUMNS = `
  id, user_id, status, soil_result, soil_explanation, crop_inputs, crop_result,
  crop_explanation, fertilizer_inputs, fertilizer_result, fertilizer_explanation,
  health_score, health_status, created_at, updated_at, completed_at
`;
