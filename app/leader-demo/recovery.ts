import type { PlayerRecoveryLink, RecoveryRequest } from "../src/lib/account-recovery";
import { organizationId, organizationName, teams } from "./club";

const players = teams.flatMap(team => team.players.slice(0, -1)).sort((a, b) => a.firstName.localeCompare(b.firstName));
const hour = 3_600_000;

function sampleRequest(player: typeof players[number], index: number): RecoveryRequest {
  const created = Date.now() - (index + 1) * hour;
  return {
    requestId: "DEMO-" + (100 + index), status: "new", handlingStatus: "new",
    organizationId, playerId: player.id, playerName: player.firstName + " " + player.lastName,
    claimedName: "", claimedEmail: "", claimedOrganizationName: "", identityVerified: false,
    createdAtMillis: created, updatedAtMillis: created, expiresAtMillis: created + 24 * hour,
    grantId: null, note: "",
  };
}

const requests = [sampleRequest(players[1], 0), sampleRequest(players[7], 1)];
export type RecoveryAction = { playerId?: string; requestId?: string; grantId?: string; status?: string; identityConfirmed?: boolean };

export function simulateRecovery(name: string, input: RecoveryAction) {
  if (name === "getOrganizationLeaderRecoveryPlayers") return { organizationId, players };
  if (name === "listAccountRecoveryRequests") {
    const matching = requests.filter(row => !input.requestId || row.requestId === input.requestId);
    return { requests: structuredClone(matching), nextCursor: null };
  }
  if (name === "updateAccountRecoveryRequest" || name === "revokeAccountAccessLink") {
    const revoke = name === "revokeAccountAccessLink";
    const row = requests.find(item => revoke ? item.grantId === input.grantId : item.requestId === input.requestId);
    if (!row) throw new Error("Unknown demo request");
    row.updatedAtMillis = Date.now();
    if (revoke) {
      row.status = "revoked";
      row.grantStatus = "revoked";
    } else if (input.status === "link_shared") {
      row.status = "link_shared";
      row.linkSharedAtMillis = Date.now();
    } else if (input.status) {
      row.status = row.handlingStatus = input.status;
    }
    return {};
  }
  const player = players.find(item => item.id === input.playerId);
  if (!player) throw new Error("Unknown sample player");
  const email = player.firstName.toLowerCase() + "@example.test";
  if (name === "inspectPlayerRecovery") return {
    playerId: player.id, organizationId, organizationName, email,
    playerName: player.firstName + " " + player.lastName, targetUID: player.id, recoverable: true,
  };
  if (name !== "issuePlayerRecovery" || !input.identityConfirmed) throw new Error("Unsupported demo action");
  const existing = requests.find(item => item.playerId === player.id && item.requestId === input.requestId);
  const request = existing ?? sampleRequest(player, requests.length);
  if (!existing) requests.unshift(request);
  request.status = "link_ready";
  request.grantId = crypto.randomUUID();
  request.grantStatus = "pending";
  request.updatedAtMillis = Date.now();
  return {
    purpose: "account_recovery", accountMode: "existing", email, playerId: player.id, organizationId,
    grantId: request.grantId, requestId: request.requestId, code: "DEMO-" + player.id.toUpperCase(),
    activationUrl: location.origin + "/?sample=recovery", expiresAtMillis: Date.now() + hour,
  } satisfies PlayerRecoveryLink;
}
