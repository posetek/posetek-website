import { useEffect } from "react";
import { auth } from "../firebase";
import { browserEngagementEnvironment } from "../insight-usage/browser";
import { clubCall } from "../organization-data";
import { startCoachPageSession } from "./session";

/** Mount only inside a real signed-in coach report with confirmed server scope. */
export default function CoachPageActivity({ uid, organizationId, teamId }: {
  uid: string; organizationId: string; teamId: string | null;
}) {
  useEffect(() => {
    if (auth.currentUser?.uid !== uid || auth.currentUser.isAnonymous) return;
    return startCoachPageSession(uid, browserEngagementEnvironment(() => auth.currentUser?.uid), interval =>
      clubCall("recordCoachPageActivity", { organizationId, teamId, ...interval }));
  }, [uid, organizationId, teamId]);
  return <p className="insights-note">Your organization leader can see your estimated active time on this coach page.</p>;
}
