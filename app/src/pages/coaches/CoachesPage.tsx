import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { useThemeColor } from "../../lib/use-theme-color";
import { useBodyBackground } from "../../lib/use-body-background";
import { MarketingFooter } from "../home/MarketingFooter";
import { PlayersWeek } from "../home/PlayersWeek";
import { TeamActivity } from "./TeamActivity";
import { Retesting } from "./Retesting";
import { injectClarity } from "../home/clarity";
import { ClubEnquiry } from "./ClubEnquiry";
import { TestingReel } from "./TestingReel";
import { ClubExplorer } from "./ClubExplorer";
import { PlayerEvidence } from "./PlayerEvidence";
import { DevelopmentJourney } from "./DevelopmentJourney";
import { getTeamCheckIn, resolvePlayer, resolveTeam, sampleTeams } from "./coach-samples";
import cover from "./media/club-cover.jpg?url";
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
function ClubFilm({ onPlayback }: { onPlayback: (playing: boolean) => void }) {
  const filmRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  return <figure className="club-film" data-started={started}>
    {/* Video 1, Cut 3 has open captions throughout. Keep the film in the page. */}
    <div>
      <video ref={filmRef} src={film} poster={cover} preload="none" playsInline controls={started}
        aria-label="How PoseTek works for clubs, with open captions"
        onPlay={() => onPlayback(true)} onPause={() => onPlayback(false)}
        onEnded={() => { setStarted(false); onPlayback(false); }} />
      {!started && <button type="button" aria-label="Play the club overview, 2 minutes 26 seconds"
          data-marketing-action="coaches_overview_clicked" data-marketing-selection="hero" onClick={() => {
        setStarted(true);
        void filmRef.current?.play().catch(() => { /* Leave native controls available. */ });
      }}>
        <svg viewBox="0 0 46 46" width="46" height="46" aria-hidden="true"><circle cx="23" cy="23" r="23" fill="currentColor" /><path d="M18 13l15 10-15 10Z" fill="#102c20" /></svg>
      </button>}
    </div>
    <figcaption><strong>Watch the club overview</strong><span>Video · 2:26</span></figcaption>
  </figure>;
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
    <summary>Explore the team report</summary>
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
  const [filmPlaying, setFilmPlaying] = useState(false);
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
          <div className="players-copy club-headline">
            <p className="eyebrow">01 / Team testing</p>
            <h1 id="coach-hero-title">One practice. Three stations.</h1>
          </div>
          <TestingReel filmPlaying={filmPlaying} />
          <div className="players-lead">
            <p><strong>You run practice as usual.</strong> PoseTek takes a few players aside at a time to test ball control, technique and athletic performance. They rejoin practice as the next group steps out.</p>
            <ClubEnquiry placement="hero" />
            <ClubFilm onPlayback={setFilmPlaying} />
          </div>
        </section>

        <nav className="club-steps" aria-label="How team training works">
          <a href="#testing">Test <span aria-hidden="true">→</span></a>
          <a href="#players">Plan <span aria-hidden="true">→</span></a>
          <a href="#development">Train <span aria-hidden="true">→</span></a>
          <a href="#retest">Retest <span aria-hidden="true">↻</span></a>
        </nav>

        <section className="players-planning" id="players" aria-labelledby="club-plan-title">
          <div className="players-copy">
            <p className="eyebrow">02 / Individual plans</p>
            <h2 id="club-plan-title">A plan for every player in your club.</h2>
            <p>Tell us what you see at practice and when your team plays. PoseTek combines your notes with each player’s test results to schedule workouts around practices and games.</p>
          </div>
          <PlayersWeek coachView />
          <p className="players-library">PoseTek picks from over 500 drills to match each player’s age, position and training needs.</p>
        </section>

        <section className="players-row" id="development" aria-labelledby="club-training-title">
          <div className="players-copy">
            <p className="eyebrow">03 / Coach dashboard</p>
            <h2 id="club-training-title">See who’s putting in the work.</h2>
            <p>Players train at home in the app. From your team page, see who signed in, how many workouts each player finished and how much time they logged.</p>
            <p>Switch teams to see who needs a check-in before the next practice.</p>
          </div>
          <TeamActivity />
        </section>
        <SampleReport />

        <section className="players-tests" id="retest" aria-labelledby="club-retest-title">
          <div className="players-copy">
            <p className="eyebrow">04 / Retesting</p>
            <h2 id="club-retest-title">See what changed.</h2>
            <p>We come back to run the same three stations. Compare each player’s results side by side and use the replays to decide what to work on next.</p>
          </div>
          <Retesting paused={filmPlaying} />
        </section>

        <section id="contact" className="players-row" aria-labelledby="club-contact-title">
          <div className="players-copy"><h2 id="club-contact-title">Bring PoseTek to your club.</h2></div>
          <div><p>Enter your email to learn more about testing your team.</p><ClubEnquiry placement="contact" /></div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  </MotionConfig>;
}
