import { auth, db } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";

export type TeamChoice = { id: string; name: string; organizationId: string; club: string; liveFollowUp?: true };
export const teamKey = (team: TeamChoice) => team.organizationId + "/" + team.id;

export function selectedReportTeam(choices: TeamChoice[], organizationId: string, teamId: string, complete = true) {
  if (!complete && !(organizationId && teamId)) return undefined;
  const scoped = organizationId ? choices.filter(team => team.organizationId === organizationId) : choices;
  const matches = teamId ? scoped.filter(team => team.id === teamId) : scoped;
  return matches.length === 1 ? matches[0] : undefined;
}

// Recheck the server’s filtered assignments when a known membership changes or the
// coach returns to this page. Only a still-current response may replace the chooser.
export function watchReportTeams(
  uid: string, orgId: string, loading: () => void,
  ready: (teams: TeamChoice[], complete: boolean) => void, failed: () => void,
) {
  let open = true;
  let generation = 0;
  let assigned: TeamChoice[] | undefined;
  const memberships = new Map<string, () => void>();
  const current = () => open && auth.currentUser?.uid === uid;
  async function refresh(clear = true) {
    if (!current()) return;
    const request = ++generation;
    if (clear) { assigned = undefined; loading(); }
    try {
      const { teams } = await clubCall<{ teams: TeamChoice[] }>("getCoachReportTeams", orgId ? { organizationId: orgId } : {});
      if (!current() || request !== generation) return;
      const clubs = new Set(teams.map(team => team.organizationId));
      if (orgId) clubs.add(orgId);
      for (const [club, stop] of memberships) {
        if (!clubs.has(club)) { stop(); memberships.delete(club); }
      }
      for (const club of clubs) {
        if (memberships.has(club)) continue;
        const member = db.collection("organizations").doc(club).collection("members").doc(uid);
        const stop = member.onSnapshot({ includeMetadataChanges: true }, snap => {
          if (!current() || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
          // Withdraw revoked teams immediately. Newly granted or held teams always
          // go through the server's policy check. Unaffected reports stay open.
          const data = snap.data();
          const allowed = new Set(data?.userUID === uid && data.status === "active" && data.role === "coach"
            && Array.isArray(data.teamIds) ? data.teamIds : []);
          const remaining = assigned?.filter(team => team.organizationId !== club || allowed.has(team.id));
          if (assigned && remaining && remaining.length !== assigned.length) {
            assigned = remaining;
            ready(remaining, false);
          }
          void refresh(false);
        }, () => { void refresh(); });
        memberships.set(club, stop);
      }
      assigned = teams;
      ready(teams, true);
    } catch {
      if (current() && request === generation) { assigned = undefined; failed(); }
    }
  }
  const visible = () => { if (document.visibilityState === "visible") void refresh(false); };
  const restored = (event: PageTransitionEvent) => { if (event.persisted) void refresh(false); };
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("pageshow", restored);
  void refresh();
  return () => {
    open = false;
    for (const stop of memberships.values()) stop();
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("pageshow", restored);
  };
}
