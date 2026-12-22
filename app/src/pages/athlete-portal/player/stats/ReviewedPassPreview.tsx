import { createRoot } from 'react-dom/client';
import { demoSource } from './reviewed-demo';
import StationStats from './StationStats';
import '../player.css';
import './stats.css';

if (import.meta.env.DEV) {
  createRoot(document.getElementById('root')!).render(
    <div className="pt-player" style={{ backgroundAttachment: 'scroll' }}>
      <main className="stats-page" style={{ margin: 'auto', maxWidth: 1080, padding: '16px' }}>
        <header>
          <h1 style={{ margin: '0 0 6px' }}>Stats</h1>
          <span className="stats-subheadline">Local preview · Demo athlete</span>
        </header>
        <StationStats playerId="demo-player" active demo={demoSource}>
          <p>No athletic tests in this local event.</p>
        </StationStats>
      </main>
    </div>,
  );
}
