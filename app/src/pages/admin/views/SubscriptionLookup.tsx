import { useCallback, useMemo, useState } from "react";
import { auth } from "../../../lib/firebase";
import type { CoachRow, OrganizationRow, TeamRow } from "../lib/accounts";
import { unassignedDirectoryPlayers, type DirectorySource } from "../lib/adminDirectory";
import { useAccountLoad } from "../lib/useAccountLoad";
import PlayerSubscriptions from "./PlayerSubscriptions";

type IndexPage = Awaited<ReturnType<DirectorySource["lookup"]>>;

export default function SubscriptionLookup({ source, initialSearch, unassigned }: {
  source: DirectorySource; initialSearch: string; unassigned: boolean;
}) {
  const load = useCallback(async () => {
    const [first, assignments] = await Promise.all([
      source.lookup(),
      unassigned ? Promise.all([source.organizations(), source.coaches(), source.teams()]) : null,
    ]);
    return { first, assignments };
  }, [source, unassigned]);
  const { state, refresh } = useAccountLoad(load);
  if (state.kind === "loading") return <p role="status">Loading players…</p>;
  if (state.kind === "error") return <><p role="alert">Couldn’t load players.</p><button className="quiet-button" onClick={refresh}>Retry</button></>;
  return <LookupResults key={auth.currentUser?.uid} source={source} initialSearch={initialSearch} {...state.data} />;
}

// Keep the selection and search mounted during additional reads. A scope or
// account change invalidates the first read above and discards all later pages.
function LookupResults({ first, assignments, source, initialSearch }: {
  first: IndexPage; assignments: [OrganizationRow[], CoachRow[], TeamRow[]] | null;
  source: DirectorySource; initialSearch: string;
}) {
  const [index, setIndex] = useState(first);
  const [more, setMore] = useState<"idle" | "loading" | "error">("idle");
  const players = useMemo(() => assignments ? unassignedDirectoryPlayers(index.players, ...assignments) : index.players, [assignments, index]);
  const uid = auth.currentUser?.uid;

  async function loadMore() {
    if (!index.nextCursor || more === "loading" || !uid || uid !== auth.currentUser?.uid) return;
    setMore("loading");
    try {
      const next = await source.lookup(index.nextCursor);
      if (uid !== auth.currentUser?.uid) return;
      const byId = new Map(index.players.map(player => [player.id, player]));
      for (const player of next.players) byId.set(player.id, player);
      setIndex({ ...next, players: [...byId.values()] });
      setMore("idle");
    } catch {
      if (uid === auth.currentUser?.uid) setMore("error");
    }
  }

  return <PlayerSubscriptions initialSearch={initialSearch} players={players} scope={assignments ? "Unassigned players" : undefined}
    lookupControls={<div className="admin-note">
      <span role="status">{index.players.length.toLocaleString()} {index.players.length === 1 ? "profile" : "profiles"} loaded{assignments && ` · ${players.length} unassigned`}</span>
      {more === "error" && <span role="alert"> Couldn’t load more players.</span>}
      {index.nextCursor && <> · <button type="button" className="directory-text-button" disabled={more === "loading"} onClick={loadMore}>
        {more === "loading" ? "Loading…" : more === "error" ? "Retry" : "Load more"}
      </button></>}
    </div>} />;
}
