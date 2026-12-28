import { getSafeReturnToUrl, playerStatsRoute } from "./landing-helpers";
import { ORGANIZATION_LEADER_PATH, readAdminLeaderOrganization, adminLeaderDashboardPath } from "../../lib/organization-leader-path";
import { staffTestPath } from "../../lib/coach-report-destination";

export type AccountRole = "admin" | "leader" | "manager" | "coach" | "independent" | "player" | "pending";

// Keep the opaque Stats selection in the fragment, including during sign-in.
// The browser never sends it to the server as part of the returnTo query.
function statsSelection(path: string, fragment: string) {
  return path === "/athlete?view=stats" && /^#(?:review|test)=[0-9a-f]{64}$/.test(fragment) ? fragment : "";
}

export function athleteSignInUrl({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">) {
  const path = pathname + search;
  return "/signin?returnTo=" + encodeURIComponent(path) + statsSelection(path, hash);
}

/** Routing is a convenience. Destination pages and server membership checks still enforce access. */
export function accountDestination(role: AccountRole, playerId: string | null, search: string, base: string, origin: string): string {
  if (role === "leader") return ORGANIZATION_LEADER_PATH;
  const home = role === "admin" ? "/admin" : role === "manager" ? "/organization"
    : role === "coach" || role === "independent" ? "/insights" : role === "player" && playerId ? playerStatsRoute(playerId) : "/join";
  const target = getSafeReturnToUrl(search, base, origin);
  if (!target) return home;
  const url = new URL(target);
  const path = url.pathname;
  if (path === "/coach-report" && url.searchParams.has("staffTest")) {
    return role === "admin" && target === origin + staffTestPath ? target : home;
  }
  if (path === "/coach-report") return role === "coach" ? target : home;
  if (path === ORGANIZATION_LEADER_PATH) {
    const organizationId = readAdminLeaderOrganization(url.search);
    return role === "admin" && organizationId ? origin + adminLeaderDashboardPath(organizationId, url.search) : home;
  }
  if (role === "player" && ["/feed", "/feed.html"].includes(path)) return home;
  const staff = role === "admin" || role === "manager" || role === "coach" || role === "independent";
  if (path === "/admin" || path.startsWith("/admin/")) return role === "admin" ? target : home;
  if (role === "pending") return path === "/join" ? target : home;
  if (["/insights", "/organization", "/roster"].includes(path) || path.endsWith("/coachesview.html")) {
    return staff ? target : home;
  }
  if (role === "player" && playerId && !url.hash && path === "/athlete") {
    return target + statsSelection(path + url.search, new URL(base).hash);
  }
  return target;
}

export function authErrorCode(error: unknown): string {
  return error && typeof error === "object" && "code" in error ? String(error.code).split("/").pop() || "" : "";
}

export function accountError(error: unknown, fallback = "We could not complete this request. Please try again."): string {
  switch (authErrorCode(error)) {
    case "email-already-in-use": return "This email already has an account. Sign in with it or reset your password.";
    case "invalid-credential": case "wrong-password": case "user-not-found": return "We could not sign you in. Check your email and password, or reset your password.";
    case "invalid-email": return "Enter a valid email address.";
    case "weak-password": return "Choose a password with at least 6 characters.";
    case "too-many-requests": case "resource-exhausted": return "Too many attempts. Wait a little, then try again.";
    case "network-request-failed": case "unavailable": case "deadline-exceeded": return "The connection was interrupted. Check your connection and try again.";
    case "user-disabled": return "This account is disabled. Contact PoseTek for help.";
    default: return fallback;
  }
}
