import { auth } from "./firebase";
import { clubCall } from "./organization-data";

export type LeaderInvitation = {
  email: string;
  organizationId: string;
  organizationName: string;
  mode: "create" | "existing";
  requiresVerifiedEmail?: boolean;
  allowEmailChoice?: boolean;
  expiresAtMillis: number;
};

export async function sendLeaderInvitation(organizationId: string, email: string, requestId: string) {
  const sent = await clubCall<{ status: string }>("sendOrganizationLeaderInvitation", { organizationId, email, requestId });
  if (sent?.status !== "sent") throw new Error("Invitation was not confirmed.");
}

export type LeaderInvitationLink = { invitationUrl: string; expiresAtMillis: number };

function invitationOrigin() {
  if (import.meta.env.DEV && import.meta.env.MODE === "posetek-emulator-e2e"
    && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(window.location.origin)) return window.location.origin;
  return "https://posetek.net";
}

export async function createLeaderInvitationLink(organizationId: string, email: string, requestId: string) {
  const link = await clubCall<LeaderInvitationLink>("createOrganizationLeaderInvitationLink", { organizationId, email, requestId });
  const prefix = invitationOrigin() + "/organization/leader/invite#invite=";
  if (!link || typeof link.invitationUrl !== "string" || !link.invitationUrl.startsWith(prefix)
    || !/^[a-f0-9]{128}$/.test(link.invitationUrl.slice(prefix.length))
    || !Number.isFinite(link.expiresAtMillis) || link.expiresAtMillis <= Date.now()) {
    throw new Error("Private invitation link could not be verified.");
  }
  return link;
}

export function leaderInvitationReason(cause: unknown) {
  const details = cause && typeof cause === "object" && "details" in cause ? cause.details : null;
  return details && typeof details === "object" && "reason" in details ? details.reason : null;
}

export async function inspectLeaderInvitation(token: string, signupEmail?: string): Promise<LeaderInvitation> {
  const value = await clubCall<LeaderInvitation>("inspectOrganizationLeaderInvitation", { token, ...(signupEmail && { signupEmail }) });
  if (!value || typeof value.email !== "string" || !value.email.trim() || typeof value.organizationName !== "string"
    || !value.organizationName.trim() || !/^[A-Za-z0-9_-]{1,128}$/.test(value.organizationId ?? "")
    || (value.requiresVerifiedEmail !== undefined && typeof value.requiresVerifiedEmail !== "boolean")
    || (value.allowEmailChoice !== undefined && typeof value.allowEmailChoice !== "boolean")
    || (value.allowEmailChoice && (value.mode !== "create" || value.requiresVerifiedEmail))
    || !["create", "existing"].includes(value.mode) || !Number.isFinite(value.expiresAtMillis)) {
    throw new Error("Invitation could not be verified.");
  }
  return value;
}

// Check a proposed address for existing invitations before creating its password account.
export async function authenticateLeaderSignup(token: string, invitation: LeaderInvitation,
  signup: { email: string; password: string; create: boolean }, review?: (fresh: LeaderInvitation) => boolean) {
  if (review) {
    const checkAlternate = invitation.allowEmailChoice && signup.create && signup.email !== invitation.email.toLowerCase();
    const fresh = await inspectLeaderInvitation(token, checkAlternate ? signup.email : undefined);
    if (!review(fresh)) return null;
  }
  return signup.create
    ? auth.createUserWithEmailAndPassword(signup.email, signup.password)
    : auth.signInWithEmailAndPassword(signup.email, signup.password);
}

type VerificationUser = {
  emailVerified: boolean;
  email: string | null;
  reload(): Promise<void>;
  getIdTokenResult(force: boolean): Promise<{ claims: Record<string, unknown> }>;
};

export async function verifiedLeaderSignIn(user: VerificationUser, invitedEmail: string, current: () => boolean) {
  await user.reload();
  if (!current()) return "changed";
  const { claims } = await user.getIdTokenResult(true);
  if (!current() || user.email?.toLowerCase() !== invitedEmail.toLowerCase()
    || typeof claims.email !== "string" || claims.email.toLowerCase() !== invitedEmail.toLowerCase()) return "changed";
  if (!user.emailVerified || claims.email_verified !== true) return "unverified";
  return "verified";
}

export async function acceptLeaderInvitation(token: string, organizationId: string, signupEmail?: string) {
  const value = await clubCall<{ organizationId: string }>("acceptOrganizationLeaderInvitation", { token, ...(signupEmail && { signupEmail }) });
  if (value?.organizationId !== organizationId) throw new Error("Organization could not be verified.");
}
