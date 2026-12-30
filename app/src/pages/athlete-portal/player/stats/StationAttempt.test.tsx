import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Attempt } from './StationStats';
import { techniqueRow } from './reviewed-technique';

it('keeps results visible without offering inaccessible media or retries in staff view', () => {
  const sessionId = 'testing_event_technique_receivePass';
  const folder = 'player/station-results/' + sessionId + '/rep/';
  const row = techniqueRow('player', 'rep', {
    stationSchemaVersion: 1, stationId: 'technique', stationType: 'technique', algorithmVersion: 'technique-v1',
    sourceTakeId: 'take', testingEventId: 'event', playerDocId: 'player', sessionId,
    drillType: 'receivePass', repNumber: 1, recordedAt: { toMillis: () => 42 }, resultsValid: true,
    reviewStatus: 'reviewed', processingStatus: 'completed', passSpeedMps: 12.34,
    replayStoragePath: folder + 'replay.v1.json', replayGeneration: '42', replaySha256: 'a'.repeat(64),
    videoStoragePath: folder + 'video.mp4', videoGeneration: '43',
  })!;
  const markup = renderToStaticMarkup(<Attempt row={row} />);
  expect(markup).toContain('12.34');
  expect(markup).toContain('player’s own account');
  expect(markup).not.toMatch(/Loading|Retry|<video/);
});
