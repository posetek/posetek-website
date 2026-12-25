import { useEffect, useRef, useState } from "react";
import { useMarketingActivity } from "./marketing-activity";
import { setSeconds } from "./station-results";
import { TEAM_ENQUIRY_HREF } from "./marketing-links";

// Default team plan. These are capture windows, not elapsed practice time.
// Two jumps of each kind, two shots, two dribbles, one turn and two sprints.
const circuit = [
  { name: "Athletic", seconds: 6 * 4 + 3 * 12 + 2 * 6.5, summary: "Sprint time, speed, acceleration, jump height, distance and flight time, turn splits, shot speed and foot." },
  { name: "Ball Mastery", seconds: 3 * setSeconds, summary: "Reps, set length and reps per second for each drill." },
  { name: "Technique Lab", seconds: 6 * 8, summary: "3D motion, strike angles, ball speed, accuracy, touches, release time, course time and path efficiency." },
];

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function Camera({ x, y, angle }: { x: number; y: number; angle: number }) {
  return <g transform={"translate(" + x + " " + y + ") rotate(" + angle + ")"}>
    <path d="M0 0 66-32V32Z" fill="url(#camera-beam)" />
    <rect x="-7" y="-12" width="14" height="24" rx="3" fill="#123e30" stroke="white" strokeWidth="2" />
    <circle cx="0" cy="-6" r="2" fill="white" />
  </g>;
}

function PracticeMap() {
  const svg = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [reduce, setReduce] = useState(true);
  const active = useMarketingActivity();
  const moving = active && visible && (play ?? !reduce);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(preference.matches);
    update();
    preference.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(svg.current!);
    return () => {
      preference.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  return <div className="practice-map" data-moving={moving}>
    <svg viewBox="0 0 660 390" ref={svg} role="img"
      aria-label="Players leave practice for a marked running lane, a footwork area and a two-camera technique station, then rejoin the team.">
      <defs>
        <linearGradient id="camera-beam">
          <stop stopColor="#ddffae" stopOpacity=".45" /><stop offset="1" stopColor="#ddffae" stopOpacity=".04" />
        </linearGradient>
        <pattern id="mown-grass" width="94" height="390" patternUnits="userSpaceOnUse">
          <rect width="47" height="390" fill="#fff" opacity=".035"/>
        </pattern>
      </defs>
      <rect width="660" height="390" fill="url(#mown-grass)" />
      <g stroke="#dcf6df" strokeOpacity=".5" strokeWidth="1.6" fill="none">
        <path d="M24 25H636V365H24ZM24 195H243M243 25V365M82 25V73H185V25M82 365V317H185V365" />
        <circle cx="134" cy="195" r="41" />
        <path d="M243 138H636M243 251H636" strokeDasharray="5 8" />
      </g>
      <g fill="#fff" fontSize="20" fontWeight="500">
        <text x="134" y="202" textAnchor="middle">Practice</text>
        {circuit.map(({name, seconds}, i) => <g key={name} transform={"translate(316 "+(57+113*i)+")"}>
          <text>{name}</text>
          <text x="300" textAnchor="end" fill="#cdff85" fontWeight="600">{clock(seconds)}</text>
        </g>)}
      </g>
      {[[58,87],[187,113],[148,266],[66,284],[102,132],[198,314],[119,342],[88,49],[202,240],[51,226],[154,106],[49,157],[182,60],[105,245]].map(([x,y],i) =>
        <circle key={i} cx={x} cy={y} r="7" fill={i%2 ? "#8ed1c3" : "#fff"} stroke="#174d3a" strokeWidth="2"/>)}
      <g fill="none" stroke="#edffe3" strokeWidth="2">
        <path d="M318 99H590M318 82V117M590 82V117" />
        <path d="M380 193H480V236H380Z" strokeDasharray="6 5"/>
        <path d="M437 294V350H606V294" strokeOpacity=".35"/>
        <path d="M608 296H622V350H608ZM608 308L622 318M608 332L622 342" />
      </g>
      <path d="M318 111h272M363 319Q429 296 484 331T608 313" stroke="#c4f677" strokeWidth="2" strokeDasharray="5 6" fill="none"/>
      <Camera x={462} y={122} angle={-90}/><Camera x={538} y={215} angle={180} />
      <Camera x={363} y={300} angle={20}/><Camera x={530} y={349} angle={-135} />
      <g fill="#ffb269"><circle cx="446" cy="219" r="7"/><circle cx="480" cy="330" r="7"/></g>
      <path d="M213 100H278V329H213" fill="none" stroke="#d2ff8e" strokeWidth="2.5" strokeDasharray="4 6"/>
      <path d="M248 94 255 100 248 106M272 161 278 168 284 161M255 323 248 329 255 335" fill="none" stroke="#d2ff8e" strokeWidth="2"/>
      {[7, 9].map(number => <g key={number} className="circuit-runner">
        <circle r="15" fill="#c5fa66" stroke="#103f30" strokeWidth="2.5" />
        <text y="6" fill="#0b271e" fontSize="17" fontWeight="700" textAnchor="middle">{number}</text>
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
        <strong>{clock(circuit.reduce((sum, station) => sum + station.seconds, 0))} of recording per player</strong>
        <p>12 tests, 20 attempts. Allow extra time for setup, rest and rotations.</p>
      </div>
      <div className="test-booking">
        <a href="/bookPerformanceTest.html" data-marketing-action="performance_booking_clicked" data-marketing-selection="individual">Book a test <span aria-hidden="true">↗</span></a>
        <a href={TEAM_ENQUIRY_HREF} data-marketing-action="performance_booking_clicked" data-marketing-selection="team">Plan team testing <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  </>;
}
