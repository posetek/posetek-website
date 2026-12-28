import { useCallback, useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { appStoreUrl } from "../landing/player-app-store";
import { stepDuration, stepNumber, tourChapters, tourSteps } from "./app-walkthrough";
import { TourReplay } from "./TourReplay";

const captures = import.meta.glob("./app-screens/*.webp", { query: "?url", eager: true, import: "default" }) as Record<string, string>;
const count = tourSteps.length;
const wrap = (value: number) => (value + count) % count;
function source(index: number, small = true) {
  return captures["./app-screens/" + tourSteps[index].image + (small ? "-small" : "") + ".webp"];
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
  const [tour, setTour] = useState(false);
  const [playing, setPlaying] = useState(true);
  const position = useRef(0);
  const rememberFrame = useCallback((frame: number) => { position.current = frame; }, []);
  const [sample, setSample] = useState(false);
  const [visible, setVisible] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const gallery = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const manual = useRef(false);
  const elapsed = useRef(0);
  const step = tourSteps[index];
  const { chapter, title, target, replay } = step;
  const last = index === count - 1;
  const automatic = tour && visible && !enlarged;

  const go = useCallback((next: number, guided = false) => {
    elapsed.current = 0;
    setTour(guided);
    setDirection(next < index ? -1 : 1);
    if (wrap(next) !== index) {
      manual.current = false;
      position.current = 0;
      setPlaying(true);
      setSample(false);
    }
    setIndex(wrap(next));
  }, [index]);

  function toggleTour() {
    if (tour) { setTour(false); return; }
    if (last) go(0, true);
    else setTour(true);
    // A partially visible phone is intentional on small screens. Moving it to
    // the top would push Pause behind the fixed navigation.
    if (stage.current && window.innerHeight <= 510 && stage.current.getBoundingClientRect().top >= window.innerHeight) {
      stage.current.scrollIntoView({ block: "center" });
    }
  }

  function showSample(show: boolean) {
    setTour(false);
    manual.current = true;
    if (show) setPlaying(true);
    setSample(show);
  }

  function enlarge() {
    setTour(false);
    setEnlarged(true);
    gallery.current?.showModal();
  }

  useEffect(() => {
    let inView = true;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    if (stage.current) observer.observe(stage.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // Each recording has its own measurements. Start with the original screenshot,
  // then switch to a clearly labeled sample player, never overlay its numbers.
  useEffect(() => {
    if (!replay) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      if (motion.matches) {
        if (!manual.current) setSample(false);
        else setPlaying(false);
      } else if (visible && !enlarged && !manual.current) {
        timer = window.setTimeout(() => {
          if (!manual.current && !motion.matches) setSample(true);
        }, 2400);
      }
    };
    // Explicit playback is still available when reduced motion is requested.
    if (!motion.matches) update();
    motion.addEventListener("change", update);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener("change", update);
    };
  }, [replay, visible, enlarged]);

  useEffect(() => {
    if (!automatic) return;
    let previous = performance.now();
    let request: number;
    const tick = (now: number) => {
      elapsed.current += Math.max(0, now - previous);
      previous = now;
      const portion = elapsed.current / stepDuration(tourSteps[index]);
      if (progress.current) progress.current.style.transform = "scaleX(" + Math.min(1, portion) + ")";
      if (portion < 1) request = requestAnimationFrame(tick);
      else if (index === count - 1) setTour(false);
      else go(index + 1, true);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [automatic, go, index]);

  function touchStart(event: TouchEvent) {
    const point = event.touches[0];
    start.current = event.touches.length === 1 && !(event.target instanceof HTMLInputElement)
      ? { x: point.clientX, y: point.clientY } : null;
  }
  function touchEnd(event: TouchEvent) {
    const point = event.changedTouches[0];
    if (start.current) {
      const dx = point.clientX - start.current.x;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(point.clientY - start.current.y)) go(index + (dx < 0 ? 1 : -1));
    }
    start.current = null;
  }

  const pager = <div className="native-pager">
    <button type="button" aria-label="Previous app screen" onClick={() => go(index - 1)}><Arrow back /></button>
    <span>Step {stepNumber(index)} / {count}</span>
    <button type="button" aria-label="Next app screen" onClick={() => go(index + 1)}>{last ? "Restart" : "Next"} <Arrow /></button>
  </div>;

  const activeReplay = sample && replay;
  const replayView = activeReplay && <TourReplay key={activeReplay} drill={activeReplay}
    visible={visible || enlarged} position={position} onFrame={rememberFrame} playing={playing}
    onPlayback={play => {
      manual.current = true;
      setTour(false);
      setPlaying(play);
    }}
    onOriginal={() => showSample(false)} onEnlarge={enlarged ? undefined : enlarge} />;

  return <section className="native-gallery" data-navigated={direction !== 0} aria-label="PoseTek iPhone screens" aria-roledescription="carousel"
    style={{ "--moment": chapter, "--slide": direction } as CSSProperties}
    onKeyDown={event => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        go(index + (event.key === "ArrowLeft" ? -1 : 1));
      }
    }}>
    <div className="tour-guide">
      <div className="tour-topline">
        <div className="tour-kicker"><i />PoseTek for iPhone <span>1.1 (52)</span></div>
        <button type="button" className="tour-play" onClick={toggleTour}
          data-marketing-action={tour ? undefined : "app_tour_started"} data-marketing-selection="primary">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={tour ? "M3 2h3.5v12H3Zm6.5 0H13v12H9.5Z" : "M3 1.5v13L14 8Z"}/>
          </svg>
          {tour ? "Pause tour" : last ? "Restart tour" : index ? "Play from here" : "Play tour"}
          {tour && <span key={index} ref={progress} />}
        </button>
      </div>
      <h1>Inside PoseTek.</h1>
      <div className="tour-intro">Follow a player from test day to their next workout. Play the tour or tap the highlighted controls.</div>
      <div className="tour-steps" role="group" aria-label="App tour chapters">
        {tourChapters.map(({ title: name, label }, i) =>
          <button type="button" key={name} aria-label={name} aria-pressed={chapter === i} data-marketing-interaction
            onClick={() => go(tourSteps.findIndex(s => s.chapter === i))}>
            <span className="tour-number">{stepNumber(i)}</span><span>{name}</span><span>{label}</span><Arrow />
          </button>)}
      </div>
      <div className="native-caption" aria-live={tour ? "off" : "polite"} aria-atomic="true">
        <div key={index}><strong>{title}</strong>{activeReplay
          ? "Watch a separate recorded example. Pause or drag the slider to study the movement. Return to the app screen for the demo player’s results."
          : step.copy}</div>
      </div>
      <button type="button" className="rep-switch" onClick={() => replay ? showSample(!sample) : go(index + 1)}>
        {replay ? (sample ? "Show original app screen" : "Play a separate sample rep")
          : (last ? "Return to Stats" : tourSteps[index + 1].title)} <Arrow />
      </button>
    </div>
    <div className="native-stage" ref={stage}>
      <button type="button" className="tour-compact" onClick={toggleTour}
        data-marketing-action={tour ? undefined : "app_tour_started"} data-marketing-selection="compact"
        aria-label={tour ? "Pause walkthrough" : last ? "Restart walkthrough" : "Play walkthrough"}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={tour ? "M6 4h4v16H6Zm8 0h4v16h-4Z" : "M6 3v18l15-9Z"} />
        </svg>
      </button>
      <div className="native-strip" onTouchCancel={() => { start.current = null; }} onTouchStart={touchStart} onTouchEnd={touchEnd}>
        {[-1, 1].map(by => <button type="button" key={by} tabIndex={-1} aria-label={"Show " + tourSteps[wrap(index + by)].title}
          className="native-side" data-side={by} onClick={() => go(index + by)}>
          <img key={index} width="603" height="1311" src={source(wrap(index + by))} alt="" />
        </button>)}
        <div className="native-device">
          <button type="button" aria-label={"Enlarge " + title + " screenshot"} className="native-still" onClick={enlarge} hidden={!!activeReplay}>
            <img src={source(index)} key={index} alt={"PoseTek iPhone screen " + (index + 1) + " of " + count + " · " + title}
              width="603" height="1311" fetchPriority="high" />
          </button>
          {target && <button key={index} type="button" className="native-target" aria-label={target[2]}
            style={{ left: target[0] / 603 * 100 + "%", top: target[1] / 1311 * 100 + "%" }}
            onClick={() => go(index + 1)}><span /></button>}
          {!enlarged && replayView}
        </div>
      </div>
      {pager}
    </div>
    <div className="tour-download">
      <a href={appStoreUrl} data-marketing-action="app_store_clicked" data-marketing-selection="app_tour">View on the App Store <span aria-hidden="true">↗</span></a>
    </div>
    <dialog ref={gallery} onClose={() => setEnlarged(false)} className="native-enlarged" aria-label="Enlarged app screen"
      onClick={event => { if (event.target === gallery.current) gallery.current.close(); }}>
      <div>
        <button type="button" onClick={() => gallery.current?.close()}>Close <span aria-hidden="true">×</span></button>
        <a href={source(index, false)} target="_blank" rel="noopener">Full resolution ↗</a>
      </div>
      {enlarged && (activeReplay ? <div className="rep-zoom">{replayView}</div> :
        <img key={index} src={source(index, false)} width="1206" height="2622" alt={title} />)}
      {pager}
    </dialog>
  </section>;
}
