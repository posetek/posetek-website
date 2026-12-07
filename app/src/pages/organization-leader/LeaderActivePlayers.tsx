import { useId, useMemo, useState } from "react";
import { formatDay, type LeaderReport } from "./leaderReport";
import "./leader-active-players.css";

const previewSize = 3;
const pageSize = 25;
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const searchable = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function LeaderActivePlayers({ report }: { report: LeaderReport }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const players = useMemo(() => {
    if (!report.activePlayerRows) return null;
    const teams = new Map(report.teams.map(team => [team.id, team.name]));
    return report.activePlayerRows.map(row => {
      const team = row.teamId === null ? "Unassigned" : teams.get(row.teamId)!;
      return { ...row, team, searchText: searchable(row.displayName + " " + team) };
    }).sort((a, b) => (b.lastActiveDate ?? "").localeCompare(a.lastActiveDate ?? "")
      || b.activeMinutes - a.activeMinutes || byName.compare(a.displayName, b.displayName) || byName.compare(a.team, b.team));
  }, [report.activePlayerRows, report.teams]);
  const query = searchable(search.trim());
  const matches = query ? players?.filter(player => player.searchText.includes(query)) : players;
  const count = matches?.length ?? 0;
  const lastPage = Math.max(0, Math.ceil(count / pageSize) - 1);
  const current = Math.min(page, lastPage);
  const start = expanded ? current * pageSize : 0;
  const visible = (matches ?? []).slice(start, start + (expanded ? pageSize : previewSize));

  return <section className="leader-panel leader-active-players" aria-labelledby={id + "-title"}>
    <header>
      <h2 id={id + "-title"}>Active players</h2>
      {players && players.length > previewSize && <button className="leader-button" type="button"
        aria-expanded={expanded} aria-controls={id + "-list"} onClick={() => {
          setExpanded(!expanded); setSearch(""); setPage(0);
        }}>{expanded ? "Show fewer players" : "Show all " + number.format(players.length) + " active players"}</button>}
    </header>
    <div id={id + "-list"}>
      {!players ? <p>Active player names are unavailable for this period.</p>
        : !players.length ? <p>No players had measured activity in this period.</p>
        : <>
          <p>Most recent activity first. Active time includes measured use of the player’s profile by a linked guardian.</p>
          {expanded && <>
            <label className="leader-player-search">Search by player or team
              <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }}/>
            </label>
            <p role="status">{count ? `Showing ${number.format(start + 1)}–${number.format(start + visible.length)} of ${number.format(count)}`
              : "No active players match your search."}</p>
          </>}
          {visible.length > 0 && <table className="leader-table">
            <caption className="leader-sr">Active players in the selected period</caption>
            <thead><tr><th scope="col">Player</th><th scope="col">Team</th><th scope="col">Last active (Pacific)</th><th scope="col">Active time</th></tr></thead>
            <tbody>{visible.map((player, index) => <tr key={start + index}>
              <th scope="row">{player.displayName}</th><td data-label="Team">{player.team}</td>
              <td data-label="Last active (Pacific)">{player.lastActiveDate
                ? <time dateTime={player.lastActiveDate}>{formatDay(player.lastActiveDate)}</time> : "Unavailable"}</td>
              <td data-label="Active time">{player.activeMinutes < 0.1 ? "<0.1" : number.format(player.activeMinutes)} min</td>
            </tr>)}</tbody>
          </table>}
          {expanded && lastPage > 0 && <div className="leader-player-pages" role="group" aria-label="Active player pages">
            <button type="button" className="leader-button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous page</button>
            <button type="button" className="leader-button" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next page</button>
          </div>}
        </>}
    </div>
  </section>;
}
