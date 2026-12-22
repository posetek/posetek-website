import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { auth } from "../../../lib/firebase";
import type { PlayerRow } from "../lib/accounts";
import { directoryPage, directoryPlayers } from "../lib/adminDirectory";
import { eligibleFor, inCurrentRoster, loadSubscriptions, MAX_SUBSCRIPTION_SELECTION, subscriptionError, subscriptionLabel,
  updateSubscriptions, type AccessAction, type PlayerSubscription } from "../lib/playerSubscriptions";
import { useAccountLoad } from "../lib/useAccountLoad";
import AdminModal from "./AdminModal";
import "./player-subscriptions.scss";

type Choice = { name: string; email: string; team?: string; access: PlayerSubscription };
const playerCount = (count: number) => count + (count === 1 ? " player" : " players");

function PlayerName({ name, email, team }: Pick<Choice, "name" | "email" | "team">) {
  return <span className="subscription-player"><strong>{name}</strong><small>{[email, team].filter(Boolean).join(" · ")}</small></span>;
}

function AccessLabel({ row }: { row: PlayerSubscription }) {
  const { title, detail } = subscriptionLabel(row);
  return <span className="subscription-status" data-tier={row.tier}><strong>{title}</strong>{detail && <small>{detail}</small>}</span>;
}

export default function PlayerSubscriptions({ players, teams, scope, initialSearch, lookupControls }: {
  players: PlayerRow[]; teams?: { id: string; name: string }[]; scope?: string; initialSearch: string; lookupControls?: ReactNode;
}) {
  const [adminUid] = useState(auth.currentUser?.uid);
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState(initialSearch);
  const [pageNumber, setPage] = useState(1);
  const [action, setAction] = useState<AccessAction>("grant");
  const [selection, setSelection] = useState<Choice[]>([]);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const result = useRef<HTMLParagraphElement>(null);

  // Keep the search and selected accounts local to this scope and session.
  useEffect(() => {
    const timer = setTimeout(() => { setFilter(search); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const page = useMemo(() => directoryPage(directoryPlayers(players, filter), pageNumber), [players, filter, pageNumber]);
  const pageIds = JSON.stringify(page.rows.map(player => player.id));
  const load = useCallback(() => loadSubscriptions(JSON.parse(pageIds)), [pageIds]);
  const { state, refresh } = useAccountLoad(load);
  const checking = search !== filter || state.kind === "loading";
  const granting = action === "grant";
  const selected = new Set(selection.map(row => row.access.playerId));
  const rows = state.kind === "ready" ? page.rows.map(player => {
    const access = state.data.get(player.id)!;
    return { name: player.name, email: player.email, team: teams?.find(team => team.id === player.teamId)?.name,
      access, moved: !inCurrentRoster(access, player) };
  }) : [];
  const eligible = rows.filter(row => !row.moved && eligibleFor(action, row.access));
  // Keep selections across searches, but discard an outdated review as soon
  // as the account reappears with a different owner, membership or status.
  const current = selection.filter(item => {
    const row = rows.find(row => row.access.playerId === item.access.playerId);
    return !row || (!row.moved && eligibleFor(action, row.access) && row.access.revision === item.access.revision);
  });
  if (!busy && current.length !== selection.length) {
    setSelection(current);
    setReview(false);
    setError("An account changed and was removed from your selection. Check the latest statuses before continuing.");
  }
  const remaining = eligible.filter(row => !selected.has(row.access.playerId));
  const pageSelected = eligible.length > 0 && !remaining.length;
  const full = selection.length === MAX_SUBSCRIPTION_SELECTION;
  const count = playerCount(selection.length);

  useEffect(() => {
    if (notice || error) result.current?.focus();
  }, [notice, error]);

  function select(next: Choice[]) {
    setSelection(next);
    setNotice("");
    setError("");
  }

  async function save() {
    if (inFlight.current || !adminUid || adminUid !== auth.currentUser?.uid) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await updateSubscriptions(action, selection.map(row => row.access), adminUid);
      setNotice((granting ? "Gave Full access to " : "Removed complimentary access for ") + count + ".");
    } catch (cause) {
      setError(subscriptionError(cause, selection));
    } finally {
      inFlight.current = false;
      setBusy(false);
      setReview(false);
      setSelection([]);
      // An interrupted response may have followed a successful commit.
      refresh();
    }
  }

  return <section className="player-subscriptions ph-no-capture" data-clarity-mask="true" aria-label="Player subscriptions">
    <h2>{scope || "Player subscriptions"}</h2>
    <p className="admin-note">{granting ? "Select players on Free to give them complimentary Full access." : "Select players with complimentary Full access to return them to Free."}{" "}
      <a href="https://dashboard.stripe.com/subscriptions" target="_blank" rel="noopener noreferrer">Manage paid plans in Stripe</a>
    </p>
    {lookupControls}
    <div className="subscription-controls">
      <label className="directory-search">Find a player
        <input type="search" placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <label className="directory-team-filter">Action
        <select value={action} onChange={event => { setAction(event.target.value as AccessAction); select([]); }}>
          <option value="grant">Give Full access</option>
          <option value="remove">Remove complimentary access</option>
        </select>
      </label>
    </div>
    {(notice || error) && <p ref={result} tabIndex={-1} role={error ? "alert" : "status"} className={error ? "form-message" : "directory-notice"}>{error || notice}</p>}
    <div className="subscription-selection">
      <label>
        <input type="checkbox" checked={!checking && pageSelected}
          disabled={checking || !eligible.length || selection.length + remaining.length > MAX_SUBSCRIPTION_SELECTION}
          onChange={() => select(pageSelected ? selection.filter(item => !eligible.some(row => row.access.playerId === item.access.playerId)) : [...selection, ...remaining])} />
        Select page
      </label>
      <span role="status">{selection.length}/{MAX_SUBSCRIPTION_SELECTION} selected</span>
      {!!selection.length && <button className="directory-text-button" onClick={() => select([])}>Clear</button>}
      <button type="button" className="primary-cta" disabled={busy || !selection.length || checking || state.kind === "error"} onClick={() => setReview(true)}>Review</button>
    </div>
    {checking ? <p role="status">Checking subscriptions…</p>
      : state.kind === "error" ? <><p role="alert" className="form-message">{state.message}</p><button className="quiet-button" onClick={refresh}>Retry</button></>
      : !rows.length ? <p className="admin-empty">{search ? "No players match this search." : "No players in this roster."}</p>
      : <ul className="subscription-list">{rows.map(row => {
        const { playerId } = row.access;
        const checked = selected.has(playerId);
        return <li key={playerId}><label>
          <input type="checkbox" aria-label={"Select " + row.name} checked={checked}
            disabled={row.moved || (!checked && (full || !eligibleFor(action, row.access)))}
            onChange={() => select(checked ? selection.filter(item => item.access.playerId !== playerId) : [...selection, row])} />
          <PlayerName {...row} />
          {row.moved ? <span className="subscription-status">Roster changed<small>Refresh to check</small></span> : <AccessLabel row={row.access} />}
        </label></li>;
      })}</ul>}
    {!checking && page.totalPages > 1 && <nav className="directory-pagination" aria-label="Subscription pages">
      <button className="quiet-button" disabled={page.page === 1} onClick={() => setPage(page.page - 1)}>Previous</button>
      <span>Page {page.page} of {page.totalPages}</span>
      <button className="quiet-button" disabled={page.page === page.totalPages} onClick={() => setPage(page.page + 1)}>Next</button>
    </nav>}
    {review && <AdminModal label="Review subscriptions" dismissDisabled={busy} onClose={() => setReview(false)}>
      <h2>{granting ? "Give Full access to " : "Remove complimentary access for "}{count}?</h2>
      <p>{granting ? "Access starts now with no end date. Players won’t be charged." : "These players will return to Free immediately. Billing won’t change."} We’ll check linked Stripe accounts before saving.</p>
      <ul className="subscription-review" tabIndex={0} aria-label="Selected players">{selection.map(row => <li key={row.access.playerId}>
        <PlayerName {...row} /><AccessLabel row={row.access} />
      </li>)}</ul>
      <div className="admin-dialog-actions">
        <button className="quiet-button" disabled={busy} onClick={() => setReview(false)}>Cancel</button>
        <button className="primary-cta" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : granting ? "Give Full access" : "Remove access"}</button>
      </div>
    </AdminModal>}
  </section>;
}
