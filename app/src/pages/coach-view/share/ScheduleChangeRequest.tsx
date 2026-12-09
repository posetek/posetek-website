import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { REQUEST_LIMIT, coachRequestCopy, requestFor, type PendingRequest, type RequestCopy } from "./requestForm";
import "./schedule-change-request.css";

/**
 * The one request form for coaches and directors. `details` is the coach's
 * collapsed form; `bar` is an always-open single row. Without `submit` the form
 * only previews. A retry of the same text reuses its request id.
 */
export function ScheduleChangeRequest({ submit, copy, layout = "details", disabled = false, disabledReason, scope }: {
  submit?: (requestId: string, body: string) => Promise<void>;
  copy?: Partial<RequestCopy>;
  layout?: "details" | "bar";
  disabled?: boolean;
  disabledReason?: string;
  /** What `submit` sends the text about (the director's team). The text stays when it changes; its request id does not. */
  scope?: string;
}) {
  const id = useId();
  const pending = useRef<PendingRequest>(null);
  const busy = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const words = { ...coachRequestCopy(Boolean(submit)), ...copy };
  const bar = layout === "bar";

  useLayoutEffect(() => {
    const element = field.current;
    if (!bar || !element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [bar, body]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (disabled || busy.current || !text || text.length > REQUEST_LIMIT) return;
    if (!submit) {
      setState("sent");
      return;
    }
    busy.current = true;
    setState("sending");
    try {
      const request = pending.current = requestFor(pending.current, text, undefined, scope);
      await submit(request.id, text);
      pending.current = null;
      setBody("");
      setState("sent");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }

  const textarea = <textarea ref={field} id={id} rows={bar ? 1 : 3} maxLength={REQUEST_LIMIT} required disabled={disabled || state === "sending"} value={body}
    placeholder={words.placeholder}
    onChange={event => { setBody(event.currentTarget.value); setState("idle"); }}/>;
  const button = <button type="submit" disabled={disabled || !body.trim() || state === "sending"}>{state === "sending" && submit ? words.sending : words.button}</button>;
  const status = <>
    {state === "sent" && <p role="status">{words.sent}</p>}
    {state === "error" && <p role="alert">{words.error}</p>}
    {disabled && disabledReason && <p className="cr-request-note">{disabledReason}</p>}
  </>;

  if (bar) {
    return <form className="cr-schedule-request cr-request-bar" onSubmit={send}>
      {words.intro && <p>{words.intro}</p>}
      <label htmlFor={id}>{words.label}</label>
      <div className="cr-request-row">{textarea}{button}</div>
      {status}
    </form>;
  }
  return <details className="cr-schedule-request">
    <summary>{words.summary}</summary>
    <form onSubmit={send}>
      {words.intro && <p>{words.intro}</p>}
      <label htmlFor={id}>{words.label}</label>
      {textarea}
      {button}
      {status}
    </form>
  </details>;
}
