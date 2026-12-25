import type { ReplayKey } from "./app-replay-canvas";

export type TourStep = {
  image: string;
  title: string;
  copy: string;
  // Center of the matching control in a 603 × 1311 preview, in pixels.
  target?: [number, number, string];
  replay?: ReplayKey;
};

export const tourChapters: { title: string; label: string; steps: TourStep[] }[] = [
  { title: "Understand your results", label: "Stats", steps: [
    {
      image: "demoStats", title: "Start in Stats",
      copy: "This U14 player scored 82 for agility and 77 for ball control. Tap the left-course dribble to see why it’s worth practicing.",
      target: [227, 940, "Open left-course dribble"],
    },
    {
      image: "reposition", title: "Compare the two times",
      copy: "The left course took 9.51 seconds, 1.28 seconds longer than the team average. Open All attempts to see the player’s other runs.",
      target: [225, 843, "Open all attempts"],
    },
    {
      image: "attempts", title: "Find the original rep",
      copy: "The best run took 7.44 seconds. Tap Go beside Session 1 to see both attempts and review the slower turn.",
      target: [544, 944, "Open Session 1"],
    },
  ] },
  { title: "Replay a movement", label: "Replay", steps: [
    {
      image: "turnSplit", title: "Break down the turn", replay: "dribbling",
      copy: "On the left course, the turn took 2.62 seconds. Use Start, Turn and Finish to see where the player changes direction.",
    },
    {
      image: "visibleNow", title: "Watch the sprint", replay: "sprint",
      copy: "The player averaged 8.6 mph and hit 12.1 mph. Follow the run between the markers to spot where speed builds.",
    },
    {
      image: "air1", title: "Compare takeoff and landing", replay: "broadJump",
      copy: "The broad jump measured 5.5 feet. Watch the hips move forward and the feet reach for the landing.",
    },
    {
      image: "jumpPeak", title: "Freeze the jump at its peak", replay: "jump",
      copy: "Peak takes you to the top of this 8.5-inch jump. Step back through the movement to see the dip and push-off.",
    },
  ] },
  { title: "Plan your week", label: "Plan", steps: [
    {
      image: "workouts", title: "Today’s session",
      copy: "In Workouts, a 43-minute field session is ready. Tap Weekly programming to see how it fits alongside home practice.",
      target: [536, 442, "Open Weekly programming"],
    },
    {
      image: "week", title: "Weekly programming",
      copy: "Week 1 has a field day and two home days. Check the planned sets by skill, then expand the calendar to see each session.",
      target: [301, 421, "Expand the week"],
    },
    {
      image: "weekDetail", title: "Pick a training day",
      copy: "Two 15-minute sessions cover ball mastery and ball work at home. Open Thursday’s field workout to see the full plan.",
      target: [503, 989, "Open the field workout"],
    },
    {
      image: "assigned", title: "See the nine drills",
      copy: "Start with sole rolls, then move into speed and jumps. Expand the session to see the sets, reps and rest for each drill.",
      target: [544, 247, "Expand the assigned drills"],
    },
    {
      image: "assignedBig", title: "Check the workload",
      copy: "Squat jumps call for three sets of eight with two minutes of rest. The + and − controls let the player adjust the sets.",
    },
  ] },
  { title: "Train on your own", label: "Train", steps: [
    {
      image: "builder", title: "Choose a focus",
      copy: "For an extra session, open Build Workout. Choose Soccer, then set how much time you have and how you feel.",
      target: [132, 695, "Set the workout to 30 minutes"],
    },
    {
      image: "custom30", title: "Set the time and energy",
      copy: "Here the player has 30 minutes and normal energy. For a shorter challenge, try the ball mastery circuit from Workouts.",
    },
    {
      image: "ballMastery", title: "Chase a personal best",
      copy: "Seven timed drills take you from toe taps to L-drag turns. The score to beat is 94. Each drill has its own best, too.",
    },
    {
      image: "tests", title: "Retest and compare",
      copy: "Open Tests from Workouts and repeat the dribble course. Return to Stats to compare the new time with the original 9.51 seconds.",
    },
  ] },
];

export const tourSteps = tourChapters.flatMap(({ steps }, chapter) =>
  steps.map(step => ({ ...step, chapter })));
export const stepNumber = (index: number) => String(index + 1).padStart(2, "0");

export function stepDuration(step: TourStep) {
  // Leave time for the original screen, then at least one complete recorded rep.
  if (step.replay === "dribbling") return 11600;
  return step.replay ? 8800 : 6800;
}
