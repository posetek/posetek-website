import { useCallback, useEffect, useRef, useState } from "react";
import { clubCall } from "../../lib/organization-data";
import { teamReminderDraft, followUpMembers, type FollowUpAudience } from "./share/FollowUpComposer";
import type { ReminderAccess } from "./useReminderAccess";
import { useForegroundReport } from "../../lib/foreground-report";
import { allowsMessage, PREVIEW_WINDOW, currentReminderPreview, queuedReminder, reviewedRecipients } from "./reminderChecks";
import { auth } from "../../lib/firebase";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { dateLabel, usePrivateAction, reminderOrganizations } from "../coach-reminders/reminders";
import type { Campaign, ParentReply, ReminderAthlete, ReminderPreview } from "../coach-reminders/reminders";
import "../coach-reminders/reminders.css";

type Props = { organizationId: string; teamId: string; athletes: ReminderAthlete[]; audience: FollowUpAudience; access: ReminderAccess };
type Preview = ReminderPreview & { requestedAt: number; selected: string[]; draft: string; requestId: string; pilotPlayerId?: string };

export function CoachParentReminders(props: Props) {
  if (!reminderOrganizations.has(props.organizationId)) return null;
  return <ParentReminders key={JSON.stringify([auth.currentUser?.uid, props.organizationId, props.teamId, props.audience])} {...props} />;
}
function ParentReminders({ organizationId, teamId, athletes, audience, access: readiness }: Props) {
  const teamMessage = audience === "all";
  const player = teamMessage ? undefined : athletes[audience];
  const { restriction } = readiness;
  const pilotPlayerId = restriction?.playerId;
  const permitted = allowsMessage(restriction, player?.id);
  const [selected, setSelected] = useState<string[]>(() => followUpMembers(athletes, audience).map(a => a.id));
  const [editedBody, setBody] = useState<string | null>(null);
  const name = readiness.state.kind === "ready" && typeof readiness.state.data?.coachFirstName === "string"
    ? readiness.state.data.coachFirstName : undefined;
  const body = editedBody ?? (teamMessage ? teamReminderDraft(name) : "");
  const intent = useRef<{ signature: string; id: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState("");
  const [composing, setComposing] = useState(true);
  const [historyVersion, setHistoryVersion] = useState(0);
  const { busy, error, run } = usePrivateAction();
  // An already-open draft can become available when the club is activated.
  // No polling in the background or while an operation is in progress.
  useForegroundReport({
    key: JSON.stringify([organizationId, teamId, audience]), refresh: readiness.refresh,
    busy: busy || readiness.state.kind === "loading", enabled: composing && (!readiness.sendingEnabled || !!restriction), interval: true,
  });
  const playerIds = selected.filter((id) => athletes.some((a) => a.id === id));
  const sendingEnabled = readiness.sendingEnabled && permitted &&
    (!pilotPlayerId || (playerIds.length === 1 && playerIds[0] === pilotPlayerId));
  const tooMany = playerIds.length > 80;
  const ready =
    preview &&
    preview.pilotPlayerId === pilotPlayerId &&
    preview.draft === body.trim() &&
    playerIds.length === preview.selected.length &&
    playerIds.every((id) => preview.selected.includes(id))
      ? preview
      : null;
  function expirePreview() {
    setPreview(null);
    setNotice("This preview expired. Check the recipients and text again before sending.");
  }
  useEffect(() => {
    if (!preview || busy) return;
    const timer = setTimeout(expirePreview, Math.max(0, preview.requestedAt + PREVIEW_WINDOW - Date.now()));
    return () => clearTimeout(timer);
  }, [preview, busy]);
  function changeSelection(ids: string[]) {
    setPreview(null);
    setNotice("");
    setSelected(ids);
  }
  function checkRecipients() {
    const draft = body.trim();
    if (!sendingEnabled || !draft || !playerIds.length || tooMany) return;
    const signature = JSON.stringify([teamId, [...playerIds].sort(), draft]);
    if (intent.current?.signature !== signature) intent.current = { signature, id: crypto.randomUUID() };
    const requestId = intent.current.id;
    setNotice("");
    setPreview(null);
    void run(
      async () => ({
        requestedAt: Date.now(),
        data: await clubCall<ReminderPreview>("previewCoachReminder", { organizationId, teamId, playerIds, body: draft }),
      }),
      ({ data, requestedAt }) => {
        if (!reviewedRecipients(data, playerIds, draft)) {
          throw new Error("Could not confirm the recipient list. Preview the reminder again.");
        }
        setPreview({ ...data, draft, selected: playerIds, requestId, pilotPlayerId, requestedAt });
      },
    );
  }
  function send() {
    if (!sendingEnabled || !ready || !ready.eligibleHouseholds) return;
    if (!currentReminderPreview(ready.requestedAt)) return expirePreview();
    const { requestId, previewToken, draft, selected: ids } = ready;
    void run(
      () => clubCall("submitCoachReminder", { organizationId, teamId, playerIds: ids, body: draft, requestId, previewToken }),
      (response) => {
        if (!queuedReminder(response)) throw new Error("Reminder status unavailable.");
        setPreview(null);
        setBody("");
        setSelected([]);
        setComposing(false);
        intent.current = null;
        setNotice("Reminder queued. Check delivery status below.");
        setHistoryVersion(v => v + 1);
      },
    ).finally(() => {
      // A lost response can also mean the one-use permit has already been consumed.
      if (pilotPlayerId) {
        setComposing(false);
        setPreview(null);
        readiness.refresh();
      }
    });
  }
  return (
    <section className="coach-reminders ph-no-capture" data-clarity-mask="true" aria-label="Parent reminders">
      <div className="reminder-readiness">
        <p role="status">{readiness.state.kind === "loading" ? "Checking family text availability…"
          : readiness.state.kind === "error" ? "Texting is unavailable right now. You can still write a draft."
          : restriction ? restriction.notice
          : sendingEnabled ? "Family texting is enabled for eligible households." : "Family texting is paused. You can write a draft here."}</p>
        {readiness.state.kind !== "loading" && <button type="button" disabled={busy} onClick={() => { setPreview(null); readiness.refresh(); }}>Check availability</button>}
      </div>
      {composing && (permitted || readiness.state.kind === "loading") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            checkRecipients();
          }}
        >
          <fieldset disabled={busy}>
            <legend>Parent reminder</legend>
            {teamMessage && <details className="cr-compose-audience" open={athletes.length > 80 || undefined}>
              <summary>Recipients · {playerIds.length} of {athletes.length} players</summary>
              <label>
                <input
                  type="checkbox"
                  checked={athletes.length > 0 && playerIds.length === athletes.length}
                  onChange={(e) => changeSelection(e.target.checked ? athletes.map((a) => a.id) : [])}
                />{" "}
                Entire team
              </label>
              <div className="reminder-players">
                {athletes.map((a) => (
                  <label key={a.id}>
                    <input
                      type="checkbox"
                      checked={playerIds.includes(a.id)}
                      onChange={(e) =>
                        changeSelection(
                          e.target.checked ? [...playerIds, a.id] : playerIds.filter((id) => id !== a.id),
                        )
                      }
                    />
                    {a.name}
                  </label>
                ))}
              </div>
            </details>}
            <label>
              Message
              <textarea
                rows={3}
                required
                maxLength={480}
                value={body}
                onChange={(e) => {
                  setPreview(null);
                  setNotice("");
                  setBody(e.target.value);
                }}
              />
            </label>
            {tooMany && <p role="status">Select up to 80 players for one reminder.</p>}
            {!playerIds.length && <p role="status">Choose at least one player to preview this reminder.</p>}
            <button type="submit" disabled={!sendingEnabled || !body.trim() || !playerIds.length || tooMany}>
              Preview recipients and text
            </button>
          </fieldset>
          {sendingEnabled && ready && (
            <section className="reminder-preview" aria-label="Review text before sending">
              <h3>
                {ready.eligibleHouseholds} eligible{" "}
                {ready.eligibleHouseholds === 1 ? "household" : "households"}
              </h3>
              <ul aria-label="Players covered by each household">
                {ready.households.map((household) => (
                  <li key={JSON.stringify(household.playerIds)}>
                    {household.playerIds
                      .map((id) => athletes.find((a) => a.id === id)?.name)
                      .filter(Boolean)
                      .join(" and ")}
                  </li>
                ))}
              </ul>
              {ready.excludedPlayers > 0 && (
                <p>
                  {ready.excludedPlayers} {ready.excludedPlayers === 1 ? "player has" : "players have"} no
                  eligible parent contact. {athletes.filter(a => ready.selected.includes(a.id) &&
                    !ready.households.some(h => h.playerIds.includes(a.id))).map(a => a.name).join(", ")}
                </p>
              )}
              <blockquote>{ready.message}</blockquote>
              <p>Replies go to {reminderOrganizations.get(organizationId)?.shortName} Admin.</p>
              <button
                type="button"
                className="primary-cta"
                disabled={busy || !sendingEnabled || ready.eligibleHouseholds === 0}
                onClick={send}
              >
                Send reminder
              </button>
            </section>
          )}
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{ready || !composing
        ? "We couldn’t confirm this reminder. Refresh its status below before trying again."
        : "We couldn’t verify the recipients and text. Check availability and preview again."}</p>}
      {(teamMessage || player?.id) && <ReminderHistory key={historyVersion} teamId={teamId} organizationId={organizationId} player={player}/>}
    </section>
  );
}

function ReminderHistory({ organizationId, teamId, player }: {
  organizationId: string;
  teamId: string;
  player?: ReminderAthlete;
}) {
  const playerId = player?.id;
  const load = useCallback(async () => {
    const selection = { organizationId, teamId, ...(playerId ? { playerId } : {}) };
    const [outbound, incoming] = await Promise.all([
      clubCall<{ reminders: Campaign[]; playerId?: string }>("listCoachReminders", selection),
      clubCall<{ replies: ParentReply[]; playerId?: string }>("listCoachParentReplies", selection),
    ]);
    if (playerId && (outbound.playerId !== playerId || incoming.playerId !== playerId)) {
      throw new Error("Individual message history is unavailable.");
    }
    if (!Array.isArray(outbound?.reminders) || !Array.isArray(incoming?.replies)) {
      throw new Error("Message history unavailable.");
    }
    return { reminders: outbound.reminders, replies: incoming.replies.filter(reply => !reply.staffTest) };
  }, [organizationId, teamId, playerId]);
  const history = useAccountLoad(load);
  return <>
      <header>
        <h3>{player ? "Messages linked to " + player.name : "Recent team reminders and replies"}</h3>
        <button type="button" onClick={history.refresh}>
          Refresh status
        </button>
      </header>
      {history.state.kind === "loading" && <p role="status">Loading messages…</p>}
      {history.state.kind === "error" && <p role="alert">Message history is unavailable. Use Refresh status to try again.</p>}
      {history.state.kind === "ready" && (
        <>
          {!history.state.data.reminders.length && <p>{player ? "No individually linked reminders yet." : "No reminders yet."}</p>}
          {history.state.data.reminders.map((c) => (
            <article key={c.id}>
              <strong>{dateLabel(c.createdAt)}</strong>
              <p>{c.body}</p>
              <small>
                {Object.entries(c.counts)
                  .filter(([, count]) => count > 0)
                  .map(([k, n]) => n + " " + k)
                  .join(" · ")}
              </small>
            </article>
          ))}
          {history.state.data.replies.length > 0 && <h4>Forwarded by {reminderOrganizations.get(organizationId)?.shortName} Admin</h4>}
          {player && !history.state.data.replies.length && <p>No forwarded replies linked to this player.</p>}
          {history.state.data.replies.map((r) => (
            <article key={r.id}>
              <strong>{r.parentLabel || "Parent reply"}</strong>
              <small> · {dateLabel(r.receivedAt)}</small>
              <p>{r.body}</p>
            </article>
          ))}
        </>
      )}
  </>;
}
