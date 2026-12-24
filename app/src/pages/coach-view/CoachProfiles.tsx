import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { auth } from "../../lib/firebase";
import { coachWorkspacePath } from "../../lib/coach-navigation";
import { MyPlayers } from "./MyPlayers";
import { myPlayersPath, watchCoachProfiles, type ProfileList } from "./coachProfileList";

export default function CoachProfiles({ uid, orgId, teamId }: { uid: string; orgId?: string; teamId?: string }) {
  const navigate = useNavigate();
  const [list, setList] = useState<ProfileList>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [signOutError, setSignOutError] = useState(false);
  useEffect(() => {
    document.title = "My players | PoseTek";
    return watchCoachProfiles(uid, orgId, teamId, setList);
  }, [uid, orgId, teamId, retry]);

  return <div className="track-notes coach-profiles" data-clarity-mask="true">
    <nav aria-label="Coach workspace">
      <Link to={list.status === "ready" ? coachWorkspacePath("", { orgId: list.orgId, teamId: list.team.id }) : "/insights"}>Team Insights</Link>
      <button onClick={() => void auth.signOut().catch(() => setSignOutError(true))}>Sign out</button>
    </nav>
    <main>
      {signOutError && <p role="alert">Sign out failed. Please try again.</p>}
      {list.status === "ready" ? <>
        {list.teams.length > 1 && <label>Team
          <select value={list.team.id} onChange={event => navigate(myPlayersPath(list.orgId, event.target.value))}>
            {list.teams.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
          </select>
        </label>}
        <MyPlayers teamName={list.team.name} players={list.players} />
      </> : list.status === "loading" ? <p role="status">Checking your team access…</p> : <>
        <h1>My players</h1>
        <p role="alert">{list.status === "denied" ? "This team is unavailable. Ask your club to check your coach assignment." : "Couldn’t load your players. Check your connection and try again."}</p>
        <button type="button" onClick={() => setRetry(count => count + 1)}>Try again</button>
      </>}
    </main>
  </div>;
}
