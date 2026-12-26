import { useEffect, useState } from 'react';
import { getHealth } from '../api/client';

const HEALTH_POLL_INTERVAL_MS = 30_000;

export function HealthBadge() {
  const [state, setState] = useState({ status: 'loading', version: null, db: null });

  useEffect(() => {
    let active = true;

    async function check() {
      try {
        const data = await getHealth();
        if (!active) return;
        if (data?.status === 'ok') {
          setState({ status: 'ok', version: data.version || null, db: data.db || 'up' });
        } else {
          setState({ status: 'down', version: data?.version || null, db: 'down' });
        }
      } catch {
        if (!active) return;
        setState({ status: 'down', version: null, db: 'down' });
      }
    }

    check();
    const timer = setInterval(check, HEALTH_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <span className="health-badge health-badge--loading" role="status" aria-live="polite">
        <span className="health-dot" aria-hidden="true" />
        Vérification…
      </span>
    );
  }

  const isOk = state.status === 'ok';
  return (
    <span
      className={`health-badge ${isOk ? 'health-badge--ok' : 'health-badge--down'}`}
      role="status"
      aria-live="polite"
      title={state.version ? `Version : ${state.version}` : undefined}
    >
      <span className="health-dot" aria-hidden="true" />
      <span>{isOk ? 'Système opérationnel' : 'Service indisponible'}</span>
      {isOk && state.version ? <code className="health-version">{state.version}</code> : null}
    </span>
  );
}
