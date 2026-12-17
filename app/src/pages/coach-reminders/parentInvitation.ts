import { auth } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import { isAdminEmail } from "../admin/lib/adminEmail";
import { guardianPermissionRoute, reminderOrganizations } from "./reminders";
import type { PermissionScope } from "./reminders";

type Permission = Awaited<ReturnType<ReturnType<typeof guardianPermissionRoute>["load"]>>;
export type ParentCode = { invitationId: string; code: string };
type ParentScope = PermissionScope & { uid: string; last4: string };
type Decision = { action: "show"; verified: boolean } | { action: "revoke"; shown: ParentCode };

export function canInviteParent(role: string, route: Permission, playerId: string) {
  return role === "admin" && route.canInviteGuardian === true && route.state === "unreviewed"
    && !!playerId && route.playerId === playerId && /^[0-9]{4}$/.test(route.last4 || "")
    && !route.guardianUid && !route.pendingRequest && route.linkedGuardianUids?.length === 0;
}

function refuse(): never {
  throw new Error("Couldn’t confirm parent access for this player. Refresh the player and check the invitation and contact records.");
}

// A staff response may also contain sibling names, multiple open invitations,
// and a private signup URL. None of those belong in the reminder workspace.
function singleCode(input: unknown, playerId: string): ParentCode {
  if (!input || typeof input !== "object" || !("playerIds" in input) || !Array.isArray(input.playerIds)
    || input.playerIds.length !== 1 || input.playerIds[0] !== playerId
    || !("code" in input) || typeof input.code !== "string" || !/^PAR-[0-9A-F]{32}$/.test(input.code)
    || !("invitationId" in input) || typeof input.invitationId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.invitationId)) refuse();
  return { invitationId: input.invitationId, code: input.code };
}

function same(a: ParentCode | null, b: ParentCode) {
  return a?.invitationId === b.invitationId && a.code === b.code;
}

// Called only by a deliberate action, never by form mount, selection or refresh.
export async function parentInvitation(scope: ParentScope, decision: Decision, current: () => boolean): Promise<ParentCode | null> {
  const { uid, playerId, teamId, organizationId, last4 } = scope;
  const user = auth.currentUser;
  const check = () => { if (!current() || auth.currentUser?.uid !== uid) refuse(); };
  const permission = guardianPermissionRoute({ playerId, teamId, organizationId });
  async function lookup() {
    check();
    const route = await permission.load();
    check();
    if (!canInviteParent("admin", route, playerId) || route.last4 !== last4) refuse();
    const data = await clubCall<{
      playerId: string; issuingEnabled: boolean; guardians: unknown[]; invitations: unknown[];
      invitation: unknown; otherOpenInvitationCount: number; siblingCandidates: unknown[];
    }>("getPlayerGuardians", { playerId });
    check();
    if (data?.playerId !== playerId || data.issuingEnabled !== true || !Array.isArray(data.guardians)
      || data.guardians.length || data.otherOpenInvitationCount !== 0 || !Array.isArray(data.siblingCandidates)
      || data.siblingCandidates.length || !Array.isArray(data.invitations) || data.invitations.length > 1) refuse();
    if (!data.invitations.length && data.invitation === null) return null;
    const open = singleCode(data.invitation, playerId);
    if (!same(singleCode(data.invitations[0], playerId), open)) refuse();
    return open;
  }
  try {
    if (!user || !uid || user.uid !== uid || !teamId || !playerId || !reminderOrganizations.has(organizationId)
      || !current() || (decision.action === "show" && !decision.verified)) refuse();
    const { claims } = await user.getIdTokenResult(true);
    if (!isAdminEmail(claims.email) || claims.email_verified !== true || (claims.sub && claims.sub !== uid)) refuse();
    const open = await lookup();
    check();
    if (decision.action === "revoke") {
      if (!same(open, decision.shown)) refuse();
      const result = await clubCall<{ revoked: boolean }>("revokeGuardianInvitation", { invitationId: decision.shown.invitationId });
      if (result?.revoked !== true || await lookup()) refuse();
      return null;
    }
    if (open) return open;
    const issued = singleCode(await clubCall("ensureGuardianInvitation", { playerIds: [playerId] }), playerId);
    if (!same(await lookup(), issued)) refuse();
    return issued;
  } catch {
    // Never surface a callable's raw message or invitation details.
    refuse();
  }
}
