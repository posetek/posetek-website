# Drill report walkthrough

Start with [Jordan’s 7.62-second dribble](dribble.webp). Compare each split with the team average, then open **[All attempts](attempts.webp)**. Under **Session 3**, select **Rep 1** to review the movement.

![Select a drill, compare the splits, then choose a rep in the latest session](drill-report.jpg)

Try the same path with [Sprint](sprint.webp). The [sprint history](sprints.webp) shows how top speed changed across sessions.

## Compare replay views

![The same dribble shown close up with Follow player and in the original frame with Full view](follow-vs-full.gif)

**Follow player** keeps the athlete in close view as they move. **Full view** shows the entire frame. Switch between them while paused to compare the same moment.

## Try it offline

From this repository’s root, with Node 22.19 or later and the app dependencies installed, run

```sh
npm --prefix app run demo:stats
```

Open `artifacts/stats-demo/PoseTek-Web.html` in a browser. No server or account is needed.

- Use the highlighted controls or arrow keys to explore the sample report and attempt screens.
- On the replay, press **Play**, drag the frame slider or change the speed. **Choose a drill** switches among six sample movements.

The report and history use guided screenshots. The replay runs the website’s `PosePlayback` component with the landing page’s sample poses. It does not load player records or videos.
