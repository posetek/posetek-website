import { useState, useEffect, useMemo, useRef } from "react";
import PosePlayback from "../../src/components/PosePlayback";
import { poseFrames, athleteFraming } from "../../src/lib/pose-playback";
import samples from "../../src/pages/home/landing-pose-demo-data.json";

const screens = window.captures;

const drills = {
  dribbling: ["Dribbling", { Start: 0, Turn: 108, End: 224 }],
  sprint: ["Sprint", { Start: 0, Finish: 74 }],
  jump: ["Vertical jump", { Peak: 40 }],
  broadJump: ["Broad jump", { Takeoff: 30, Landing: 52 }],
  changeOfDirection: ["Shuttle", { Start: 0, Turn: 148, End: 281 }],
  shooting: ["Shooting", { Contact: 43 }],
};
const ios = Object.keys(window.mobile?.copy ?? {});
const copy = {
  ...window.mobile?.copy,
  dribble: [
    "Drill report",
    "Explore the drill report",
    "This web sample uses Jordan’s 7.62-second dribble. Scroll to compare the splits, try Sprint or open All attempts.",
    "Open all attempts",
  ],
  sprint: [
    "Drill report",
    "Compare a sprint",
    "Jordan ran 0.14 seconds faster than the team average. Select Left-course dribble to switch back, or explore sprint attempts.",
    "Open all attempts",
  ],
  attempts: [
    "All attempts",
    "Find an individual rep",
    "Compare dribbling times across three sessions, then scroll to Session 3 and open Rep 1.",
    "Replay Rep 1",
  ],
  sprints: [
    "All attempts",
    "Find an individual sprint",
    "Check the top speed trend, then scroll to Session 3. Rep 1 reached 19.5 mph.",
    "Replay Rep 1",
  ],
  replay: [
    "Replay",
    "Follow a player",
    "Press play or drag the frame slider. Switch views mid-rep to compare the close-up with the full recording. Try another drill from the list.",
    "Back to drill report",
  ],
};
// Each rectangle is [left, top, width, height, destination, label] at 340px wide.
const links = {
  ...window.mobile?.links,
  dribble: [
    [14, 258, 151, 151, "sprint", "Sprint"],
    [23, 864, 293, 49, "attempts", "All attempts"],
  ],
  sprint: [
    [14, 99, 151, 151, "dribble", "Left-course dribble"],
    [23, 788, 293, 50, "sprints", "All attempts"],
  ],
  attempts: [
    [14, 125, 186, 38, "dribble", "Back to drill report"],
    [36, 1166, 268, 46, "replay", "Rep 1"],
  ],
  sprints: [
    [14, 125, 186, 38, "sprint", "Back to drill report"],
    [36, 1007, 268, 48, "replay", "Rep 1"],
  ],
};

function Player({ drill, setDrill, back }) {
  const [following, follow] = useState(true);
  const [title, marks] = drills[drill];
  const { frames, framing, metadata } = useMemo(() => {
    const seq = samples.sequences.find((x) => x.key === drill);
    const frames = poseFrames(seq.frames);
    return {
      frames,
      framing: athleteFraming(frames),
      metadata: { fps: seq.fps || samples.fps, videoWidth: 1920, videoHeight: 1080 },
    };
  }, [drill]);
  return (
    <div className="live">
      <div className="topline">
        <button onClick={back}>‹ All attempts</button>
        <span>Sample replay</span>
      </div>
      <label>
        Choose a drill
        <select value={drill} onChange={(e) => setDrill(e.target.value)}>
          {Object.entries(drills).map(([k, [name]]) => (
            <option value={k} key={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <PosePlayback
        key={drill}
        frames={frames}
        focus={framing && { framing, following, onChange: follow }}
        metadata={metadata}
        title={title}
        markers={Object.entries(marks).map(([label, frame]) => ({ label, frame }))}
      />
      <p className="fine">Drag the slider to pause on a frame. Tap the speed button to change the pace.</p>
    </div>
  );
}

export default function Tour() {
  const [page, setPage] = useState(ios[0] ?? "dribble");
  const [course, setCourse] = useState("dribble");
  const [drill, setDrill] = useState("dribbling");
  const [hints, setHints] = useState(true);
  const scroll = useRef();
  const web = !ios.includes(page),
    steps = web ? [course, course === "sprint" ? "sprints" : "attempts", "replay"] : ios;
  const step = steps.indexOf(page);
  const next = steps[step + 1] ?? (web ? course : "dribble");
  function go(p) {
    if (["dribble", "sprint"].includes(p)) setCourse(p);
    if (p === "replay") setDrill(course === "dribble" ? "dribbling" : "sprint");
    setPage(p);
    scroll.current?.scrollTo(0, 0);
  }
  const previous = steps[step - 1] || (web ? ios.at(-1) : null);
  useEffect(() => {
    function keys(e) {
      if (/INPUT|SELECT/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight") go(next);
      if (e.key === "ArrowLeft" && previous) go(previous);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const [label, title, desc, action] = copy[page];
  return (
    <>
      <header>
        <div className="identity">
          <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
            <rect x="0" y="0" width="36" height="36" rx="10" fill="#0c3b32" />
            <path
              d="M7 15l8-5 5 6 8 1m-8-1-5 8-8 4m8-4 7-1 5 6"
              stroke="#b1fa5b"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx="22" cy="8" r="3.2" fill="#fff" />
          </svg>
          PoseTek <span>Stats demo</span>
        </div>
        {ios.length > 0 && (
          <nav aria-label="Demo">
            <button aria-pressed={!web} onClick={() => go(ios[0] ?? "dribble")}>
              iOS <small>#203</small>
            </button>
            <button aria-pressed={web} onClick={() => go("dribble")}>
              Website <small>#253</small>
            </button>
          </nav>
        )}
      </header>
      <main>
        <section className="explain">
          <div className="over">
            <div aria-label="Steps" className="progress">
              {steps.map((k, i) => (
                <button
                  aria-label={copy[k][0]}
                  aria-current={k === page ? "step" : undefined}
                  key={k}
                  onClick={() => go(k)}
                  className={i <= step ? "done" : ""}
                ></button>
              ))}
            </div>
            <select
              aria-label="Jump to step"
              className="jump"
              value={page}
              onChange={(e) => go(e.target.value)}
            >
              {steps.map((k, i) => (
                <option key={k} value={k}>
                  {i + 1} / {steps.length}　{copy[k][0]}
                </option>
              ))}
            </select>
          </div>
          <div aria-live="polite" className="words">
            <h1>{title}</h1>
            <p>{desc}</p>
          </div>
          {["dribble", "sprint"].includes(page) && (
            <div className="courses">
              <button aria-pressed={page === "dribble"} onClick={() => go("dribble")}>
                Dribbling
              </button>
              <button aria-pressed={page === "sprint"} onClick={() => go("sprint")}>
                Sprint
              </button>
            </div>
          )}
          <div className="actions">
            <button
              aria-label="Previous step"
              onClick={() => go(previous)}
              disabled={!previous}
              className="back"
            >
              ←
            </button>
            <button onClick={() => go(next)} className="next">
              {action} <span>→</span>
            </button>
          </div>
          <div className="feature">
            {page === ios[0] ? (
              <span className="tip">Use the arrows or select a step to skip ahead.</span>
            ) : page !== "replay" ? (
              <label>
                <input type="checkbox" checked={hints} onChange={(e) => setHints(e.target.checked)} />{" "}
                Highlight interactive areas
              </label>
            ) : (
              <button onClick={() => go(ios[0] ?? "dribble")}>Restart demo</button>
            )}
          </div>
          <div className="about">
            {page === "replay"
              ? "Interactive web player • Sample poses"
              : "Guided screen captures • Sample data"}
            <br />
            Offline demo · No account or network needed
          </div>
        </section>
        <section className="device-area" aria-label="Demo screen">
          <div className="field" aria-hidden="true"></div>
          <div ref={scroll} tabIndex={0} className="phone" key={page} aria-label={label}>
            {page === "replay" ? (
              <Player drill={drill} setDrill={setDrill} back={() => go(steps[1])} />
            ) : (
              <div className="capture">
                <img src={screens[page]} alt={title + " — " + desc} draggable="false" />
                {links[page].map(([x, y, w, h, dest, name]) => (
                  <button
                    key={dest}
                    className={"target " + (hints ? "hint" : "")}
                    aria-label={name}
                    title={name}
                    style={{
                      left: x / 3.4 + "%",
                      top: y / 3.4 + "cqw",
                      width: w / 3.4 + "%",
                      height: h / 3.4 + "cqw",
                    }}
                    onClick={() => go(dest)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
