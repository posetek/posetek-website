import type { OrganizationSeries } from "./reportData";

type AgeGroup = Omit<OrganizationSeries["groups"][number], "status"> & {
  status?: OrganizationSeries["groups"][number]["status"];
};
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const gaps = { unavailable: "No published mean", "small-group": "Mean not reported", incompatible: "Different protocol" };

export function PathwayBars({ groups, unit, basis, teamMean, label }: {
  groups: AgeGroup[]; unit: OrganizationSeries["unit"]; basis: OrganizationSeries["ageBasis"];
  teamMean: number | null; label: string;
}) {
  const rows = groups.map(group => ({ ...group, status: group.status ?? "published" }));
  const highest = Math.max(0, teamMean ?? 0, ...rows.map(row => row.status === "published" ? row.mean ?? 0 : 0));
  const increment = highest > 0 ? 10 ** Math.floor(Math.log10(highest)) / 2 : 1;
  const ceiling = highest > 0 ? Math.ceil(highest / increment) * increment : 1;
  return <div className="cr-age-plot">
    <div className="cr-age-ruler" aria-hidden="true">
      {(highest > 0 ? [0, .5, 1] : [0]).map(ratio =>
        <span key={ratio} style={{ bottom: ratio * 100 + "%" }}>{numbers.format(ratio * ceiling)}</span>)}
    </div>
    <div className="cr-age-scroll" role="region" aria-label={label} tabIndex={0}>
      <div className="cr-age-grid" style={{ minWidth: rows.length * 4.8 + "rem" }}>
        <ul className="cr-age-columns" aria-label={label}>
          {rows.map(({ age, mean, count, status }) => <li className="cr-age-column" key={age} data-age={age} data-status={status}>
            <div className="cr-age-label">
              <b>{basis === "team-band" ? "U" : "Age "}{age}</b>
              <small>{count == null ? "Count unavailable" : count + (count === 1 ? " player" : " players")}</small>
            </div>
            {status === "published" && mean != null
              ? <div className="cr-age-bar" style={{ height: mean / ceiling * 100 + "%" }}>
                  <strong className="cr-age-value">{numbers.format(mean)} {unit}</strong>
                </div>
              : <span className="cr-age-gap">{status === "published" ? gaps.unavailable : gaps[status]}</span>}
          </li>)}
        </ul>
        {teamMean != null && <div aria-hidden="true" className="cr-average-line" style={{ bottom: teamMean / ceiling * 100 + "%" }}/>}
      </div>
    </div>
  </div>;
}
