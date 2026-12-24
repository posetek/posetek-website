import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { MyPlayers } from '../../src/pages/coach-view/MyPlayers';
import { CoachReviewShell, CoachTrainingSummary } from '../../src/pages/athlete-portal/player/CoachReview';
import StationStats from '../../src/pages/athlete-portal/player/stats/StationStats';
import '../../src/pages/athlete-portal/player/stats/stats.css';
import { players } from './sample.mjs';

export function Preview() {
  const [tab, setTab] = useState('stats');
  const id = new URLSearchParams(location.search).get('player');
  const player = players.find(entry => entry.id === id);
  if (!player) return <div className="track-notes coach-profiles">
    <main>
      {id && <p role="alert">This profile is unavailable.</p>}
      <MyPlayers teamName={import.meta.env.VITE_PREVIEW_TEAM || 'Sample team'} players={players} />
    </main>
  </div>;
  return <CoachReviewShell name={player.name} orgId="sample" teamId="example" tab={tab} onTab={setTab}>
    {tab === 'stats' ? <div className="stats-page">
      <StationStats playerId={player.id} athleticResults={false} timeZone="UTC">
        <p className="stats-caption">No athletic tests recorded for this player.</p>
      </StationStats>
    </div> : <CoachTrainingSummary plans={[]} logs={[]} sessions={[]} published={[]} />}
  </CoachReviewShell>;
}
createRoot(document.getElementById('root')).render(<MemoryRouter><Preview /></MemoryRouter>);
