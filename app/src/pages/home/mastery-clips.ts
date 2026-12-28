import toeTaps from "./players-media/toe-taps.mp4?url";
import toeTapsStill from "./players-media/toe-taps.jpg?url";
import reps from "./players-media/reps.mp4?url";
import repsStill from "./players-media/reps.jpg?url";
import control from "./players-media/control.mp4?url";
import controlStill from "./players-media/control.jpg?url";
import rolls from "./players-media/sole-rolls.mp4?url";
import rollsStill from "./players-media/sole-rolls.jpg?url";
import insideCount from "./players-media/inside-count.mp4?url";
import insideCountStill from "./players-media/inside-count.jpg?url";
import rollsCount from "./players-media/rolls-count.mp4?url";
import rollsCountStill from "./players-media/rolls-count.jpg?url";

export const masteryClips = {
  rolls: [rolls, rollsStill, "A player rolls the ball from foot to foot at Applied Soccer Lab."],
  insideCount: [insideCount, insideCountStill, "Inside touches with the live count and countdown."],
  rollsCount: [rollsCount, rollsCountStill, "Sole rolls with the live count and countdown."],
  toeTaps: [toeTaps, toeTapsStill, "A player practices toe taps in front of a phone at Applied Soccer Lab."],
  reps: [reps, repsStill, "PoseTek tracks movement and counts toe taps beside a countdown clock."],
  control: [control, controlStill, "A close view of a player moving the ball between both feet."],
} as const;
