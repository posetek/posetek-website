import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { auth } from "../../lib/firebase";
import { getAdminLeaderPreviewAccess, getOrganizationLeaderAccess, type AdminLeaderPreviewAccess, type LeaderAccess } from "../../lib/organization-leader-access";
import { adminLeaderDashboardPath } from "../../lib/organization-leader-path";
import OrganizationLeaderPage from "../organization-leader/OrganizationLeaderPage";
import { authErrorCode } from "../landing/account-entry";
import LeaderSignIn from "./LeaderSignIn";
import LeaderOpeningRule from "../organization-leader/LeaderOpeningRule";
import "./organization-leader-entry.scss";

type Session = { uid: string; access: LeaderAccess | AdminLeaderPreviewAccess } | { error: true };

export default function OrganizationLeaderEntry({ adminOrganizationId }: { adminOrganizationId?: string }) {
  const location = useLocation();
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    document.title = "Organization dashboard | PoseTek";
    let generation = 0;
    let needsRecheck = false;
    let pending = false;
    let admitted = false;
    function check(user: typeof auth.currentUser, background = false) {
      const request = ++generation;
      needsRecheck = false;
      if (!background) setChecking(true);
      if (!user) {
        admitted = false;
        setSession(null);
        pending = false;
        setChecking(false);
        return;
      }
      if (document.visibilityState === "hidden") { needsRecheck = true; return; }
      pending = true;
      const current = () => request === generation && auth.currentUser?.uid === user.uid;
      const accessRequest = adminOrganizationId !== undefined
        ? getAdminLeaderPreviewAccess(adminOrganizationId) : getOrganizationLeaderAccess();
      void accessRequest.then(access => {
        if (!current()) return;
        pending = false;
        admitted = access.role !== "none";
        setSession({ uid: user.uid, access });
        setChecking(false);
      }).catch((cause: unknown) => {
        if (!current()) return;
        pending = false;
        admitted = false;
        setSession(authErrorCode(cause) === "permission-denied" ? { uid: user.uid, access: { role: "none" } } : { error: true });
        setChecking(false);
      });
    }
    function obscure() {
      // Password managers can take window focus while filling the guest form.
      if (!auth.currentUser) return;
      needsRecheck = true; pending = false; ++generation; setChecking(true);
    }
    function resume() { if (needsRecheck && document.visibilityState !== "hidden") check(auth.currentUser); }
    function visibility() { if (document.visibilityState === "hidden") obscure(); else resume(); }
    function restored(event: PageTransitionEvent) { if (event.persisted) { obscure(); resume(); } }
    const stop = auth.onAuthStateChanged(user => {
      admitted = false; setSession(null); setSwitchError(false); setSwitching(false); check(user);
    });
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
  }, [attempt, adminOrganizationId]);

  async function switchAccount() {
    setSwitchError(false);
    setSwitching(true);
    try { await auth.signOut(); } catch { setSwitchError(true); setSwitching(false); }
  }

  // Keep date/team selections for a returning leader. On denial or identity
  // change, unmount the workspace and all recovery details held in memory.
  const identity = session && "uid" in session && session.uid === auth.currentUser?.uid ? session : null;
  const access = identity?.access;
  const admitted = access?.role === "leader" && adminOrganizationId === undefined
    || access?.role === "admin-preview" && access.organizationId === adminOrganizationId;
  const leader = identity && admitted ? { uid: identity.uid, ...access } : null;
  return <>
    {leader && <div hidden={checking}><OrganizationLeaderPage key={JSON.stringify([leader.uid, leader.organizationId])}
      uid={leader.uid} organizationId={leader.organizationId} organizationName={leader.organizationName} adminPreview={leader.role === "admin-preview"} /></div>}
    {(checking || !leader) && <div className="leader-entry track-notes" data-clarity-mask="true"><main>
      <div className="leader-entry-brand"><img src="/brand/posetek-p.svg" width="32" height="32" alt="" /><strong>PoseTek</strong></div>
      {!checking && <LeaderOpeningRule />}
      <h1>Organization dashboard</h1>
      {checking ? <p role="status">Checking your organization access…</p>
        : !session ? (adminOrganizationId !== undefined
          ? <><p>Sign in with your PoseTek administrator account to preview this dashboard.</p>
            <Link className="leader-help" to={`/signin?returnTo=${encodeURIComponent(adminLeaderDashboardPath(adminOrganizationId, location.search))}`}>Sign in to PoseTek Admin</Link></>
          : <LeaderSignIn />)
        : <>
          {"error" in session
            ? <><p role="alert">Your organization access could not be checked.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></>
            : <p>{adminOrganizationId !== undefined ? "This account cannot preview this organization in PoseTek Admin."
              : "This account has no organization leader access. Contact PoseTek if you need access."}</p>}
          <button type="button" disabled={switching} onClick={switchAccount}>{switching ? "Signing out…" : "Use another account"}</button>
          {adminOrganizationId !== undefined && <div><Link className="leader-help" to="/organization/leader">Go to leader sign-in</Link></div>}
          {switchError && <p role="alert">Sign-out could not be completed. Please try again.</p>}
        </>}
    </main></div>}
  </>;
}
