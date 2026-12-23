import { describe, expect, it, vi } from 'vitest';
import { watchCoachAssignment } from './coach-review-access';

const listeners = vi.hoisted(() => new Map<string, {
  update: (snapshot: unknown) => void; fail: () => void; stop: ReturnType<typeof vi.fn>;
}>());
vi.mock('../../../lib/firebase', () => {
  const collection = (root: string) => ({ doc: (id: string) => ({
    collection: (key: string) => collection(root + '/' + id + '/' + key),
    onSnapshot(_options: unknown, update: (snapshot: unknown) => void, fail: () => void) {
      const stop = vi.fn();
      listeners.set(root + '/' + id, { update, fail, stop });
      return stop;
    },
  }) });
  return { db: { collection } };
});
const snapshot = (value?: unknown, fromCache = false) => ({ data: () => value, metadata: { fromCache } });
const active = { status: 'active', userUID: 'viewer', teamIds: ['blue'], role: 'coach' };
const assigned = { organizationId: 'club', teamId: 'blue' };

function watch() {
  const unavailable = vi.fn();
  const stop = watchCoachAssignment('viewer', 'selected', 'club', 'blue', unavailable);
  const member = listeners.get('organizations/club/members/viewer')!;
  const player = listeners.get('players/selected')!;
  member.update(snapshot(active));
  player.update(snapshot(assigned));
  expect(unavailable).not.toHaveBeenCalled();
  return { stop, unavailable, member, player };
}

describe('coach review assignment changes', () => {
  it('closes on revoked or reassigned coach or player, including deleted records', () => {
    for (const data of [undefined, { ...active, userUID: 'other' }, { ...active, teamIds: ['red'] }, { ...active, status: 'inactive' }]) {
      const { member, unavailable, stop } = watch();
      member.update(snapshot(data));
      expect(unavailable).toHaveBeenCalledOnce();
      stop();
    }
    for (const data of [undefined, { ...assigned, organizationId: 'other' }, { ...assigned, teamId: 'red' }, { ...assigned, accountDeletionPending: true }]) {
      const { player, unavailable, stop } = watch();
      player.update(snapshot(data));
      expect(unavailable).toHaveBeenCalledOnce();
      stop();
    }
  });
  it('fails closed on a denied read and ignores callbacks after leaving the player', () => {
    const { player, member, unavailable, stop } = watch();
    member.update(snapshot(undefined, true));
    expect(unavailable).not.toHaveBeenCalled();
    player.fail();
    member.fail();
    expect(unavailable).toHaveBeenCalledOnce();
    stop();
    expect(player.stop).toHaveBeenCalledOnce();
    expect(member.stop).toHaveBeenCalledOnce();
    const next = watch();
    next.stop();
    next.player.fail();
    expect(next.unavailable).not.toHaveBeenCalled();
  });
});
