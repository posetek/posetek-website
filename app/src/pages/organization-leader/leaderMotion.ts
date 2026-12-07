// Each loaded element gets one entrance when it reaches the viewport. Reducing
// motion settles this entrance, even if the preference changes back later.
export function onLeaderEntry(element: Element, play: () => void, settle: () => void) {
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let observer: IntersectionObserver | undefined;
  let finished = false;
  let played = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    observer?.disconnect();
    settle();
  };
  const reduce = () => { if (preference.matches) finish(); };
  if (preference.matches || !window.IntersectionObserver) {
    settle();
    return () => {};
  }
  observer = new IntersectionObserver(entries => {
    if (finished || played || !entries.some(entry => entry.isIntersecting)) return;
    observer?.disconnect();
    if (preference.matches) reduce();
    else { played = true; play(); }
  });
  observer.observe(element);
  preference.addEventListener("change", reduce);
  window.addEventListener("beforeprint", finish);
  return () => {
    observer?.disconnect();
    finished = true;
    preference.removeEventListener("change", reduce);
    window.removeEventListener("beforeprint", finish);
  };
}
