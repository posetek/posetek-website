import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { useThemeColor } from "../../lib/use-theme-color";
import { useBodyBackground } from "../../lib/use-body-background";
import { appStoreUrl } from "../landing/player-app-store";
import { MarketingFooter } from "./MarketingFooter";
import { PlayersReel, PlayerClip } from "./PlayersMedia";
import score from "./players-media/score.jpg?url";
import { injectClarity } from "./clarity";
import "./magic.css";
import "./home.scss";
import "./revamp.scss";
import "./marketing-composition.scss";
import "./players.css";

export default function HomePage() {
  useThemeColor("#f1f1f3");
  useBodyBackground("#f1f1f3");

  useEffect(() => {
    document.title = "Soccer testing and workouts for players | PoseTek";
    injectClarity();
    // The legacy Vite entry mounts after native fragment navigation.
    const hash = window.location.hash.slice(1);
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, []);

  return <MotionConfig reducedMotion="user">
    <div className="pt-home pt-revamp" id="top">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <main className="players-page shell" id="main-content">
        <section className="players-intro" aria-labelledby="players-title">
          <h1 id="players-title">Pro-level training for every player.</h1>
          <PlayersReel />
          <div className="players-lead">
            <p>Pros have a team of coaches, trainers and analysts. PoseTek brings that support to your phone with a soccer training plan built around you.</p>
            <div className="players-links">
              <a className="button-primary" href={appStoreUrl}>Get the app <span aria-hidden="true">↗</span></a>
              <a className="button-text" href="#profile">How it works <span aria-hidden="true">↓</span></a>
            </div>
          </div>
        </section>

        <section className="players-row" id="profile" aria-labelledby="players-plan">
          <div className="players-copy">
            <p className="eyebrow" id="how-it-works">01 / Your plan</p>
            <h2 id="players-plan">A week built around your game.</h2>
            <p>See how your results compare with players your age. PoseTek uses your starting point, position and goals to plan your week.</p>
            <p id="training">Your workouts draw from over 600 drills for field training, ball mastery, speed and agility, strength and core.</p>
          </div>
          <div className="players-plan-media">
            <PlayerClip name="benchmarks" />
            <PlayerClip name="today" />
          </div>
        </section>

        <section className="players-row" id="mobile-app" aria-labelledby="players-workouts">
          <div className="players-copy">
            <p className="eyebrow">02 / In the app</p>
            <h2 id="players-workouts">Keep your eyes on the ball.</h2>
            <p>Open today’s workout, watch the drill and put your phone where it can see you. PoseTek counts your reps while you train.</p>
            <p>It also tracks how you move, shows your mobility and saves each result. As you improve, your plan adjusts with you.</p>
            <a className="button-text" href={appStoreUrl}>Get PoseTek for iPhone <span aria-hidden="true">↗</span></a>
          </div>
          <div className="players-progress">
            <PlayerClip name="control" />
            <img src={score} width="540" height="920" loading="lazy" alt="Ball mastery score of 93, up four points from last time, with each drill’s rep count." />
          </div>
        </section>

        <section className="players-row" id="ai-coach" aria-labelledby="players-coach">
          <div className="players-copy">
            <p className="eyebrow">03 / AI Coach</p>
            <h2 id="players-coach">“I’ve got 25 minutes and a goal. Can we work on finishing and dribbling?”</h2>
            <p>Tell AI Coach what you want to practice, how much time you have and what’s nearby. Here, it builds five drills you can finish in 24 minutes.</p>
          </div>
          <div className="players-chat">
            <PlayerClip name="coach" />
          </div>
        </section>

        <section className="players-tests" id="tests" aria-labelledby="players-testing">
          <div className="players-copy" id="retest">
            <p className="eyebrow">04 / Performance testing</p>
            <h2 id="players-testing">See what’s changing.</h2>
            <p>Test once to get a starting point. Repeat the same test to see where your training is paying off.</p>
          </div>
          <div className="players-examples">
            <figure>
              <PlayerClip name="jump" />
              <figcaption>
                <h3>Athletic tests</h3>
                <p>Measure your speed, agility and power. Replay a jump to see how high you got.</p>
              </figcaption>
            </figure>
            <figure id="technique">
              <PlayerClip name="shot" />
              <figcaption>
                <h3>Technique Lab</h3>
                <p>Replay your shot in 3D. Compare ball speed and the angle of your knee as you strike.</p>
              </figcaption>
            </figure>
          </div>
        </section>
      </main>
      <MarketingFooter audience="players" />
    </div>
  </MotionConfig>;
}
