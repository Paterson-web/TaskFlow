import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, apiFetch, getHealth } from '../src/api/client';

describe('api/client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('getHealth appelle /api/health et retourne le JSON', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ status: 'ok', db: 'up', version: 'local', uptime: 12 }),
    });

    const data = await getHealth();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({ credentials: 'same-origin' })
    );
    expect(data).toEqual({ status: 'ok', db: 'up', version: 'local', uptime: 12 });
  });

  test('apiFetch retourne null sur 204 No Content', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 204,
      headers: { get: () => '' },
    });

    const res = await apiFetch('/api/auth/logout', { method: 'POST' });
    expect(res).toBeNull();
  });

  test('apiFetch envoie un corps JSON et lève ApiError structurée en cas d erreur', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      headers: { get: () => 'application/json' },
      json: async () => ({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Données invalides.',
          details: [{ field: 'title', issue: 'too_short' }],
        },
      }),
    });

    await expect(
      apiFetch('/api/test', { method: 'POST', body: { title: 'ab' } })
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Données invalides.',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ title: 'ab' }),
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      })
    );
  });

  test('apiFetch gère les réponses d erreur non JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 502,
      headers: { get: () => 'text/plain' },
      json: async () => {
        throw new Error('not json');
      },
    });

    await expect(apiFetch('/api/health')).rejects.toBeInstanceOf(ApiError);
  });
});
