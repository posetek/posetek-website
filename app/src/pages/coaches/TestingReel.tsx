import { useEffect, useRef, useState } from "react";
import finishing from "./media/finishing.mp4?url";
import finishingPoster from "./media/finishing.jpg?url";
import sprint from "./media/sprint.mp4?url";
import sprintPoster from "./media/sprint.jpg?url";
import { useMarketingActivity } from "../home/marketing-activity";
import { MarketingClip, PlayerClip } from "../home/PlayersMedia";
import { POSE_EDGES } from "../home/pitch/pose-model";
import recordings from "../home/movement/recorded-movement.json";

const stations = [
  { name: "Technique Lab", key: "shooting", label: "Ball speed",
    detail: "Test passing, dribbling and shooting. Replay a strike to see foot placement and ball speed." },
  { name: "Ball Mastery", key: "mastery", label: "Workout score",
    detail: "Count touches with both feet. In this seven-drill workout, the player completed 101 toe taps." },
  { name: "Athletic Performance", key: "sprint", label: "Top speed",
    detail: "Measure speed, agility and power. This sample sprint took 2.48 seconds and peaked at 12.5 mph." },
] as const;

const links = POSE_EDGES.filter(([from]) => from >= 11);
const results = stations.map(station => {
  // The sample set comes from the same score screen shown on Players.
  if (station.key === "mastery") return { ...station, value: "93", unit: "/ 100" };
  const rep = recordings.sequences.find(item => item.key === station.key)!;
  const heights = rep.frames.flat().map(point => point[1]);
  const top = Math.min(...heights), height = Math.max(...heights) - top;
  const [value, unit] = rep.metrics[0][1].split(" ");
  return { ...station, rep, top, height, value, unit };
});

type Playback = Extract<typeof results[number], { rep: unknown }>;
function Wireframe({ result, running }: { result: Playback; running: boolean }) {
  const { rep, height, top } = result;
  const [frame, setFrame] = useState(rep.previewFrame ?? 0);
  const playhead = useRef(0);
  useEffect(() => {
    if (!running) return;
    const fps = rep.fps ?? recordings.fps;
    // Slow short reps down for inspection, without interpolating landmarks.
    const rate = Math.min(fps, rep.frames.length / 4);
    let previous: number | undefined;
    let animation = 0;
    const advance = (now: number) => {
      playhead.current += (now - (previous ?? now)) * rate / 1000;
      previous = now;
      setFrame(Math.floor(playhead.current) % rep.frames.length);
      animation = requestAnimationFrame(advance);
    };
    animation = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animation);
  }, [running, rep]);

  // Follow the hips horizontally. Keep the full rep's vertical scale and
  // camera aspect ratio, including the recorded ball's position and size.
  const pose = rep.frames[frame];
  const center = (pose[23][0] + pose[24][0]) / 2;
  const scale = 220 / height;
  const x = (value: number) => 150 + (value - center) * scale * (rep.sourceAspectRatio ?? recordings.sourceAspectRatio);
  const y = (value: number) => 38 + (value - top) * scale;
  const ball = rep.ball?.[frame];

  return <svg className="club-pose" viewBox="0 0 300 300" fill="none" aria-hidden="true">
    <path d="M18 48V26h22m220 0h22v22M18 252v22h22m220 0h22v-22" stroke="#ffffff50" />
    <path d="M18 260H282" stroke="#ffffff40" strokeDasharray="3 5"/>
    <g strokeLinecap="round">
      {links.map(([a, b]) => <line key={a + "-" + b}
        x1={x(pose[a][0])} y1={y(pose[a][1])} x2={x(pose[b][0])} y2={y(pose[b][1])}
        stroke={a % 2 ? "#bcfa69" : "#bcf2da"} strokeWidth={b >= 17 && b <= 22 || b > 28 ? 1.35 : 2.5} />)}
      <path d={`M${x(pose[0][0])} ${y(pose[0][1])} L${x((pose[11][0]+pose[12][0])/2)} ${y((pose[11][1]+pose[12][1])/2)}`} stroke="#bcf2da" strokeWidth="2" />
    </g>
    {pose.map(([px, py], i) => (i === 0 || i >= 11) && <circle key={i} cx={x(px)} cy={y(py)}
      r={i === 0 ? 10 : i >= 17 && i <= 22 || i > 28 ? 1.6 : 3.2}
      fill={i === 0 ? "#163e2c" : "#f7ffef"} stroke={i === 0 ? "#c4fc85" : "none"} strokeWidth="2.4" />)}
    {ball && <circle cx={x(ball.x)} cy={y(ball.y)} r={ball.radius * scale} fill="#eaffc9" />}
  </svg>;
}

export function TestingReel({ filmOpen }: { filmOpen: boolean }) {
  const host = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [paused, setPaused] = useState(false);
  const active = useMarketingActivity();
  const running = active && visible && !filmOpen && !reduced && !paused;
  const current = results[index];
  const clipPaused = filmOpen || paused;

  useEffect(() => {
    if (!host.current || typeof IntersectionObserver === "undefined") return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(motion.matches);
    update();
    motion.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!running || !automatic) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % results.length), 8000);
    return () => window.clearInterval(timer);
  }, [running, automatic]);

  return <figure className="players-reel club-reel" ref={host} aria-label="Team testing examples" aria-roledescription="carousel">
    <div className="players-split" key={current.key}>
      {current.key === "shooting" && <MarketingClip media={[finishing, finishingPoster, "An Applied Soccer Lab player takes a shot on goal."]} paused={clipPaused} />}
      {current.key === "sprint" && <MarketingClip media={[sprint, sprintPoster, "An athlete accelerates from the starting line on the field."]} paused={clipPaused} />}
      {current.key === "mastery" && <PlayerClip name="toeTaps" paused={clipPaused} />}
      <div className="club-measure">
        <span>Sample result</span>
        {current.key === "mastery"
          ? <div className="club-counter"><PlayerClip name="reps" paused={clipPaused} /></div>
          : <Wireframe result={current} running={running} />}
        <div><strong>{current.value} <small>{current.unit}</small></strong><span>{current.label}</span></div>
      </div>
    </div>
    <div className="club-stations" role="group" aria-label="Choose a test">
      {results.map(({ name }, i) => <button type="button" key={name} aria-pressed={i === index}
        onClick={() => { setAutomatic(false); setPaused(false); setIndex(i); }}>{name}</button>)}
      {!reduced && <button type="button" className="club-cycle" aria-label={paused ? "Play testing examples" : "Pause testing examples"}
        onClick={() => { setAutomatic(paused); setPaused(!paused); }}>
        <svg viewBox="0 0 18 18" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d={!paused ? "M4 2h3v14H4zM11 2h3v14h-3z" : "M4 2l12 7-12 7z"}/>
        </svg>
      </button>}
    </div>
    <figcaption aria-live={automatic && !reduced ? "off" : "polite"}>
      <p>{current.detail}</p>
      <a className="button-text" href="/#tests">Explore performance testing <span aria-hidden="true">↗</span></a>
    </figcaption>
  </figure>;
}
