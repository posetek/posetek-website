import { errorStatus } from "./model";
import { auth, cloud } from "../../lib/firebase";
import type { SocialApi, SocialCallableName, SocialRequests, SocialResponses } from "./contracts";

/** Narrow transport boundary lets web and app clients share contracts, and tests
 * exercise the exact callable payloads without creating Firebase data.
 */
export interface SocialTransport {
  httpsCallable(name: string): (data: unknown) => Promise<{ data: unknown }>;
}

const mutationNames = new Set<SocialCallableName>([
  "setSocialKudos", "saveSocialComment", "setSocialVisibility", "socialConnection",
  "saveSocialPreferences", "reportSocialActivity",
]);
const safetyVersion = "social-safety-v1";

export function createSocialApi(transport: SocialTransport): SocialApi {
  return async <Name extends SocialCallableName>(name: Name, data: SocialRequests[Name]) => {
    const viewer = data as { viewAsPlayerId?: string; expectedUid?: string; action?: string };
    const guarded = mutationNames.has(name) || name === "moderateSocialActivity" ||
      (name === "getSocialMedia" && viewer.action !== undefined);
    if (!guarded) return (await transport.httpsCallable(name)(data)).data as SocialResponses[Name];
    if (viewer.viewAsPlayerId) throw new Error("Athlete previews are read-only.");

    // A legacy endpoint can silently file a comment report against the post.
    // Require the current caller, a compatible service and a versioned acknowledgement.
    const uid = auth.currentUser?.uid;
    if (!uid || (viewer.expectedUid !== undefined && viewer.expectedUid !== uid)) {
      throw new Error("Your account changed. Reload before continuing.");
    }
    const check = await transport.httpsCallable("getSocialContext")({ checkSocialSafety: true });
    const capability = check.data as { uid?: string; safetyVersion?: string } | null;
    if (capability?.safetyVersion !== safetyVersion || capability.uid !== uid || auth.currentUser?.uid !== uid) {
      throw new Error("This Community action is unavailable. Reload and try again.");
    }
    const response = await transport.httpsCallable(name)({ safetyVersion, expectedUid: uid, request: data });
    const result = response.data as { safetyVersion?: string; ok?: boolean } | null;
    if (auth.currentUser?.uid !== uid || result?.safetyVersion !== safetyVersion ||
        (mutationNames.has(name) && result.ok !== true)) {
      throw new Error("The server did not confirm this Community action.");
    }
    return result as SocialResponses[Name];
  };
}

export const callSocial = createSocialApi(cloud);

// An owner can lose a single recording during moderation while retaining feed access.
export async function ownerStillHasFeedAccess(error: unknown, uid: string, organizationId?: string, api = callSocial): Promise<boolean> {
  if (errorStatus(error) !== "PERMISSION_DENIED" || !uid || auth.currentUser?.uid !== uid) return false;
  try {
    const context = await api("getSocialContext", { organizationId });
    return context.uid === uid && context.enabled === true && auth.currentUser?.uid === uid;
  } catch {
    return false;
  }
}
