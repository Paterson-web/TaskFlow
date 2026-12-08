export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch(path, options = {}) {
  const { headers, body, ...rest } = options;
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...rest,
  });

  if (response.status === 204) {
    return null;
  }

  let data = null;
  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType.includes('application/json') || typeof response.json === 'function') {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errPayload = data?.error;
    throw new ApiError(
      response.status,
      errPayload?.code || 'UNKNOWN_ERROR',
      errPayload?.message || `Erreur HTTP ${response.status}`,
      errPayload?.details
    );
  }

  return data;
}

export function getHealth() {
  return apiFetch('/api/health');
}
