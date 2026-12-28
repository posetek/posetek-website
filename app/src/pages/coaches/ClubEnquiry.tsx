import { useState, useSyncExternalStore, type FormEvent } from "react";
import { TEAM_ENQUIRY_HREF } from "../home/marketing-links";
import { reportEnquirySubmitted, type EnquiryPlacement } from "../home/marketing-events";

// Netlify injects the field at deployment. Unconfigured hosts may return a
// successful HTML fallback even for an unknown POST, so default to a draft.
// The document is static for the lifetime of this page.
const subscribe = () => () => {};
const hasForm = () => !!document.querySelector('#club-interest input[name="form-name"][value="club-interest"]');

export function ClubEnquiry({ placement }: { placement: EnquiryPlacement }) {
  const registered = useSyncExternalStore(subscribe, hasForm, () => false);
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "draft" | "error">("ready");

  async function enquire(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim();
    if (!registered) {
      setStatus("draft");
      const message = "I’d like to learn more about team testing and training plans for my club. Please contact me at " + email + ".";
      window.location.href = TEAM_ENQUIRY_HREF + "&body=" + encodeURIComponent(message);
      return;
    }
    setStatus("sending");
    try {
      const response = await fetch("/coaches/", {
        method: "POST",
        body: new URLSearchParams({
          "form-name": "club-interest", subject: "PoseTek club enquiry", email,
          "bot-field": String(fields.get("bot-field") ?? ""),
        }),
        signal: AbortSignal.timeout(15000),
      });
      setStatus(response.ok ? "sent" : "error");
      if (response.ok && !fields.get("bot-field")) reportEnquirySubmitted(placement);
    } catch {
      setStatus("error");
    }
  }

  return <div className="club-enquiry" data-clarity-mask="true">
    {status !== "sent" && <form method="post" action="/coaches/" onSubmit={enquire}>
      <input type="hidden" name="form-name" value="club-interest" />
      <input type="hidden" name="subject" value="PoseTek club enquiry" />
      <input type="email" name="email" inputMode="email" autoCapitalize="none" spellCheck={false} aria-label="Your email address" placeholder="Your email address"
        required autoComplete="email" maxLength={254} readOnly={status === "sending"}
        onChange={() => setStatus("ready")} />
      <label hidden>Leave blank<input type="text" name="bot-field" tabIndex={-1} autoComplete="off" /></label>
      <button className="button-primary" type="submit" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Learn more"} <span aria-hidden="true">↗</span>
      </button>
    </form>}
    <div role="status" aria-live="polite">
      {status === "ready" && !registered && "Opens your email app to send a request."}
      {status === "draft" && <>Send the draft in your email app, or write to <a href={TEAM_ENQUIRY_HREF}>dylank@posetek.net</a>.</>}
      {status === "error" && <>We couldn’t confirm your request. Try again or email <a href={TEAM_ENQUIRY_HREF}>dylank@posetek.net</a>.</>}
      {status === "sent" && "Thanks! We’ll be in touch about testing your team."}
    </div>
  </div>;
}
