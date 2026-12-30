import { createRoot } from "react-dom/client";
import { BrowserRouter, useLocation } from "react-router-dom";
import OrganizationLeaderPage from "../src/pages/organization-leader/OrganizationLeaderPage";
import { organizationId, organizationName, uid, teams } from "./club";
import "./demo.css";

const query = new URLSearchParams(location.search);
if (!query.has("view") && !query.has("sample")) {
  query.set("view", "overview");
  history.replaceState(null, "", "?" + query.toString());
}

export function Demo() {
  const params = new URLSearchParams(useLocation().search);
  const sample = params.get("sample");
  const view = params.get("view");
  if (sample) return <main className="demo-welcome track-notes">
    <img src="/brand/posetek-p.svg" alt="PoseTek" width="48" height="48" />
    <h1>{sample === "recovery" ? "Sample recovery link" : organizationName}</h1>
    <p>{sample === "recovery" ? "This example opens from the demo club. Account changes are simulated."
      : "Explore the dashboard as the leader of a fictional club with " + teams.length + " teams."}</p>
    <a href="/?view=overview">Open leader demo</a>
  </main>;
  return <>
    <div className="demo-strip track-notes">
      <strong>Demo club</strong>
      <span>{view === "recovery" ? "Sample links only. Passwords stay the same."
        : view === "schedule" ? "Schedule requests are simulated." : "Fictional teams and players"}</span>
      <a href="/?view=overview">Reset demo</a>
    </div>
    <OrganizationLeaderPage uid={uid} organizationId={organizationId} organizationName={organizationName} />
  </>;
}

createRoot(document.getElementById("root")!).render(<BrowserRouter><Demo /></BrowserRouter>);
