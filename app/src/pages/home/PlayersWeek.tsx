import { useRef, useState } from "react";
import { useInView } from "motion/react";
import { PlayerClip } from "./PlayersMedia";

// An illustrative week using the dribble times and workouts from the app demos.
const week = [
  { day: "Monday", name: "Passing + Dribbling", clip: "today", minutes: 17, drills: 3 },
  { day: "Tuesday", name: "Team practice" },
  { day: "Wednesday", name: "Finishing + Dribbling", clip: "finishingReview", minutes: 24, drills: 5 },
  { day: "Thursday", name: "Team practice" },
  { day: "Friday", name: "Rest" },
  { day: "Saturday", name: "Match day" },
  { day: "Sunday", name: "Rest" },
] as const;

type Workout = Extract<typeof week[number], { clip: string }>;

export function PlayersWeek({ coachView = false }: { coachView?: boolean }) {
  const [workout, setWorkout] = useState<Workout>(week[0]);
  const funnel = useRef<SVGSVGElement>(null);
  const entered = useInView(funnel, { once: true, amount: 1 });
  const review = useRef<HTMLElement>(null);

  function select(session: Workout) {
    setWorkout(session);
    review.current?.scrollIntoView({
      block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  const film = workout === week[0] ? "firstTouchPlan" : "finishingPlan";
  return <>
    {coachView && <>
      <div className="club-feedback" role="group" aria-label="Choose a coaching focus">
        <span>Coach’s focus</span>
        <button type="button" aria-pressed={workout === week[0]} onClick={() => setWorkout(week[0])}>First touch</button>
        <button type="button" aria-pressed={workout === week[2]} onClick={() => setWorkout(week[2])}>Finishing</button>
      </div>
      <div className="players-week-film" aria-live="polite"><PlayerClip key={film} name={film} /></div>
    </>}
    <div className="players-week">
      <div className="players-builder">
        <dl>
          <div><dt>Player</dt><dd>14 years old<br />Midfielder</dd></div>
          {coachView
            ? <div><dt>Coach input</dt><dd>{workout === week[0] ? "First touch" : "Finishing"}<br />Left foot</dd></div>
            : <div><dt>Goal</dt><dd>Beat a<br />defender</dd></div>}
          <div><dt>Dribble test</dt><dd>7.62 s left<br />7.05 s right</dd></div>
        </dl>
        <svg ref={funnel} data-entered={entered} viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50 0 C50 26 150 8 150 36 M150 0 V36 M250 0 C250 26 150 8 150 36" />
        </svg>
        <h3>PoseTek workout builder</h3>
        {coachView ? <p aria-live="polite">{workout === week[0]
          ? "Going left took 0.57 seconds longer. Monday’s wall passes work on controlling the ball before the next pass."
          : "Wednesday’s finishing session gives this midfielder practice setting up a shot with the left foot."}</p>
          : <p>This midfielder was 0.57 seconds slower going left. Both workouts focus on keeping the ball close before a pass or shot.</p>}
        <div className="players-week-label">{coachView ? "Training week" : "Sample week"} <span>Choose a workout</span></div>
        <ol>
          {week.map(entry => {
            const title = <><span>{entry.day.slice(0, 3)}</span>{entry.name}</>;
            return <li key={entry.day}>
              {"clip" in entry
                ? <button type="button" aria-pressed={entry === workout} aria-controls="players-review"
                  onClick={() => select(entry)}>
                  {title}<span>{entry.minutes} min</span><span aria-hidden="true">→</span>
                </button>
                : <div>{title}</div>}
            </li>;
          })}
        </ol>
      </div>
      <figure className="players-review" id="players-review" ref={review}>
        <figcaption aria-live="polite">
          <strong>{workout.day}’s workout</strong>
          <span>{workout.drills} drills · {workout.minutes} min</span>
        </figcaption>
        <PlayerClip key={workout.clip} name={workout.clip} loop={false} />
      </figure>
    </div>
  </>;
}
