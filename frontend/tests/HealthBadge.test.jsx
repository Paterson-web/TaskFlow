import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { HealthBadge } from '../src/components/HealthBadge';
import * as client from '../src/api/client';

describe('components/HealthBadge (EF-16)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('affiche la pastille verte Système opérationnel quand /api/health répond ok', async () => {
    vi.spyOn(client, 'getHealth').mockResolvedValue({
      status: 'ok',
      db: 'up',
      version: 'sha-123456',
      uptime: 5,
    });

    render(<HealthBadge />);
    expect(screen.getByText(/Vérification/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Système opérationnel')).toBeInTheDocument();
    });
    expect(screen.getByText('sha-123456')).toBeInTheDocument();
  });

  test('affiche Service indisponible si la requête échoue ou répond degraded', async () => {
    vi.spyOn(client, 'getHealth').mockRejectedValueOnce(new Error('network error'));

    render(<HealthBadge />);

    await waitFor(() => {
      expect(screen.getByText('Service indisponible')).toBeInTheDocument();
    });
  });

  test('interroge /api/health toutes les 30 secondes', async () => {
    vi.useFakeTimers();
    const spy = vi
      .spyOn(client, 'getHealth')
      .mockResolvedValue({ status: 'ok', db: 'up', version: 'local', uptime: 1 });

    render(<HealthBadge />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(spy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
