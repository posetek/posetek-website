import { ReportChevron } from "./ReportChevron";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { rosterName, type SharedTeam } from "./reportData";

export function teamReminderDraft(firstName?: string) {
  const greeting = firstName?.trim() ? `Hey Coach ${firstName.trim()} here` : "Hey team";
  return greeting + ", just sending out a reminder to do supplementary work";
}

export type FollowUpAudience = number | "all";

export function followUpMembers<T>(roster: readonly T[], audience: FollowUpAudience): readonly T[] {
  if (audience === "all") return roster;
  return Number.isInteger(audience) && audience >= 0 ? roster.slice(audience, audience + 1) : [];
}

type Props = {
  team: SharedTeam;
  audience: FollowUpAudience;
  onBack: () => void;
  staffPilot?: boolean;
  coachFirstName?: string;
  children?: ReactNode;
  conversation?: ReactNode;
  showConversation?: boolean;
};

export function FollowUpComposer({ team, audience, onBack, staffPilot, coachFirstName, children, conversation, showConversation }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const all = audience === "all";
  const selected = followUpMembers(team.athletes, audience);
  useEffect(() => { heading.current?.focus(); }, [audience]);
  return <section className="cr-follow-compose" aria-labelledby="cr-compose-title">
    <button type="button" className="cr-compose-back" onClick={onBack}><ReportChevron direction="back"/> Back to roster</button>
    <h3 tabIndex={-1} id="cr-compose-title" ref={heading}>{all ? "Message the team" : "Message a player"}</h3>
    {all && !children && <details className="cr-compose-audience">
      <summary>{rosterName(team)} · All {selected.length} {selected.length === 1 ? "player" : "players"}</summary>
      <ul>{selected.map((athlete, i) => <li key={i}>{athlete.name}</li>)}</ul>
    </details>}
    {!all && <p className="cr-compose-player">Player <strong>{selected[0]?.name}</strong></p>}
    {conversation && <details className="cr-team-messages" open={showConversation || undefined}>
      <summary>Contact and conversation</summary>{conversation}
    </details>}
    {children ?? <ReviewDraft staffPilot={staffPilot} initialBody={all ? teamReminderDraft(coachFirstName) : ""}/>}
  </section>;
}

function ReviewDraft({ staffPilot, initialBody }: { staffPilot?: boolean; initialBody: string }) {
  const [edit, setBody] = useState<string | null>(null);
  const body = edit ?? initialBody;
  const [reviewing, setReviewing] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (reviewing) review.current?.focus(); }, [reviewing]);
  const hold = staffPilot ? "Family delivery is held during the staff test." : "This report is for review. Message delivery is unavailable here.";
  return <div className="cr-draft">
    {reviewing ? <>
      <h4 ref={review} tabIndex={-1}>Message preview</h4>
      <blockquote>{body.trim()}</blockquote>
      <p>{hold}</p>
      <button type="button" onClick={() => {
        setReviewing(false);
        requestAnimationFrame(() => input.current?.focus());
      }}>Edit message</button>
    </> : <form onSubmit={e => { e.preventDefault(); if (body.trim()) setReviewing(true); }}>
      <label htmlFor="cr-follow-draft">Message</label>
      <textarea id="cr-follow-draft" ref={input} required maxLength={480} rows={4} value={body}
        onChange={e => setBody(e.target.value)} aria-describedby="cr-follow-delivery"/>
      <p id="cr-follow-delivery">{hold}</p>
      <button type="submit" disabled={!body.trim()}>Review message</button>
    </form>}
  </div>;
}
