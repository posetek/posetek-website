/** Words shown by the request form. Coaches get the defaults; other homes override them. */
export type RequestCopy = {
  summary: string;
  intro: string;
  label: string;
  placeholder: string;
  button: string;
  sending: string;
  sent: string;
  error: string;
};

export const REQUEST_LIMIT = 1200;

export function coachRequestCopy(live: boolean): RequestCopy {
  return {
    summary: "Request a schedule change",
    intro: live ? "PoseTek staff review your request before changing the team schedule." : "Try a request for this sample team. This preview stays in your browser.",
    label: "What would you like to change?",
    placeholder: "Include the date, the workout and what should change.",
    button: live ? "Send request" : "Preview request",
    sending: "Sending…",
    sent: live ? "Request received. PoseTek staff will review it." : "Preview complete. No request was sent to PoseTek.",
    error: "We couldn’t confirm your request. Try sending it again.",
  };
}

export type PendingRequest = { id: string; body: string; scope?: string } | null;

/** The request to send for this text: a retry of the same text, about the same scope, keeps its id. */
export function requestFor(pending: PendingRequest, text: string, newId: () => string = () => crypto.randomUUID(), scope?: string) {
  return pending?.body === text && pending.scope === scope ? pending : { id: newId(), body: text, ...(scope !== undefined && { scope }) };
}
