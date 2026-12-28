import { useState } from "react";
import { PlayersScene } from "../home/PlayersMedia";
import { TestReel } from "../home/PlayersTesting";
import { athletic, mastery, technique } from "../home/testing-stations";

const stations = ["Ball Mastery", "Technique Lab", "Athletic Performance"] as const;

export function TestingReel({ filmPlaying }: { filmPlaying: boolean }) {
  const [station, setStation] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const [paused, setPaused] = useState(false);
  const [drill, setDrill] = useState(0);
  const stopped = paused || filmPlaying;

  function advance() {
    if (station === 0 && drill + 1 < mastery.length) {
      setDrill(drill + 1);
      return;
    }
    setDrill(0);
    if (automatic) setStation((station + 1) % stations.length);
  }

  return <figure className="players-reel club-reel" aria-roledescription="carousel" aria-label="Team testing at Applied Soccer Lab">
    {station === 0
      ? <PlayersScene scene={mastery[drill]} onEnded={advance} paused={stopped}
          onNext={() => { setAutomatic(false); setPaused(false); setDrill((drill + 1) % mastery.length); }} />
      : <div key={station} id={station === 1 ? "technique" : "athletics"}>
        <TestReel drills={station === 1 ? technique : athletic} paused={stopped} onCycle={advance} />
      </div>}
    <div className="club-stations" role="group" aria-label="Choose a test">
      {stations.map((name, i) => <button type="button" key={name} aria-pressed={i === station}
        onClick={() => { setAutomatic(false); setPaused(false); setDrill(0); setStation(i); }}>{name}</button>)}
      <button type="button" className="club-cycle" aria-label={paused ? "Play testing examples" : "Pause testing examples"}
        onClick={() => { setAutomatic(paused); setPaused(!paused); }}>
        <svg viewBox="0 0 18 18" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d={!paused ? "M4 2h3v14H4zM11 2h3v14h-3z" : "M4 2l12 7-12 7z"}/>
        </svg>
      </button>
    </div>
    <a className="button-text" href="/performance-tests/">Explore performance tests <span aria-hidden="true">↗</span></a>
  </figure>;
}
