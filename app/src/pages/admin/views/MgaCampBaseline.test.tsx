import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMgaCampBaseline } from '../lib/mgaCampBaseline';
import MgaCampBaseline from './MgaCampBaseline';

const fixtures = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string; email: string; emailVerified: boolean; isAnonymous: boolean } | null },
  callable: vi.fn(), read: vi.fn(), load: vi.fn(),
}));
vi.mock('../../../lib/firebase', () => ({ cloud: { httpsCallable: fixtures.callable }, auth: fixtures.auth }));
vi.mock('../lib/useAccountLoad', () => ({ useAccountLoad: fixtures.load }));

const player = { id: 'P'.repeat(20), organizationId: 'O'.repeat(20), teamId: 'T'.repeat(20), name: 'Example athlete' };
const row = {
  playerId: player.id, organizationId: player.organizationId, teamId: player.teamId,
  source: 'G6 Performance', testDate: '2026-12-13', sprint30YdSeconds: '5.20', bestVerticalJumpInches: '12.0',
};
const admin = { uid: 'synthetic-admin', email: 'synthetic-admin@posetek.net', emailVerified: true, isAnonymous: false };
function matchScope() {
  // Substitute only the expected digest. No real organization or team IDs in the fixture.
  const hash = 'df9e28f4e6d0c50700cd4ce521926a56743142ddcc9ca9d3af59c21b0e8a6cb5';
  const bytes = new Uint8Array(hash.match(/../g)!.map(pair => parseInt(pair, 16)));
  return vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(bytes.buffer);
}
const display = (data: unknown, planner = false) => {
  fixtures.load.mockReturnValue({ state: { kind: 'ready', data } });
  return renderToStaticMarkup(<MgaCampBaseline player={player} planner={planner} />);
};

beforeEach(() => {
  fixtures.auth.currentUser = { ...admin };
  fixtures.callable.mockReturnValue(fixtures.read);
  fixtures.read.mockResolvedValue({ data: { baseline: row } });
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('Admin camp measurements', () => {
  it('never asks for an unrelated team, malformed scope or an incomplete player', async () => {
    for (const patch of [{}, { teamId: null }, { organizationId: 'short' }, { id: 'wrong/id' }]) {
      expect(await loadMgaCampBaseline({ ...player, ...patch })).toBeNull();
    }
    expect(fixtures.callable).not.toHaveBeenCalled();
  });
  it('fails closed when the scope cannot be checked', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('unavailable'));
    expect(await loadMgaCampBaseline(player)).toBeNull();
    expect(fixtures.callable).not.toHaveBeenCalled();
  });
  it('skips anonymous, unverified, signed-out and ordinary accounts', async () => {
    matchScope();
    for (const user of [null, { ...admin, isAnonymous: true }, { ...admin, emailVerified: false }, { ...admin, email: 'coach@example.test' }]) {
      fixtures.auth.currentUser = user;
      expect(await loadMgaCampBaseline(player)).toBeNull();
    }
    expect(fixtures.callable).not.toHaveBeenCalled();
  });
  it('hashes the exact canonical scope and calls the dedicated reader with just the player ID', async () => {
    const digest = matchScope();
    expect(await loadMgaCampBaseline(player)).toEqual(row);
    expect(digest).toHaveBeenCalledWith('SHA-256', new TextEncoder().encode(player.organizationId + '/' + player.teamId));
    expect(fixtures.callable).toHaveBeenCalledExactlyOnceWith('getMgaCampBaseline');
    expect(fixtures.read).toHaveBeenCalledExactlyOnceWith({ playerId: player.id });
  });
  it('discards a response after the signed-in admin changes', async () => {
    matchScope();
    fixtures.read.mockImplementationOnce(async () => {
      fixtures.auth.currentUser = { ...admin, uid: 'different-account' };
      return { data: { baseline: row } };
    });
    expect(await loadMgaCampBaseline(player)).toBeNull();
  });
  it('rejects mismatched identity, unit precision, dates, sources and absent or zero measurements', async () => {
    matchScope();
    for (const patch of [
      { playerId: 'Q'.repeat(20) }, { teamId: 'U'.repeat(20) }, { organizationId: 'V'.repeat(20) },
      { testDate: '2026-12-14' }, { source: 'unknown' }, { sprint30YdSeconds: '5.2' },
      { sprint30YdSeconds: 5.20 }, { sprint30YdSeconds: '0.00' }, { bestVerticalJumpInches: '12.01' },
      { bestVerticalJumpInches: undefined }, { bestVerticalJumpInches: '0.0' },
    ]) {
      fixtures.read.mockResolvedValueOnce({ data: { baseline: { ...row, ...patch } } });
      expect(await loadMgaCampBaseline(player)).toBeNull();
    }
  });
  it('preserves source precision, labels and date in both views, with the active name in the planner', () => {
    for (const planner of [false, true]) {
      const html = display(row, planner);
      for (const item of ['MGA Camp baseline', 'G6 Performance', 'Dec 13, 2026', '30-yard sprint', '5.20 s', 'Best vertical jump', '12.0 in', 'For coaching reference only']) expect(html).toContain(item);
      expect(html.includes(player.name)).toBe(planner);
      expect(html).toContain('data-clarity-mask="true"');
      expect(html).toContain('ph-no-capture');
      expect(html).not.toMatch(/mph|<input|<button|<a |percentile|replay|personal best/i);
    }
  });
  it('distinguishes an unreported jump from a missing assessment', async () => {
    matchScope();
    fixtures.read.mockResolvedValueOnce({ data: { baseline: { ...row, bestVerticalJumpInches: null } } });
    const html = display(await loadMgaCampBaseline(player), true);
    expect(html).toContain('5.20 s');
    expect(html).toContain('No result');
    expect(html).not.toContain('0 in');
    fixtures.read.mockResolvedValueOnce({ data: { baseline: null } });
    expect(display(await loadMgaCampBaseline(player))).toBe('');
  });
  it('never renders retained results from another player, organization or team', () => {
    for (const patch of [{ playerId: 'Q'.repeat(20) }, { teamId: 'U'.repeat(20) }, { organizationId: 'V'.repeat(20) }]) {
      expect(display({ ...row, ...patch }, true)).toBe('');
    }
  });
});
