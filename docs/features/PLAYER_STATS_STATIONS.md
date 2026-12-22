# Testing stations in Player Stats

Source candidate, December 21, 2026. No data import or release is part of this change.

The signed-in player workspace and authorized staff player view use the same Stats tab. Athletic Performance keeps the existing report, skill radar, comparisons and replay. Reviewed Technique and Ball Mastery results add a station picker. Choose a testing event, drill and rep inside Stats. The page keeps the original report when there are no supported results or the new query fails. A failed query offers a retry.

## Source and boundaries

The separate station read targets only the selected player's `players/{playerDocId}/reps` with `stationType in ['technique', 'ballMastery']` and server reads. It requires the matching owner, station, algorithm and canonical `testing_{testingEventId}_{stationId}_{drillType}` session, version 1, completed processing, reviewed status and valid results. Event ID groups drill sessions. Rules remain authoritative for access. Recording fields are descriptive and do not establish a server-certified result. Keep these rows outside rankings, D1 scores, workout prescriptions and the Athletic Performance input.

| Station and drill | Headline values |
| --- | --- |
| Technique · receivePass | First controlled touch to strike in seconds, pass speed in m/s, pass accuracy |
| Technique · receiveTurn | Dribbling speed in m/s, touch count, path efficiency when scored, total course time |
| Technique · finishPass | Shot speed in m/s, goal outcome, available accuracy |
| Ball Mastery · BM-001 through BM-004 and BM-006 through BM-008 | Count in the recorded unit, elapsed seconds, rate per second |
| Athletic Performance | Existing report, benchmarks and team comparisons |

The backend publishes pass accuracy. The reader verifies the v1 score against the crossing and gate outcome. Distance `d = abs(abs(gateCrossingXM) - 1.25)` is in meters. The center of either gate earns 100. The score is `max(0, 100 × (1 − d / 1.25) − (miss ? 50 : 0))`. Keep a confirmed zero. Withhold ambiguous edges at the 0.39 m half-width, unresolved crossings and inconsistent scores.

More details holds available touch or plant joint angles, estimated center of mass height, neutral touch distance, gate offset, shot score and tracking coverage. A missing measurement stays unavailable. Touch distance carries no directional grade. The page never requests another player's records to estimate a median.

## Camera, replay and trial files

Keep the selected recording above the primary metrics. Label Camera, Pose and Ghost separately. Default to an available local trial ghost, then the approved camera recording, then pose. Preserve camera time on view changes, using the replay window start to convert between source seconds and pose frames. A hidden tab releases the camera player. Native controls handle playback, scrubbing and full screen.

Technique and Ball Mastery can link approved same-clock recordings. Accept only a positive decimal string `videoGeneration` and the exact `videoStoragePath` under `{playerDocId}/station-results/{sessionId}/{repId}/` ending in `video.mov` (video/quicktime) or `video.mp4` (video/mp4). Validate object metadata before and after the authenticated read, including the generation, MIME, 1-byte to 512-MiB size, matching `sourceTakeId` and `posetekLocalProcessed` set to the string `true`. Revoke the in-memory media URL on unmount. Missing consented video or unsupported playback leaves the pose and metrics accessible. No recording is copied to shared storage and no public link is generated.

A Technique replay uses the existing Stats pose controls. Only the exact authenticated Storage path `{playerDocId}/station-results/{sessionId}/{repId}/replay.v1.json` is accepted. The reader verifies the bytes against `replaySha256`, the schema, take and drill. Missing data, denied access and damaged files leave the metrics usable. The pose is an orthographic projection of 17 calibrated landmarks mapped into the shared 33-joint renderer. Recovered ball positions are included with a visible notice. Original-only playback hides estimates and leaves gaps. Dribbling speed follows playback and scrubbing. Individual touch distances are expandable.

For a trial comparison choose **Compare with a trial** and select an explicitly approved JSON file. Its top level is a v1 replay with the additional boolean `approvedTrial: true`, a distinct `sourceTakeId`, matching `drillType`, `window: [start, end]` in seconds, and arrays `pose`, `points`, `touches`, `motion` and `phases`. Use the recording's camera clock, meter coordinates in lateral, upfield, height order and MediaPipe indices 0, 11–16 and 23–32. Limit files to 8 MiB, 20,000 samples per array and a 90-second window. This marker records the file preparer's attestation. It cannot grant access to stored media. Files stay in memory until the rep changes, the ghost is removed or the view closes.

Passing and dribbling align at the window start. Shooting requires one reviewed `strike` or `shot` touch in each window with a side and ball coordinates. Reflect opposite sides, then translate the entire gray trial pose and ball to match contact at the player's strike frame. Ambiguous or missing contact withholds the ghost. Original positions and scores stay unchanged.

## Representative posture

Open **Posture by phase** for receive and pass, dribbling touch, shot or plant frames where available. For each phase, take the ankle, knee and hip of the active side on every complete sample. Choose the nearest recorded frame using median joint angles and median posture geometry, with the active leg on a common side for comparison. Label a lone sample explicitly. The angles describe this frame, with signed ankle deviation in degrees and player minus trial differences. The diagram uses the existing hip-centered coordinates, scales both poses once by the player’s leg length and mirrors opposite sides. The display transform never changes recorded angles.

Phase rows use `kind`, `t`, `frame`, `side`, `legLength`, `joints` and `angles`. A phase lists active ankle, knee and hip first, then the other leg in the same order. Motion arrays instead pair left and right for each joint. A phase with incomplete active-leg values or no usable pose stays hidden. During dribbling the speed label follows both playback clocks while the trial is present.

## Release checks

1. Verify the approved backend reader permissions and import on synthetic data. Confirm player, authorized staff, unrelated-user denial, duplicates and malformed rows. Check Storage CORS, access, integrity failures and missing tracks.
2. Exercise all station switches, event changes, details, replay controls, local trial, original-only playback and a return to Athletic Performance. Verify nothing is uploaded. Check both narrow and desktop layouts.
3. Confirm existing reports and installed clients remain compatible. Release only through the separately verified application artifact. Restore the previous artifact to roll back the website. No rules or record rollback is needed for this reader.
