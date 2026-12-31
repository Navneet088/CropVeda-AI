import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  AppError,
  badRequest,
  conflict,
  notFound,
  serviceUnavailable,
} from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { requireUuidParam, validateBody } from '../middleware/validate.js';
import { cropInputsSchema, fertilizerInputsSchema, voiceSchema } from '../validation.js';
import { normalizeUpload } from '../services/imageUpload.js';
import {
  ANALYSIS_COLUMNS,
  analysisDto,
  analysisSummaryDto,
} from '../services/analysisMapper.js';
import { checkSoilHealth } from '../services/soilHealth.js';
import {
  cropLabel,
  fertilizerFeatureVector,
} from '../services/options.js';
import {
  DEFICIENCY_MEANING,
  cropNote,
  fertilizerNote,
  soilNote,
} from '../services/agronomyKnowledge.js';
import { USER_COLUMNS } from '../services/users.js';

const EXPLANATION_COLUMNS = {
  soil: 'soil_explanation',
  crop: 'crop_explanation',
  fertilizer: 'fertilizer_explanation',
};

function percentText(value, digits = 2) {
  return `${(Number(value) * 100).toFixed(digits)} percent`;
}

function buildSoilContext(soilResult) {
  return {
    soilType: soilResult.soilType,
    confidence: soilResult.confidence,
    probabilities: soilResult.probabilities,
    knowledge: soilNote(soilResult.soilType),
  };
}

function buildCropContext(row, cropResult, inputs) {
  return {
    soilType: row.soil_result?.soilType || null,
    topCrops: cropResult.topCrops.map((item) => ({
      crop: item.crop,
      label: item.label,
      probability: item.probability,
      note: cropNote(item.crop),
    })),
    inputs,
  };
}

function buildFertilizerContext(row, result, inputs) {
  return {
    soilType: row.soil_result?.soilType || null,
    recommendedCrop: row.crop_result?.recommendedCropLabel || row.crop_result?.recommendedCrop || null,
    topFertilizers: result.topFertilizers,
    topFeatures: result.topFeatures,
    health: result.health,
    inputs,
    knowledge: {
      fertilizer: fertilizerNote(result.fertilizer),
      deficiencyMeanings: DEFICIENCY_MEANING,
    },
  };
}

function buildVoiceSummary(row) {
  const parts = ['CropVeda AI field summary.'];
  const soil = row.soil_result;
  const crop = row.crop_result;
  const fertilizer = row.fertilizer_result;
  if (soil) parts.push(`Soil type is ${soil.soilType}, with ${percentText(soil.confidence)} confidence.`);
  if (crop) parts.push(`The top recommended crop is ${crop.recommendedCropLabel || cropLabel(crop.recommendedCrop)}.`);
  if (fertilizer) parts.push(`The recommended fertilizer is ${fertilizer.fertilizer}, with ${percentText(fertilizer.confidence)} confidence.`);
  const health = fertilizer?.health;
  if (health) {
    parts.push(`The soil health score is ${health.score} out of 100, rated ${health.status}.`);
    if (health.deficiencies?.length) {
      parts.push(`Parameters needing attention: ${health.deficiencies.map((item) => item.label).join(', ')}.`);
    } else {
      parts.push('No major deficiencies were flagged.');
    }
    parts.push('This is a decision aid. Confirm major input decisions with a local agriculture officer.');
  }
  return parts.join(' ');
}

export function createAnalysesRouter({ config, db, cache, ml, ai, logger, limiters }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.upload.maxBytes, files: 1, fields: 10, parts: 12 },
  });

  // Scoped to /analyses so unknown /api/* paths still reach the API 404 handler
  // instead of being answered with 401 by this router.
  router.use('/analyses', requireAuth);

  async function ownedRow(id, userId) {
    const result = await db.query(
      `SELECT ${ANALYSIS_COLUMNS} FROM analyses WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    const row = result.rows[0];
    if (!row) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
    return row;
  }

  async function saveFarmContext(userId, patch) {
    try {
      await db.query(
        `UPDATE users SET farm_context = COALESCE(farm_context, '{}'::jsonb) || $2::jsonb, updated_at = NOW() WHERE id = $1`,
        [userId, JSON.stringify(patch)],
      );
    } catch (error) {
      logger?.warn({ err: error?.message, userId }, 'could not save farm prefill context');
    }
  }

  // -------------------------------------------------------------------------
  // History / retrieval
  // -------------------------------------------------------------------------

  router.get('/analyses', asyncHandler(async (req, res) => {
    const rawPage = req.query.page === undefined ? '1' : String(req.query.page);
    const rawLimit = req.query.limit === undefined ? '10' : String(req.query.limit);
    const page = Number(rawPage);
    const limit = Number(rawLimit);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw badRequest('VALIDATION_ERROR', 'Use a page of 1 or more and a limit between 1 and 50.', {
        page: 'Enter a positive page number.',
        limit: 'Enter a limit between 1 and 50.',
      });
    }
    const offset = (page - 1) * limit;
    const [listResult, countResult] = await Promise.all([
      db.query(
        `SELECT a.id, a.status, a.created_at, a.completed_at, a.health_score, a.health_status,
                a.soil_result->>'soilType' AS soil_type,
                (a.soil_result->>'confidence')::float8 AS soil_confidence,
                a.crop_result->>'recommendedCrop' AS recommended_crop,
                a.crop_result->>'recommendedCropLabel' AS recommended_crop_label,
                (a.crop_result->>'confidence')::float8 AS recommended_crop_confidence,
                a.fertilizer_result->>'fertilizer' AS recommended_fertilizer,
                (a.fertilizer_result->>'confidence')::float8 AS recommended_fertilizer_confidence,
                (a.crop_result IS NOT NULL) AS has_crop,
                (a.fertilizer_result IS NOT NULL) AS has_fertilizer
         FROM analyses a
         WHERE a.user_id = $1
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT $2 OFFSET $3`,
        [req.session.userId, limit, offset],
      ),
      db.query('SELECT COUNT(*)::int AS total FROM analyses WHERE user_id = $1', [req.session.userId]),
    ]);
    const total = countResult.rows[0]?.total ?? 0;
    res.set('Cache-Control', 'no-store');
    res.json({
      items: listResult.rows.map(analysisSummaryDto),
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    });
  }));

  router.get('/analyses/active', asyncHandler(async (req, res) => {
    const result = await db.query(
      `SELECT ${ANALYSIS_COLUMNS}
       FROM analyses
       WHERE user_id = $1
       ORDER BY (status = 'draft') DESC, created_at DESC, id DESC
       LIMIT 1`,
      [req.session.userId],
    );
    res.set('Cache-Control', 'no-store');
    res.json({ analysis: result.rows[0] ? analysisDto(result.rows[0], cache) : null });
  }));

  router.get('/analyses/:id', requireUuidParam('id'), asyncHandler(async (req, res) => {
    const row = await ownedRow(req.params.id, req.session.userId);
    res.set('Cache-Control', 'no-store');
    res.json({ analysis: analysisDto(row, cache) });
  }));

  // -------------------------------------------------------------------------
  // Stage 1: soil type + Grad-CAM
  // -------------------------------------------------------------------------

  router.post('/analyses', limiters.analysis, limiters.budgets.ai, upload.single('image'), limiters.concurrency, asyncHandler(async (req, res) => {
    if (!req.file?.buffer?.length) {
      throw badRequest('IMAGE_REQUIRED', 'Choose a soil photo to analyse.', { image: 'A JPG, PNG or WebP photo is required.' });
    }
    const normalized = await normalizeUpload(req.file.buffer);
    const id = crypto.randomUUID();
    const dir = await cache.ensureDir(id);
    const imagePath = path.join(dir, 'soil.jpg');

    try {
      await fsp.writeFile(imagePath, normalized, { mode: 0o600 });
      const soilRaw = await ml.soil({ imagePath, outputDir: dir });
      const soilResult = {
        soilType: String(soilRaw.soilType),
        confidence: Number(soilRaw.confidence),
        classId: Number(soilRaw.classId),
        probabilities: (soilRaw.probabilities || []).map((item) => ({
          soilType: String(item.soilType),
          probability: Number(item.probability),
        })),
      };
      const explanation = await ai.generate('soil', buildSoilContext(soilResult));
      const inserted = await db.query(
        `INSERT INTO analyses (id, user_id, status, soil_result, soil_explanation)
         VALUES ($1, $2, 'draft', $3::jsonb, $4::jsonb)
         RETURNING ${ANALYSIS_COLUMNS}`,
        [id, req.session.userId, JSON.stringify(soilResult), JSON.stringify(explanation)],
      );
      logger?.info({ event: 'analysis.created', analysisId: id, userId: req.session.userId, aiSource: explanation.source }, 'soil analysis created');
      res.status(201).json({ analysis: analysisDto(inserted.rows[0], cache) });
    } catch (error) {
      await cache.remove(id).catch(() => {});
      throw error;
    }
  }));

  // -------------------------------------------------------------------------
  // Stage 2: crop recommendation
  // -------------------------------------------------------------------------

  router.post(
    '/analyses/:id/crop',
    limiters.analysis,
    requireUuidParam('id'),
    validateBody(cropInputsSchema),
    limiters.budgets.ai,
    limiters.concurrency,
    asyncHandler(async (req, res) => {
      const row = await ownedRow(req.params.id, req.session.userId);
      if (!row.soil_result) {
        throw conflict('SOIL_STEP_REQUIRED', 'Start with a soil photo before recommending crops.');
      }
      const inputs = req.validated;
      const raw = await ml.crop(inputs);
      const topCrops = (raw.topCrops || []).slice(0, 5).map((item) => ({
        crop: String(item.crop),
        label: cropLabel(item.crop),
        probability: Number(item.probability),
      }));
      if (!topCrops.length) {
        throw serviceUnavailable('ML_UNAVAILABLE', 'The crop model did not return any recommendations. Please try again.');
      }
      const confidence = Number(raw.confidence ?? topCrops[0].probability);
      const cropResult = {
        recommendedCrop: topCrops[0].crop,
        recommendedCropLabel: topCrops[0].label,
        confidence,
        topCrops,
      };
      const explanation = await ai.generate('crop', buildCropContext(row, cropResult, inputs));
      const updated = await db.query(
        `UPDATE analyses
         SET crop_inputs = $3::jsonb,
             crop_result = $4::jsonb,
             crop_explanation = $5::jsonb,
             fertilizer_inputs = NULL,
             fertilizer_result = NULL,
             fertilizer_explanation = NULL,
             health_score = NULL,
             health_status = NULL,
             status = 'draft',
             completed_at = NULL,
             updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${ANALYSIS_COLUMNS}`,
        [
          req.params.id,
          req.session.userId,
          JSON.stringify(inputs),
          JSON.stringify(cropResult),
          JSON.stringify(explanation),
        ],
      );
      if (!updated.rows[0]) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
      // Re-running the crop step resets the fertilizer stage in the database, so
      // any leftover SHAP chart or PDF from the old fertilizer run must go too.
      await Promise.all([
        cache.removeFile(req.params.id, 'shap'),
        cache.removeFile(req.params.id, 'report'),
      ]).catch((error) => logger?.warn({ err: error?.message }, 'cache cleanup after crop update failed'));
      await cache.touch(req.params.id).catch(() => false);
      await saveFarmContext(req.session.userId, { cropInputs: inputs });
      logger?.info({ event: 'analysis.crop', analysisId: req.params.id, userId: req.session.userId, aiSource: explanation.source }, 'crop recommendation saved');
      res.json({ analysis: analysisDto(updated.rows[0], cache) });
    }),
  );

  // -------------------------------------------------------------------------
  // Stage 3: fertilizer + SHAP + deficiency check
  // -------------------------------------------------------------------------

  router.post(
    '/analyses/:id/fertilizer',
    limiters.analysis,
    requireUuidParam('id'),
    validateBody(fertilizerInputsSchema),
    limiters.budgets.ai,
    limiters.concurrency,
    asyncHandler(async (req, res) => {
      const row = await ownedRow(req.params.id, req.session.userId);
      if (!row.crop_result) {
        throw conflict('CROP_STEP_REQUIRED', 'Complete the crop recommendation step before the fertilizer and deficiency check.');
      }
      const inputs = req.validated;
      const features = fertilizerFeatureVector(inputs).map((value) => (typeof value === 'number' ? value : String(value)));
      const dir = await cache.ensureDir(req.params.id);
      let raw;
      try {
        raw = await ml.fertilizer({ features, outputDir: dir });
      } catch (error) {
        await cache.remove(req.params.id).catch(() => {});
        throw error;
      }

      const health = checkSoilHealth({
        nitrogen: inputs.nitrogen,
        phosphorus: inputs.phosphorus,
        potassium: inputs.potassium,
        ph: inputs.soilPh,
        organicCarbon: inputs.organicCarbon,
        moisture: inputs.moisture,
        electricalConductivity: inputs.electricalConductivity,
      });
      const result = {
        fertilizer: String(raw.fertilizer),
        confidence: Number(raw.confidence),
        topFertilizers: (raw.topFertilizers || []).map((item) => ({
          fertilizer: String(item.fertilizer),
          probability: Number(item.probability),
        })),
        topFeatures: (raw.topFeatures || []).slice(0, 10).map((item) => ({
          feature: String(item.feature),
          shapValue: Number(item.shap_value ?? item.shapValue ?? 0),
        })),
        health,
      };
      const explanation = await ai.generate('fertilizer', buildFertilizerContext(row, result, inputs));

      let updated;
      try {
        updated = await db.query(
          `UPDATE analyses
           SET fertilizer_inputs = $3::jsonb,
               fertilizer_result = $4::jsonb,
               fertilizer_explanation = $5::jsonb,
               health_score = $6,
               health_status = $7,
               status = 'complete',
               completed_at = COALESCE(completed_at, NOW()),
               updated_at = NOW()
           WHERE id = $1 AND user_id = $2
           RETURNING ${ANALYSIS_COLUMNS}`,
          [
            req.params.id,
            req.session.userId,
            JSON.stringify(inputs),
            JSON.stringify(result),
            JSON.stringify(explanation),
            health.score,
            health.status,
          ],
        );
      } catch (error) {
        await cache.removeFile(req.params.id, 'shap').catch(() => {});
        throw error;
      }
      if (!updated.rows[0]) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
      await saveFarmContext(req.session.userId, { fertilizerInputs: inputs });
      logger?.info({ event: 'analysis.fertilizer', analysisId: req.params.id, userId: req.session.userId, aiSource: explanation.source }, 'fertilizer check saved');
      res.json({ analysis: analysisDto(updated.rows[0], cache) });
    }),
  );

  // -------------------------------------------------------------------------
  // AI explanation regeneration
  // -------------------------------------------------------------------------

  router.post(
    '/analyses/:id/explanation/:stage',
    limiters.ai,
    requireUuidParam('id'),
    limiters.budgets.ai,
    asyncHandler(async (req, res) => {
      const stage = req.params.stage;
      if (!Object.prototype.hasOwnProperty.call(EXPLANATION_COLUMNS, stage)) {
        throw notFound('STAGE_NOT_FOUND', 'Unknown explanation stage.');
      }
      const row = await ownedRow(req.params.id, req.session.userId);
      let context;
      if (stage === 'soil') {
        if (!row.soil_result) throw conflict('STAGE_NOT_READY', 'Run the soil analysis first.');
        context = buildSoilContext(row.soil_result);
      } else if (stage === 'crop') {
        if (!row.crop_result || !row.crop_inputs) throw conflict('STAGE_NOT_READY', 'Run the crop recommendation first.');
        context = buildCropContext(row, row.crop_result, row.crop_inputs);
      } else {
        if (!row.fertilizer_result || !row.fertilizer_inputs) throw conflict('STAGE_NOT_READY', 'Run the fertilizer check first.');
        context = buildFertilizerContext(row, row.fertilizer_result, row.fertilizer_inputs);
      }
      const explanation = await ai.generate(stage, context);
      const column = EXPLANATION_COLUMNS[stage];
      const updated = await db.query(
        `UPDATE analyses SET ${column} = $3::jsonb, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${ANALYSIS_COLUMNS}`,
        [req.params.id, req.session.userId, JSON.stringify(explanation)],
      );
      if (!updated.rows[0]) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
      logger?.info({ event: 'analysis.explanation_regenerated', analysisId: req.params.id, stage, aiSource: explanation.source }, 'explanation regenerated');
      res.json({ analysis: analysisDto(updated.rows[0], cache) });
    }),
  );

  // -------------------------------------------------------------------------
  // Runtime artifacts (owner only, never cached by shared proxies)
  // -------------------------------------------------------------------------

  router.get(
    '/analyses/:id/artifacts/:kind',
    requireUuidParam('id'),
    asyncHandler(async (req, res) => {
      const kind = req.params.kind;
      if (!['image', 'gradcam', 'shap'].includes(kind)) {
        throw notFound('ARTIFACT_NOT_FOUND', 'That image is not available.');
      }
      const owned = await db.query('SELECT 1 FROM analyses WHERE id = $1 AND user_id = $2', [req.params.id, req.session.userId]);
      if (!owned.rows[0]) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
      const filePath = cache.getPath(req.params.id, kind);
      if (!filePath) {
        throw notFound('ARTIFACT_EXPIRED', 'This image is no longer available. Photos and charts are removed automatically after a short time.');
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Content-Disposition', 'inline');
      res.sendFile(filePath);
    }),
  );

  // -------------------------------------------------------------------------
  // Delete
  // -------------------------------------------------------------------------

  router.delete('/analyses/:id', requireUuidParam('id'), asyncHandler(async (req, res) => {
    const deleted = await db.query(
      'DELETE FROM analyses WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.session.userId],
    );
    if (!deleted.rows[0]) throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
    await cache.remove(req.params.id).catch((error) => logger?.warn({ err: error?.message }, 'cache cleanup after delete failed'));
    logger?.info({ event: 'analysis.deleted', analysisId: req.params.id, userId: req.session.userId }, 'analysis deleted');
    res.json({ success: true });
  }));

  // -------------------------------------------------------------------------
  // PDF report (existing Python generator)
  // -------------------------------------------------------------------------

  router.post('/analyses/:id/report', limiters.report, requireUuidParam('id'), limiters.concurrency, asyncHandler(async (req, res) => {
    const row = await ownedRow(req.params.id, req.session.userId);
    if (!row.fertilizer_result) {
      throw conflict('ANALYSIS_INCOMPLETE', 'Complete all three steps before downloading the report.');
    }
    const userResult = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.session.userId]);
    const user = userResult.rows[0];
    if (!user) throw notFound('ANALYSIS_NOT_FOUND', 'Account not found.');

    const dir = await cache.ensureDir(req.params.id);
    const soil = row.soil_result;
    const crop = row.crop_result;
    const fert = row.fertilizer_result;
    const health = fert.health;
    const parameters = {};
    for (const [key, value] of Object.entries(health.parameters || {})) {
      const mappedKey = key === 'organicCarbon' ? 'organic_carbon'
        : key === 'electricalConductivity' ? 'electrical_conductivity'
          : key;
      parameters[mappedKey] = {
        value: value.value,
        unit: value.unit,
        status: value.status,
        score: value.score,
      };
    }
    const gradcamPath = cache.getPath(req.params.id, 'gradcam');
    const shapPath = cache.getPath(req.params.id, 'shap');
    const completed = row.completed_at ? new Date(row.completed_at) : new Date();
    const generatedOn = `${new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
    }).format(completed)} IST`;

    const reportData = {
      farmer_name: user.full_name || 'Farmer',
      farm_name: user.farm_name || '—',
      location: user.location || '—',
      version: `SS-${req.params.id.slice(0, 8).toUpperCase()}`,
      created_at: generatedOn,
      crop_n: row.crop_inputs?.nitrogen,
      crop_p: row.crop_inputs?.phosphorus,
      crop_k: row.crop_inputs?.potassium,
      crop_ph: row.crop_inputs?.ph,
      organic_carbon: row.fertilizer_inputs?.organicCarbon,
      fertilizer_moisture: row.fertilizer_inputs?.moisture,
      electrical_conductivity: row.fertilizer_inputs?.electricalConductivity,
      soil_analysis: {
        soil_type: soil.soilType,
        confidence: soil.confidence,
        class_id: soil.classId,
        explanation_image: gradcamPath,
      },
      crop_recommendation: { crop: crop.recommendedCropLabel || crop.recommendedCrop },
      fertilizer_recommendation: {
        fertilizer: fert.fertilizer,
        confidence: fert.confidence,
        shap_image: shapPath,
        top_features: (fert.topFeatures || []).map((item) => ({ feature: item.feature, shap_value: item.shapValue })),
      },
      soil_health: {
        score: health.score,
        status: health.status,
        parameters,
        deficiencies: (health.deficiencies || []).map((item) => item.label),
        recommendations: health.recommendations,
      },
    };

    const outputPath = path.join(dir, 'report.pdf');
    await fsp.rm(outputPath, { force: true }).catch(() => {});
    await ml.report({ data: reportData, outputPath });
    const stat = await fsp.stat(outputPath).catch(() => null);
    if (!stat?.isFile()) {
      throw new AppError(500, 'REPORT_FAILED', 'The report could not be generated right now.');
    }
    logger?.info({ event: 'analysis.report', analysisId: req.params.id, userId: req.session.userId }, 'report generated');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="cropveda-report-${req.params.id.slice(0, 8)}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(outputPath);
  }));

  // -------------------------------------------------------------------------
  // Voice summary (server-composed text, Sarvam translate + TTS via sidecar)
  // -------------------------------------------------------------------------

  router.post(
    '/analyses/:id/voice',
    limiters.voice,
    requireUuidParam('id'),
    validateBody(voiceSchema),
    limiters.budgets.voice,
    asyncHandler(async (req, res) => {
      const row = await ownedRow(req.params.id, req.session.userId);
      if (!row.fertilizer_result) {
        throw conflict('ANALYSIS_INCOMPLETE', 'Complete all three steps before playing the voice summary.');
      }
      const userResult = await db.query('SELECT preferred_language FROM users WHERE id = $1', [req.session.userId]);
      const language = req.validated.language || userResult.rows[0]?.preferred_language || 'en-IN';
      const text = buildVoiceSummary(row);
      const voice = await ml.voice({ text, language });
      res.set('Cache-Control', 'no-store');
      res.json({
        audio: voice.audio,
        mimeType: 'audio/wav',
        language: voice.language || language,
        translatedText: voice.translatedText || text,
      });
    }),
  );

  return router;
}
