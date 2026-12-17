import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { clubCall } from "../../lib/organization-data";
import type { ClubContext } from "../../lib/organization-data";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { staffName } from "../admin/lib/accountHierarchy";
import { canRecordPaper, dateLabel, guardianPermissionRoute, permissionChange, phoneReview, reviewablePhone, reviewableRequest, reminderOrganizations, usePrivateAction, vacavilleId } from "./reminders";
import type { ParentReply, PermissionScope } from "./reminders";
import { canInviteParent } from "./parentInvitation";
import { ParentAccount } from "./ParentAccount";
import "./reminders.css";

export function AdminDisclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{title}</summary>
      {open && children}
    </details>
  );
}

type InboxContext = ClubContext & { organization: NonNullable<ClubContext["organization"]> };

function inboxContext(context: ClubContext): InboxContext | null {
  const { organization, role } = context;
  if (!organization || !reminderOrganizations.has(organization.id) || (role !== "admin" && role !== "manager")) return null;
  return { ...context, organization, teams: context.teams.filter(team => team.organizationId === organization.id) };
}

export function ManagerReplyInbox({ context }: { context: ClubContext }) {
  if (context.role !== "manager" || !context.organization || !reminderOrganizations.has(context.organization.id)) return null;
  return (
    <section key={context.organization.id} className="club-card coach-reminders">
      <AdminDisclosure title="Parent inbox">
        <ReplyInbox context={context} />
      </AdminDisclosure>
    </section>
  );
}

type PageOfReplies = { replies: ParentReply[]; nextCursor?: string | null };
export function ReplyInbox({ context, forwardedOnly = false }: { context: ClubContext; forwardedOnly?: boolean }) {
  const scope = inboxContext(context);
  if (!scope) return null;
  return <ClubReplies key={JSON.stringify([scope.organization.id, scope.role, forwardedOnly])}
    context={scope} forwardedOnly={forwardedOnly} />;
}

function ClubReplies({ context, forwardedOnly }: { context: InboxContext; forwardedOnly: boolean }) {
  const organizationId = context.organization.id;
  const includeStaff = organizationId === vacavilleId && context.role === "admin" && !forwardedOnly;
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages.at(-1);
  const load = useCallback(
    async () => {
      const page = await clubCall<PageOfReplies>("listAdminParentReplies", {
        organizationId,
        ...(cursor ? { cursor } : {}),
      });
      const replies = page.replies.filter(reply => reply.staffTest ? includeStaff : !forwardedOnly || reply.forwardedCoachUid);
      return { ...page, replies };
    },
    [cursor, forwardedOnly, organizationId, includeStaff],
  );
  const { state, refresh } = useAccountLoad(load);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPages([]);
          refresh();
        }}
      >
        {forwardedOnly ? "Refresh forwarded replies" : "Refresh inbox"}
      </button>
      {state.kind === "loading" && <p role="status">Loading replies…</p>}
      {state.kind === "error" && <p role="alert">{state.message}</p>}
      {state.kind === "ready" && (
        <>
          {!state.data.replies.length && (
            <p role="status">
              {forwardedOnly ? "No forwarded replies" : "No parent replies"}
              {cursor || state.data.nextCursor ? " on this page." : " yet."}
              {state.data.nextCursor && " Choose Older replies to continue."}
            </p>
          )}
          {state.data.replies.map((r) => (
            <ForwardReply key={r.id} reply={r} context={context} onForward={refresh} />
          ))}
          {pages.length > 0 && (
            <button type="button" onClick={() => setPages((p) => p.slice(0, -1))}>
              Newer replies
            </button>
          )}
          {state.data.nextCursor && (
            <button type="button" onClick={() => setPages((p) => [...p, state.data.nextCursor!])}>
              Older replies
            </button>
          )}
        </>
      )}
    </>
  );
}
function ForwardReply({
  reply,
  context,
  onForward,
}: {
  reply: ParentReply;
  context: InboxContext;
  onForward: () => void;
}) {
  const teamIds = context.teams.filter(team => reply.teamIds?.includes(team.id)).map(team => team.id);
  const [teamId, setTeamId] = useState(teamIds.length === 1 ? teamIds[0] : "");
  const [coachUid, setCoachUid] = useState("");
  const { busy, error, run } = usePrivateAction();
  const coaches = context.staff.filter(
    (s) => s.status === "active" && s.role === "coach" && s.teamIds.includes(teamId),
  );
  const forwardedTeam = context.teams.find(team => team.id === reply.forwardedTeamId);
  const recipient = context.staff.find((s) => s.userUID === reply.forwardedCoachUid);
  return (
    <article>
      <header>
        <strong>
          {reply.parentLabel || "Parent reply"}
          {reply.fromLast4 ? " · ending " + reply.fromLast4 : ""}
        </strong>
        <small>{dateLabel(reply.receivedAt)}</small>
      </header>
      <p>{reply.body}</p>
      {reply.staffTest !== true && !!reply.context?.length && (
        <details>
          <summary>Recent reminders to this household</summary>
          {reply.context.map((c) => (
            <blockquote key={c.campaignId}>
              <strong>{c.teamName}</strong> · {dateLabel(c.createdAt)}
              <p>{c.body}</p>
            </blockquote>
          ))}
        </details>
      )}
      {reply.command ? (
        <p role="status">
          {reply.command === "STOP"
            ? "Opt-out recorded. Further reminders are blocked."
            : "SMS keyword received: " + reply.command}
        </p>
      ) : reply.staffTest === true ? (
        <p>Staff only. This test reply stays in the Admin inbox.</p>
      ) : reply.forwardedCoachUid ? (
        <p>Forwarded to <strong>{recipient ? staffName(recipient) : "the assigned coach"}</strong>{forwardedTeam && <> · {forwardedTeam.name}</>}.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (teamIds.includes(teamId) && coaches.some((s) => s.userUID === coachUid)) {
              void run(
                () =>
                  clubCall("forwardAdminParentReply", {
                    organizationId: context.organization.id,
                    replyId: reply.id,
                    teamId,
                    coachUid,
                  }),
                onForward,
              );
            }
          }}
        >
          <fieldset disabled={busy}>
            <legend>Forward this reply</legend>
            <label>
              Team
              <select
                required
                value={teamId}
                onChange={(e) => {
                  setTeamId(e.target.value);
                  setCoachUid("");
                }}
              >
                <option value="">Choose a team</option>
                {context.teams
                  .filter((t) => teamIds.includes(t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Coach
              <select required value={coachUid} onChange={(e) => setCoachUid(e.target.value)}>
                <option value="">Choose a current coach</option>
                {coaches.map((s) => (
                  <option value={s.userUID} key={s.userUID}>
                    {staffName(s)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={!coachUid || !coaches.some((s) => s.userUID === coachUid)}>
              Forward to coach
            </button>
            {!teamIds.length && <small>Verify this household’s team before forwarding.</small>}
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

export function GuardianConsent({ context }: { context: ClubContext }) {
  const scope = inboxContext(context);
  if (!scope) return null;
  return <ClubPermissions key={JSON.stringify([scope.organization.id, scope.role])} context={scope} />;
}

function ClubPermissions({ context }: { context: InboxContext }) {
  const organizationId = context.organization.id;
  const [team, chooseTeam] = useState("");
  const [playerId, choosePlayer] = useState("");
  const players = context.teams.some(t => t.id === team)
    ? context.players.filter((p) => p.organizationId === organizationId && p.teamId === team)
    : [];
  return (
    <>
      <label>
        Team
        <select
          value={team}
          onChange={(e) => {
            chooseTeam(e.target.value);
            choosePlayer("");
          }}
        >
          <option value="">Choose a team</option>
          {context.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {team && (
        <label>
          Player
          <select value={playerId} onChange={(e) => choosePlayer(e.target.value)}>
            <option value="">Choose a player</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {[p.firstName, p.lastName].filter(Boolean).join(" ")}
              </option>
            ))}
          </select>
        </label>
      )}
      {players.some((p) => p.id === playerId) && (
        <ConsentForm key={JSON.stringify([team, playerId])} organizationId={organizationId} teamId={team} playerId={playerId} role={context.role} />
      )}
    </>
  );
}

export function ConsentForm({ organizationId, teamId, playerId, role }: PermissionScope & { role: ClubContext["role"] }) {
  const route = useMemo(
    () => guardianPermissionRoute({ organizationId, teamId, playerId }),
    [organizationId, teamId, playerId],
  );
  const { state, refresh } = useAccountLoad(route.load);
  const { busy, error, run } = usePrivateAction();
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState("");
  const [validation, setValidation] = useState("");
  if (state.kind === "error")
    return (
      <>
        <p role="alert">{state.message}</p>
        <button type="button" onClick={refresh}>
          Retry contact check
        </button>
      </>
    );
  if (state.kind === "loading") return <p role="status">Checking guardian contact…</p>;
  const request = reviewableRequest(state.data);
  const phone = phoneReview(state.data);
  const phoneAllowed = phone && reviewablePhone(state.data);
  const paperAllowed = canRecordPaper(state.data, organizationId);
  return <>
    {!choice && state.data.last4 && canInviteParent(role, state.data, playerId) && (
      <AdminDisclosure title="Parent account">
        <ParentAccount key={state.data.last4} scope={{ organizationId, teamId, playerId }} last4={state.data.last4} />
      </AdminDisclosure>
    )}
    <form className="ph-no-capture" data-clarity-mask="true" autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const data = permissionChange(state.data, new FormData(e.currentTarget), organizationId);
        if (!data) {
          setValidation("Check the consent record, four digits and all three confirmations.");
          return;
        }
        setValidation("");
        void run(
          () => route.save(data),
          () => {
            setChoice("");
            setNotice("Guardian reminder settings saved.");
            refresh();
          },
        );
      }}
    >
      <p>
        SMS permission: <strong>{state.data.state}</strong>
        {state.data.last4 && " · phone ending " + state.data.last4}
      </p>
      {state.data.enrollmentOnly && <p role="status">
        {state.data.pendingReview === true && "Guardian request received. "}
        Enrollment is open. Approval and team texts are unavailable.
      </p>}
      {phone && <fieldset>
        <legend>Parent phone verified · review pending</legend>
        <strong>{phone.guardianName}</strong>
        <span>{phone.relationship === "parent" ? "Parent" : "Legal guardian"} · {dateLabel(phone.consentedAt)}</span>
        <small>Consent record {phone.evidenceRef} · {phone.disclosureVersion}</small>
        <small>Confirm the family relationship with team staff. No player account access was granted.</small>
      </fieldset>}
      {request && <fieldset>
        <legend>Guardian request awaiting review</legend>
        <strong>{request.guardianName}</strong>
        <span>{dateLabel(request.consentedAt)} · {request.disclosureVersion}</span>
        <small>Guardian account {request.guardianUid}</small>
        <small>Consent record {request.evidenceRef}</small>
      </fieldset>}
      <label>
        Change permission
        <select
          name="choice"
          disabled={busy}
          required
          value={choice}
          onChange={(e) => {
            setChoice(e.target.value);
            setValidation("");
            setNotice("");
          }}
        >
          <option value="">Choose a change</option>
          {phoneAllowed && <option value="phone">Approve verified phone request</option>}
          {request && <option value="digital">Approve guardian request after review</option>}
          {paperAllowed && <option value="approved">Record verified opt-in</option>}
          <option value="held">Hold reminders</option>
          <option value="revoked">Revoke permission</option>
        </select>
      </label>
      {((choice === "approved" && paperAllowed) || (choice === "digital" && request) || (choice === "phone" && phoneAllowed)) && (
        <fieldset disabled={busy} key={phone?.evidenceRef || request?.evidenceRef || choice}>
          <legend>Guardian’s consent for team reminders</legend>
          {choice === "approved" && <>
            <label>
              Guardian name
              <input required maxLength={100} name="guardian" />
            </label>
            {!!state.data.linkedGuardianUids?.length && (
              <label>
                Guardian account on the consent record
                <select required name="guardianUid" defaultValue="">
                  <option value="">Match the guardian on the consent record</option>
                  <option value="unlinked">A verified guardian without a linked account</option>
                  {state.data.linkedGuardianUids.map((uid) => (
                    <option key={uid} value={uid}>{uid}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              When consent was given
              <input required type="datetime-local" name="date" />
            </label>
            <label>
              Consent record reference
              <input required name="reference" maxLength={180} placeholder="Registration form and response ID" />
            </label>
          </>}
          <label>
            Last four digits on the consent record
            <input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} name="suffix" />
          </label>
          <label>
            <input type="checkbox" name="guardianVerified" required />I verified the guardian and the phone number on the consent record.
          </label>
          <label>
            <input type="checkbox" name="consentVerified" required />The guardian chose SMS reminders from PoseTek for this team.
          </label>
          <label>
            <input type="checkbox" name="holdsReviewed" required />I checked current identity, contact and outreach holds.
          </label>
        </fieldset>
      )}
      {validation && <p role="alert">{validation}</p>}
      {choice && (
        <button type="submit" disabled={busy}>
          Save permission
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error} <button type="button" disabled={busy} onClick={() => {
        setChoice("");
        setValidation("");
        setNotice("");
        refresh();
      }}>Reload permission</button></p>}
    </form>
  </>;
}
