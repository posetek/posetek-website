import type { SharedAthlete } from "./reportData";

export type ContactRow = {
  index: number;
  playerContactStatus: "recorded" | "missing" | "placeholder" | "conflict";
  guardianContactStatus: "recorded" | "missing" | "verified" | "placeholder" | "conflict";
};
export type StaffState = {
  coachFirstName?: string;
  mode: "rehearsal" | "live"; reminder: string; last4: string; companyNumber: string | null;
  deliveryStatus: "ready" | "sending" | "accepted" | "sent" | "delivered" | "failed" | "unknown";
  canSend: boolean; stopped: boolean;
  liveReadiness?: { staffConsent: boolean; senderApproved: boolean; credentialConfigured: boolean; liveEnabled: boolean };
  requestedAt?: number | null;
  replies: { id: string; body: string; receivedAt?: number; forwarded?: boolean; command?: string | null }[];
  contacts?: { rosterDigest: string; checkedAt?: string; rows: ContactRow[] };
};
export function staffSendReady(state: StaffState, mode: StaffState["mode"]) {
  if (state.mode !== mode || state.canSend !== true || state.stopped || state.deliveryStatus !== "ready") return false;
  if (mode === "rehearsal") return true;
  const gates = state.liveReadiness;
  return gates?.staffConsent === true && gates.senderApproved === true &&
    gates.credentialConfigured === true && gates.liveEnabled === true;
}

export type StaffBridge = { state(): Promise<StaffState>; send(): Promise<StaffState> };

export function isTopLevelStaffReview() {
  return import.meta.env.VITE_COACH_NOTES === "local" && window.top === window && location.protocol === "http:" && location.hostname === "localhost" &&
    /^\d+$/.test(location.port) && location.pathname === "/report" &&
    document.getElementById("offline-report")?.hasAttribute("data-staff-handset-roster") === true;
}

function isStaffState(state: StaffState | undefined): state is StaffState {
  return Boolean(state && ["rehearsal", "live"].includes(state.mode) &&
    /^\d{4}$/.test(state.last4) && typeof state.reminder === "string" &&
    (state.mode !== "live" || (typeof state.companyNumber === "string" && /^\+1[2-9]\d{9}$/.test(state.companyNumber))) &&
    ["ready", "sending", "accepted", "sent", "delivered", "failed", "unknown"].includes(state.deliveryStatus) &&
    typeof state.stopped === "boolean" && typeof state.canSend === "boolean" && Array.isArray(state.replies));
}

function readerBridge(): StaffBridge {
  async function request(send = false): Promise<StaffState> {
    const token = sessionStorage.getItem("posetek-staff-reader-session");
    if (!token || !/^[0-9a-f]{64}$/.test(token)) throw new Error("Reopen the private staff launcher.");
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (send) headers.set("Content-Type", "application/json");
    const response = await fetch(send ? "/api/send" : "/api/coach", {
      method: send ? "POST" : "GET", headers, body: send ? "{}" : undefined, mode: "cors",
      credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw new Error("Reopen the private staff launcher.");
    const state = await response.json();
    if (!isStaffState(state)) throw new Error("Staff session unavailable");
    return state;
  }
  return { state: () => request(), send: () => request(true) };
}

export function connectStaffBridge(): StaffBridge | undefined {
  if (isTopLevelStaffReview()) return readerBridge();
  if (window.parent === window || location.protocol !== "http:" || location.hostname !== "localhost" ||
      !/^\d+$/.test(location.port) || location.pathname !== "/report-document") return undefined;
  const operatorOrigin = "http://127.0.0.1:" + window.location.port;
  let sequence = 0;
  const connection = new Promise<MessagePort>((resolve, reject) => {
    const timeout = window.setTimeout(() => { window.removeEventListener("message", connect); reject(new Error("Staff session unavailable")); }, 8000);
    function connect(event: MessageEvent) {
      if (event.source !== window.parent || event.origin !== operatorOrigin ||
          event.data?.type !== "posetek.staff.reminder.connect" || event.ports.length !== 1) return;
      window.removeEventListener("message", connect);
      window.clearTimeout(timeout);
      const port = event.ports[0];
      port.start();
      resolve(port);
    }
    window.addEventListener("message", connect);
    window.parent.postMessage({ type: "posetek.staff.reminder.ready" }, operatorOrigin);
  });
  // Decryption or a closed page may finish before a view consumes the connection.
  void connection.catch(() => {});
  async function request(action: "state" | "send"): Promise<StaffState> {
    const port = await connection;
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => { port.removeEventListener("message", receive); reject(new Error("Staff session timed out")); }, 18000);
      function receive(event: MessageEvent) {
        if (event.data?.id !== id) return;
        window.clearTimeout(timeout);
        port.removeEventListener("message", receive);
        const state: StaffState | undefined = event.data.state;
        if (event.data.error || !isStaffState(state)) {
          reject(new Error("Staff session unavailable"));
        } else resolve(state);
      }
      port.addEventListener("message", receive);
      port.postMessage({ id, action });
    });
  }
  return { state: () => request("state"), send: () => request("send") };
}

export async function rosterDigest(athletes: SharedAthlete[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(athletes.map(athlete => athlete.name)));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function contactRow(state: StaffState | null, digest: string, player: number) {
  const contacts = state?.contacts;
  if (!digest || contacts?.rosterDigest !== digest || !Array.isArray(contacts.rows)) return undefined;
  const matches = contacts.rows.filter(item => item.index === player);
  return matches.length === 1 ? matches[0] : undefined;
}

export function recipientStatus(state: StaffState | null, digest: string, player: number) {
  const noCoverage = { player: "Unconfirmed", guardian: "Unconfirmed" };
  const row = contactRow(state, digest, player);
  if (!row) return noCoverage;
  return {
    player: { recorded: "Player number on file", missing: "No player number on file", placeholder: "Placeholder number", conflict: "Needs review" }[row.playerContactStatus] ?? noCoverage.player,
    guardian: { missing: "No guardian contact on file", recorded: "Guardian contact on file", verified: "Verified guardian contact", placeholder: "Placeholder number", conflict: "Needs review" }[row.guardianContactStatus] ?? noCoverage.guardian,
  };
}

export type ThreadEntry = { key: string; source: "outgoing" | "forwarded"; body: string; label: string; at?: number };

function timestamp(value?: number | null) {
  return typeof value === "number" && Number.isFinite(new Date(value).getTime()) ? value : undefined;
}

export function demoThread(state: StaffState | null): ThreadEntry[] {
  if (!state) return [];
  const events: ThreadEntry[] = [];
  if (state.deliveryStatus !== "ready") {
    const simulated = state.mode === "rehearsal";
    const completed = ["accepted", "sent", "delivered"].includes(state.deliveryStatus);
    const label = simulated && completed ? "Simulated reminder" : simulated ? "Simulation requested" : "Reminder requested";
    events.push({ key: "staff-reminder", source: "outgoing", body: state.reminder, label, at: timestamp(state.requestedAt) });
  }
  for (const reply of state.replies) {
    if (!reply || reply.forwarded !== true || reply.command || typeof reply.id !== "string" || typeof reply.body !== "string") continue;
    events.push({ key: "reply-" + reply.id, source: "forwarded", body: reply.body, label: "Forwarded by Vacaville Admin", at: timestamp(reply.receivedAt) });
  }
  // The pilot provides replies in received order and only accepts ordinary replies after its outgoing claim.
  return events;
}
