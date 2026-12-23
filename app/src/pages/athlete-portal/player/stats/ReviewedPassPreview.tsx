import { useEffect, useState } from 'react';
import RepStage from './RepStage';
import type { RepReplay } from './rep-sequence';
import { createRoot } from 'react-dom/client';
import { demoSource } from './reviewed-demo';
import StationStats from './StationStats';
import '../player.css';
import './stats.css';

export function ReviewedJump() {
  const [replay, setReplay] = useState<RepReplay>();
  const [height, setHeight] = useState<number>();
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    demoSource().then(source => source.jump(h => { if (active) setHeight(h); }))
      .then(value => { if (active) setReplay(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);
  return <>
    <span className="stats-caption">Reviewed demo · Attempt 1</span>
    <section className="stats-pose athletic-review">
      <div className="stats-pose-head"><h3>Vertical jump</h3></div>
      {replay ? <RepStage replay={replay} label="Vertical jump" pausedAtPeak /> : <>
        {height && <strong>{(height * 100).toFixed(1)} cm</strong>}
        {failed ? <button type="button" className="stats-text-button" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Jump recording unavailable · Retry</button>
          : <p role="status">Loading vertical jump…</p>}
      </>}
    </section>
  </>;
}

if (import.meta.env.DEV) {
  const drill = new URLSearchParams(location.search).get('drill');
  createRoot(document.getElementById('root')!).render(
    <div className="pt-player" style={{ backgroundAttachment: 'scroll' }}>
      <main className="stats-page" style={{ margin: 'auto', maxWidth: 1080, padding: '16px' }}>
        <header>
          <h1 style={{ margin: '0 0 6px' }}>Stats</h1>
          <span className="stats-subheadline">Local preview · Demo athlete</span>
        </header>
        <StationStats playerId="demo-player" active demo={demoSource} athleticResults={drill === 'athletic'} initialDrill={drill === 'dribbling' || drill === 'shooting' || drill === 'mastery' ? drill : 'passing'}>
          <ReviewedJump />
        </StationStats>
      </main>
    </div>,
  );
}
