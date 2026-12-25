import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { useThemeColor } from "../../lib/use-theme-color";
import { useBodyBackground } from "../../lib/use-body-background";
import { MarketingFooter } from "../home/MarketingFooter";
import { MarketingClip, PlayerClip } from "../home/PlayersMedia";
import { injectClarity } from "../home/clarity";
import { ClubEnquiry } from "./ClubEnquiry";
import { TestingReel } from "./TestingReel";
import { ClubExplorer } from "./ClubExplorer";
import { PlayerEvidence } from "./PlayerEvidence";
import { DevelopmentJourney } from "./DevelopmentJourney";
import { getTeamCheckIn, resolvePlayer, resolveTeam, sampleTeams } from "./coach-samples";
import training from "./media/team-training.mp4?url";
import trainingPoster from "./media/team-training.jpg?url";
import film from "./media/club-platform.mp4?url";
import "../home/magic.css";
import "../home/home.scss";
import "./coaches.scss";
import "../home/revamp.scss";
import "../home/marketing-composition.scss";
import "../home/players.css";
import "./clubs.css";

const team = sampleTeams[0];
const player = getTeamCheckIn(team);
const focuses = [
  { label: "Left-foot control", note: player.focus, drill: "Figure-8 dribble", dose: "3 × 45 sec" },
  { label: "First touch", note: "Take the first touch into space before passing.", drill: "Wall pass rhythm", dose: "3 × 15 passes" },
];

function TrainingPlan({ choice, setChoice }: { choice: number; setChoice: (i: number) => void }) {
  const focus = focuses[choice];
  return <div className="club-plan">
    <div className="club-sheet">
      <div className="club-label"><span>Coach input</span><span>Example · {team.name}</span></div>
      <h3>{player.name}</h3>
      <div className="club-baseline">Left-foot dribble · {player.priorDribbleSeconds.toFixed(2)} s</div>
      <div className="club-focus" role="group" aria-label="Choose a training focus">
        {focuses.map((option, i) => <button type="button" key={option.label} onClick={() => setChoice(i)} aria-pressed={choice === i}>
          {option.label} {choice === i && <span aria-hidden="true">✓</span>}
        </button>)}
      </div>
      <div aria-live="polite">
        <p>“{focus.note}”</p>
        <div className="club-calendar">
          <div><span>Tue</span>Practice</div>
          <div><span>Wed · At home</span><strong>{focus.drill}</strong>{focus.dose}</div>
          <div><span>Thu</span>Practice</div>
        </div>
      </div>
    </div>
  </div>;
}

function TrainingActivity({ paused, choice }: { paused: boolean; choice: number }) {
  const [selected, select] = useState(player);
  return <div className="club-activity" id="workout-time">
    <PlayerClip name="today" paused={paused} />
    <div className="club-roster">
      <div className="club-label">{team.name} · Sample week</div>
      <h3>Home workouts</h3>
      <div role="group" aria-label="See a player’s practice focus">
        {team.players.map(member => <button key={member.id} type="button" aria-pressed={selected.id === member.id} onClick={() => select(member)}>
          <span>{member.name}</span>
          <span className="club-ticks" aria-hidden="true">{Array.from({ length: member.plannedSessions }, (_, i) =>
            <i key={i} data-done={i < member.completedSessions} />)}</span>
          <span>{member.completedSessions}/{member.plannedSessions}</span>
        </button>)}
      </div>
      <div aria-live="polite">
        <div className="club-label">{selected.name.split(" ")[0]} · {selected.workoutMinutes} min</div>
        <p>{selected.id === player.id ? focuses[choice].note : selected.focus}</p>
      </div>
    </div>
  </div>;
}

// Keep the existing detailed reports available without making a coach
// open three demos to follow the testing story.
function SampleReport() {
  const [teamId, setTeamId] = useState(team.id);
  const [playerId, setPlayerId] = useState(player.id);
  const [view, setView] = useState<"team" | "player" | "workout">("team");
  const report = useRef<HTMLDetailsElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = resolvePlayer(teamId, playerId);

  useEffect(() => {
    if (!report.current?.open) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [view]);

  return <details id="club" ref={report} className="club-report">
    <summary>Explore the sample team report</summary>
    <h3 tabIndex={-1} ref={heading} id="team-report">
      {view === "team" ? "Team report" : view === "player" ? "Player profile" : "Training and follow-up"}
    </h3>
    {view !== "team" && <button className="button-text" type="button" onClick={() => setView(view === "workout" ? "player" : "team")}>
      ← Back to {view === "player" ? "team report" : "player profile"}
    </button>}
    {view === "team" && <ClubExplorer teamId={teamId} onTeamChange={setTeamId} onPlayerSelect={id => { setPlayerId(id); setView("player"); }} />}
    {view === "player" && <PlayerEvidence teamId={teamId} playerId={playerId} onPlayerChange={setPlayerId} onOpenPlan={() => setView("workout")} />}
    {view === "workout" && <DevelopmentJourney player={selected} team={resolveTeam(teamId)} />}
  </details>;
}

export default function CoachesPage() {
  useThemeColor("#f1f1f3");
  useBodyBackground("#f1f1f3");
  const [choice, setChoice] = useState(0);
  const [filmOpen, setFilmOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    injectClarity();
    function followHash() {
      const hash = window.location.hash.slice(1);
      if (hash === "team-report" || hash === "club") document.querySelector<HTMLDetailsElement>("#club")?.setAttribute("open", "");
      if (hash) document.getElementById(hash)?.scrollIntoView();
    }
    followHash();
    window.addEventListener("hashchange", followHash);
    return () => window.removeEventListener("hashchange", followHash);
  }, []);

  return <MotionConfig reducedMotion="user">
    <div className="pt-home pt-coaches pt-revamp" id="top">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <main id="main-content" className="players-page clubs-page shell">
        <section className="players-intro" id="testing" aria-labelledby="coach-hero-title">
          <div className="club-headline">
            <p className="eyebrow">01 / Team testing</p>
            <h1 id="coach-hero-title">A plan for every player in your club.</h1>
          </div>
          <TestingReel filmOpen={filmOpen} />
          <div className="players-lead">
            <p>PoseTek brings three testing stations to one team practice. Every player gets a plan in the app built around their results, your feedback and the club schedule.</p>
            <ClubEnquiry />
            <button className="button-text club-watch" type="button" aria-haspopup="dialog" onClick={() => {
              setFilmOpen(true);
              dialog.current?.showModal();
              void video.current?.play().catch(() => { /* Native controls remain available. */ });
            }}>
              <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" stroke="currentColor" fill="none"/><path d="M10 7l7 5-7 5Z" fill="currentColor"/></svg>
              Watch how it works · 2:26
            </button>
          </div>
        </section>

        <nav className="club-steps" aria-label="How team training works">
          <a href="#testing">Test <span aria-hidden="true">→</span></a>
          <a href="#players">Plan <span aria-hidden="true">→</span></a>
          <a href="#development">Train <span aria-hidden="true">→</span></a>
          <a href="#retest">Retest <span aria-hidden="true">↻</span></a>
        </nav>

        <section className="players-row club-reverse" id="players" aria-labelledby="club-plan-title">
          <div className="players-copy">
            <p className="eyebrow">02 / Individual plans</p>
            <h2 id="club-plan-title">Your coaching shapes the week.</h2>
            <p>Choose a player, pick a focus and add a note. PoseTek uses that feedback and the test results to select from over 500 drills, fitting each workout around practices and games.</p>
            <p>Switch Sam’s focus to see his Wednesday workout change.</p>
          </div>
          <TrainingPlan choice={choice} setChoice={setChoice} />
        </section>

        <section className="players-row" id="development" aria-labelledby="club-training-title">
          <div className="players-copy">
            <p className="eyebrow">03 / Training at home</p>
            <h2 id="club-training-title">See who’s putting in the work.</h2>
            <p>Players open the app, watch each drill and follow along. You can see who finished, who missed a session and what to work on at the next practice.</p>
          </div>
          <TrainingActivity paused={filmOpen} choice={choice} />
        </section>
        <SampleReport />

        <section className="players-row club-reverse" id="retest" aria-labelledby="club-retest-title">
          <div className="players-copy">
            <p className="eyebrow">04 / Retesting</p>
            <h2 id="club-retest-title">See what changed.</h2>
            <p>We come back and run the same tests. Compare each player’s results with their starting point, then use what you’ve seen on the field to set their next focus.</p>
          </div>
          <figure className="club-comparison">
            <MarketingClip media={[training, trainingPoster, "A player dribbles through the markers and passes to a teammate at Applied Soccer Lab."]} paused={filmOpen} />
            <figcaption>
              <div className="club-label">Sample result</div>
              <h3>{player.name}</h3>
              <p>Left-foot dribble</p>
              <dl>
                <div><dt>First test</dt><dd>{player.priorDribbleSeconds.toFixed(2)} s</dd></div>
                <div><dt>Retest</dt><dd>{player.latestDribbleSeconds.toFixed(2)} s</dd></div>
              </dl>
              <strong>{(player.priorDribbleSeconds - player.latestDribbleSeconds).toFixed(2)} s faster</strong>
            </figcaption>
          </figure>
        </section>

        <section id="contact" className="players-row" aria-labelledby="club-contact-title">
          <div className="players-copy"><h2 id="club-contact-title">Bring PoseTek to your club.</h2></div>
          <div><p>Enter your email to learn more about testing your team.</p><ClubEnquiry /></div>
        </section>
      </main>
      <MarketingFooter audience="coaches" />
      <dialog ref={dialog} className="club-film" aria-label="How PoseTek works for clubs" onClose={() => { video.current?.pause(); setFilmOpen(false); }}>
        <button type="button" onClick={() => dialog.current?.close()}>Close video ×</button>
        {/* Cut 3 includes open captions throughout. */}
        <video ref={video} controls playsInline preload="none" src={film} aria-label="How PoseTek works for clubs, with open captions" />
      </dialog>
    </div>
  </MotionConfig>;
}
