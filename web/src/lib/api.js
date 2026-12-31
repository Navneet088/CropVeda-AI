let csrfToken = null;
let refreshHandler = null;
let sessionExpiredHandler = null;

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export function setRefreshHandler(handler) {
  refreshHandler = handler;
}

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = handler;
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', fields = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields || null;
  }
}

function buildUrl(path) {
  return path.startsWith('/api') ? path : `/api${path}`;
}

async function parseError(response) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const error = payload?.error;
  return new ApiError(error?.message || `The request failed (${response.status}). Please try again.`, {
    status: response.status,
    code: error?.code || 'REQUEST_FAILED',
    fields: error?.fields || null,
  });
}

export async function apiRequest(
  path,
  { method = 'GET', body, formData, signal, responseType = 'json', retry = true } = {},
) {
  const headers = { Accept: responseType === 'blob' ? '*/*' : 'application/json' };
  const isSafe = method === 'GET' || method === 'HEAD';
  if (!isSafe && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Could not reach the server. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (!response.ok) {
    const apiError = await parseError(response);
    if (apiError.code === 'CSRF_TOKEN_INVALID' && retry && refreshHandler) {
      try {
        await refreshHandler();
        return await apiRequest(path, { method, body, formData, signal, responseType, retry: false });
      } catch {
        throw apiError;
      }
    }
    if (apiError.status === 401 && apiError.code === 'UNAUTHENTICATED' && sessionExpiredHandler) {
      sessionExpiredHandler();
    }
    throw apiError;
  }

  if (response.status === 204) return null;
  if (responseType === 'blob') return response.blob();
  return response.json();
}

export function artifactUrl(analysisId, kind) {
  return `/api/analyses/${analysisId}/artifacts/${kind}`;
}

export function plantPhotoUrl(scanId) {
  return `/api/plant-disease/scans/${scanId}/photo`;
}
