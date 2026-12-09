import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { LightChartSurface } from "../../insights/ChartSurface";
import AdminHeader from "./AdminHeader";
import D1ReferralSession from "./D1ReferralSession";
import InboxSession from "./InboxSession";
import "../admin-workspace.scss";

// A compatibility redirect opens the same tool as its canonical pathname.
const arrivalDestinations: Record<string, string> = {
  "/admin": "/admin/accounts",
  "/admin/organizations": "/admin/accounts",
  "/admin/programs/personalized": "/admin/programs",
  "/admin/schedule-requests": "/admin/inbox",
};

function AdminArrivalRule() {
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const settleIfReduced = () => { if (preference.matches) setSettled(true); };
    settleIfReduced();
    preference.addEventListener("change", settleIfReduced);
    return () => preference.removeEventListener("change", settleIfReduced);
  }, []);

  return <span className="admin-arrival-rule" aria-hidden="true" data-admin-arrival={settled ? "settled" : "opening"}
    onAnimationEnd={() => setSettled(true)} />;
}

export default function AdminWorkspace({ ready, uid = "", email, preview = false, onSignOut, insights = false, trackNotes = false, referralReviewCount, referralsEnabled = ready && !preview, children }: {
  ready: boolean; uid?: string; email?: string; preview?: boolean; onSignOut(): void; insights?: boolean; trackNotes?: boolean; referralReviewCount?: number; referralsEnabled?: boolean; children: ReactNode;
}) {
  const path = useLocation().pathname.replace(/\/$/, "");
  return <div className={`pt-pose portal-body pt-admin pt-admin--lightning admin-workspace${ready ? " admin-ready" : ""}${insights ? " pt-insights" : ""}${trackNotes ? " admin-track-notes track-notes" : ""}`}>
    {trackNotes && path !== "/admin/feeds" && <AdminArrivalRule key={arrivalDestinations[path] ?? path} />}
    <D1ReferralSession key={uid} enabled={referralsEnabled}>{(count, notices) => <InboxSession key={uid} uid={uid} enabled={ready && !preview}>{(open, fresh) => <>
      <a className="admin-workspace__skip" href="#admin-main">Skip to workspace</a>
      <AdminHeader key={uid} ready={ready} uid={uid} email={email} preview={preview} onSignOut={onSignOut}
        counts={{ "/admin/academy-referrals": referralReviewCount ?? count, "/admin/inbox": open }} fresh={{ "/admin/inbox": fresh }} />
      <main id="admin-main" tabIndex={-1} className={`admin-workspace__content ${insights ? "insights-shell" : "admin-shell"}`}>
        {trackNotes ? <LightChartSurface>{children}</LightChartSurface> : children}
      </main>
      {notices}
    </>}</InboxSession>}</D1ReferralSession>
  </div>;
}
