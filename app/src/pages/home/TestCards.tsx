import { useMarketingActivity } from "./marketing-activity";
import { TEAM_ENQUIRY_HREF } from "./marketing-links";
import "./performance-tests.scss";

// Keep the recordings lazy. The public summaries are checked against their source in tests.
const TESTS = [
  { key: "sprint", name: "Sprint", metric: "Est. top speed", value: "12.5 mph" },
  { key: "jump", name: "Vertical jump", metric: "Jump height", value: "21.8 in" },
  { key: "broadJump", name: "Broad jump", metric: "Distance", value: "6.22 ft" },
  { key: "dribbling", name: "Dribbling", metric: "Total time", value: "7.48 s" },
  { key: "changeOfDirection", name: "Change of direction", metric: "Total time", value: "4.68 s" },
  { key: "shooting", name: "Shooting", metric: "Ball speed", value: "50.6 mph" },
];

function TestBooking() {
  return <div className="test-booking">
    <a href="/bookPerformanceTest.html" data-marketing-action="performance_booking_clicked" data-marketing-selection="individual">Book a test <span aria-hidden="true">↗</span></a>
    <a href={TEAM_ENQUIRY_HREF} data-marketing-action="performance_booking_clicked" data-marketing-selection="team">Plan team testing <span aria-hidden="true">↗</span></a>
  </div>;
}

export function TestResults({ selectedDrill, onReplay }: {
  selectedDrill: string;
  onReplay: (key: string) => void;
}) {
  const active = useMarketingActivity();
  return <>
    <div className="test-results" role="group" aria-label="Sample results by test">
      {TESTS.map(test => <button key={test.key} type="button" data-test-replay={test.key}
        data-marketing-action="performance_test_selected" data-marketing-selection={test.key}
        disabled={!active} aria-pressed={selectedDrill === test.key} aria-controls="demo-panel-tests"
        aria-label={`Replay ${test.name}. ${test.metric}, ${test.value}`}
        onClick={() => onReplay(test.key)}>
        <strong>{test.name}</strong>
        <span>{test.metric}</span>
        <b>{test.value}</b>
      </button>)}
    </div>
    <TestBooking />
  </>;
}
