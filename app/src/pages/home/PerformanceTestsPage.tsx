import { useEffect, useState } from "react";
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
import "./performance-tests.scss";

const stations = [
  { id: "tests", nav: "Athletic", title: "Athletic Performance", viewer: AthleticViewer,
    copy: "A phone tracks the player and ball against field markers to measure jumps, turns and speed." },
  { id: "ball-mastery", nav: "Ball Mastery", title: "Ball Mastery", viewer: MasteryViewer,
    copy: "The phone tracks both feet and counts reps in each 30-second set." },
  { id: "technique", nav: "Technique Lab", title: "Technique Lab", viewer: TechniqueViewer,
    copy: "Two cameras track the body and ball in 3D. Rotate the replay or overlay a pro’s movement." },
  { id: "how-it-works", nav: "Test day", title: "The testing circuit", viewer: TestingCircuit,
    copy: "Players step out of practice, rotate through three stations and rejoin their team." },
];

export default function PerformanceTestsPage() {
  useThemeColor("#f1f1f3");
  useBodyBackground("#f1f1f3");
  const [current, setCurrent] = useState(stations[0].id);
  useEffect(() => {
    injectClarity();
    const sections = stations.map(({ id }) => document.getElementById(id)!);
    const followScroll = () => {
      const focused = sections.findLast(section => section.getBoundingClientRect().top <= 140 + (innerHeight - 140) * .36);
      setCurrent(focused?.id ?? stations[0].id);
    };
    followScroll();
    window.addEventListener("scroll", followScroll, { passive: true });
    window.addEventListener("resize", followScroll);
    return () => {
      window.removeEventListener("scroll", followScroll);
      window.removeEventListener("resize", followScroll);
    };
  }, []);

  return <div className="pt-home pt-revamp performance-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <main id="main-content" className="performance-tests-page">
      <h1 className="performance-tests-page-title">Performance Tests</h1>
      <nav className="station-index" aria-label="Test stations">
        {stations.map(({ id, nav }) =>
          <a key={id} href={"#" + id} aria-current={current === id ? "location" : undefined}
            data-marketing-action="performance_station_selected" data-marketing-selection={id}>{nav}</a>)}
      </nav>
      {stations.map(({ id, title, copy, viewer: Viewer }) =>
        <section key={id} id={id} aria-labelledby={id + "-title"} className="test-station">
          <header>
            <h2 id={id + "-title"}>{title}</h2>
            <p>{copy}</p>
          </header>
          <Viewer />
        </section>)}
    </main>
    <MarketingFooter />
  </div>;
}
