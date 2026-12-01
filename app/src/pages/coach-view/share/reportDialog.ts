import { isTopLevelStaffReview } from "./staffBridge";

// A native modal makes the browser's in-page annotation editor inert. On the staff
// review route the app background is already inert, so keep focus within the report
// panel without blocking browser-owned controls outside the PoseTek root.
export function openReportDialog(dialog: HTMLDialogElement) {
  const review = isTopLevelStaffReview();
  const originalOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  let shade: HTMLDivElement | undefined;
  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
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
  return () => {
    dialog.removeEventListener("keydown", onKey);
    dialog.close();
    shade?.remove();
    document.body.style.overflow = originalOverflow;
  };
}
