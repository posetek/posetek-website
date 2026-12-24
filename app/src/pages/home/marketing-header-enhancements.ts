/** Optional polish. Neither navigation state nor first-input handling depends on it. */
export function enhanceMarketingHeader(header: HTMLElement): () => void {
  if (header.dataset.polished === "true") return () => {};
  header.dataset.polished = "true";
  const removals: (() => void)[] = [];
  const listen = (target: EventTarget, event: string, callback: EventListener) => {
    target.addEventListener(event, callback);
    removals.push(() => target.removeEventListener(event, callback));
  };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const stopScrambles: (() => void)[] = [];
  header.querySelectorAll<HTMLElement>("[data-header-scramble]").forEach(node => {
    const original = node.dataset.headerScramble || "", visual = node.querySelector<HTMLElement>(".interaction-text-visual")!;
    const trigger = node.closest("a,button") || node;
    let timer = 0;
    const stop = () => { clearInterval(timer); timer = 0; visual.textContent = original; node.dataset.scrambling = "false"; };
    stopScrambles.push(stop);
    listen(trigger, "pointerenter", () => {
      if (motion.matches || !fine.matches || document.hidden || timer) return;
      const started = performance.now(); node.dataset.scrambling = "true";
      timer = window.setInterval(() => {
        const progress = (performance.now() - started) / 320;
        if (progress >= 1) { stop(); return; }
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+[]";
        visual.textContent = Array.from(original).map((letter, index) => /\s/.test(letter) || index / original.length < progress ? letter : alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
      }, 40);
    });
    for (const event of ["pointerleave", "pointerdown", "focusin"]) listen(trigger, event, stop);
  });
  const stopAll = () => stopScrambles.forEach(stop => stop());
  listen(motion, "change", stopAll); listen(fine, "change", stopAll); listen(document, "visibilitychange", stopAll); listen(window, "blur", stopAll);
  listen(window, "marketing:navigation", stopAll);
  return () => { stopAll(); removals.forEach(remove => remove()); delete header.dataset.polished; };
}
