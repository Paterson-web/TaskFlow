import { HealthBadge } from './components/HealthBadge';
import './App.css';

export function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            TF
          </span>
          <div>
            <h1>TaskFlow</h1>
            <p className="brand-subtitle">Gestionnaire de tâches collaboratif</p>
          </div>
        </div>
        <HealthBadge />
      </header>

      <main className="app-main">
        <section className="status-card" aria-labelledby="skeleton-title">
          <h2 id="skeleton-title">Squelette de bout en bout actif</h2>
          <p>
            L&apos;interface React 19 communique avec l&apos;API Node.js 24 et PostgreSQL 16 via le
            reverse proxy Nginx non-privilégié.
          </p>
          <ul className="milestone-list">
            <li>
              <strong>Jalon 1 :</strong> Sonde <code>/api/health</code>, migrations versionnées,
              conteneurs multi-stage et pipeline CI.
            </li>
            <li>
              <strong>Prochaines étapes :</strong> Déploiement continu (Jalon 2), authentification
              et projets partagés (Jalons 3 à 5).
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}

export default App;
