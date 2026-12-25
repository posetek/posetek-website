import { useEffect, useRef, useState } from "react";
import { masteryClips } from "./mastery-clips";
import { useMarketingActivity } from "./marketing-activity";
import { PlaybackControls } from "./movement/PlaybackControls";
import type { mastery } from "./testing-stations";

export function MasteryReplay({ scene, onAdvance }: { scene: typeof mastery[number]; onAdvance: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const phone = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [play, setPlay] = useState<boolean | null>(null);
  const [reduce, setReduce] = useState(true);
  const [frame, setFrame] = useState(0);
  const [length, setLength] = useState(0);
  const [fieldSrc, fieldPoster, fieldAlt] = masteryClips[scene.field];
  const [screenSrc, screenPoster, screenAlt] = masteryClips[scene.screen];
  const active = useMarketingActivity();
  const playing = (play ?? !reduce) && active && visible;
  const fps = 30;

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReduce(preference.matches); setPlay(null); };
    update();
    preference.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(player.current!);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const field = player.current!, screen = phone.current!;
    let cancelled = false;
    let tick = 0;
    field.src ||= fieldSrc;
    screen.src ||= screenSrc;
    field.muted = screen.muted = true;
    // The encodes differ by up to 8ms. Only the player clip advances
    // the selection so the two endings cannot skip a drill.
    if (field.ended) field.currentTime = screen.currentTime = 0;
    function sync() {
      if (cancelled) return;
      if (Math.abs(screen.currentTime - field.currentTime) > 0.08) screen.currentTime = field.currentTime;
      setFrame(Math.round(field.currentTime * fps));
      tick = requestAnimationFrame(sync);
    }
    Promise.all([field.play(), screen.play()]).then(sync).catch(() => {
      if (!cancelled) setPlay(false);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(tick);
      field.pause();
      screen.pause();
    };
  }, [playing, fieldSrc, screenSrc]);

  function seek(next: number) {
    const field = player.current!, screen = phone.current!;
    setPlay(false);
    field.src ||= fieldSrc;
    screen.src ||= screenSrc;
    field.currentTime = screen.currentTime = next / fps;
    setFrame(next);
  }

  return <div className="mastery-viewer">
    <div className="mastery-film">
      <video ref={player} poster={fieldPoster} muted playsInline preload="none" aria-label={fieldAlt}
        onEnded={() => {
          if (!playing || !player.current?.ended) return;
          if (reduce) setPlay(false);
          else onAdvance();
        }}
        onLoadedMetadata={e => setLength(Math.round(e.currentTarget.duration * fps))} />
      <div><video ref={phone} poster={screenPoster} muted playsInline preload="none" aria-label={screenAlt} /></div>
    </div>
    <PlaybackControls playing={playing} frame={frame} fps={fps} maxFrame={length || (scene.field === "control" ? 120 : 126)}
      label="ball mastery" onToggle={() => setPlay(!playing)} onScrub={seek} />
  </div>;
}
