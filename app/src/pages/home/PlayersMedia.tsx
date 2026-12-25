import { useEffect, useRef, useState } from "react";
import type { mastery } from "./testing-stations";
import toeTaps from "./players-media/toe-taps.mp4?url";
import toeTapsStill from "./players-media/toe-taps.jpg?url";
import reps from "./players-media/reps.mp4?url";
import repsStill from "./players-media/reps.jpg?url";
import setup from "./players-media/setup.mp4?url";
import setupStill from "./players-media/setup.jpg?url";
import shot from "./players-media/shot.mp4?url";
import shotStill from "./players-media/shot.jpg?url";
import field from "./players-media/field.mp4?url";
import fieldStill from "./players-media/field.jpg?url";
import session from "./players-media/session.mp4?url";
import sessionStill from "./players-media/session.jpg?url";
import today from "./players-media/today.mp4?url";
import todayStill from "./players-media/today.jpg?url";
import finishingReview from "./players-media/finishing-review.mp4?url";
import finishingReviewStill from "./players-media/finishing-review.jpg?url";
import control from "./players-media/control.mp4?url";
import controlStill from "./players-media/control.jpg?url";
import coach from "./players-media/coach.mp4?url";
import coachStill from "./players-media/coach.jpg?url";
import plan from "./players-media/plan.mp4?url";
import planStill from "./players-media/plan.jpg?url";
import firstTouchPlan from "./players-media/first-touch.mp4?url";
import firstTouchStill from "./players-media/first-touch.jpg?url";
import finishingPlan from "./players-media/finishing-plan.mp4?url";
import finishingPlanStill from "./players-media/finishing-plan.jpg?url";
import jump from "./players-media/jump.mp4?url";
import jumpStill from "./players-media/jump.jpg?url";
import broadJump from "./players-media/broad-jump.mp4?url";
import broadJumpStill from "./players-media/broad-jump.jpg?url";
import sprint from "./players-media/sprint.mp4?url";
import sprintStill from "./players-media/sprint.jpg?url";
import turn from "./players-media/change-of-direction.mp4?url";
import turnStill from "./players-media/change-of-direction.jpg?url";
import shooting from "./players-media/shooting.mp4?url";
import shootingStill from "./players-media/shooting.jpg?url";
import passing from "./players-media/passing.mp4?url";
import passingStill from "./players-media/passing.jpg?url";
import dribbling from "./players-media/dribbling.mp4?url";
import dribblingStill from "./players-media/dribbling.jpg?url";

import rolls from "./players-media/sole-rolls.mp4?url";
import rollsStill from "./players-media/sole-rolls.jpg?url";
import insideCount from "./players-media/inside-count.mp4?url";
import insideCountStill from "./players-media/inside-count.jpg?url";
import rollsCount from "./players-media/rolls-count.mp4?url";
import rollsCountStill from "./players-media/rolls-count.jpg?url";

const clips = {
  rolls: [rolls, rollsStill, "A player rolls the ball from foot to foot at Applied Soccer Lab."],
  insideCount: [insideCount, insideCountStill, "Inside touches with the live count and countdown."],
  rollsCount: [rollsCount, rollsCountStill, "Sole rolls with the live count and countdown."],
  toeTaps: [toeTaps, toeTapsStill, "A player practices toe taps in front of a phone at Applied Soccer Lab."],
  reps: [reps, repsStill, "PoseTek tracks movement and counts toe taps beside a countdown clock."],
  setup: [setup, setupStill, "A phone is lined up on a tripod before a shot on goal."],
  shot: [shot, shotStill, "A shot and its 3D replay show ball speed and leg angles at contact."],
  field: [field, fieldStill, "A player dribbles between cones at Applied Soccer Lab."],
  session: [session, sessionStill, "The finishing workout opens to a video of the first drill, a one-step laces strike."],
  today: [today, todayStill, "Today’s passing and dribbling workout opens to three exercises in 17 minutes."],
  finishingReview: [finishingReview, finishingReviewStill, "The 24-minute finishing and dribbling workout shows five drills, from a one-step laces strike to a far-post finish."],
  control: [control, controlStill, "A close view of a player moving the ball between both feet."],
  coach: [coach, coachStill, "A player asks for finishing and dribbling practice. AI Coach builds a 24-minute workout with five drills."],
  plan: [plan, planStill, "A 14-year-old midfielder dribbles slower going left. PoseTek chooses close control, passing and finishing, fits Monday and Wednesday around practices and a Saturday match, then opens Monday’s three drills."],
  firstTouchPlan: [firstTouchPlan, firstTouchStill, "A coach selects first touch. A midfielder’s slower left dribble and team calendar lead to Monday’s 17-minute passing and dribbling workout."],
  finishingPlan: [finishingPlan, finishingPlanStill, "A coach selects finishing. The same player works on left-foot shots in Wednesday’s 24-minute workout between team practices."],
  jump: [jump, jumpStill, "A vertical jump above its tracked motion and jump height."],
  broadJump: [broadJump, broadJumpStill, "A broad jump above the same jump’s tracked takeoff and landing."],
  sprint: [sprint, sprintStill, "A sprint above the runner’s tracked stride."],
  turn: [turn, turnStill, "A player cuts back across the line above the tracked change of direction."],
  shooting: [shooting, shootingStill, "A shot on goal above its 3D flight path and the pro comparison."],
  passing: [passing, passingStill, "A pass above an overhead 3D comparison of the first touch and release."],
  dribbling: [dribbling, dribblingStill, "A player dribbles through a course above the player and pro paths in 3D."],
} as const;

type ClipOptions = {
  onEnded?: () => void;
  loop?: boolean;
  paused?: boolean;
};

export function PlayerClip({ name, onEnded, loop = true, paused = false }: ClipOptions & {
  name: keyof typeof clips;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, poster, label] = clips[name];

  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    function update() {
      if (!video) return;
      const menuOpen = document.documentElement.dataset.marketingNavigation !== "closed"
        && document.documentElement.dataset.marketingNavigation !== undefined;
      if (paused || !visible || document.hidden || motion.matches || menuOpen) {
        video.pause();
        return;
      }
      // Leave offscreen clips and reduced-motion visits on the server-rendered still.
      if (!video.hasAttribute("src")) video.src = src;
      video.muted = true;
      void video.play().catch(() => { /* Autoplay can be disabled by the device. */ });
    }
    // Start the longer plan sequence once the player can see its inputs.
    const threshold = name === "plan" || name === "firstTouchPlan" || name === "finishingPlan" ? 0.45 : 0;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= threshold;
      update();
    }, { threshold });
    observer.observe(video);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("marketing:navigation", update);
    return () => {
      video.pause();
      observer.disconnect();
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("marketing:navigation", update);
    };
  }, [name, src, paused]);

  return <video ref={ref} aria-label={label} poster={poster} muted playsInline loop={loop}
    preload="none" disablePictureInPicture onEnded={onEnded} />;
}

const scenes = [
  { field: "toeTaps", screen: "reps", title: "Ball mastery", caption: "Count every touch" },
  { field: "setup", screen: "shot", title: "Technique Lab", caption: "Set up, shoot and see the result" },
  { field: "field", screen: "session", title: "Workouts", caption: "Open your plan and follow the drill" },
] as const;

export function PlayersScene({ scene, onEnded, paused, onNext }: {
  scene: typeof scenes[number] | typeof mastery[number];
  onEnded: () => void;
  paused?: boolean;
  onNext?: () => void;
}) {
  const tracking = scene.screen === "reps" || scene.screen === "insideCount" || scene.screen === "rollsCount";
  return <div className="players-split" data-scene={tracking ? "reps" : scene.screen} key={scene.screen}>
    <PlayerClip name={scene.field} loop={false} paused={paused} />
    <div className="players-screen">
      {tracking && <span>{onNext ? scene.title : "Live rep tracking"}</span>}
      <PlayerClip name={scene.screen} loop={false} paused={paused} onEnded={onEnded} />
      {onNext && <button type="button" className="club-next" onClick={onNext}>Next drill →</button>}
    </div>
  </div>;
}

export function PlayersReel() {
  const [index, setIndex] = useState(0);
  const scene = scenes[index];

  return <figure className="players-reel" aria-label="Training at Applied Soccer Lab and examples from the PoseTek app">
    <PlayersScene scene={scene} onEnded={() => setIndex((index + 1) % scenes.length)} />
    <figcaption>
      <span>{scene.title}</span>
      <span>{scene.caption}</span>
      <span className="players-cuts" aria-hidden="true">
        {scenes.map(({ screen }) => <i key={screen} data-active={scene.screen === screen} />)}
      </span>
    </figcaption>
  </figure>;
}
