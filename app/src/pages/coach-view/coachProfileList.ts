import { auth, db } from "../../lib/firebase";
import { getClubContext } from "../../lib/organization-data";
import { membershipFrom } from "../../lib/organization";
import { coachWorkspacePath } from "../../lib/coach-navigation";
import { scheduleRoster, type RosterPlayer } from "./scheduleReads";

export function myPlayersPath(orgId?: string, teamId?: string) {
  return coachWorkspacePath("", { view: "profiles", orgId, teamId });
}

type Team = { id: string; name: string };
export type ProfileList =
  | { status: "loading" | "denied" | "error" }
  | { status: "ready"; orgId: string; team: Team; teams: Team[]; players: RosterPlayer[] };

// The club callable resolves the signed-in coach's assignments independently
// of team report publication. Only project names from the selected team.
export function watchCoachProfiles(
  uid: string, orgId: string | undefined, teamId: string | undefined, update: (list: ProfileList) => void,
) {
  let generation = 0;
  let unsubscribe: (() => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    clearTimeout(timeout);
    unsubscribe?.();
    unsubscribe = undefined;
  }
  async function refresh() {
    const request = ++generation;
    stop();
    const current = () => generation === request && auth.currentUser?.uid === uid;
    const fail = (status: "denied" | "error") => {
      if (!current()) return;
      ++generation;
      stop();
      update({ status });
    };
    if (!current()) return;
    update({ status: "loading" });
    // A cached snapshot can arrive while disconnected and never be confirmed.
    timeout = setTimeout(() => fail("error"), 15000);
    try {
      const club = await getClubContext(orgId);
      if (!current()) return;
      const org = club.organization;
      if (club.role !== "coach" || org?.schemaVersion !== 2 || !org.id || (orgId && org.id !== orgId)) return fail("denied");
      const teams = club.teams.filter(team => team.organizationId === org.id).map(({ id, name }) => ({ id, name }));
      const team = teamId ? teams.find(entry => entry.id === teamId) : teams[0];
      if (!team) return fail("denied");
      const players = scheduleRoster(club, org.id, team.id);
      const member = db.collection("organizations").doc(org.id).collection("members").doc(uid);
      unsubscribe = member.onSnapshot({ includeMetadataChanges: true }, snapshot => {
        if (!current() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        const membership = membershipFrom(uid, org.id, snapshot.data() ?? {});
        if (membership?.role !== "coach" || !membership.teamIds.includes(team.id)) return fail("denied");
        clearTimeout(timeout);
        update({ status: "ready", orgId: org.id, team, teams: teams.filter(t => membership.teamIds.includes(t.id)), players });
      }, () => fail("denied"));
    } catch (error) {
      const code = String((error as { code?: string })?.code).split("/").pop();
      fail(code === "permission-denied" ? "denied" : "error");
    }
  }
  const visible = () => { if (document.visibilityState === "visible") void refresh(); };
  const restored = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("pageshow", restored);
  void refresh();
  return () => {
    ++generation;
    stop();
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("pageshow", restored);
  };
}
