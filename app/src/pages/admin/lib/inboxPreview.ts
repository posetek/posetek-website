import type { InboxAction, InboxItem, InboxList, InboxView } from "./inbox";

/** Sample requests for `?preview=1`. Actions change only this page's state. */
export const PREVIEW_STAFF_NAME = "Preview admin";

export function previewInbox(uid: string): Record<InboxView, InboxList> {
  const at = Date.UTC(2026, 11, 8, 17, 30), hour = 3_600_000;
  const base = { organizationId: "sample-club", organizationName: "Sample FC", completedAt: null, completedBy: null };
  return {
    open: { truncated: false, items: [
      { ...base, id: `schedule-${"1".repeat(64)}`, source: "coach", teamId: "u12-girls", teamName: "U12 Girls", senderName: "Coach Rivera",
        body: "Can we move Friday’s workout to Saturday morning this week?\nWe have a game Friday night.",
        state: "open", claimedBy: null, claimedAt: null, createdAt: at },
      { ...base, id: `leader-${"2".repeat(64)}`, source: "director", teamId: "u14-boys", teamName: "U14 Boys", senderName: "Dana Park",
        body: "Please add a second PoseTek session on Wednesdays in January.",
        state: "claimed", claimedBy: { uid: "sample-staff", name: "Sam" }, claimedAt: at - hour, createdAt: at - 3 * hour },
      { ...base, id: `leader-${"3".repeat(64)}`, source: "director", teamId: null, teamName: null, senderName: "Dana Park",
        body: "Pause all PoseTek sessions over winter break, Dec 21 to Jan 4.",
        state: "claimed", claimedBy: { uid, name: PREVIEW_STAFF_NAME }, claimedAt: at - 20 * hour, createdAt: at - 26 * hour },
    ] },
    done: { truncated: false, items: [] },
  };
}

/** The server's transitions, applied to a sample item. */
export function previewAction(item: InboxItem, action: InboxAction, staff: { uid: string; name: string }, at: number): InboxItem {
  if (item.state === "done") return item;
  if (action === "claim") {
    if (item.claimedBy && item.claimedBy.uid !== staff.uid) throw new Error(`${item.claimedBy.name} already claimed this.`);
    return item.claimedBy ? item : { ...item, state: "claimed", claimedBy: staff, claimedAt: at };
  }
  if (action === "release") return { ...item, state: "open", claimedBy: null, claimedAt: null };
  return { ...item, state: "done", completedAt: at, completedBy: staff.name };
}
