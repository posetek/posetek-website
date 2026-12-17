import { isTopLevelStaffReview } from "./staffBridge";

// Keep the outgoing panel, its backdrop and its focus boundary until its fade
// finishes. Removing the transition (for example, by enabling reduced motion)
// also completes the navigation.
export function afterReportDialogExit(dialog: HTMLDialogElement | null, next: () => void) {
  if (!dialog?.open) {
    next();
    return;
  }
  if (dialog.dataset.motion === "closing") return;
  dialog.dataset.motion = "closing";
  const fade = dialog.getAnimations().find(animation =>
    animation instanceof CSSTransition && animation.transitionProperty === "opacity" &&
    (animation.effect as KeyframeEffect).target === dialog);
  if (!fade) {
    next();
    return;
  }
  function finish() {
    if (dialog?.isConnected && dialog.open && dialog.dataset.motion === "closing") next();
  }
  void fade.finished.then(finish, finish);
}

// A native modal makes the browser's in-page annotation editor inert. On the staff
// review route the app background is already inert, so keep focus within the report
// panel without blocking browser-owned controls outside the PoseTek root.
export function openReportDialog(dialog: HTMLDialogElement) {
  const review = isTopLevelStaffReview();
  const originalOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  let shade: HTMLDivElement | undefined;
  function guardClosing(event: Event) {
    if (dialog.dataset.motion === "closing") {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function onKey(event: KeyboardEvent) {
    // A nested calendar details dialog owns its own Escape and Tab handling.
    if (event.defaultPrevented || (event.target instanceof Element && event.target.closest("dialog") !== dialog)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button, a[href], input, textarea, select, summary, [tabindex]',
    )).filter(node => node.tabIndex >= 0 && !node.matches(":disabled") && node.getClientRects().length > 0);
    const first = items[0], last = items.at(-1);
    if (!first || !last) return;
    if ((event.shiftKey && (document.activeElement === first || !items.includes(document.activeElement as HTMLElement))) ||
        (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  dialog.dataset.motion = "opening";
  if (review) {
    shade = document.createElement("div");
    shade.className = "cr-review-shade";
    shade.setAttribute("aria-hidden", "true");
    dialog.before(shade);
    dialog.classList.add("cr-annotatable-dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.show();
    dialog.addEventListener("keydown", onKey);
  } else {
    dialog.showModal();
  }
  // Establish the starting frame before transitioning to the resting position.
  dialog.getBoundingClientRect();
  dialog.dataset.motion = "open";
  dialog.addEventListener("click", guardClosing, true);
  dialog.addEventListener("submit", guardClosing, true);
  return () => {
    delete dialog.dataset.motion;
    dialog.removeEventListener("click", guardClosing, true);
    dialog.removeEventListener("submit", guardClosing, true);
    dialog.removeEventListener("keydown", onKey);
    dialog.close();
    shade?.remove();
    document.body.style.overflow = originalOverflow;
  };
}
