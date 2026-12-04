import { useId, useRef, useState, type FormEvent } from "react";

export function ScheduleChangeRequest({ submit }: {
  submit?: (requestId: string, body: string) => Promise<void>;
}) {
  const id = useId();
  const pending = useRef<{ id: string; body: string } | null>(null);
  const busy = useRef(false);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (busy.current || !text || text.length > 1200) return;
    if (!submit) {
      setState("sent");
      return;
    }
    busy.current = true;
    setState("sending");
    try {
      if (pending.current?.body !== text) pending.current = { id: crypto.randomUUID(), body: text };
      await submit(pending.current.id, text);
      pending.current = null;
      setBody("");
      setState("sent");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }

  return <details className="cr-schedule-request">
    <summary>Request a schedule change</summary>
    <form onSubmit={send}>
      <p>{submit ? "PoseTek staff review your request before changing the team schedule." : "Try a request for this sample team. This preview stays in your browser."}</p>
      <label htmlFor={id}>What would you like to change?</label>
      <textarea id={id} rows={3} maxLength={1200} required disabled={state === "sending"} value={body}
        placeholder="Include the date, the workout and what should change."
        onChange={event => { setBody(event.currentTarget.value); setState("idle"); }}/>
      <button type="submit" disabled={!body.trim() || state === "sending"}>{submit
        ? state === "sending" ? "Sending…" : "Send request" : "Preview request"}</button>
      {state === "sent" && <p role="status">{submit ? "Request received. PoseTek staff will review it." : "Preview complete. No request was sent to PoseTek."}</p>}
      {state === "error" && <p role="alert">We couldn’t confirm your request. Try sending it again.</p>}
    </form>
  </details>;
}
