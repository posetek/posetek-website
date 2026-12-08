import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { INBOX_CHANGED_EVENT, inboxRetryDelay, listInbox } from "../lib/inbox";

/**
 * The open Inbox count for the navigation. It reads every 60 seconds while the
 * page is visible and at once after an Inbox action. A failed read shows no
 * count, and repeated failures are retried less and less often.
 */
export default function InboxSession({ enabled, children }: { enabled: boolean; children: (count: number | undefined) => ReactNode }) {
  const [count, setCount] = useState<number>();
  useEffect(() => {
    if (!enabled) return;
    let active = true, generation = 0, failures = 0, notBefore = 0;
    const update = () => {
      const request = ++generation;
      listInbox("open").then(list => {
        if (!active || request !== generation) return;
        failures = 0; notBefore = 0; setCount(list.items.length);
      }).catch(() => {
        if (!active || request !== generation) return;
        failures += 1; notBefore = Date.now() + inboxRetryDelay(failures); setCount(undefined);
      });
    };
    const visible = () => { if (document.visibilityState === "visible" && Date.now() >= notBefore) update(); };
    update();
    window.addEventListener(INBOX_CHANGED_EVENT, update);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(visible, 60_000);
    return () => {
      active = false; window.clearInterval(timer);
      window.removeEventListener(INBOX_CHANGED_EVENT, update);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [enabled]);
  return children(enabled ? count : undefined);
}
