import { describe, expect, it } from 'vitest';
import { DEMO_REPORT } from '../report';
import { techniqueRow } from './reviewed-technique';
import { linkedReview, linkedTest } from './review-link';

// Fixed iPhone wire values for "player\nevent\nrep\ntake" and "demo-avery\n1793472000000\njump\n39.5 cm\n-".
const review = '#review=ada34f453e94bc78b384f3b276aecd300a9d5bcdc6e86ce1a8996d2144a405b4';
const test = '#test=952b92ef85b8e421b66e96d2537b77bd2e2dc9daa8f31b3f37e4d6222813604f';
const row = techniqueRow('player', 'rep', {
  playerDocId: 'player', testingEventId: 'event', sourceTakeId: 'take', repNumber: 3,
  stationId: 'technique', stationType: 'technique', drillType: 'receivePass', sessionId: 'testing_event_technique_receivePass',
  stationSchemaVersion: 1, algorithmVersion: 'technique-v1', recordedAt: { toMillis: () => 123456 },
  reviewStatus: 'reviewed', processingStatus: 'completed', resultsValid: true,
})!;

describe('iPhone scorecard links', () => {
  it('selects the exact reviewed attempt, including a summary with no recording', async () => {
    const others = ['player', 'event', 'id', 'take'].map(field => ({ ...row, [field]: 'other' }));
    expect(await linkedReview([...others, row], review)).toBe(row);
    expect(await linkedReview(others, review)).toBeUndefined();
    expect(await linkedReview([row, row], review)).toBeUndefined();
    expect(await linkedReview([row], review + '0')).toBeUndefined();
    expect(await linkedReview([row], review.replace('review', 'result'))).toBeUndefined();
  });

  it('rejects a replacement jump with the same score and a correction of the original jump', async () => {
    const link = '#test=78df230aa193dea51beb89cdcc4b630de0eaaf804cad0e8f7fe543f547bab8c6';
    const jump = { ...DEMO_REPORT.metrics.find(metric => metric.id === 'jump')!, recordedAtMillis: 1_793_472_000_123 };
    const report = { ...DEMO_REPORT, metrics: [jump] };
    expect(await linkedTest(report, link)).toBe(jump);
    expect(await linkedTest({ ...report, metrics: [{ ...jump, recordedAtMillis: jump.recordedAtMillis + 1 }] }, link)).toBeUndefined();
    expect(await linkedTest({ ...report, metrics: [{ ...jump, result: '39.6 cm' }] }, link)).toBeUndefined();
    expect(await linkedTest(DEMO_REPORT, link)).toBeUndefined();
  });

  it('binds a measured test to its player and testing date, independent of list order', async () => {
    const report = { ...DEMO_REPORT, testDateMillis: DEMO_REPORT.testDateMillis + .5 };
    const jump = report.metrics.find(metric => metric.id === 'jump')!;
    expect(await linkedTest(report, test)).toBe(jump);
    expect(await linkedTest({ ...report, playerId: 'other' }, test)).toBeUndefined();
    expect(await linkedTest({ ...report, testDateMillis: report.testDateMillis + 1 }, test)).toBeUndefined();
    expect(await linkedTest({ ...report, metrics: [{ ...jump, status: 'estimate' }] }, test)).toBeUndefined();
    expect(await linkedTest({ ...report, metrics: [{ ...jump, result: null }] }, test)).toBeUndefined();
    expect(await linkedTest(report, test.replace('test', 'view'))).toBeUndefined();
  });
});
