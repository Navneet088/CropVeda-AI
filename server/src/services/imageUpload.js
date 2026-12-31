import sharp from 'sharp';
import { AppError, badRequest, unsupportedMedia } from '../errors.js';

export const MAX_IMAGE_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * Validate an uploaded JPG/PNG/WebP buffer and normalise it to a bounded JPEG.
 * Shared by soil photo uploads and plant leaf scans so both enforce the same
 * format, dimension and pixel-count rules before any ML call or disk write.
 */
export async function normalizeUpload(buffer) {
  try {
    const meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error', animated: false }).metadata();
    if (!ACCEPTED_FORMATS.has(meta.format)) {
      throw unsupportedMedia('UNSUPPORTED_IMAGE', 'Upload a JPG, PNG or WebP photo.');
    }
    if (!meta.width || !meta.height || meta.width < 32 || meta.height < 32) {
      throw badRequest('IMAGE_TOO_SMALL', 'The photo is too small to analyse. Use an image at least 32 pixels wide and high.');
    }
    if (meta.width > 12000 || meta.height > 12000) {
      throw badRequest('IMAGE_TOO_LARGE', 'The photo dimensions are too large. Use an image up to 12000 pixels per side.');
    }
    return await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error', animated: false })
      .rotate()
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 88, chromaSubsampling: '4:2:0' })
      .toBuffer();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unsupportedMedia('UNSUPPORTED_IMAGE', 'That file is not a readable JPG, PNG or WebP photo.');
  }
}
