import { useEffect, useRef, useState } from "react";
import { useMarketingActivity } from "./marketing-activity";
import { ClubEnquiry } from "../coaches/ClubEnquiry";

// The field schedule includes handoffs between stations.
const circuit = [
  { name: "Athletic", minutes: 3, summary: "Sprint speed and acceleration, jump height and distance, turn splits, shot speed and kicking foot." },
  { name: "Ball Mastery", minutes: 2, summary: "Reps, set length and pace for each drill." },
  { name: "Technique Lab", minutes: 4, summary: "3D movement, strike angles, speed, accuracy, touches, release time, course time and path efficiency." },
];
const minutes = circuit.reduce((sum, station) => sum + station.minutes, 0);

// The Club Platform film, scene 3. Keep its moving practice formation,
// passing pattern and two staggered trips, with the stations stacked for phones.
type Point = [number, number];
const ease = (x: number) => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
const mix = (a: Point, b: Point, f: number) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const testers = [5, 9];
const practice = Array.from({ length: 14 }, (_, i) => i).filter(i => !testers.includes(i));
function home(i: number, t: number): Point {
  const row = Math.floor(i / 4);
  return [
    51 + (i % 4) * 44 + (row % 2) * 16 + 10 * Math.sin(.9 * t + i * 1.7) + 6 * Math.sin(1.7 * t + i),
    108 + row * 55 + 10 * Math.cos(.8 * t + i * 2.3) + 5 * Math.sin(1.3 * t + i * .7),
  ];
}

const stops: Point[] = [[340, 83], [439, 207], [423, 332]];
function trip(player: number, seconds: number, minute: number) {
  const origin = home(player, seconds);
  const [first, second] = circuit;
  const stage = minute < first.minutes ? 0 : minute < first.minutes + second.minutes ? 1 : 2;
  const time = minute - [0, first.minutes, first.minutes + second.minutes][stage];
  const stop = stops[stage];
  const from = stage === 0 ? origin : stops[stage - 1];
  // Move along the touchline between tests, clear of the station titles.
  if (minute > minutes - .5) {
    const progress = (minute - minutes + .5) * 2;
    const exit: Point = [231, stop[1]];
    return { station: -1, position: progress < .5
      ? mix(stop, exit, ease(progress * 2)) : mix(exit, origin, ease(progress * 2 - 1)) };
  }
  if (time < .5) {
    const exit: Point = [231, from[1]], entry: Point = [231, stop[1]];
    const progress = time * 6;
    return { station: -1, position: progress < 1 ? mix(from, exit, ease(progress))
      : progress < 2 ? mix(exit, entry, ease(progress - 1)) : mix(entry, stop, ease(progress - 2)) };
  }
  const position = stage === 0 ? mix(stop, [570, stop[1]], ease(1 - Math.abs((time - .5) / 1.25 - 1))) : stop;
  return { position, station: stage };
}

function Phone({ x, y, angle, reach }: { x: number; y: number; angle: number; reach: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d={`M0 0 ${reach} -32V32Z`} fill="url(#camera-beam)" />
    <rect x="-6" y="-12" width="12" height="24" rx="3" fill="#0a211a" stroke="#c6eee0" strokeWidth="2.5" />
    <circle cy="-6" r="2" fill="#c6eee0" />
  </g>;
}

function FieldSetup() {
  return <>
    <defs>
      <linearGradient id="camera-beam">
        <stop stopColor="#98d6ff" stopOpacity=".45" /><stop offset="1" stopColor="#98d6ff" stopOpacity=".06" />
      </linearGradient>
      <clipPath id="technique-area"><rect x="300" y="300" width="286" height="72" /></clipPath>
      <pattern id="goal-net" width="6" height="6" patternUnits="userSpaceOnUse">
        <path d="M6 0H0V6" stroke="#fff" strokeWidth="1" fill="none" />
      </pattern>
    </defs>
    <g stroke="#f0f5ed" strokeWidth="2" fill="none">
      <path d="M325 83H586M325 69V97M586 69V97" />
      <path d="M417 187H461V227H417Z" strokeDasharray="5 4" />
    </g>
    <Phone x={456} y={105} angle={-90} reach={43} />
    <Phone x={545} y={207} angle={180} reach={151} />
    <circle cx="450" cy="214" r="6" fill="#ffbd59" />

    {/* TechniqueGuideOverlay and the Technique Lab film, viewed from above.
        Both phones face upfield from opposite rear diagonals. */}
    <g clipPath="url(#technique-area)">
      <Phone x={329} y={315} angle={7} reach={265} />
      <Phone x={329} y={354} angle={-7} reach={265} />
    </g>
    <g stroke="#b7f34a" strokeWidth="2.5" fill="none">
      <rect x="410" y="319" width="26" height="26" />
      <path d="M503 314.5V324.5M503 339.5V349.5" />
      {[-17.5, -7.5, 7.5, 17.5].map(offset =>
        <circle key={offset} cx="503" cy={332 + offset} r="3.25" fill="#0a211a" />)}
    </g>
    <circle cx="438" cy="332" r="5.5" fill="#ffbd59" />
    <rect x="582" y="302" width="19" height="64" stroke="#f0f5ed" strokeWidth="2" fill="url(#goal-net)" />
  </>;
}

function PracticeMap() {
  const svg = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [reduce, setReduce] = useState(true);
  const active = useMarketingActivity();
  const moving = active && visible && (play ?? !reduce);
  const [seconds, setSeconds] = useState(2);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReduce(preference.matches); setPlay(null); };
    update();
    preference.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(svg.current!);
    return () => {
      preference.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!moving) return;
    let frame: number;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = now - last;
      if (delta >= 1000 / 30) {
        setSeconds(t => t + Math.min(.1, delta / 1000));
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  // Two seconds on screen represent one minute at practice.
  const runners = testers.map((player, i) => trip(player, seconds, (seconds / 2 + i * minutes / 2) % minutes));
  const pass = seconds / .9;
  const teammate = (i: number) => home(practice[(i * 5) % practice.length], seconds);
  const [ballX, ballY] = mix(teammate(Math.floor(pass)), teammate(Math.floor(pass) + 1), ease(pass % 1));

  return <div className="practice-map" data-moving={moving}>
    <svg viewBox="0 0 660 390" ref={svg} role="img"
      aria-label="9 minutes per player including rotations. Athletic, 3 minutes. Ball Mastery, 2 minutes. Technique Lab, 4 minutes. Two cameras behind the receiving square face both gates and the goal. Players rejoin practice.">
      <rect x="18" y="14" width="624" height="362" rx="8" fill="#0a211a" stroke="#4c8c6a" strokeWidth="2" />
      <g stroke="#4c8c6a" strokeWidth="2" opacity=".65" fill="none">
        <path d="M18 113H73V277H18M231 14V376" />
        <circle cx="231" cy="195" r="42" />
      </g>
      <text x="124" y="63" textAnchor="middle" fontSize="25" fontWeight="500" fill="#f0f5ed">Practice</text>
      {practice.map(i => {
        const [x, y] = home(i, seconds);
        return <circle key={i} cx={x} cy={y} r="8" fill="#f0f5ed" />;
      })}
      <circle cx={ballX} cy={ballY + 10} r="5" fill="#ffbd59" />
      {circuit.map(({ name, minutes }, i) => {
        const on = runners.some(runner => runner.station === i);
        const tint = on ? "#b7f34a" : "#f0f5ed";
        return <g key={name} transform={`translate(0 ${i * 123})`} fontSize="25" fontWeight="550">
          {i > 0 && <path d="M247 11H626" stroke="#4c8c6a" strokeWidth="1.6" />}
          <rect x="251" y="20" width="36" height="36" rx="7" fill="#1a3a2e"
            stroke={on ? tint : "#4c8c6a"} strokeWidth="2.5" />
          <text x="269" y="47" textAnchor="middle" fill={tint}>{i + 1}</text>
          <text x="303" y="47" fill="#f0f5ed">{name}</text>
          <text x="618" y="47" fill="#b7f34a" textAnchor="end">{minutes} min</text>
        </g>;
      })}
      <FieldSetup />
      {runners.map(({ position: [x, y] }, i) => <g key={testers[i]} className="circuit-runner" transform={`translate(${x} ${y})`}>
        <circle r="10" fill="#b7f34a" stroke="#04130e" strokeWidth="3" />
      </g>)}
    </svg>
    <button type="button" onClick={() => setPlay(!moving)} aria-label={moving ? "Pause rotation" : "Play rotation"}>
      <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d={moving ? "M4 3H8V17H4ZM12 3H16V17H12Z" : "M5 3 17 10 5 17Z"} />
      </svg>
    </button>
  </div>;
}

export function TestingCircuit() {
  return <>
    <div className="station-view circuit-view"><PracticeMap /></div>
    <div className="circuit-report">
      <h3>Player results</h3>
      {circuit.map(({name, summary}) => <p key={name}><strong>{name}</strong>{summary}</p>)}
    </div>
    <div className="circuit-end">
      <div>
        <strong>{minutes} minutes per player</strong>
        <p>12 tests, 20 attempts. Rotations included.</p>
      </div>
      <ClubEnquiry placement="performance" />
    </div>
  </>;
}
