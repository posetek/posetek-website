import { useState } from "react";
import { canRequest, canWithdraw, privacyUrl, reminderChange, termsUrl } from "./workoutSms";
import type { LinkedChild, ReminderAction, ReminderPermission } from "./workoutSms";
import "./guardian-workout.css";

type Props = {
  child: LinkedChild;
  view: ReminderPermission;
  busy: boolean;
  onChange: (action: ReminderAction, form?: FormData) => void;
};

function Policies() {
  return <div className="gw-policies">
    <a href={termsUrl} target="_blank" rel="noopener noreferrer">SMS terms</a>
    <a href={privacyUrl} target="_blank" rel="noopener noreferrer">SMS privacy notice</a>
  </div>;
}

export function GuardianWorkoutChoice({ child, view, busy, onChange }: Props) {
  const [reopen, setReopen] = useState(false);
  const [complete, setComplete] = useState(false);
  const { status } = view;
  if (canWithdraw(view)) {
    const pending = status === "pending";
    const paused = status === "held" || status === "stopped";
    return <section>
      <h2>{child.firstName} · {view.teamName || child.teamName}</h2>
      <p role="status">{paused
        ? "Texts are paused. You can still withdraw permission for this player."
        : pending
          ? "Your request is pending. PoseTek staff will check your guardian account and phone number. Texts can start only when your team’s reminder service is available."
          : "You’ve given permission for workout reminders."}</p>
      {!paused && view.last4 && /^\d{4}$/.test(view.last4) && <p>Mobile ending in {view.last4}</p>}
      <button type="button" disabled={busy} onClick={() => onChange("withdraw")}>
        {paused ? "Withdraw permission" : pending ? "Withdraw request" : "Turn off reminders"}
      </button>
      <Policies />
    </section>;
  }
  if (!canRequest(view)) {
    return <p role="status">{status === "verifyEmail"
      ? "Verify your guardian email, then sign in again."
      : status === "stopped"
        ? "Texts are stopped for this number. Contact PoseTek support if you need help."
        : "Workout reminders are unavailable for this player. Contact PoseTek support for help."}</p>;
  }
  if (status !== "available" && !reopen) {
    return <section>
      <h2>{child.firstName} · {view.teamName}</h2>
      <p role="status">{status === "skipped" ? "You skipped workout reminders." : "Your permission has been withdrawn."} You can review this choice here anytime.</p>
      <button type="button" onClick={() => setReopen(true)}>Review reminders</button>
    </section>;
  }
  return <form method="post" autoComplete="off"
    onChange={(event) => setComplete(!!reminderChange(child.playerId, view, "request", new FormData(event.currentTarget)))}
    onSubmit={(event) => {
      event.preventDefault();
      if (complete && !busy) onChange("request", new FormData(event.currentTarget));
    }}>
    <p className="gw-club">{view.organizationName}</p>
    <h2>{child.firstName} · {view.teamName}</h2>
    <p>Workout texts are optional for parents and legal guardians. You can request them now. Texts can start only after staff review and once your team’s reminder service is available.</p>
    <fieldset disabled={busy}>
      <label>Your full name
        <input name="guardianName" required maxLength={100} autoComplete="off" />
      </label>
      <label>Your U.S. mobile number
        <input name="mobile" type="tel" inputMode="tel" required maxLength={24} autoComplete="off" />
      </label>
      <label className="gw-check"><input type="checkbox" name="agreed" required /><span>{view.disclosure}</span></label>
      <Policies />
      <label className="gw-check"><input type="checkbox" name="privacyAcknowledged" required /><span>I have read the SMS privacy notice.</span></label>
      <div className="gw-actions">
        <button type="submit" className="gw-request" disabled={!complete || busy}>Request reminders</button>
        {status === "available"
          ? <button type="button" onClick={() => onChange("skip")}>Skip for now</button>
          : <button type="button" onClick={() => { setComplete(false); setReopen(false); }}>Cancel</button>}
      </div>
    </fieldset>
  </form>;
}
