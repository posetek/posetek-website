import { uid, organizationId } from "./club";
import { makeReport } from "./report";
import { makeSchedule } from "./schedule";
import { messageHistory, weeklyReport } from "./outreach";
import { simulateRecovery, type RecoveryAction } from "./recovery";

// This module replaces the Firebase client at build time, including lazy imports.
const user = {
  uid,
  getIdTokenResult: async () => ({ claims: { auth_time: Date.now() / 1000 } }),
};
export const auth = {
  currentUser: user,
  onAuthStateChanged(callback: (value: typeof user) => void) {
    callback(user);
    return () => {};
  },
  async signOut() { location.replace("/?sample=welcome"); },
};

type DemoCall = RecoveryAction & {
  organizationId: string;
  teamId?: string;
  weekStart?: string;
  period?: "allTime";
  startDate?: string;
  endDate?: string;
  includeActivePlayers?: true;
  historyCoachUid?: string;
  body?: string;
  remindersOnly?: boolean;
};
function handle(name: string, input: DemoCall) {
  if (name === "revokeAccountAccessLink") return simulateRecovery(name, input);
  if (input.organizationId !== organizationId) throw new Error("Unknown demo club");
  const scope = { organizationId, teamId: input.teamId ?? null };
  switch (name) {
    case "getOrganizationLeaderSchedule":
      if (!input.weekStart) throw new Error("Choose a week");
      return makeSchedule({ ...scope, weekStart: input.weekStart });
    case "getOrganizationLeaderReport": {
      const { startDate, endDate, weekStart, historyCoachUid, includeActivePlayers } = input;
      if (input.remindersOnly && weekStart) {
        if (scope.teamId && historyCoachUid) return messageHistory({ organizationId, teamId: scope.teamId, weekStart, historyCoachUid });
        return weeklyReport({ ...scope, weekStart });
      }
      if (input.period === "allTime") return makeReport({ ...scope, period: "allTime", includeActivePlayers });
      if (!startDate || !endDate) throw new Error("Choose a report period");
      return makeReport({ ...scope, startDate, endDate, includeActivePlayers });
    }
    case "submitOrganizationLeaderRequest":
      return { request: { ...scope, body: input.body, id: input.requestId, createdAt: Date.now() } };
    default:
      return simulateRecovery(name, input);
  }
}

export const cloud = {
  httpsCallable: (name: string) => async (input: DemoCall) => ({ data: handle(name, input) }),
};

// Only the scoped leader screen is mounted. Fail closed if an unrelated reader is introduced.
export const db = Object.freeze({});
export default Object.freeze({});
