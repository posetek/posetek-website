import { athleticTests, masteryResults, outcomes, setSeconds, type Metric } from "./station-results";
import { useCallback, useState } from "react";
import { LazyHomepageDemo } from "./LazyHomepageDemo";
import { mastery, technique } from "./testing-stations";
import { MasteryReplay } from "./MasteryReplay";

const loadMovement = () => import("./movement/MovementDemo").then(module => ({ default: module.MovementDemo }));
const loadTechnique = () => import("./technique/StationTechnique");

function Readout({ results, caption }: { results: readonly Metric[]; caption?: string }) {
  return <div className="test-readout" aria-live="polite" aria-atomic="true">
    {caption && <p>{caption}</p>}
    <dl>{results.map(([name, value, comparison]) =>
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
        {comparison && <dd className="test-reference">D1 {comparison}</dd>}
      </div>
    )}</dl>
  </div>;
}

type Choice = { key: string; title: string; result: string };
function Choices({ items, label, index, select, athletic = false }: {
  items: Choice[]; label: string; index: number; select: (index: number) => void; athletic?: boolean;
}) {
  return <div role="group" className="club-stations station-choices" aria-label={label}>
    {items.map((item, i) => <button type="button" key={item.key} data-test-replay={athletic ? item.key : undefined}
      data-marketing-action="performance_test_selected" data-marketing-selection={item.key}
      aria-pressed={index === i} onClick={() => select(i)}>
      <span>{item.title}</span>
      <b>{item.result}</b>
    </button>)}
  </div>;
}

// Each viewer signals the end of its own recording. Selection and the
// corresponding measurements change together, without a second timer.
function useStationSelection(count: number) {
  const [index, select] = useState(0);
  const onAdvance = useCallback(() => select(i => (i + 1) % count), [count]);
  return { index, select, onAdvance };
}

export function AthleticViewer() {
  const { index, select, onAdvance } = useStationSelection(athleticTests.length);
  const selected = athleticTests[index];
  return <>
    <Choices items={athleticTests.map(({ key, title, results }) => ({
      key, title, result: results.find(([name]) => name === "Total time")?.[1] ?? results[0][1],
    }))} label="Choose a performance test" athletic index={index} select={select} />
    <div className="station-view">
      <LazyHomepageDemo load={loadMovement} demoProps={{ requestedDrill: selected, hideChoices: true, onAdvance }}
        kind="movement" label="Athletic replay" />
    </div>
    <Readout results={selected.results} />
  </>;
}

export function MasteryViewer() {
  const { index, select, onAdvance } = useStationSelection(mastery.length);
  const { count, unit } = masteryResults[index];
  return <>
    <Choices items={mastery.map(({ field, title }, i) => ({
      key: field, title, result: masteryResults[i].count + " " + masteryResults[i].unit,
    }))} label="Choose a ball mastery drill" index={index} select={select} />
    <div className="station-view"><MasteryReplay key={index} scene={mastery[index]} onAdvance={onAdvance} /></div>
    <Readout caption="Sample set" results={[
      ["Count", count + " " + unit], ["Set length", setSeconds + " s"],
      ["Per second", (count / setSeconds).toFixed(2) + " " + unit],
    ]} />
  </>;
}

export function TechniqueViewer() {
  const { index, select, onAdvance } = useStationSelection(technique.length);
  const selected = technique[index];
  return <>
    <Choices items={technique.map(({ clip, title, metrics }) => ({
      key: "lab_" + clip, title, result: metrics[clip === "dribbling" ? 2 : 0][1],
    }))} label="Choose a technique test" index={index} select={select} />
    <div className="station-view">
      <LazyHomepageDemo load={loadTechnique} demoProps={{ test: selected.clip, onAdvance }} forceLoad kind="technique" label="3D technique replay" />
    </div>
    <Readout results={[...selected.metrics, outcomes[selected.clip]]} />
  </>;
}
