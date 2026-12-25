import { useEffect } from "react";
import { useThemeColor } from "../../lib/use-theme-color";
import { useBodyBackground } from "../../lib/use-body-background";
import { injectClarity } from "./clarity";
import { MarketingFooter } from "./MarketingFooter";
import { AthleticViewer, MasteryViewer, TechniqueViewer } from "./TestCards";
import { TestingCircuit } from "./TestingCircuit";
import "./magic.css";
import "./home.scss";
import "./scrolling-home.scss";
import "./revamp.scss";
import "./marketing-composition.scss";
import "./players.css";
import "../coaches/clubs.css";
import "./performance-tests.scss";

const stations = [
  { id: "technique", title: "Technique Lab", viewer: TechniqueViewer,
    copy: "Two phones track movement, touches and ball speed. Drag to rotate and compare with a D1 player." },
  { id: "tests", title: "Athletic Performance", viewer: AthleticViewer,
    copy: "A phone tracks the player and ball against field markers to measure speed, jumps and turns." },
  { id: "ball-mastery", title: "Ball Mastery", viewer: MasteryViewer,
    copy: "A phone tracks both feet and counts reps in each 30-second set." },
  { id: "how-it-works", title: "The testing circuit", viewer: TestingCircuit,
    copy: "Players step out of practice, rotate through three stations and rejoin the team." },
];

export default function PerformanceTestsPage() {
  useThemeColor("#f1f1f3");
  useBodyBackground("#f1f1f3");
  useEffect(() => { injectClarity(); }, []);

  return <div className="pt-home pt-revamp performance-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <main id="main-content" className="players-page shell performance-tests-page">
      <h1 className="performance-tests-page-title">Performance Tests</h1>
      {stations.map(({ id, title, copy, viewer: Viewer }) =>
        <section key={id} id={id} className="test-station" aria-labelledby={id + "-title"}>
          <header className="players-copy">
            <h2 id={id + "-title"}>{title}</h2>
            <p>{copy}</p>
          </header>
          <Viewer />
        </section>)}
    </main>
    <MarketingFooter />
  </div>;
}
