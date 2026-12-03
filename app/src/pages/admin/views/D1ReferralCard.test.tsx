import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
const firebase = vi.hoisted(() => ({ auth: { currentUser: null as { uid: string } | null }, call: vi.fn() }));
vi.mock('../../../lib/firebase', () => ({ cloud: { httpsCallable: () => firebase.call }, auth: firebase.auth }));
import { D1ReferralDetails } from './D1ReferralCard';
import D1AssessmentStats from './D1AssessmentStats';
import { D1ReferralQueue } from './AcademyReferrals';
import D1RecommendationStatus from './D1RecommendationStatus';
import D1DecisionReceipt from './D1DecisionReceipt';
import D1PlayerContext from './D1PlayerContext';
import { DecisionHistoryTable } from './D1DecisionHistory';
import type { D1Referral } from '../lib/d1Referrals';
import { downloadD1Recommendation } from '../lib/d1Referrals';
import { playerProfile } from '../../athlete-portal/player/scoring';
import vectors from '../../../contracts/backend/v1/d1-scoring-vectors.json';

const record: D1Referral = {
  playerId: 'synthetic-player', playerName: 'Example Athlete', evidenceVersion: 'a'.repeat(64), evaluatedAtMillis: Date.UTC(2026, 10, 30), approval: null,
  current: { status: 'qualifying', reason: 'Four of five meet D1.', qualifyingCount: 4, cell: 'u16|female', generation: 2,
    assessments: [0, 7, 14, 21, 28].map((days, i) => ({ eventId: `e${i}`, atMillis: Date.UTC(2026, 10, 30 - days), overall: i === 2 ? 99.999 : 105, axes: {} })), excluded: [] },
};
const render = (value: D1Referral) => renderToStaticMarkup(<D1ReferralDetails record={value} onApprove={() => {}} onDownload={() => {}} />);
describe('D1 review', () => {
  it('shows player context in reviews but keeps table names free of profile details', () => {
    const playerInfo = { teamName: 'U16 Green', organizationName: 'Valley United', age: 15 };
    const details = render({ ...record, playerInfo });
    expect(details).toContain('aria-label="Player information"');
    for (const value of ['Team', 'Age', 'Organization', 'U16 Green', 'Valley United', '15 years']) expect(details).toContain(value);
    const table = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[{ ...record, playerInfo }]} /></MemoryRouter>);
    for (const value of ['U16 Green', 'Valley United', '15 yrs']) expect(table).not.toContain(value);
    expect(table.match(/scope="col"/g)).toHaveLength(5);
    expect(renderToStaticMarkup(<D1PlayerContext />).match(/Not recorded/g)).toHaveLength(3);
  });
  it('shows saved reviewer identity and a UTC receipt, with explicit legacy fallbacks', () => {
    const receipt = renderToStaticMarkup(<D1DecisionReceipt byName="Jordan Lee" byUid="account-id" atMillis={record.evaluatedAtMillis} />);
    expect(receipt).toContain('By Jordan Lee');
    expect(receipt).toContain('UTC');
    expect(receipt).toContain('dateTime="2026-11-30T00:00:00.000Z"');
    expect(receipt).not.toContain('account-id');
    expect(renderToStaticMarkup(<D1DecisionReceipt byUid="old-admin" atMillis={record.evaluatedAtMillis} />)).toContain('By account old-admin');
    expect(renderToStaticMarkup(<D1DecisionReceipt atMillis={record.evaluatedAtMillis} />)).toContain('Reviewer not recorded');
  });
  it('uses labelled green, yellow, and red states and shows rejection context in history', () => {
    const rejected = { ...record, rejection: { reason: 'Needs <match> review', rejectedAtMillis: record.evaluatedAtMillis } };
    expect(renderToStaticMarkup(<D1RecommendationStatus record={record} />)).toContain('status-yellow');
    expect(renderToStaticMarkup(<D1RecommendationStatus record={rejected} />)).toContain('status-red');
    expect(renderToStaticMarkup(<D1RecommendationStatus record={{ ...record, approval: { playerName: record.playerName, endorsement: 'Saved', approvedAtMillis: record.evaluatedAtMillis } }} />)).toContain('status-green');
    expect(render(rejected)).toContain('Needs &lt;match&gt; review');
    const html = renderToStaticMarkup(<DecisionHistoryTable records={[{ id: '1', playerId: record.playerId, playerName: record.playerName, status: 'rejected', atMillis: record.evaluatedAtMillis, reason: rejected.rejection.reason }]} />);
    expect(html).toContain('Rejected'); expect(html).toContain('Needs &lt;match&gt; review');
    expect(html).toContain('Date · UTC');
  });
  it.each([false, true])('keeps matching table columns during loading (requirements: %s)', showRequirements => {
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record]} loading showRequirements={showRequirements} /></MemoryRouter>);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status">Loading players…');
    expect(html.match(/class="d1-skeleton-row"/g)).toHaveLength(6);
    expect(html.match(/<td>/g)).toHaveLength(6 * (showRequirements ? 5 : 4));
    expect(html.includes('Still needed to qualify')).toBe(showRequirements);
    expect(html).not.toContain('Example Athlete');
    expect(html).not.toContain('No candidates');
  });
  it('offers candidate approval only for qualifying, unapproved players and prevents duplicate clicks', () => {
    const near = { ...record, playerId: 'near', playerName: 'Near Athlete', current: { ...record.current, status: 'notQualifying' as const } };
    const approved = { ...record, playerId: 'approved', playerName: 'Approved Athlete', approval: { playerName: 'Approved Athlete', endorsement: 'Saved', approvedAtMillis: record.evaluatedAtMillis } };
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record, near, approved]} onApprove={() => {}} busyPlayerId={record.playerId} /></MemoryRouter>);
    expect(html).toContain('aria-label="Approve Example Athlete"');
    expect(html).toContain('aria-busy="true"'); expect(html).toContain('disabled');
    expect(html).not.toContain('aria-label="Approve Near Athlete"');
    expect(html).not.toContain('aria-label="Approve Approved Athlete"');
  });
  it('provides a labelled, bounded notes editor and enables saving only changed notes', () => {
    const props = { record: { ...record, notes: 'Saved context' }, onApprove() {}, onDownload() {}, onNotesChange() {}, onSaveNotes() {} };
    const changed = renderToStaticMarkup(<D1ReferralDetails {...props} notes={'Updated <context>'} />);
    expect(changed).toContain('Notes for the academy');
    expect(changed).toContain('maxLength="5000"');
    expect(changed).toContain('Updated &lt;context&gt;');
    expect(changed).not.toContain('disabled');
    expect(renderToStaticMarkup(<D1ReferralDetails {...props} notes="Saved context" />)).toContain('disabled');
  });
  it('shows assessment measurements with website units and missing values explicitly', () => {
    const assessment = { ...record.current.assessments[0], measurements: { ballSpeed: 30, verticalJumpHeight: 0.5, broadJumpDistance: 2, sprintCompletionTime: 4.2 }, axes: { striking: 104.25 } };
    const html = renderToStaticMarkup(<D1AssessmentStats assessment={assessment} />);
    for (const text of ['67.1 mph', '19.7 in', '6.6 ft', '4.20 s', '104.25', 'Unavailable']) expect(html).toContain(text);
    expect(html).toMatch(/<th scope="row">Power<\/th><td><span>Vertical: 19.7 in<\/span><span>Broad: 6.6 ft<\/span><\/td>/);
    expect(html).toContain('Assessment stats · D1 = 100');
    expect(renderToStaticMarkup(<D1AssessmentStats assessment={record.current.assessments[0]} />)).toContain('Measurements are unavailable');
    expect(render(record)).toContain('aria-expanded="false"');
  });
  it('does not download protected text after the signed-in account changes', async () => {
    firebase.auth.currentUser = { uid: 'reviewer' };
    firebase.call.mockImplementation(async () => {
      firebase.auth.currentUser = { uid: 'another-account' };
      return { data: { text: 'Private recommendation' } };
    });
    await expect(downloadD1Recommendation('synthetic-player')).rejects.toThrow('account changed');
    firebase.auth.currentUser = null;
    await expect(downloadD1Recommendation('synthetic-player')).rejects.toThrow('Sign in');
  });
  it('uses the same shared numerical examples as the backend event scorer', () => {
    for (const vector of vectors) {
      const actual = playerProfile(vector.reps, vector.athlete);
      expect(actual.cell).toBe(vector.cell);
      expect(actual.overall).toBeCloseTo(vector.overall, 10);
      for (const axis of actual.axes) expect(axis.score).toBeCloseTo(vector.axes[axis.key as keyof typeof vector.axes], 10);
    }
  });
  it('shows dated evidence and uses the unrounded threshold even when display rounds to 100', () => {
    const html = render(record);
    expect(html).toContain('Assessment history');
    expect(html).toContain('100.00'); expect(html).toContain('Below D1');
    expect(html).toContain('Accept recommendation'); expect(html).not.toContain('disabled');
    expect(html).not.toContain('synthetic-player'); expect(html).not.toContain(record.evidenceVersion);
  });
  it.each(['insufficientHistory', 'notQualifying', 'retestDue'] as const)('requires a manual override while %s', status => {
    const html = render({ ...record, current: { ...record.current, status } });
    expect(html).toContain('disabled'); expect(html).toContain('Manual override'); expect(html).not.toContain('Download recommendation');
  });
  it('keeps the saved endorsement and download separate from retest status', () => {
    const html = render({ ...record, current: { ...record.current, status: 'retestDue' }, approval: {
      playerName: 'Previously Approved Name', endorsement: 'PoseTek recommends Previously Approved Name for academy consideration and investment in their development.', approvedAtMillis: record.evaluatedAtMillis,
    } });
    expect(html).toContain('Retest due'); expect(html).toContain('Previously Approved Name');
    expect(html).toContain('Download recommendation'); expect(html).not.toContain('Accept recommendation');
    expect(html).not.toContain('disabled');
  });
  it('explains pending processing without hiding current standing', () => {
    const html = render({ ...record, current: { ...record.current, excluded: [{ eventId: 'pending', atMillis: record.evaluatedAtMillis, reason: 'Results are still processing.' }] } });
    expect(html).toContain('Results are still processing.'); expect(html).toContain('Qualifying');
  });
  it('routes the review queue to the admin profile, with an explicit empty state', () => {
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record]} /></MemoryRouter>);
    expect(html).toContain('/admin/academy-referrals/player/synthetic-player');
    expect(html).not.toContain('<th scope="col">Recommendation</th>'); expect(html).not.toContain('/athlete?');
    expect(renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[]} /></MemoryRouter>)).toContain('No candidates are available yet');
    expect(renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[]} filtered /></MemoryRouter>)).toContain('No athletes match this filter');
  });
  it('keeps multiple athletes and their testing standings distinct', () => {
    const second = { ...record, playerId: 'another-player', playerName: 'Amara Cole', current: { ...record.current, status: 'retestDue' as const }, approval: { playerName: 'Amara Cole', endorsement: 'Saved endorsement', approvedAtMillis: record.evaluatedAtMillis } };
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record, second]} /></MemoryRouter>);
    expect(html).toContain('Review Example Athlete'); expect(html).toContain('Review Amara Cole');
    expect(html).toContain('/admin/academy-referrals/player/another-player');
    expect(html).toContain('Qualifying'); expect(html).toContain('Retest due'); expect(html).not.toContain('d1-decision-status');
  });
  it('omits the requirements header and cells in the qualifying view', () => {
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record]} showRequirements={false} /></MemoryRouter>);
    expect(html).not.toContain('Still needed to qualify');
    expect(html).not.toContain('All requirements met');
    expect(html).toContain('Latest assessment');
  });
  it('shows every remaining requirement alongside the correct athlete', () => {
    const near = { ...record, current: { ...record.current, status: 'notQualifying' as const, remainingRequirements: ['Reach four of five D1 scores', 'Latest assessment must meet D1', 'Complete a retest'] } };
    const html = renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[near]} /></MemoryRouter>);
    expect(html).toContain('Still needed to qualify');
    for (const need of near.current.remainingRequirements) expect(html).toContain(need);
    expect(html).not.toContain('All requirements met');
    expect(renderToStaticMarkup(<MemoryRouter><D1ReferralQueue records={[record]} /></MemoryRouter>)).toContain('All requirements met');
  });

});
