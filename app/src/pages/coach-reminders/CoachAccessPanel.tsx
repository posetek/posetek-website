import { useCallback, useRef, useState } from "react";
import { auth } from "../../lib/firebase";
import { clubCall, getClubContext } from "../../lib/organization-data";
import type { ClubContext } from "../../lib/organization-data";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { staffName } from "../admin/lib/accountHierarchy";
import { dateLabel, usePrivateAction, vacavilleId } from "./reminders";
import { AdminDisclosure } from "./ReminderAdmin";
import { issueCoachInvitation, type OpenCoachInvitation } from "./coachInvitations";
import type { IssuedAccessLink } from "../../lib/access-link-issuer";

type Enrollment = { id: string; label: string; status: string; teamIds: string[]; expiresAtMillis: number };
type Coverage = { configured: boolean; heldTeamIds: string[]; partialHoldTeamIds: string[] };
type CoachAccessProps = { context: ClubContext; onNamedIssued: (link: IssuedAccessLink) => void };
export function CoachAccessPanel({ context, onNamedIssued }: CoachAccessProps) {
  if (context.organization?.id !== vacavilleId || !["manager", "admin"].includes(context.role)) return null;
  return (
    <section className="coach-reminders" aria-label="Coach account invitations">
      <AdminDisclosure title="Invite a coach and manage team coverage">
        <EnrollmentManager key={auth.currentUser?.uid} context={context} onNamedIssued={onNamedIssued} />
      </AdminDisclosure>
    </section>
  );
}
function EnrollmentManager({ context, onNamedIssued }: CoachAccessProps) {
  // Use the Staff directory's current read on open or a parent update. An explicit
  // refresh also rechecks memberships and named invitations changed elsewhere.
  const [directoryRevision, setDirectoryRevision] = useState(0);
  const load = useCallback(async () => {
    const directory = directoryRevision ? await getClubContext(vacavilleId) : context;
    if (directory.organization?.id !== vacavilleId || !["manager", "admin"].includes(directory.role))
      throw new Error("Vacaville staff management access is required.");
    const [{ links }, coverage] = await Promise.all([
      clubCall<{ links: Enrollment[] }>("listCoachEnrollmentLinks", { organizationId: vacavilleId }),
      clubCall<Coverage>("getCoachWorkspaceCoverage", { organizationId: vacavilleId }),
    ]);
    return { links, coverage, teams: directory.teams, staff: directory.staff, invitations: directory.invitations };
  }, [context, directoryRevision]);
  const { state, refresh } = useAccountLoad(load);
  const { busy, error, run } = usePrivateAction();
  const [coach, setCoach] = useState({ firstName: "", lastName: "", email: "" });
  const [teams, setTeams] = useState<string[]>([]),
    [issued, setIssued] = useState<(OpenCoachInvitation & { coachName: string }) | null>(null),
    [notice, setNotice] = useState("");
  const request = useRef<{ signature: string; id: string } | null>(null);
  const directory = state.kind === "ready" ? state.data : undefined;
  const coverage = directory?.coverage;
  const availableTeams = directory?.teams ?? [];
  const selectedTeams = availableTeams
    .filter(team => teams.includes(team.id) && !coverage?.heldTeamIds.includes(team.id))
    .map(team => team.id);
  const canInvite = coverage?.configured && selectedTeams.length > 0;
  function issue() {
    if (!canInvite) return;
    const signature = JSON.stringify([coach.firstName.trim(), coach.lastName.trim(), coach.email.trim(), [...selectedTeams].sort()]);
    if (!request.current || request.current.signature !== signature)
      request.current = { signature, id: crypto.randomUUID() };
    const requestId = request.current.id;
    setNotice("");
    void run(
      () => issueCoachInvitation(coach, selectedTeams, requestId),
      (result) => {
        setIssued(result.kind === "open" ? { ...result.link, coachName: [coach.firstName.trim(), coach.lastName.trim()].filter(Boolean).join(" ") } : null);
        setCoach({ firstName: "", lastName: "", email: "" });
        setTeams([]);
        request.current = null;
        if (result.kind === "named") onNamedIssued(result.link);
        else refresh();
      },
    );
  }
  return (
    <>
      <p>
        Select all teams for this coach and share one private link. To change a current coach’s teams, use Edit access in the staff list.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          issue();
        }}
      >
        <fieldset disabled={busy}>
          <legend>New coach invitation</legend>
          <label>
            First name
            <input required maxLength={100} value={coach.firstName} onChange={e => setCoach({ ...coach, firstName: e.target.value })} />
          </label>
          <label>{coach.email.trim() ? "Last name" : "Last name (optional)"}
            <input required={Boolean(coach.email.trim())} maxLength={100} value={coach.lastName} onChange={e => setCoach({ ...coach, lastName: e.target.value })} />
          </label>
          <label>Coach email (optional)
            <input type="email" maxLength={254} autoComplete="off" spellCheck={false} value={coach.email} onChange={e => setCoach({ ...coach, email: e.target.value })} />
          </label>
          <small>Enter an email to use for sign-in, or leave it blank for the coach to enter their own. New coaches choose their own password.</small>
          <div className="reminder-players">
            {availableTeams.map((t) => (
              <label key={t.id}>
                <input
                  type="checkbox"
                  disabled={!coverage?.configured || coverage.heldTeamIds.includes(t.id)}
                  checked={selectedTeams.includes(t.id)}
                  onChange={(e) =>
                    setTeams(e.target.checked ? [...teams, t.id] : teams.filter((id) => id !== t.id))
                  }
                />
                {t.name}
                {coverage?.heldTeamIds.includes(t.id) ? " · On hold" : ""}
              </label>
            ))}
          </div>
          <button type="submit" disabled={!canInvite || !coach.firstName.trim() || Boolean(coach.email.trim() && !coach.lastName.trim())}>
            Create coach link
          </button>
        </fieldset>
      </form>
      {issued && (
        <fieldset>
          <legend>Share privately with {issued.coachName}</legend>
          <label>
            Invitation link
            <input
              readOnly
              value={issued.activationUrl}
              autoComplete="off"
              onFocus={(e) => e.target.select()}
            />
          </label>
          <small>Expires {dateLabel(issued.expiresAtMillis)}.</small>
          <button type="button" disabled={busy} onClick={() => {
            void run(() => navigator.clipboard.writeText(issued.activationUrl), () => setNotice("Coach link copied."));
          }}>Copy link</button>
          <button type="button" onClick={() => setIssued(null)}>
            Done
          </button>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <header>
        <h4>Team coverage</h4>
        <button type="button" disabled={busy} onClick={() => setDirectoryRevision(n => n + 1)}>
          Refresh coach access
        </button>
      </header>
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "loading" && <p role="status">Checking invitations…</p>}
      {state.kind === "ready" && (
        <>
          {!coverage?.configured && <p>The club’s report access policy is pending review.</p>}
          {state.data.links.length >= 200 && <p>Showing up to 200 coach invitations.</p>}
          <ul>
            {state.data.teams.map((t) => {
              const active = state.data.staff
                .filter((s) => s.status === "active" && s.role === "coach" && s.teamIds.includes(t.id))
                .map(staffName);
              const pendingLinks = state.data.links
                .filter((l) => l.status === "pending" && l.expiresAtMillis > Date.now() && l.teamIds.includes(t.id))
                .map((l) => l.label);
              const pendingStaff = state.data.invitations
                .filter(
                  (s) =>
                    s.role === "coach" &&
                    s.status === "pending" &&
                    (s.expiresAtMillis ?? 0) > Date.now() &&
                    s.teamIds.includes(t.id),
                )
                .map((s) => [s.firstName, s.lastName].filter(Boolean).join(" "));
              return (
                <li key={t.id}>
                  <strong>{t.name}</strong> ·{" "}
                  {active.length ? "Assigned: " + active.join(", ") : "No active coach"}
                  {coverage?.heldTeamIds.includes(t.id) && " · Report access on hold"}
                  {coverage?.partialHoldTeamIds.includes(t.id) && " · Some coach report access is on hold"}
                  {[...pendingLinks, ...pendingStaff].length > 0 &&
                    " · Invited: " + [...pendingLinks, ...pendingStaff].join(", ")}
                </li>
              );
            })}
          </ul>
          {state.data.links.length > 0 && (
            <details>
              <summary>Coach invitation history</summary>
              {state.data.links.map((l) => (
                <article key={l.id}>
                  <strong>{l.label}</strong> · {l.status}
                  <p>
                    {state.data.teams
                      .filter((t) => l.teamIds.includes(t.id))
                      .map((t) => t.name)
                      .join(", ")}
                  </p>
                  {l.status === "pending" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void run(
                          () =>
                            clubCall("revokeCoachEnrollmentLink", { organizationId: vacavilleId, id: l.id }),
                          () => {
                            if (issued?.id === l.id) setIssued(null);
                            setNotice("Invitation revoked.");
                            refresh();
                          },
                        );
                      }}
                    >
                      Revoke invitation
                    </button>
                  )}
                </article>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}
