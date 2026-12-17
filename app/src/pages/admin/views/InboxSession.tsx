import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { INBOX_ARRIVED_EVENT, INBOX_CHANGED_EVENT, INBOX_SEEN_EVENT, inboxRetryDelay, inboxSeenAt, inboxTitle, listInbox, newInboxCount } from "../lib/inbox";
import type { InboxItem } from "../lib/inbox";

/**
 * The open Inbox count for the navigation, and how many of those are new to
 * this staff member. It reads every 60 seconds, also while the browser tab is
 * in the background so the tab title can show "(2)", and at once after an
 * Inbox action. A failed read shows no count, and repeated failures are
 * retried less and less often.
 */
export default function InboxSession({ enabled, uid, children }: {
  enabled: boolean; uid: string; children: (open: number | undefined, fresh: number) => ReactNode;
}) {
  const [items, setItems] = useState<readonly InboxItem[]>();
  const [seenAt, setSeenAt] = useState(() => inboxSeenAt(uid));
  const path = useLocation().pathname;
  useEffect(() => {
    if (!enabled) return;
    let active = true, generation = 0, failures = 0, notBefore = 0, newest: number | undefined;
    const update = () => {
      const request = ++generation;
      listInbox("open").then(list => {
        if (!active || request !== generation) return;
        failures = 0; notBefore = 0; setItems(list.items);
        const top = Math.max(0, ...list.items.map(item => item.createdAt));
        if (newest !== undefined && top > newest) window.dispatchEvent(new Event(INBOX_ARRIVED_EVENT));
        newest = top;
      }).catch(() => {
        if (!active || request !== generation) return;
        failures += 1; notBefore = Date.now() + inboxRetryDelay(failures); setItems(undefined);
      });
    };
    const timed = () => { if (Date.now() >= notBefore) update(); };
    const visible = () => { if (document.visibilityState === "visible") timed(); };
    const seen = () => setSeenAt(inboxSeenAt(uid));
    update();
    window.addEventListener(INBOX_CHANGED_EVENT, update);
    window.addEventListener(INBOX_SEEN_EVENT, seen);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(timed, 60_000);
    return () => {
      active = false; window.clearInterval(timer);
      window.removeEventListener(INBOX_CHANGED_EVENT, update);
      window.removeEventListener(INBOX_SEEN_EVENT, seen);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [enabled, uid]);
  const fresh = enabled && items ? newInboxCount(items, seenAt) : 0;
  // Pages set their own title when they open, so the count is put back on each move.
  useEffect(() => { document.title = inboxTitle(document.title, fresh); }, [fresh, path]);
  useEffect(() => () => { document.title = inboxTitle(document.title, 0); }, []);
  return children(enabled ? items?.length : undefined, fresh);
}
