import { db } from '../../../lib/firebase';
import { canAccessClubPlayer, membershipFrom } from '../../../lib/organization';

/**
 * loadAuthenticated and the results callable authorize the initial read.
 * End an open review if either side of that assignment changes. Never rely
 * on local pending changes as evidence of a member's access.
 */
export function watchCoachAssignment(uid: string, playerId: string, organizationId: string, teamId: string, unavailable: () => void) {
  let active = true;
  const deny = () => {
    if (!active) return;
    active = false;
    unavailable();
  };
  const member = db.collection('organizations').doc(organizationId).collection('members').doc(uid);
  const stopMember = member.onSnapshot({ includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const assignment = membershipFrom(uid, organizationId, snapshot.data() ?? {});
    if (assignment?.role !== 'coach' || !canAccessClubPlayer(assignment, { organizationId, teamId })) deny();
  }, deny);
  const stopPlayer = db.collection('players').doc(playerId).onSnapshot({ includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const player = snapshot.data();
    if (player?.organizationId !== organizationId || player?.teamId !== teamId || player?.accountDeletionPending) deny();
  }, deny);
  return () => { active = false; stopMember(); stopPlayer(); };
}
