import { auth } from "../../lib/firebase";
import { ScheduleChangeRequest } from "../coach-view/share/ScheduleChangeRequest";
import type { RequestCopy } from "../coach-view/share/requestForm";
import { submitLeaderRequest } from "./leaderRequests";
import "./leader-change-request.scss";

const LEADER_REQUEST_COPY: Partial<RequestCopy> = {
  intro: "",
  label: "Want something changed?",
  placeholder: "Tell us. Example: move U12 Girls to Thursdays in January.",
  button: "Send",
  sending: "Sending…",
  sent: "Sent. We’ll take it from here.",
  error: "Couldn’t send. Try again.",
};

/**
 * The director's change box above the calendar. It sends the team shown at the moment of Send; a draft
 * stays while the director switches teams, but its request id is never reused for another team.
 */
export default function LeaderChangeRequest({ uid, organizationId, teamId, adminPreview = false }: {
  uid: string; organizationId: string; teamId: string | null; adminPreview?: boolean;
}) {
  async function submit(requestId: string, body: string) {
    if (adminPreview || auth.currentUser?.uid !== uid) throw new Error("Leader session changed");
    await submitLeaderRequest({ organizationId, teamId, requestId, body });
    if (auth.currentUser?.uid !== uid) throw new Error("Leader session changed");
  }
  return <div className="leader-panel leader-change-request">
    <ScheduleChangeRequest key={JSON.stringify([uid, organizationId])} scope={teamId ?? ""} layout="bar" copy={LEADER_REQUEST_COPY}
      submit={submit} disabled={adminPreview} disabledReason="Preview only"/>
  </div>;
}
