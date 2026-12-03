export const LEADER_INVITATION_PATH = "/organization/leader/invite";

// Email scanners may open this URL. Reading the fragment never accepts the invitation.
let captured = "";
export function captureLeaderInvitation(browser: Pick<Window, "location" | "history">): string | null {
  const url = new URL(browser.location.href);
  if (url.pathname.replace(/\/$/, "") !== LEADER_INVITATION_PATH || (!url.hash && !url.search)) return null;
  const tokens = new URLSearchParams(url.hash.slice(1)).getAll("invite");
  captured = tokens.length === 1 && /^[a-f0-9]{128}$/.test(tokens[0]) ? tokens[0] : "";
  // Scrub every parameter on this private entry. Only a fragment can supply a token.
  browser.history.replaceState(browser.history.state, "", url.pathname);
  return captured;
}

export function initialLeaderInvitation(): string { return captured; }
export function forgetLeaderInvitation(): void { captured = ""; }
