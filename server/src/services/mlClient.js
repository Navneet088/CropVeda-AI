import { AppError, badRequest, serviceUnavailable } from '../errors.js';

export function createMlClient({ config, logger, fetchImpl = globalThis.fetch }) {
  const baseUrl = config.ml.url;
  const headers = {
    'Content-Type': 'application/json',
    'X-Internal-Token': config.ml.internalToken,
  };

  async function post(path, body, timeoutMs = config.ml.requestTimeoutMs) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      logger?.error({ path, err: error?.message }, 'ML sidecar is unreachable');
      throw serviceUnavailable('ML_UNAVAILABLE', 'The prediction service is temporarily unavailable. Please try again in a moment.');
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      logger?.error({ path, status: response.status, upstreamCode: data?.error?.code }, 'ML sidecar request failed');
      if (response.status === 422) {
        throw badRequest('INVALID_ANALYSIS_INPUT', 'Some analysis inputs were rejected by the prediction service.');
      }
      if (path === '/voice') {
        if (response.status === 503 || data?.error?.code === 'VOICE_UNAVAILABLE') {
          throw new AppError(503, 'VOICE_UNAVAILABLE', 'Voice summaries are not configured on this server.');
        }
        throw new AppError(502, 'VOICE_FAILED', 'The voice service could not generate audio right now. Please try again later.');
      }
      if (path === '/report') {
        throw new AppError(500, 'REPORT_FAILED', 'The report could not be generated right now.');
      }
      if (path === '/plant-disease' && (response.status === 503 || data?.error?.code === 'PLANT_MODEL_UNAVAILABLE')) {
        throw serviceUnavailable(
          'PLANT_MODEL_UNAVAILABLE',
          'Plant disease detection is not available on this server right now. Soil, crop and fertilizer checks still work.',
        );
      }
      throw serviceUnavailable('ML_UNAVAILABLE', 'The prediction service could not complete this request. Please try again.');
    }
    return data;
  }

  return {
    async soil({ imagePath, outputDir }) {
      return post('/soil', { image_path: imagePath, output_dir: outputDir });
    },
    async crop(features) {
      return post('/crop', { features });
    },
    async fertilizer({ features, outputDir }) {
      return post('/fertilizer', { features, output_dir: outputDir });
    },
    async plantDisease({ imagePath }) {
      return post('/plant-disease', { image_path: imagePath });
    },
    async report({ data, outputPath }) {
      return post('/report', { data, output_path: outputPath });
    },
    async voice({ text, language }) {
      return post('/voice', { text, language }, Math.min(config.ml.requestTimeoutMs, 60000));
    },
    async health() {
      try {
        const response = await fetchImpl(`${baseUrl}/health`, { signal: AbortSignal.timeout(2000) });
        if (!response.ok) return false;
        const data = await response.json();
        return data?.ok === true;
      } catch {
        return false;
      }
    },
  };
}
