import type { SharedAthlete, SharedTeam } from "./share/reportData";

export type AccountTeam = Omit<SharedTeam, "athletes"> & { athletes: (SharedAthlete & { id: string })[] };
export type TeamScope = { organizationId: string; teamId: string };
type LiveAthlete = {
  id: string;
  workouts: number;
  followUp: boolean;
  activity: NonNullable<SharedAthlete["activity"]>;
};
export type ActivityResponse = TeamScope & { asOf: string; athletes: LiveAthlete[] };

const checkedAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Keep the report's player names and order, limited to IDs still in the authorized live roster. */
export function activityTeam(team: AccountTeam, scope: TeamScope, response: ActivityResponse): AccountTeam {
  const asOf = Date.parse(response.asOf);
  if (response.organizationId !== scope.organizationId || response.teamId !== scope.teamId ||
    !Number.isFinite(asOf) || !Array.isArray(response.athletes)) throw new Error("Activity response does not match this team.");
  const rows = new Map(response.athletes.map(row => [row.id, row]));
  if (rows.size !== response.athletes.length) throw new Error("Activity contains duplicate player IDs.");
  return { ...team, asOf: checkedAt.format(asOf), athletes: team.athletes.flatMap(player => {
    const row = rows.get(player.id);
    return row ? [{ ...player, workouts: row.workouts, followUp: row.followUp, activity: row.activity }] : [];
  }) };
}
