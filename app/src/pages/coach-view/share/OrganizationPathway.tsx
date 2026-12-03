import { useId, useState } from "react";
import { organizationMeasure, rosterName, type OrganizationSeries, type SharedTeam } from "./reportData";
import { PathwayBars } from "./PathwayBars";
import { ReportChevron } from "./ReportChevron";

const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const basisLabels = { "team-band": "Team age band", "recorded-age": "Age at testing" };
const allSetupsLabel = "All testing dates and setups";
const units: Record<OrganizationSeries["unit"], string> = {
  "m/s": "Speed · metres per second", mph: "Speed · miles per hour", s: "Elapsed time · seconds",
  in: "Height · inches", ft: "Distance · feet", m: "Distance · metres", cm: "Distance · centimetres",
};

export function ComparisonChart({ series, team, cohort, showProtocolName }: {
  series: OrganizationSeries; team: SharedTeam; cohort: string; showProtocolName: boolean;
}) {
  const { teamMean, teamCount, ageBasis, unit } = series;
  const timing = series.metric === "completionTime";
  const asTested = timing && series.timingScope === "as-tested";
  const seriesKey = JSON.stringify([series.test, ageBasis, unit, series.metric, timing && !asTested ? series.protocolKey : null]);
  const description = asTested ? "Marker distances vary across testing setups. Compare times from the same setup to assess performance."
    : timing ? series.description.replace(/(?:One verified result per player in this setup|Elapsed time on this course)\.\s*/g, "").trim() : series.description;
  return <>
    {timing && showProtocolName && <p className="cr-timing-protocol">{asTested ? allSetupsLabel : series.protocolLabel}</p>}
    {description && <p className="cr-org-description">{description}</p>}
    <p className="cr-pathway-legend"><span className="cr-age-key">{cohort} club averages</span>
      {!asTested && <span className="cr-team-average" data-available={teamMean != null}>{teamMean == null ? "No comparable team reference." :
        <>{rosterName(team)} reference <strong>{numbers.format(teamMean)} {unit}</strong>
          {teamCount != null && <> · {teamCount} {teamCount === 1 ? "player" : "players"}</>}</>}</span>}
    </p>
    <p className="cr-pathway-axis">{asTested ? "Mean completion time (seconds)" : timing ? "Mean completion time (seconds) · Lower is faster" : units[unit]}</p>
    <PathwayBars seriesKey={seriesKey} groups={series.groups} basis={ageBasis} unit={unit} teamMean={teamMean}
      label={`${cohort} ${series.test} ${timing ? "completion time" : "results"} by ${basisLabels[ageBasis].toLowerCase()}`}/>
    <p className="cr-age-axis">{basisLabels[ageBasis]}</p>
  </>;
}

export function OrganizationPathway({ team }: { team: SharedTeam }) {
  const data = team.organizationPathway!;
  const [selectedTest, setTest] = useState("");
  const [selectedBasis, setBasis] = useState<OrganizationSeries["ageBasis"]>("team-band");
  const [selectedUnit, setUnit] = useState("");
  const [showTime, setShowTime] = useState(false);
  const [protocolKey, setProtocol] = useState("");
  const id = useId();
  const chartId = id + "-plot";
  if ((team.gender !== "girls" && team.gender !== "boys") || team.gender !== data.gender) {
    return <p className="cr-chart-note">A club comparison for the selected team’s gender is unavailable in this report.</p>;
  }
  const cohort = team.gender === "girls" ? "Girls’" : "Boys’";
  const tests = [...new Set(data.series.map(row => row.test))];
  const test = tests.includes(selectedTest) ? selectedTest : tests[0];
  const related = data.series.filter(row => row.test === test);
  const bases = [...new Set(related.map(row => row.ageBasis))];
  const basis = bases.includes(selectedBasis) ? selectedBasis : bases[0];
  const supportsTime = related.some(row => row.metric === "completionTime") || data.twoMarkerTests?.includes(test) === true;
  const timing = showTime && supportsTime;
  const { measurements, protocols, protocol, allDates, selected } = organizationMeasure(related, basis,
    { unit: selectedUnit, protocolKey, completionTime: timing });
  const hasSetupPicker = protocols.size + Number(allDates) > 1;
  const setupLabel = protocol ? protocols.get(protocol) : allSetupsLabel;
  if (!test) return <p className="cr-chart-note">No club comparisons have been published for this team.</p>;
  return <section className="cr-org-pathway" aria-labelledby={id}>
    <div className="cr-org-heading"><h3 id={id}>{team.club} · {cohort} pathway</h3><small>Sources through {data.through}</small></div>
    <div className="cr-chart-filters cr-org-filters">
      <label>Test<select aria-label="Test" value={test} onChange={e => {
        setTest(e.target.value); setShowTime(false); setProtocol(""); setUnit("");
      }}>{tests.map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Group by<select aria-label="Group by" value={basis} onChange={e => setBasis(e.target.value as OrganizationSeries["ageBasis"])}>{bases.map(b => <option value={b} key={b}>{basisLabels[b]}</option>)}</select></label>
      {!timing && measurements.length > 1 && <label>Measure<select aria-label="Measure" value={selected?.unit} onChange={e => setUnit(e.target.value)}>{measurements.map(r => <option key={r.unit} value={r.unit}>{units[r.unit]}</option>)}</select></label>}
      {supportsTime && <label className="cr-pathway-time"><input type="checkbox" checked={timing}
        aria-controls={chartId} onChange={e => { setShowTime(e.target.checked); setProtocol(""); }}/>Show completion time</label>}
      {timing && hasSetupPicker && <label className="cr-protocol-picker">Timing setup
        <span className="cr-protocol-field">
          <span className="cr-protocol-value" aria-hidden="true">{setupLabel}<ReportChevron/></span>
          <select aria-label="Timing setup" value={protocol ?? ""} onChange={e => setProtocol(e.target.value)}>
            {allDates && <option value="">{allSetupsLabel}</option>}
            {Array.from(protocols, ([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </span>
      </label>}
    </div>
    <div id={chartId}>
      {selected ? <ComparisonChart series={selected} team={team} cohort={cohort} showProtocolName={!hasSetupPicker}/> :
        <p className="cr-chart-note">{!timing ? "No speed comparison has been published for this test and age grouping." :
          allDates && !protocol ? "No all-setup completion times have been published for this age grouping." :
          protocols.size ? "No recorded completion times for this setup and age grouping." : "No verified completion times for this test."}</p>}
    </div>
  </section>;
}
