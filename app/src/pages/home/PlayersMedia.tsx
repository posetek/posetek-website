import { useEffect, useRef, useState } from "react";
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
import benchmarks from "./players-media/benchmarks.mp4?url";
import benchmarksStill from "./players-media/benchmarks.jpg?url";
import today from "./players-media/today.mp4?url";
import todayStill from "./players-media/today.jpg?url";
import control from "./players-media/control.mp4?url";
import controlStill from "./players-media/control.jpg?url";
import coach from "./players-media/coach.mp4?url";
import coachStill from "./players-media/coach.jpg?url";
import jump from "./players-media/jump.mp4?url";
import jumpStill from "./players-media/jump.jpg?url";

const clips = {
  toeTaps: [toeTaps, toeTapsStill, "A player practices toe taps in front of a phone at Applied Soccer Lab."],
  reps: [reps, repsStill, "PoseTek tracks movement and counts toe taps beside a countdown clock."],
  setup: [setup, setupStill, "A phone is lined up on a tripod before a shot on goal."],
  shot: [shot, shotStill, "A shot and its 3D replay show ball speed and leg angles at contact."],
  field: [field, fieldStill, "A player dribbles between cones at Applied Soccer Lab."],
  session: [session, sessionStill, "The finishing workout opens to a video of the first drill, a one-step laces strike."],
  benchmarks: [benchmarks, benchmarksStill, "A sample player’s skill chart and percentiles for dribbling, speed and jumps."],
  today: [today, todayStill, "Today’s passing and dribbling workout opens to three exercises in 17 minutes."],
  control: [control, controlStill, "A close view of a player moving the ball between both feet."],
  coach: [coach, coachStill, "A player asks for finishing and dribbling practice. AI Coach builds a 24-minute workout with five drills."],
  jump: [jump, jumpStill, "A vertical jump replay plots hip height and shows a result of 49.5 cm."],
} as const;

type ClipOptions = {
  onEnded?: () => void;
  loop?: boolean;
  paused?: boolean;
};

export function PlayerClip({ name, ...options }: ClipOptions & { name: keyof typeof clips }) {
  return <MarketingClip media={clips[name]} {...options} />;
}

export function MarketingClip({ media, onEnded, loop = true, paused = false }: ClipOptions & {
  media: readonly [src: string, poster: string, label: string];
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, poster, label] = media;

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
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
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
  }, [src, paused]);

  return <video ref={ref} aria-label={label} poster={poster} muted playsInline loop={loop}
    preload="none" disablePictureInPicture onEnded={onEnded} />;
}

const scenes = [
  { field: "toeTaps", screen: "reps", title: "Ball mastery", caption: "Count every touch" },
  { field: "setup", screen: "shot", title: "Technique Lab", caption: "Set up, shoot and see the result" },
  { field: "field", screen: "session", title: "Workouts", caption: "Open your plan and follow the drill" },
] as const;

export function PlayersReel() {
  const [index, setIndex] = useState(0);
  const scene = scenes[index];

  return <figure className="players-reel" aria-label="Training at Applied Soccer Lab and examples from the PoseTek app">
    <div className="players-split" data-scene={scene.screen} key={scene.screen}>
      <PlayerClip name={scene.field} loop={false} />
      <div className="players-screen">
        {scene.screen === "reps" && <span>Live rep tracking</span>}
        <PlayerClip name={scene.screen} loop={false} onEnded={() => setIndex((index + 1) % scenes.length)} />
      </div>
    </div>
    <figcaption>
      <span>{scene.title}</span>
      <span>{scene.caption}</span>
      <span className="players-cuts" aria-hidden="true">
        {scenes.map(({ screen }) => <i key={screen} data-active={scene.screen === screen} />)}
      </span>
    </figcaption>
  </figure>;
}
