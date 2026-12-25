# Technique Lab tracks

The interactive station uses the same three reviewed attempts and reference trials
as the Players clips and the measurements in `../testing-stations.ts`. These
tracks are independent of the historical single-camera demo in `PROVENANCE.md`.

| Selection | Action frames at 60 Hz | Body coverage | Reviewed ball coverage | Player / reference |
| --- | ---: | ---: | ---: | --- |
| Shooting | 66 | 100% | 100% | 17.52 / 20.41 m/s |
| Passing | 80 | 100% | 100% | 17.25 / 15.74 m/s |
| Dribbling | 254 | 100% | 94.7% | 4.08 / 3.26 s |

Each `station-tracks.json` row contains the player, the corresponding reference
and a flag for the player's estimated trail. Each body is 17 XYZ joints then
the XYZ ball center in millimetres. The station shows the same mirrored side
and synchronization as the reviewed edit. Shots align at contact. Passing and
dribbling align at entry. The reference holds at the finish of its run.

The source is the December 22 Technique 1x edit's fixed-rate motion export.
After the camera-only rows, keep one row per unique player time to remove
the edit's end hold. Take zero-based columns 5–58 and 65–118, round metres
to millimetres and retain the gap flag from column 59. The viewer needs no
capture identifiers, source timestamps, video or account access.

Coverage includes tracked, fitted and reviewed positions. Dribbling has one
additional gap of 13 missing observations in 245 samples (0.217 s). The edit
flags the full interpolated span between the two bracketing observations,
which covers 15 display frames. The viewer uses a dashed trail and a hollow
ball for that span. Playback includes the feed into the drill, so its total
duration differs from the timed course. Scores come from the original
reviewed measurements, independently of projection and playback speed.
