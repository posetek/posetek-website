import { TacticalIcon } from "./TacticalIcon";
import { type CSSProperties } from "react";
import { TEAM_ENQUIRY_HREF } from "./marketing-links";
import "./performance-tests.scss";

// Keep the recordings lazy. The public summaries are checked against their source in tests.
const TESTS = [
  { key: "sprint", name: "Sprint", metric: "Est. top speed", value: "12.5 mph", color: "#6cd8e4", copy: "Watch how speed builds with each stride." },
  { key: "jump", name: "Vertical jump", metric: "Jump height", value: "21.8 in", color: "#b7f34a", copy: "Follow the rise of the player’s center of mass." },
  { key: "broadJump", name: "Broad jump", metric: "Distance", value: "6.22 ft", color: "#b7f34a", copy: "Compare takeoff and landing positions." },
  { key: "dribbling", name: "Dribbling", metric: "Total time", value: "7.48 s", color: "#6cd8e4", copy: "Watch the ball through the turn and return." },
  { key: "changeOfDirection", name: "Change of direction", metric: "Total time", value: "4.68 s", color: "#ffbd59", copy: "See where the player brakes and accelerates again." },
  { key: "shooting", name: "Shooting", metric: "Ball speed", value: "50.6 mph", color: "#ff9c8f", copy: "Pause at contact to see the plant foot and strike." },
];

export function TestBooking() {
  return <div className="test-booking">
    <a href="/bookPerformanceTest.html">Book a test <span aria-hidden="true">↗</span></a>
    <a href={TEAM_ENQUIRY_HREF}>Plan team testing <span aria-hidden="true">↗</span></a>
  </div>;
}

export function TestResults({ onReplay }: { onReplay?: (key: string, opener: HTMLButtonElement) => void }) {
  return <>
    <div className="test-results" role="group" aria-label="Sample results by test">
      {TESTS.map(test => <button key={test.key} type="button" data-test-replay={test.key}
        disabled={!onReplay} aria-controls="demo-panel-tests"
        aria-label={`Replay ${test.name}. ${test.metric}, ${test.value}`}
        onClick={event => onReplay?.(test.key, event.currentTarget)}>
        <strong>{test.name}</strong>
        <span>{test.metric}</span>
        <b>{test.value}</b>
        <TacticalIcon kind="play" />
      </button>)}
    </div>
    <TestBooking />
  </>;
}

export function TestCards({ onWatch, selectedDrill }: { onWatch: (key: string) => void; selectedDrill: string }) {
  return <div className="test-choices" role="group" aria-label="Choose a performance test">
    {TESTS.map((test, index) => <button key={test.key} type="button" className="test-choice" aria-pressed={selectedDrill === test.key} onClick={() => onWatch(test.key)} style={{ "--test-color": test.color } as CSSProperties}>
      <span className="test-choice-index">0{index + 1}</span>
      <span><strong>{test.name}</strong><span className="test-choice-copy">{test.copy}</span></span>
      <TacticalIcon kind="play" />
    </button>)}
  </div>;
}
