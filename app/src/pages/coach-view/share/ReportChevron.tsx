export function ReportChevron({ direction = "forward" }: { direction?: "forward" | "back" }) {
  return <svg className="cr-chevron" data-direction={direction} aria-hidden="true" focusable="false"
    viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round">
    <path d={direction === "back" ? "m10 3.5-4.5 4.5 4.5 4.5" : "m6 3.5 4.5 4.5-4.5 4.5"}/>
  </svg>;
}
