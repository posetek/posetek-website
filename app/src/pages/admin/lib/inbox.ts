import { cloud } from "../../../lib/firebase";

/** One request in the staff Inbox: a coach schedule request or a director note. */
export interface InboxItem {
  id: string;
  source: "coach" | "director";
  organizationId: string;
  organizationName: string;
  teamId: string | null;
  teamName: string | null;
  senderName: string;
  body: string;
  state: "open" | "claimed" | "done";
  claimedBy: { uid: string; name: string } | null;
  claimedAt: number | null;
  createdAt: number;
  completedAt: number | null;
  completedBy: string | null;
}
export type InboxView = "open" | "done";
export type InboxList = { items: InboxItem[]; truncated: boolean };
export type InboxLists = Partial<Record<InboxView, InboxList>>;
export type InboxAction = "claim" | "release" | "complete";

/** Fired after each Inbox action so the navigation count refreshes at once. */
export const INBOX_CHANGED_EVENT = "admin-inbox-changed";

/** Fired when the navigation's read finds a request newer than its last read, so an open Inbox page loads it at once. */
export const INBOX_ARRIVED_EVENT = "admin-inbox-arrived";
/** Fired when this browser has shown the open list, so the "new" count clears at once. */
export const INBOX_SEEN_EVENT = "admin-inbox-seen";

// "New" is per staff member and per browser: requests that arrived after the
// newest one this person has already been shown here.
const seenKey = (uid: string) => `posetek.admin.inbox.seen.${uid}`;
const seenHere = new Map<string, number>();

/** When the newest request already shown to this staff member arrived (epoch ms; 0 when none). */
export function inboxSeenAt(uid: string): number {
  let stored = 0;
  try { stored = Number(window.localStorage.getItem(seenKey(uid))); } catch { /* no storage: this page's memory still counts */ }
  return Math.max(seenHere.get(uid) ?? 0, Number.isSafeInteger(stored) && stored > 0 ? stored : 0);
}

/** Remembers the open requests now on screen as seen. */
export function markInboxSeen(uid: string, items: readonly Pick<InboxItem, "createdAt">[]) {
  const before = inboxSeenAt(uid);
  const newest = Math.max(before, ...items.map(item => item.createdAt));
  if (newest === before) return;
  seenHere.set(uid, newest);
  try { window.localStorage.setItem(seenKey(uid), String(newest)); } catch { /* kept in memory for this page */ }
  window.dispatchEvent(new Event(INBOX_SEEN_EVENT));
}

/** Open requests that arrived after the newest one already seen. */
export const newInboxCount = (items: readonly Pick<InboxItem, "createdAt">[], seenAt: number) => items.filter(item => item.createdAt > seenAt).length;

/** The browser tab title with the new count in front, as in "(2) PoseTek". */
export const inboxTitle = (title: string, fresh: number) => (fresh > 0 ? `(${fresh}) ` : "") + title.replace(/^\(\d+\) /, "");

/** How long the navigation count waits after consecutive failed reads: 2, 4, 8, then 15 minutes. */
export const inboxRetryDelay = (failures: number) => Math.min(60_000 * 2 ** Math.max(1, failures), 15 * 60_000);

const PREFIX = { coach: "schedule-", director: "leader-" } as const;
const text = (value: unknown, max = 1000): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const time = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 8.64e15;
const claimer = (value: unknown): value is { uid: string; name: string } => Boolean(value) && typeof value === "object"
  && text((value as Record<string, unknown>).uid, 128) && text((value as Record<string, unknown>).name);

export function isInboxItem(value: unknown): value is InboxItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const source = item.source;
  if (source !== "coach" && source !== "director") return false;
  if (typeof item.id !== "string" || !item.id.startsWith(PREFIX[source]) || !/^[a-f0-9]{64}$/.test(item.id.slice(PREFIX[source].length))) return false;
  if (!text(item.organizationId, 1500) || !text(item.organizationName) || !text(item.senderName) || !text(item.body, 1200) || !time(item.createdAt)) return false;
  const team = item.teamId === null ? item.teamName === null && source === "director" : text(item.teamId, 1500) && text(item.teamName);
  if (!team) return false;
  const claim = item.claimedBy === null ? item.claimedAt === null : claimer(item.claimedBy) && time(item.claimedAt);
  if (!claim) return false;
  switch (item.state) {
    case "open": return item.claimedBy === null && item.completedAt === null && item.completedBy === null;
    case "claimed": return item.claimedBy !== null && item.completedAt === null && item.completedBy === null;
    case "done": return time(item.completedAt) && (item.completedBy === null || text(item.completedBy));
    default: return false;
  }
}

function code(error: unknown) {
  const value = (error as { code?: unknown } | null)?.code;
  return typeof value === "string" ? value.replace(/^functions\//, "") : "";
}

/** The refusals the server words for people (for example "Sam already claimed this."). */
function failure(error: unknown, fallback: string) {
  const message = (error as { message?: unknown } | null)?.message;
  return new Error(code(error) === "failed-precondition" && text(message, 200) ? message.trim() : fallback);
}

export async function listInbox(view: InboxView): Promise<InboxList> {
  let data;
  try {
    ({ data } = await cloud.httpsCallable("listSupportInbox")({ view }));
  } catch (error) {
    throw failure(error, "Couldn’t load the Inbox. Try again.");
  }
  const states = view === "open" ? ["open", "claimed"] : ["done"];
  if (!Array.isArray(data?.items) || typeof data.truncated !== "boolean"
    || !data.items.every((item: unknown) => isInboxItem(item) && states.includes(item.state))) {
    throw new Error("The Inbox couldn’t be read. Refresh to try again.");
  }
  return { items: data.items, truncated: data.truncated };
}

const CALLABLES: Record<InboxAction, { name: string; states: InboxItem["state"][] }> = {
  claim: { name: "claimSupportRequest", states: ["claimed"] },
  release: { name: "releaseSupportRequest", states: ["open", "done"] },
  complete: { name: "completeSupportRequest", states: ["done"] },
};

async function act(action: InboxAction, id: string): Promise<InboxItem> {
  const { name, states } = CALLABLES[action];
  let data;
  try {
    ({ data } = await cloud.httpsCallable(name)({ id }));
  } catch (error) {
    throw failure(error, "Couldn’t update this. Try again.");
  }
  if (!isInboxItem(data?.item) || data.item.id !== id || !states.includes(data.item.state)) {
    throw new Error("Couldn’t confirm this change. Refresh to check.");
  }
  return data.item;
}

const newestFirst = (key: "createdAt" | "completedAt") => (a: InboxItem, b: InboxItem) => (b[key] ?? 0) - (a[key] ?? 0);

/** Puts an item returned by an action into the lists already read, newest first. */
export function applyInboxItem(lists: InboxLists, item: InboxItem): InboxLists {
  const without = (list: InboxList) => list.items.filter(other => other.id !== item.id);
  const next: InboxLists = { ...lists };
  if (lists.open) next.open = { ...lists.open, items: item.state === "done" ? without(lists.open) : [item, ...without(lists.open)].sort(newestFirst("createdAt")) };
  if (lists.done) next.done = { ...lists.done, items: item.state === "done" ? [item, ...without(lists.done)].sort(newestFirst("completedAt")) : without(lists.done) };
  return next;
}

export const claimInboxItem = (id: string) => act("claim", id);
export const releaseInboxItem = (id: string) => act("release", id);
export const completeInboxItem = (id: string) => act("complete", id);
export const INBOX_ACTIONS: Record<InboxAction, (id: string) => Promise<InboxItem>> = {
  claim: claimInboxItem, release: releaseInboxItem, complete: completeInboxItem,
};
