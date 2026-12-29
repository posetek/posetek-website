import { useState } from "react";
import { PlayerClip } from "../home/PlayersMedia";
import { athletic, mastery, technique } from "../home/testing-stations";

type Clip = typeof mastery[number]["field"] | typeof athletic[number]["clip"] | typeof technique[number]["clip"];
type Direction = "higher" | "lower" | "neutral";

// Prior figures illustrate a retest. Current measurements come from the Players
// workout report (players-media/score.jpg) and the recorded station results.
function metric(label: string, before: number, result: string, direction: Direction, clip?: Clip) {
  const now = parseFloat(result);
  const precision = result.match(/\.(\d+)/)?.[1].length ?? 0;
  const unit = result.replace(/^[\d.]+\s*/, "");
  const delta = now - before;
  const change = (delta > 0 ? "+" : delta < 0 ? "−" : "") + Math.abs(delta).toFixed(precision);
  const percent = (Math.abs(delta) / before * 100).toFixed(1);
  const trend = direction === "neutral" || delta === 0 ? "neutral"
    : (direction === "higher") === (delta > 0) ? "improved" : "declined";
  return { label, before: before.toFixed(precision), now: now.toFixed(precision), unit, change, percent, trend, clip };
}

const [shot, pass, dribble] = technique;
const [vertical, broad, sprint, turn] = athletic;
const release = metric("Touch to pass", 0.86, pass.metrics[1][1], "lower", pass.clip);
const stations = [
  {
    title: "Ball Mastery", kind: "mastery",
    rows: [
      metric("Overall score", 89, "93", "higher"),
      metric(mastery[0].title, 94, "101", "higher", mastery[0].field),
      metric(mastery[1].title, 48, "52", "higher", mastery[1].field),
      metric(mastery[2].title, 31, "35", "higher", mastery[2].field),
      metric("Outside circles", 14, "16", "higher"),
      metric("Pull-push forward", 36, "39", "higher"),
      metric("V-pull open", 37, "37", "higher"),
      metric("L-drag turn", 18, "20", "higher"),
    ],
  },
  {
    title: "Technique Lab", kind: "technique",
    rows: [
      metric("Shot speed", 16.10, shot.metrics[0][1], "higher", shot.clip),
      metric("Knee at strike", 69.2, shot.metrics[1][1], "neutral", shot.clip),
      metric("Hip at strike", 53.1, shot.metrics[2][1], "neutral", shot.clip),
      metric("Pass speed", 16.85, pass.metrics[0][1], "higher", pass.clip),
      release,
      metric("Pass touches", 2, pass.metrics[2][1], "neutral", pass.clip),
      metric("Dribble course", 4.40, dribble.metrics[2][1], "lower", dribble.clip),
      metric("Median speed", 2.1, dribble.metrics[0][1], "higher", dribble.clip),
      metric("Dribble touches", 8, dribble.metrics[1][1], "neutral", dribble.clip),
    ],
  },
  {
    title: "Athletic Performance", kind: "athletic",
    rows: [
      metric(vertical.title, 46.2, vertical.result, "higher", vertical.clip),
      metric(broad.title, 2.28, broad.result, "higher", broad.clip),
      metric(sprint.title, 2.78, sprint.result, "lower", sprint.clip),
      metric(turn.title, 5.61, turn.result, "lower", turn.clip),
    ],
  },
];

type Measurement = ReturnType<typeof metric>;
type RecordedMetric = Measurement & { clip: Clip };

function hasClip(row: Measurement): row is RecordedMetric {
  return row.clip !== undefined;
}

function comparison(row: Measurement) {
  if (row.change === "0") return "No change";
  if (row.unit === "°" || row.trend === "neutral") return row.change + row.unit + " vs last time";
  const word = row.unit === "s" ? (row.trend === "improved" ? "less time" : "more time")
    : row.unit === "cm" ? "higher" : row.unit === "m" ? "farther" : row.unit === "m/s" ? "faster" : "more";
  return row.percent + "% " + word;
}

function StationReport({ station, paused }: { station: typeof stations[number]; paused: boolean }) {
  const recorded = station.rows.filter(hasClip);
  const [selected, setSelected] = useState(recorded[0]);
  const [pinned, setPinned] = useState(false);
  const clips = [...new Set(recorded.map(row => row.clip))];
  const position = clips.indexOf(selected.clip);

  function select(row: RecordedMetric) {
    setPinned(row !== selected || !pinned);
    setSelected(row);
  }

  return <section className="club-station" aria-label={station.title} data-station={station.kind}>
    <h3>{station.title}</h3>
    <figure className="club-replay">
      <PlayerClip key={selected.clip} name={selected.clip} paused={paused} loop={pinned} onEnded={() => {
        const next = clips[(position + 1) % clips.length];
        setSelected(recorded.find(row => row.clip === next) ?? recorded[0]);
      }} />
      <figcaption>
        <span>{selected.label}</span>
        <strong>{selected.now}<small>{selected.unit || (selected.clip === "toeTaps" ? "touches" : selected.clip === "rolls" ? "rolls" : "reps")}</small></strong>
        <span data-trend={selected.trend}>{comparison(selected)}</span>
        <span className="club-replay-index" aria-hidden="true">
          {clips.map((clip, i) => <i key={clip} data-current={i === position} />)}
        </span>
      </figcaption>
    </figure>
    <table aria-label={station.title + " results"}>
      <thead><tr><th scope="col">{station.kind === "mastery" ? "Drill" : "Metric"}</th>
        <th scope="col">Last time</th><th scope="col">This time</th><th scope="col">Change</th>
      </tr></thead>
      <tbody>{station.rows.map(row =>
        // The whole row selects its replay. The button's own click, from a pointer
        // or the keyboard, bubbles here; no stretched layer sits over the row.
        <tr key={row.label} data-current={selected === row} data-trend={row.trend}
          onClick={hasClip(row) ? () => select(row) : undefined}>
          <th scope="row">{hasClip(row)
            ? <button type="button" aria-pressed={pinned && selected === row}>
              <svg width="7" height="9" viewBox="0 0 7 9" fill="currentColor" aria-hidden="true"><path d="M0 0v9l7-4.5Z"/></svg>
              <span>{row.label}</span>
            </button>
            : row.label}
            {station.kind === "athletic" && <span className="club-distance" aria-hidden="true">
              <i style={{ width: Number(row.before) / Math.max(+row.before, +row.now) * 100 + "%" }} />
              <i style={{ width: Number(row.now) / Math.max(+row.before, +row.now) * 100 + "%" }} />
            </span>}
          </th>
          <td>{row.before}</td>
          <td>{row.now}{row.unit && <small>{row.unit}</small>}</td>
          <td>{row.change}</td>
        </tr>
      )}</tbody>
    </table>
  </section>;
}

export function Retesting({ paused }: { paused: boolean }) {
  const [stopped, setStopped] = useState(false);
  return <div className="club-results">
    <div className="club-report-bar">
      <span>Player progress · Illustrative results</span>
      <button type="button" onClick={() => setStopped(!stopped)}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path d={stopped ? "M3 1l11 7-11 7Z" : "M3 1h3v14H3zM10 1h3v14h-3z"} />
        </svg>{stopped ? "Play replays" : "Pause replays"}
      </button>
    </div>
    <div className="club-station-grid">
      {stations.map(station => <StationReport key={station.title} station={station} paused={stopped || paused} />)}
    </div>
    <div className="club-focus">
      <h3>New focus area</h3>
      <p><strong>First touch.</strong> Releasing the pass took {release.change.slice(1)} seconds longer. Receive into space and pass on the next touch.</p>
    </div>
  </div>;
}
