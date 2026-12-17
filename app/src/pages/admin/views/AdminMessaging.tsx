import { useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { auth } from "../../../lib/firebase";
import { getClubContext } from "../../../lib/organization-data";
import { AdminDisclosure, GuardianConsent, ReplyInbox } from "../../coach-reminders/ReminderAdmin";
import { reminderOrganizations, vacavilleId } from "../../coach-reminders/reminders";
import { useAccountLoad } from "../lib/useAccountLoad";
import { TextingPlan } from "./TextingPlan";
import "./admin-messaging.css";

const sections = { inbox: "Inbox", forwarded: "Forwarded replies", plan: "Texting plan" } as const;
type Section = keyof typeof sections;

function ClubMessages({ section, organizationId }: { section: Exclude<Section, "plan">; organizationId: string }) {
  const loadClub = useCallback(() => getClubContext(organizationId), [organizationId]);
  const { state, refresh } = useAccountLoad(loadClub);
  const club = reminderOrganizations.get(organizationId);
  if (state.kind === "loading") return <p role="status">Opening the {club?.shortName} inbox…</p>;
  if (state.kind === "error")
    return (
      <div role="alert">
        <p>{state.message}</p>
        <button onClick={refresh}>Try again</button>
      </div>
    );
  const context = state.data;
  if (context.organization?.id !== organizationId || !["admin", "manager"].includes(context.role)) {
    return <p>You need {club?.shortName} messaging access to view parent replies.</p>;
  }
  return (
    <div className="coach-reminders" key={auth.currentUser?.uid}>
      <ReplyInbox key={section} context={context} forwardedOnly={section === "forwarded"} />
      {section === "inbox" && (
        <AdminDisclosure title="Guardian SMS permissions">
          <GuardianConsent context={context} />
        </AdminDisclosure>
      )}
    </div>
  );
}

export default function AdminMessaging({ preview = false }: { preview?: boolean }) {
  const [params, setParams] = useSearchParams();
  const ids = params.getAll("orgId");
  const orgId = ids.length === 0 ? vacavilleId : ids[0];
  const club = ids.length > 1 ? undefined : reminderOrganizations.get(orgId);
  const selected = params.get("section");
  const section: Section = selected === "forwarded" || selected === "plan" ? selected : "inbox";
  function sectionLink(next: Section, id = orgId) {
    const query = new URLSearchParams(params);
    query.set("orgId", id);
    if (next === "inbox") query.delete("section");
    else query.set("section", next);
    return { pathname: "/admin/messaging", search: query.toString() };
  }
  if (!club) {
    return (
      <section className="admin-messaging">
        <h1>Messaging</h1>
        <p>Choose an organization to open its inbox.</p>
        <ul>
          {Array.from(reminderOrganizations, ([id, { shortName }]) => (
            <li key={id}><Link to={sectionLink("inbox", id)}>Open {shortName} messaging</Link></li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section className="admin-messaging" aria-labelledby="messaging-title">
      <header className="admin-overview-heading">
        <div>
          <h1 id="messaging-title">Messaging</h1>
          <label className="messaging-club">
            Organization
            <select value={orgId} onChange={(event) => setParams(sectionLink(section, event.target.value).search)}>
              {Array.from(reminderOrganizations, ([id, { name }]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <nav aria-label="Messaging sections">
        {(Object.keys(sections) as Section[]).map((key) => (
          <Link key={key} to={sectionLink(key)} aria-current={section === key ? "page" : undefined}>
            {sections[key]}
          </Link>
        ))}
      </nav>
      {section === "plan" ? (
        <TextingPlan key={orgId} club={club.shortName} />
      ) : (
        <section className="messaging-panel" aria-labelledby="messaging-panel-title">
          <h2 id="messaging-panel-title">{section === "inbox" ? "Parent inbox" : sections[section]}</h2>
          <p>
            {section === "inbox"
              ? "Parent replies arrive here first. Choose a team and coach to forward a reply."
              : `Review the replies ${club.shortName} Admin has forwarded to coaches.`}
          </p>
          {preview ? (
            <p className="messaging-preview">
              Local preview · Parent conversations are available after admin sign-in.
            </p>
          ) : (
            <ClubMessages key={orgId} organizationId={orgId} section={section} />
          )}
        </section>
      )}
    </section>
  );
}
