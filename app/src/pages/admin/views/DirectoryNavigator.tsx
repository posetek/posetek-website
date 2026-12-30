import { useEffect, useState } from "react";
import type { ClubContext } from "../../../lib/organization-data";
import type { OrganizationRow, PlayerRow } from "../lib/accounts";
import type { AdminDirectoryState } from "../lib/adminNavigation";
import { adminDirectoryPath, directoryLevelOf, parseAdminDirectoryState, selectDirectoryScope } from "../lib/adminNavigation";
import { staffName } from "../lib/accountHierarchy";
import "./directory-navigator.scss";
import Icon from "./AdminWorkspaceIcon";
import { AccountAvatar } from "./PlayerRosterRow";
import type { AccountLoad } from "../lib/useAccountLoad";
import { TeamComparison } from "./AdminActivityReport";
import type { WorkspaceMetricState } from "./WorkspaceReporting";
import { useAdminDataOpening } from "./useAdminDataOpening";

type Choose = (patch: Partial<AdminDirectoryState>) => void;

export function directoryOrganizationPatch(state: AdminDirectoryState, orgId?: string): Partial<AdminDirectoryState> {
  return { orgId, teamId: undefined, coachId: undefined, directoryLevel: orgId ? "teams" : "organizations", directoryTab: state.directoryTab };
}

/** Scope navigation contains no report or membership readers of its own. */
export default function DirectoryNavigator({ organizations, state, choose, context, pending = false, error = "", retry }: {
  organizations: OrganizationRow[]; state: AdminDirectoryState; choose: Choose; context?: ClubContext | null; pending?: boolean; error?: string; retry?(): void;
}) {
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 761px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 761px)"), changed = () => setOpen(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  const organization = organizations.find(org => org.id === state.orgId), team = context?.teams.find(row => row.id === state.teamId);
  const subscriptions = state.directoryTab === "subscriptions";
  const level = subscriptions ? organization ? "people" : "organizations" : directoryLevelOf(state);
  const people = (subscriptions || state.directoryTab === "players") && level === "people", unassigned = state.directoryLookup === "unassigned";
  const current = organization ? people && state.teamId ? team?.name || "Team unavailable" : people ? unassigned ? "Unassigned / unavailable team" : "All teams" : organization.name : level === "people" ? "Player lookup" : "Organizations";
  const selectOrganization = (orgId?: string) => { choose(directoryOrganizationPatch(state, orgId)); if (window.innerWidth <= 760) setOpen(false); };
  const selectTeam = (teamId?: string) => { choose({ orgId: organization?.id, teamId, coachId: undefined, directoryLevel: "people", directoryTab: state.directoryTab }); if (window.innerWidth <= 760) setOpen(false); };
  return <aside className="directory-navigator" aria-label="Organization and team navigation"><details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span><small>Browse</small><strong>{current}</strong></span><Icon name="expand_more" /></summary>
    <nav aria-label="Organization hierarchy"><button type="button" className={`directory-nav-root${!state.orgId && level === "organizations" ? " selected" : ""}`} aria-current={!state.orgId && level === "organizations" ? "page" : undefined} onClick={() => selectOrganization()}>All organizations</button>
      {pending && !organizations.length && <p role="status">Loading organizations…</p>}
      {error && <><p className="admin-note" role="alert">{error}</p>{retry && <button type="button" className="quiet-button" onClick={retry}>Retry organizations</button>}</>}
      <ul className="directory-nav-organizations">{organizations.map(org => <li key={org.id}>
        <button type="button" className={`directory-nav-org${state.orgId === org.id ? " selected" : ""}`} aria-current={state.orgId === org.id && !people ? "page" : undefined} onClick={() => selectOrganization(org.id)}>{org.logoUrl ? <img src={org.logoUrl} alt="" /> : <Icon name="domain" />}<span>{org.name}{org.schemaVersion !== 2 && <small>Legacy organization</small>}</span></button>
        {state.orgId === org.id && (state.directoryTab === "players" || subscriptions) && <ul className="directory-nav-teams"><li><button type="button" className={!state.teamId && !unassigned && people ? "selected" : ""} aria-current={!state.teamId && !unassigned && people ? "page" : undefined} onClick={() => selectTeam()}>{org.schemaVersion === 2 ? "All teams · people" : "Legacy roster · people"}</button></li>
          {org.schemaVersion === 2 && <li><button type="button" className={!state.teamId && unassigned && people ? "selected" : ""} aria-current={!state.teamId && unassigned && people ? "page" : undefined} onClick={() => { choose({ orgId: organization?.id, teamId: undefined, coachId: undefined, directoryLevel: "people", directoryLookup: "unassigned", directoryTab: state.directoryTab }); if (window.innerWidth <= 760) setOpen(false); }}>Unassigned / unavailable team</button></li>}
          {context?.teams.filter(row => row.organizationId === org.id).map(row => <li key={row.id}><button type="button" className={state.teamId === row.id && people ? "selected" : ""} aria-current={state.teamId === row.id && people ? "page" : undefined} onClick={() => selectTeam(row.id)}><Icon name="groups" />{row.name}</button></li>)}
          {pending && <li><p role="status">Loading teams…</p></li>}
        </ul>}
      </li>)}</ul>
      {!organizations.length && !pending && !error && <p className="admin-note">No organizations yet. Add one in Organization settings.</p>}
      {!subscriptions && <button type="button" className={`directory-nav-lookup${!state.orgId && level === "people" ? " selected" : ""}`} aria-current={!state.orgId && level === "people" ? "page" : undefined} onClick={() => { choose({ orgId: undefined, teamId: undefined, coachId: undefined, directoryLevel: "people", directoryTab: "players" }); if (window.innerWidth <= 760) setOpen(false); }}>Player lookup & unassigned accounts</button>}
    </nav>
  </details></aside>;
}

/** Membership supplies the directory. Reporting can finish independently or be unavailable. */
export function OrganizationDirectory({ organizations, counts, status, retry, choose }: {
  organizations: OrganizationRow[];
  counts?: { id: string; count: number }[];
  status: AccountLoad<OrganizationRow[]>;
  retry(): void; choose(orgId: string): void;
}) {
  const players = new Map(counts?.map(row => [row.id, row.count]));
  const opening = useAdminDataOpening("directory", organizations.some(org => (players.get(org.id) ?? 0) > 0));
  if (status.kind === "loading") return <p role="status">Loading organizations…</p>;
  if (status.kind === "error") return <div><p className="form-message" role="alert">{status.message}</p><button type="button" className="quiet-button" onClick={retry}>Retry organizations</button></div>;
  if (!organizations.length) return <p className="admin-empty">No organizations yet. Add one in Organization settings.</p>;
  const highest = organizations.reduce((max, org) => Math.max(max, players.get(org.id) ?? 0), 1);
  return <section className="directory-index" aria-label="Organization directory" ref={opening}>
    <div className="directory-index-heading"><h3>{organizations.length.toLocaleString()} {organizations.length === 1 ? "organization" : "organizations"}</h3><span>Players in report</span></div>
    <ul>{organizations.map((org, index) => {
      const count = players.get(org.id);
      const countId = `directory-organization-count-${index}`;
      return <li key={org.id}><button type="button" aria-label={org.name} aria-describedby={countId} onClick={() => choose(org.id)}>
        <span className="directory-club-mark">{org.logoUrl ? <img src={org.logoUrl} alt="" /> : <AccountAvatar name={org.name} />}</span>
        <strong>{org.name}</strong>
        <span id={countId} className="directory-index-count" aria-label={count === undefined ? "Player count unavailable" : `${count} ${count === 1 ? "player" : "players"} in report`}>
          {count !== undefined && <i aria-hidden="true"><i data-positive={count > 0} style={{ width: `${100 * count / highest}%` }} /></i>}
          <span>{count === undefined ? "—" : count.toLocaleString()}</span>
        </span>
        <Icon name="chevron_right" />
      </button></li>;
    })}</ul>
  </section>;
}

/** Teams are a navigation destination, separate from membership-management forms. */
export function TeamDirectory({ organization, context, players, choose, metrics, state }: { organization: OrganizationRow; context: ClubContext | null; players: PlayerRow[]; choose: Choose; metrics?: WorkspaceMetricState; state?: AdminDirectoryState }) {
  const teams = context?.teams.filter(team => team.organizationId === organization.id) || [];
  const coachNames = Object.fromEntries(teams.map(team => [`${organization.id}/${team.id}`, context!.staff.filter(member => member.role === "coach" && member.status === "active" && member.teamIds.includes(team.id)).map(staffName).join(", ") || "No active coach assigned"]));
  return <section className="directory-team-directory" aria-labelledby="directory-teams-heading"><div className="directory-team-directory-heading"><div><h3 id="directory-teams-heading">Teams in {organization.name}</h3><p className="admin-note">Choose a team to view its reporting and people.</p></div><div className="directory-row-actions"><button type="button" className="quiet-button" onClick={() => choose({ teamId: undefined, coachId: undefined, directoryLevel: "people", directoryTab: "players" })}>{organization.schemaVersion === 2 ? "All teams" : "View legacy roster"}</button>{organization.schemaVersion === 2 && <button type="button" className="quiet-button" onClick={() => choose({ teamId: undefined, coachId: undefined, directoryLevel: "people", directoryLookup: "unassigned", directoryTab: "players" })}>Unassigned / unavailable team</button>}</div></div>
    {organization.schemaVersion === 2 && metrics && !metrics.data?.adminReporting && <p className="admin-note" role="status">{metrics.loading ? "Loading team activity…" : "Detailed team activity is unavailable. Team navigation remains available below."}{!metrics.loading && metrics.refresh && <> <button type="button" className="directory-text-button" onClick={metrics.refresh}>Refresh team activity</button></>}</p>}
    {organization.schemaVersion !== 2 ? <p className="admin-note">This legacy organization has no canonical team directory. Its existing player and coach relationships remain available in the legacy roster.</p> : metrics?.data?.adminReporting ? <><div className="admin-activity-report"><TeamComparison data={metrics.data} coachNames={coachNames} teamLink={(orgId, teamId) => adminDirectoryPath(selectDirectoryScope(state || parseAdminDirectoryState(""), { orgId, teamId: teamId || undefined, directoryLevel: "people", directoryLookup: teamId ? undefined : "unassigned" }))} /></div>
      {teams.filter(team => !metrics.data!.adminReporting!.teams.some(row => row.teamId === team.id && row.organizationId === organization.id)).map(team => <div className="admin-note" key={team.id}><button type="button" className="directory-text-button" onClick={() => choose({ teamId: team.id, coachId: undefined, directoryLevel: "people", directoryTab: "players" })}>{team.name}</button> · No included players match the reporting filters · {coachNames[`${organization.id}/${team.id}`]}</div>)}</> : teams.length ? <div className="directory-team-cards">{teams.map(team => {
      const count = players.filter(player => player.organizationId === organization.id && player.teamId === team.id).length;
      return <button type="button" key={team.id} className="directory-team-card" onClick={() => choose({ teamId: team.id, coachId: undefined, directoryLevel: "people", directoryTab: "players" })}><span className="directory-team-card-heading"><strong>{team.name}</strong><Icon name="arrow_forward" /></span><span>{count} {count === 1 ? "player" : "players"}</span><small>{context!.staff.filter(member => member.role === "coach" && member.status === "active" && member.teamIds.includes(team.id)).map(staffName).join(", ") || "No active coach assigned"}</small></button>;
    })}</div> : <p className="admin-empty">No teams yet. Add one in Manage teams, or choose All teams to review unassigned players.</p>}
  </section>;
}
