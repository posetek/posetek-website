import type { ReactNode } from "react";
import AdminHeader from "./AdminHeader";
import D1ReferralSession from './D1ReferralSession';
import "../admin-workspace.scss";

export default function AdminWorkspace({ ready, uid = "", email, preview = false, onSignOut, insights = false, referralReviewCount, referralsEnabled = ready && !preview, children }: {
  ready: boolean; uid?: string; email?: string; preview?: boolean; onSignOut(): void; insights?: boolean; referralReviewCount?: number; referralsEnabled?: boolean; children: ReactNode;
}) {
  return <D1ReferralSession key={uid} enabled={referralsEnabled}>{(count, notices) => <div className={`pt-pose portal-body pt-admin pt-admin--lightning admin-workspace${ready ? " admin-ready" : ""}${insights ? " pt-insights" : ""}`}>
    <a className="admin-workspace__skip" href="#admin-main">Skip to workspace</a>
    <AdminHeader key={uid} ready={ready} uid={uid} email={email} preview={preview} referralReviewCount={referralReviewCount ?? count} onSignOut={onSignOut} />
    <main id="admin-main" tabIndex={-1} className={`admin-workspace__content ${insights ? "insights-shell" : "admin-shell"}`}>{children}</main>
    {notices}
  </div>}</D1ReferralSession>;
}
