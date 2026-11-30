import type { SharedAthlete } from "./reportData";

export type ContactRow = {
  index: number;
  playerContactStatus: "recorded" | "missing" | "placeholder" | "conflict";
  guardianContactStatus: "recorded" | "missing" | "verified" | "placeholder" | "conflict";
};
export type StaffState = {
  mode: "rehearsal" | "live"; reminder: string; last4: string; companyNumber: string | null;
  deliveryStatus: "ready" | "sending" | "accepted" | "sent" | "delivered" | "failed" | "unknown";
  canSend: boolean; stopped: boolean;
  replies: { id: string; body: string }[];
  contacts?: { rosterDigest: string; checkedAt?: string; rows: ContactRow[] };
};
export type StaffBridge = { state(): Promise<StaffState>; send(): Promise<StaffState> };

// Only the authenticated operator shell can perform these two fixed actions. The report has no network access.
export function connectStaffBridge(): StaffBridge {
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
        if (event.data.error || !state || !["rehearsal", "live"].includes(state.mode) ||
            !/^\d{4}$/.test(state.last4) || typeof state.reminder !== "string" ||
            (state.mode === "live" && (typeof state.companyNumber !== "string" || !/^\+1[2-9]\d{9}$/.test(state.companyNumber))) ||
            !["ready", "sending", "accepted", "sent", "delivered", "failed", "unknown"].includes(state.deliveryStatus) ||
            typeof state.stopped !== "boolean" || typeof state.canSend !== "boolean" || !Array.isArray(state.replies)) {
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

export function recipientStatus(state: StaffState | null, digest: string, player: number) {
  const noCoverage = { player: "Unconfirmed", guardian: "Unconfirmed" };
  const contacts = state?.contacts;
  if (!digest || contacts?.rosterDigest !== digest || !Array.isArray(contacts.rows)) return noCoverage;
  const matches = contacts.rows.filter(item => item.index === player);
  if (matches.length !== 1) return noCoverage;
  const row = matches[0];
  return {
    player: { recorded: "Player number on file", missing: "No player number on file", placeholder: "Placeholder number", conflict: "Needs review" }[row.playerContactStatus] ?? noCoverage.player,
    guardian: { missing: "No guardian contact on file", recorded: "Guardian contact on file", verified: "Verified guardian contact", placeholder: "Placeholder number", conflict: "Needs review" }[row.guardianContactStatus] ?? noCoverage.guardian,
  };
}
