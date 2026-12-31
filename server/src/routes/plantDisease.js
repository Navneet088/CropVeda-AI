import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { badRequest, notFound, serviceUnavailable } from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { requireUuidParam } from '../middleware/validate.js';
import { normalizeUpload } from '../services/imageUpload.js';
import { ARTIFACT_FILES } from '../services/artifactCache.js';
import { parsePlantDiseaseLabel, plantDiseaseGuide } from '../services/plantDiseaseKnowledge.js';
import { SCAN_COLUMNS, plantScanDto, plantScanSummaryDto } from '../services/plantScanMapper.js';

const SCAN_PARAM = { code: 'SCAN_NOT_FOUND', message: 'That plant scan could not be found.' };

function normalizeModelResult(raw) {
  const invalid = () => serviceUnavailable(
    'ML_UNAVAILABLE',
    'The plant model returned an unexpected result. Please try again in a moment.',
  );
  const top = parsePlantDiseaseLabel(typeof raw?.label === 'string' ? raw.label : '');
  if (!top || !plantDiseaseGuide(top.label)) throw invalid();

  const rawList = Array.isArray(raw.predictions) && raw.predictions.length
    ? raw.predictions
    : [{ label: top.label, probability: raw.confidence }];
  const predictions = [];
  for (const item of rawList.slice(0, 5)) {
    const parsed = parsePlantDiseaseLabel(typeof item?.label === 'string' ? item.label : '');
    const probability = Number(item?.probability);
    if (!parsed || !Number.isFinite(probability)) continue;
    predictions.push({
      label: parsed.label,
      crop: parsed.crop,
      condition: parsed.condition,
      healthy: parsed.healthy,
      probability,
    });
  }
  if (!predictions.length) throw invalid();
  predictions.sort((a, b) => b.probability - a.probability);

  const rawConfidence = Number(raw.confidence);
  return {
    label: top.label,
    crop: top.crop,
    condition: top.condition,
    healthy: top.healthy,
    confidence: Number.isFinite(rawConfidence) ? rawConfidence : predictions[0].probability,
    predictions,
  };
}

function buildPlantContext(result) {
  return {
    crop: result.crop,
    condition: result.condition,
    healthy: Boolean(result.healthy),
    label: result.label,
    confidence: result.confidence,
    predictions: result.predictions.map((item) => ({
      crop: item.crop,
      condition: item.condition,
      healthy: Boolean(item.healthy),
      label: item.label,
      probability: item.probability,
    })),
    guide: plantDiseaseGuide(result.label),
  };
}

function contextFromRow(row) {
  return buildPlantContext({
    label: row.label,
    crop: row.crop,
    condition: row.condition,
    healthy: Boolean(row.healthy),
    confidence: Number(row.confidence),
    predictions: (Array.isArray(row.predictions) ? row.predictions : []).map((item) => ({
      label: String(item.label),
      crop: String(item.crop),
      condition: String(item.condition),
      healthy: Boolean(item.healthy),
      probability: Number(item.probability),
    })),
  });
}

export function createPlantDiseaseRouter({ config, db, cache, ml, ai, logger, limiters }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.upload.maxBytes, files: 1, fields: 10, parts: 12 },
  });

  // Scoped so unknown /api/* paths still reach the API 404 handler.
  router.use('/plant-disease', requireAuth);

  async function ownedRow(id, userId) {
    const result = await db.query(
      `SELECT ${SCAN_COLUMNS} FROM plant_disease_scans WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    const row = result.rows[0];
    if (!row) throw notFound(SCAN_PARAM.code, SCAN_PARAM.message);
    return row;
  }

  // -------------------------------------------------------------------------
  // Scan a leaf photo (camera capture and file upload arrive the same way)
  // -------------------------------------------------------------------------

  router.post(
    '/plant-disease',
    limiters.analysis,
    limiters.budgets.ai,
    upload.single('image'),
    limiters.concurrency,
    asyncHandler(async (req, res) => {
      const file = req.file;
      if (!file?.buffer?.length) {
        throw badRequest('IMAGE_REQUIRED', 'Choose a leaf photo to scan.', {
          image: 'A JPG, PNG or WebP photo is required.',
        });
      }
      const normalized = await normalizeUpload(file.buffer);
      const id = crypto.randomUUID();
      const dir = await cache.ensureDir(id);
      const imagePath = path.join(dir, ARTIFACT_FILES.leaf);

      try {
        await fsp.writeFile(imagePath, normalized, { mode: 0o600 });
        const raw = await ml.plantDisease({ imagePath });
        const result = normalizeModelResult(raw);
        const explanation = await ai.generate('plant_disease', buildPlantContext(result));
        const inserted = await db.query(
          `INSERT INTO plant_disease_scans
             (id, user_id, label, crop, condition, healthy, confidence, predictions, explanation)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
           RETURNING ${SCAN_COLUMNS}`,
          [
            id,
            req.session.userId,
            result.label,
            result.crop,
            result.condition,
            result.healthy,
            result.confidence,
            JSON.stringify(result.predictions),
            JSON.stringify(explanation),
          ],
        );
        logger?.info(
          { event: 'plant_scan.created', scanId: id, userId: req.session.userId, label: result.label, aiSource: explanation.source },
          'plant scan created',
        );
        res.status(201).json({ scan: plantScanDto(inserted.rows[0], cache) });
      } catch (error) {
        await cache.remove(id).catch(() => {});
        throw error;
      }
    }),
  );

  // -------------------------------------------------------------------------
  // History / retrieval
  // -------------------------------------------------------------------------

  router.get('/plant-disease/scans', asyncHandler(async (req, res) => {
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
        `SELECT id, label, crop, condition, healthy, confidence, created_at
         FROM plant_disease_scans
         WHERE user_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2 OFFSET $3`,
        [req.session.userId, limit, offset],
      ),
      db.query('SELECT COUNT(*)::int AS total FROM plant_disease_scans WHERE user_id = $1', [req.session.userId]),
    ]);
    const total = countResult.rows[0]?.total ?? 0;
    res.set('Cache-Control', 'no-store');
    res.json({
      items: listResult.rows.map(plantScanSummaryDto),
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    });
  }));

  router.get('/plant-disease/scans/:id', requireUuidParam('id', SCAN_PARAM), asyncHandler(async (req, res) => {
    const row = await ownedRow(req.params.id, req.session.userId);
    res.set('Cache-Control', 'no-store');
    res.json({ scan: plantScanDto(row, cache) });
  }));

  // -------------------------------------------------------------------------
  // AI crop care guide regeneration
  // -------------------------------------------------------------------------

  router.post(
    '/plant-disease/scans/:id/explanation',
    limiters.ai,
    requireUuidParam('id', SCAN_PARAM),
    limiters.budgets.ai,
    asyncHandler(async (req, res) => {
      const row = await ownedRow(req.params.id, req.session.userId);
      const explanation = await ai.generate('plant_disease', contextFromRow(row));
      const updated = await db.query(
        `UPDATE plant_disease_scans SET explanation = $3::jsonb, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${SCAN_COLUMNS}`,
        [req.params.id, req.session.userId, JSON.stringify(explanation)],
      );
      if (!updated.rows[0]) throw notFound(SCAN_PARAM.code, SCAN_PARAM.message);
      logger?.info(
        { event: 'plant_scan.explanation_regenerated', scanId: req.params.id, userId: req.session.userId, aiSource: explanation.source },
        'plant scan explanation regenerated',
      );
      res.set('Cache-Control', 'no-store');
      res.json({ scan: plantScanDto(updated.rows[0], cache) });
    }),
  );

  // -------------------------------------------------------------------------
  // Leaf photo (owner only, never cached by shared proxies, expires with TTL)
  // -------------------------------------------------------------------------

  router.get(
    '/plant-disease/scans/:id/photo',
    requireUuidParam('id', SCAN_PARAM),
    asyncHandler(async (req, res) => {
      const owned = await db.query(
        'SELECT 1 FROM plant_disease_scans WHERE id = $1 AND user_id = $2',
        [req.params.id, req.session.userId],
      );
      if (!owned.rows[0]) throw notFound(SCAN_PARAM.code, SCAN_PARAM.message);
      const filePath = cache.getPath(req.params.id, 'leaf');
      if (!filePath) {
        throw notFound(
          'PHOTO_EXPIRED',
          'This leaf photo is no longer available. Photos are removed automatically after a short time; the saved result and AI crop guide are still here.',
        );
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Content-Disposition', 'inline');
      res.sendFile(filePath);
    }),
  );

  // -------------------------------------------------------------------------
  // Delete
  // -------------------------------------------------------------------------

  router.delete('/plant-disease/scans/:id', requireUuidParam('id', SCAN_PARAM), asyncHandler(async (req, res) => {
    const deleted = await db.query(
      'DELETE FROM plant_disease_scans WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.session.userId],
    );
    if (!deleted.rows[0]) throw notFound(SCAN_PARAM.code, SCAN_PARAM.message);
    await cache.remove(req.params.id).catch((error) => logger?.warn({ err: error?.message }, 'cache cleanup after plant scan delete failed'));
    logger?.info({ event: 'plant_scan.deleted', scanId: req.params.id, userId: req.session.userId }, 'plant scan deleted');
    res.json({ success: true });
  }));

  return router;
}
