import { useRef, useState, type CSSProperties } from "react";
import { appStoreUrl } from "../landing/player-app-store";

// Public tour assets are selected from a Release simulator session with Demo Player.
// The full-size, lossless versions are fetched only on an explicit request to enlarge.
const captures = import.meta.glob("./app-screens/*.webp", { query: "?url", eager: true, import: "default" }) as Record<string, string>;
const nativeScreens = [
  ["demoStats", "Skill benchmarks", "See a U14 player’s strengths at a glance. The chart shows agility at 82 and ball control at 77. The dribble times below tell you which side needs work."],
  ["tests", "Six soccer tests", "Start a shooting, dribbling, jump, sprint or shuttle test. Each one gives you a different way to look at your game."],
  ["turnSplit", "A closer look at the turn", "The left dribble took 9.51 seconds. The turn alone took 2.62. Replay the approach, turn and return to see where time went."],
  ["visibleNow", "Sprint speed", "Track the run from the first step to the finish. This player averaged 8.6 mph and reached 12.1 mph."],
  ["air1", "Broad jump", "Move between takeoff and landing to study a 5.5-foot jump. Follow the hips through the air and check the flight time."],
  ["jumpPeak", "Vertical jump", "Jump straight to the peak of an 8.5-inch vertical. Step through the frames to see how the player got there."],
  ["workouts", "Today’s session", "Open a field workout, build a new session or choose cardio. This player has 43 minutes of receiving, finishing, speed and jumps on the schedule."],
  ["week", "Weekly programming", "See how the week fits together. The plan pairs a field session with two shorter days at home and tracks sets by skill."],
  ["weekDetail", "Field days and home days", "Expand the week to see each session. Two 15-minute home workouts keep ball mastery and ball work on the calendar."],
  ["assigned", "Assigned drills", "Open the 43-minute field session. The player can see all nine drills, with reps, sets and rest for each one."],
  ["custom30", "Build a workout", "Choose soccer, set a 30-minute window and tell PoseTek how much energy you have. The same builder offers six other types of training."],
  ["ballMastery", "Ball mastery circuit", "Try seven timed drills, from alternating toe taps to L-drag turns. Compare each score with your best and see how close you can get to 100 overall."],
] as const;
const chapters = [
  ["Understand your results", "Stats"],
  ["Replay a movement", "Replay"],
  ["Plan your week", "Plan"],
  ["Train on your own", "Train"],
] as const;
const number = (value: number) => String(value + 1).padStart(2, "0");
const wrap = (value: number) => (value + nativeScreens.length) % nativeScreens.length;
function source(index: number, small = true) {
  return captures[`./app-screens/${nativeScreens[index][0]}${small ? "-small" : ""}.webp`];
}

function Arrow({ back = false }: { back?: boolean }) {
  return <svg width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path transform={back ? "rotate(180 10 10)" : undefined} d="M2 10h15m-6-6 6 6-6 6" />
  </svg>;
}

export function NativeAppGallery() {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const gallery = useRef<HTMLDialogElement>(null);
  const chapter = Math.floor(index / 3);
  const [, title, description] = nativeScreens[index];
  const move = (by: number) => {
    if (by === 0) return;
    setDirection(Math.sign(by));
    setIndex(current => wrap(current + by));
  };
  const pager = <div className="native-pager">
    <button type="button" aria-label="Previous app screen" onClick={() => move(-1)}><Arrow back /></button>
    <span>{number(index)} / {nativeScreens.length}</span>
    <button type="button" aria-label="Next app screen" onClick={() => move(1)}><Arrow /></button>
  </div>;

  return <section className="native-gallery" data-navigated={direction !== 0} aria-label="PoseTek iPhone screens" aria-roledescription="carousel"
    style={{ "--moment": chapter, "--slide": direction } as CSSProperties}
    onKeyDown={event => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    }}>
    <div className="tour-guide">
      <div className="tour-kicker"><i />PoseTek for iPhone <span>1.1 (52)</span></div>
      <h1>Inside PoseTek.</h1>
      <div className="tour-intro">Follow a demo player from testing day to a week of training. Explore 12 iPhone screens. Tap the center one to enlarge it.</div>
      <div className="tour-steps" role="group" aria-label="App tour chapters">
        {chapters.map(([name, short], i) =>
          <button type="button" key={name} aria-label={name} aria-pressed={chapter === i} onClick={() => move(3 * i - index)}>
            <span className="tour-number">{number(i)}</span><span>{name}</span><span>{short}</span><Arrow />
          </button>)}
      </div>
      <div className="native-caption" aria-live="polite" aria-atomic="true">
        <div key={index}><strong>{title}</strong>{description}</div>
      </div>
    </div>
    <div className="native-stage">
      <div className="native-strip" onTouchCancel={() => { start.current = null; }} onTouchStart={event => {
        const point = event.touches[0];
        start.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
      }} onTouchEnd={event => {
        const point = event.changedTouches[0];
        if (start.current) {
          const dx = point.clientX - start.current.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(point.clientY - start.current.y)) move(dx < 0 ? 1 : -1);
        }
        start.current = null;
      }}>
        {[-1,1].map(by => <button type="button" key={by} tabIndex={-1} aria-label={`Show ${nativeScreens[wrap(index + by)][1]}`}
          className="native-side" data-side={by} onClick={() => move(by)}>
          <img key={index} width="603" height="1311" src={source(wrap(index + by))} alt="" />
        </button>)}
        <button type="button" aria-label={`Enlarge ${title} screenshot`} className="native-device" onClick={() => { setEnlarged(true); gallery.current?.showModal(); }}>
          <img src={source(index)} key={index} alt={`PoseTek iPhone screen ${index + 1} of ${nativeScreens.length} · ${title}`} width="603" height="1311" fetchPriority="high" />
        </button>
      </div>
      {pager}
    </div>
    <div className="tour-download">
      <a href={appStoreUrl}>View on the App Store <span aria-hidden="true">↗</span></a>
    </div>
    <dialog ref={gallery} onClose={() => setEnlarged(false)} className="native-enlarged" aria-label="Enlarged app screen"
      onClick={event => { if (event.target === gallery.current) gallery.current.close(); }}>
      <div>
        <button type="button" onClick={() => gallery.current?.close()}>Close <span aria-hidden="true">×</span></button>
        <a href={source(index, false)} target="_blank" rel="noopener">Full resolution ↗</a>
      </div>
      {enlarged && <img key={index} src={source(index, false)} width="1206" height="2622" alt={title} />}
      {pager}
    </dialog>
  </section>;
}
