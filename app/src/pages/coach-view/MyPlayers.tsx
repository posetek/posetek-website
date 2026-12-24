import { coachProfilePath } from "../../lib/coach-navigation";
import type { RosterPlayer } from "./scheduleReads";
import "../../../fieldkit/assets/track-notes-fonts.css";
import "../../styles/track-notes.css";
import "./my-players.css";

export function MyPlayers({ teamName, players }: { teamName: string; players: RosterPlayer[] }) {
  return (
    <section className="track-notes my-players" aria-label="My players" data-clarity-mask="true">
      <header>
        <p><span>{teamName}</span> {players.length} {players.length === 1 ? "player" : "players"}</p>
        <h1>My players</h1>
        <p>{players.length ? "Open a profile to review testing results, replays and training." : "No players are assigned to this team yet."}</p>
      </header>
      {players.length > 0 && <ul>
        {players.map(player => {
          const name = player.name;
          const words = name.trim().split(/\s+/);
          const initials = (words[0][0] || "") + (words.length > 1 ? words[words.length - 1][0] : "");
          return (
            <li key={player.id}>
              <a href={coachProfilePath(player.id)}>
                <span className="my-players-avatar" aria-hidden="true">{initials.toUpperCase()}</span>
                <strong>{name}</strong>
                <span className="my-players-action">View profile
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M3 10h14m-6-6 6 6-6 6" />
                  </svg>
                </span>
              </a>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
