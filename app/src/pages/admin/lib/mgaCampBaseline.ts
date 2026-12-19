import { auth, cloud } from '../../../lib/firebase';
import type { PlayerRow } from './accounts';
import { isAdminEmail } from './adminEmail';

type Owner = Pick<PlayerRow, 'id' | 'organizationId' | 'teamId'>;
export interface CampBaseline {
  playerId: string;
  organizationId: string;
  teamId: string;
  source: 'G6 Performance';
  testDate: '2026-12-13';
  sprint30YdSeconds: string;
  bestVerticalJumpInches: string | null;
}

// An optimization to avoid requests outside the pilot. The callable independently
// checks the administrator, current team membership and approved assessment.
const CAMP_SCOPE = 'df9e28f4e6d0c50700cd4ce521926a56743142ddcc9ca9d3af59c21b0e8a6cb5';
const validId = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9]{20}$/.test(value);

export function hasCampIds({ id, organizationId, teamId }: Owner) {
  return validId(id) && validId(organizationId) && validId(teamId);
}

async function isMgaCamp({ organizationId, teamId }: Owner) {
  if (!globalThis.crypto?.subtle) return false;
  const input = new TextEncoder().encode(organizationId + '/' + teamId);
  const hash = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') === CAMP_SCOPE;
}

function approvedShape(row: unknown, owner: Owner): row is CampBaseline {
  if (!row || typeof row !== 'object') return false;
  const data = row as Partial<CampBaseline>;
  const jump = data.bestVerticalJumpInches;
  return data.playerId === owner.id && data.organizationId === owner.organizationId && data.teamId === owner.teamId
    && data.source === 'G6 Performance' && data.testDate === '2026-12-13'
    && typeof data.sprint30YdSeconds === 'string' && /^[1-9]\d?\.\d{2}$/.test(data.sprint30YdSeconds)
    && (jump === null || (typeof jump === 'string' && /^(0|[1-9]\d?)\.\d$/.test(jump) && Number(jump) > 0));
}

export async function loadMgaCampBaseline(owner: Owner): Promise<CampBaseline | null> {
  const user = auth.currentUser;
  if (!user?.uid || user.isAnonymous || !user.emailVerified || !isAdminEmail(user.email) || !hasCampIds(owner)) return null;
  const inScope = await isMgaCamp(owner).catch(() => false);
  if (!inScope || auth.currentUser?.uid !== user.uid) return null;
  const response = await cloud.httpsCallable('getMgaCampBaseline')({ playerId: owner.id });
  const row = (response.data as { baseline?: unknown } | null)?.baseline;
  return auth.currentUser?.uid === user.uid && approvedShape(row, owner) ? row : null;
}
