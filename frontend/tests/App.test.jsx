import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import App from '../src/App';
import * as client from '../src/api/client';

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('affiche le titre TaskFlow et l état du système', async () => {
    vi.spyOn(client, 'getHealth').mockResolvedValue({
      status: 'ok',
      db: 'up',
      version: 'local',
      uptime: 10,
    });

    render(<App />);

    expect(screen.getByRole('heading', { name: 'TaskFlow' })).toBeInTheDocument();
    expect(screen.getByText(/Squelette de bout en bout actif/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Système opérationnel')).toBeInTheDocument();
    });
  });
});
