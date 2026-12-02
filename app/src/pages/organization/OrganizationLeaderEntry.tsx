import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { auth } from "../../lib/firebase";
import { getOrganizationLeaderAccess, type LeaderAccess } from "../../lib/organization-leader-access";
import OrganizationLeaderPage from "../organization-leader/OrganizationLeaderPage";
import "./organization.scss";

type Session = { uid: string; access: LeaderAccess } | { error: true };

export default function OrganizationLeaderEntry() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    document.title = "Organization dashboard | PoseTek";
    let generation = 0, needsRecheck = false, pending = false, admitted = false;
    function check(user: typeof auth.currentUser, background = false) {
      const request = ++generation;
      needsRecheck = false;
      if (!background) setChecking(true);
      if (!user) {
        admitted = false;
        setSession(null);
        navigate("/signin?returnTo=%2Forganization%2Fleader", { replace: true });
        return;
      }
      if (document.visibilityState === "hidden") { needsRecheck = true; return; }
      pending = true;
      const current = () => request === generation && auth.currentUser?.uid === user.uid;
      void getOrganizationLeaderAccess().then(access => {
        if (current()) { pending = false; admitted = access.role === "leader"; setSession({ uid: user.uid, access }); setChecking(false); }
      }).catch(() => {
        if (current()) { pending = false; admitted = false; setSession({ error: true }); setChecking(false); }
      });
    }
    function obscure() { needsRecheck = true; pending = false; ++generation; setChecking(true); }
    function resume() { if (needsRecheck && document.visibilityState !== "hidden") check(auth.currentUser); }
    function visibility() { if (document.visibilityState === "hidden") obscure(); else resume(); }
    function restored(event: PageTransitionEvent) { if (event.persisted) { obscure(); resume(); } }
    const stop = auth.onAuthStateChanged(user => { admitted = false; setSession(null); check(user); });
    // A continuously visible report also expires when access is removed.
    const timer = window.setInterval(() => {
      if (admitted && !pending && !needsRecheck && document.visibilityState === "visible") check(auth.currentUser, true);
    }, 60_000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", obscure);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", obscure);
    window.addEventListener("pageshow", restored);
    return () => {
      ++generation; stop(); window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", obscure);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", obscure);
      window.removeEventListener("pageshow", restored);
    };
  }, [navigate, attempt]);

  // Keep date/team selections for a returning leader. On denial or identity
  // change, unmount the workspace and all recovery details held in memory.
  const leader = session && "uid" in session && session.uid === auth.currentUser?.uid && session.access.role === "leader"
    ? { uid: session.uid, organizationId: session.access.organizationId, organizationName: session.access.organizationName } : null;
  return <>
    {leader && <div hidden={checking}><OrganizationLeaderPage key={JSON.stringify([leader.uid, leader.organizationId])} {...leader}/></div>}
    {(checking || !leader) && <div className="pt-pose portal-body pt-club"><main className="club-shell">
      <h1>Organization dashboard</h1>
      {checking || !session ? <p role="status">Checking your organization access…</p> : "error" in session
        ? <><p role="alert">Your organization access could not be checked.</p><button type="button" className="quiet-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></>
        : <><p>This account has no organization leader access.</p><Link className="club-inline-link" to="/signin">Return to sign in</Link></>}
    </main></div>}
  </>;
}
