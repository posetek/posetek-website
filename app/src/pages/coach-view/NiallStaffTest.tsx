import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { staffTestPath } from "../../lib/coach-report-destination";
import { auth } from "../../lib/firebase";
import { confirmStaffTest, notices, readStaffTest, sendStaffTest, type Status } from "./staffTest";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { usePrivateAction, vacavilleId } from "../coach-reminders/reminders";
import "../../../fieldkit/assets/track-notes-fonts.css";
import "./coach-account-report.css";
import "./coach-reader-theme.css";
import "./niall-staff-test.css";

// A fresh request to /signin serves the standalone player sign-in. Keep the
// coach app's sign-in alias even if the admin opens the link in a new tab.
const signIn = "/kickai.html?" + new URLSearchParams({ returnTo: staffTestPath });
const signInLink = <Link to={signIn}>Sign in with a verified PoseTek Admin account</Link>;

export function StaffReminder({ uid }: { uid: string }) {
  const load = useCallback(() => readStaffTest(uid), [uid]);
  const { state, refresh } = useAccountLoad(load);
  const { busy, run } = usePrivateAction();
  const [attempted, setAttempted] = useState("");
  const [outcome, setOutcome] = useState<Status>();
  if (state.kind === "loading") return <p role="status">Checking staff access…</p>;
  if (state.kind === "ready" && !state.data) return signInLink;
  const test = state.kind === "ready" ? state.data : null;
  const preview = test?.status === "ready" && test.permitId !== attempted ? test : null;
  function send() {
    if (!preview || busy || !confirmStaffTest(uid, preview)) return;
    setAttempted(preview.permitId);
    void run(() => sendStaffTest(preview.permitId), setOutcome);
  }
  const status = outcome ?? (test?.status === "ready" ? "unknown" : test?.status);
  return <>
    <h2>Demo Player · Staff test</h2>
    {preview ? <>
      <p>One text to the staff phone ending in <strong>{preview.last4}</strong>. No families will receive it.</p>
      <blockquote>{preview.message}</blockquote>
      <button type="button" className="ca-signin" onClick={send}>Send test text</button>
    </> : <p role="status">{busy ? "Submitting the test…" : status ? notices[status] : "Couldn’t check the test status."}</p>}
    <button type="button" disabled={busy} onClick={() => { setOutcome(undefined); refresh(); }}>Refresh status</button>
    <a href={`/admin/messaging?orgId=${vacavilleId}`}>Check replies in the Vacaville inbox</a>
  </>;
}

export default function NiallStaffTest() {
  const [uid, setUid] = useState<string | null>();
  useEffect(() => {
    document.title = "Staff test | PoseTek";
    return auth.onAuthStateChanged(user => setUid(user?.uid ?? null));
  }, []);
  return <div className="track-notes tn-coach-reader ca-report" data-clarity-mask="true">
    <main className="ca-state ca-staff-test">
      <strong>Niall · U16 Boys · Staff test</strong>
      <h1>Athlete Follow Up</h1>
      {uid === undefined ? <p role="status">Checking account…</p> : uid
        ? <StaffReminder key={uid} uid={uid} />
        : signInLink}
    </main>
  </div>;
}
