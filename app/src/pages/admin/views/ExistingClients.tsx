import { useCallback, useRef, useState } from "react";
import { existingClientError, groupKinds, groupLabels, launchPlan, loadGroupPlans, saveGroupPlan, type GroupPlan } from "../lib/existingClients";
import { durationLabel, expiryValue, NO_END_MILLIS, type Expiry } from "../lib/playerSubscriptions";
import { useAccountLoad } from "../lib/useAccountLoad";
import AccessExpiry from "./AccessExpiry";
import AdminModal from "./AdminModal";

interface Controls {
  adminUid: string;
  busy: boolean;
  run: (operation: () => Promise<string | void>, saving: boolean) => void;
}

function currentExpiry(until: number | null) {
  if (until === null) return "Varies by account";
  if (until === NO_END_MILLIS) return "No expiry";
  if (until === 0) return "Ended";
  return (until <= Date.now() ? "Expired " : "Expires ") + new Date(until).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function EditGroup({ group, adminUid, busy, run }: Controls & { group: GroupPlan }) {
  const [expiry, setExpiry] = useState<Expiry>({ mode: "open", date: "" });
  const [review, setReview] = useState(false);
  const until = expiryValue(expiry);
  const count = group.count + (group.count === 1 ? " account" : " accounts");
  const club = group.groupId.startsWith("club:");
  return <>
    <p><strong>{count}</strong> · {currentExpiry(group.untilMillis)}</p>
    {review ? <>
      <h3>{group.label} · {durationLabel(until)}</h3>
      <p>This changes Full access for all {count}{club && " and the club’s coverage"}. We’ll check linked Stripe accounts before saving.</p>
      {club && until !== 0 && <p>If the club’s plan has ended, renewing it cancels its players’ own subscriptions and refunds their unused time.</p>}
      <div className="admin-dialog-actions">
        <button className="quiet-button" disabled={busy} onClick={() => setReview(false)}>Back</button>
        <button className="primary-cta" disabled={busy || until === null} onClick={() => {
          if (until !== null) run(async () => {
            await saveGroupPlan(adminUid, group, until);
            return "Updated " + group.label + " · " + count + " · " + durationLabel(until);
          }, true);
        }}>{busy ? "Saving…" : "Update group"}</button>
      </div>
    </> : <>
      <AccessExpiry group value={expiry} onChange={setExpiry} disabled={busy} />
      <div className="admin-dialog-actions">
        <button className="primary-cta" disabled={until === null || (until ?? NO_END_MILLIS) === group.untilMillis}
          onClick={() => setReview(true)}>Review group</button>
      </div>
    </>}
  </>;
}

function GroupPlans(controls: Controls) {
  const { adminUid } = controls;
  const load = useCallback(() => loadGroupPlans(adminUid), [adminUid]);
  const { state, refresh } = useAccountLoad(load);
  const [id, select] = useState("");
  if (state.kind === "loading") return <p role="status">Loading groups…</p>;
  if (state.kind === "error") return <p role="alert">Couldn’t load groups. <button className="directory-text-button" onClick={refresh}>Retry</button></p>;
  if (!state.data.length) return <p>No existing client groups yet. Use Launch setup to preview eligible accounts.</p>;
  const group = state.data.find(row => row.groupId === id);
  return <>
    <p>Manage Full access for one group across PoseTek. Individual player selections don’t apply here.</p>
    <label className="subscription-group">Group
      <select value={id} disabled={controls.busy} onChange={event => select(event.target.value)}>
        <option value="">Choose a group</option>
        {state.data.map(row => <option key={row.groupId} value={row.groupId}>{row.label} ({row.count})</option>)}
      </select>
    </label>
    {group && <EditGroup key={group.groupId + group.revision} {...controls} group={group} />}
  </>;
}

function LaunchSetup({ adminUid, busy, run }: Controls) {
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof launchPlan>>>();
  const [confirmed, confirm] = useState(false);
  const changes = summary && summary.accounts + summary.clubsToMarkPaid > 0;
  return <>
    <p>Give all eligible existing clients across PoseTek the paid plan at no charge, with no expiry. This includes accounts outside the current roster.</p>
    {summary ? <>
      <dl className="subscription-summary">
        {groupKinds.map(kind => <div key={kind}><dt>{groupLabels[kind]}</dt><dd>{summary.byKind[kind]}</dd></div>)}
        <div><dt>Accounts to update</dt><dd>{summary.accounts}</dd></div>
        <div><dt>Clubs to activate</dt><dd>{summary.clubsToMarkPaid}</dd></div>
      </dl>
      <p>Already grouped · {summary.alreadyPlanned} &nbsp; Live subscriptions skipped · {summary.liveSubscriptions}</p>
      {summary.completedApply && <p>A previous run completed. Only accounts and clubs since its cutoff are eligible.</p>}
      {summary.accountsUnknownCreation || summary.clubsUnknownCreation ? <p role="alert" className="form-message">
        Resolve missing creation dates before applying access. Affected accounts · {summary.accountsUnknownCreation} &nbsp;
        Affected clubs · {summary.clubsUnknownCreation}
      </p> : changes ? <>
        <p>We’ll recheck these counts and linked Stripe accounts before saving.</p>
        <label className="subscription-confirm"><input type="checkbox" checked={confirmed} disabled={busy}
          onChange={event => confirm(event.target.checked)} />I reviewed the counts</label>
        <div className="admin-dialog-actions">
          <button className="primary-cta" disabled={!confirmed || busy} onClick={() => run(async () => {
            const result = await launchPlan(adminUid, summary);
            return "Full access applied · " + result.accounts + " accounts · " + result.clubsToMarkPaid + " clubs";
          }, true)}>{busy ? "Applying…" : "Apply access"}</button>
        </div>
      </> : <p role="status">No changes to apply.</p>}
    </> : <div className="admin-dialog-actions">
      <button className="primary-cta" disabled={busy} onClick={() => run(async () => {
        setSummary(await launchPlan(adminUid));
      }, false)}>{busy ? "Preparing preview…" : "Preview access"}</button>
    </div>}
  </>;
}

export default function ExistingClients({ adminUid, onClose, onSaved, onError }: {
  adminUid: string; onClose(): void; onSaved(message: string): void; onError(message: string): void;
}) {
  const [launch, setLaunch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const run: Controls["run"] = async (operation, saving) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const message = await operation();
      if (message) onSaved(message);
    } catch (cause) {
      const message = existingClientError(cause, saving);
      // A failed response may follow a committed page. Discard the preview and refresh the roster.
      if (saving) onError(message);
      else setError(message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const Panel = launch ? LaunchSetup : GroupPlans;
  return <AdminModal label="Existing clients" onClose={onClose} dismissDisabled={busy}>
    <h2>Existing clients</h2>
    <div className="subscription-tabs">
      <button aria-pressed={!launch} disabled={busy} onClick={() => { setLaunch(false); setError(""); }}>Group plans</button>
      <button aria-pressed={launch} disabled={busy} onClick={() => { setLaunch(true); setError(""); }}>Launch setup</button>
    </div>
    {error && <p role="alert" className="form-message">{error}</p>}
    <Panel adminUid={adminUid} busy={busy} run={run} />
    <button className="directory-text-button subscription-cancel" disabled={busy} onClick={onClose}>Cancel</button>
  </AdminModal>;
}
