export function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function weekContains(weekStart, date) {
  if (!isCalendarDate(date)) return false;
  const days = (Date.parse(date) - Date.parse(weekStart)) / 86_400_000;
  return days >= 0 && days < 7;
}

function hasTitle(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function clock(value) {
  return value === null || (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
}

const statuses = new Set(["done", "upcoming", "missed", "carried", "due", "unconfirmed"]);

function selectSession(session, weekStart, index) {
  const { title, date, status, minutes, assignedDate } = session;
  if (session.weekStart !== weekStart || !hasTitle(title) || !statuses.has(status) ||
      !(date === null || weekContains(weekStart, date)) ||
      !(minutes === null || Number.isFinite(minutes) && minutes > 0) ||
      (status === "carried" && date === null) ||
      (assignedDate != null && (status !== "carried" || !weekContains(weekStart, assignedDate) || assignedDate >= date))) {
    throw new Error("Invalid session in the prepared schedule.");
  }
  // A local row key is enough for the reader. Delivery and receipt identifiers stay in the source.
  return { id: "session-" + (index + 1), title, date, weekStart, minutes, status, ...(assignedDate && { assignedDate }) };
}

function selectEvent(event, weekStart) {
  const { kind, title, date, startTime, endTime } = event;
  if (!weekContains(weekStart, date) || !["game", "training"].includes(kind) || !hasTitle(title) ||
      !clock(startTime) || !clock(endTime) || (startTime && endTime && startTime >= endTime)) {
    throw new Error("Invalid team event in the prepared schedule.");
  }
  return { date, kind, title, startTime, endTime };
}

// Accept only an explicitly prepared display snapshot on this team. Never fetch a schedule during packaging.
export function selectSchedule(schedule, athletes) {
  const { asOf, timezone, weeks } = schedule;
  if (!isCalendarDate(asOf) || !hasTitle(timezone) || !Array.isArray(weeks)) {
    throw new Error("Invalid date, timezone or weeks in the prepared schedule.");
  }
  new Intl.DateTimeFormat("en", { timeZone: timezone });
  const roster = new Map();
  athletes.forEach(({ name }, index) => roster.set(name, roster.has(name) ? -1 : index));
  const included = new Set();
  const selectedWeeks = weeks.map(({ weekStart, events, players }) => {
    if (!isCalendarDate(weekStart) || new Date(weekStart).getUTCDay() !== 1 || included.has(weekStart) ||
        !Array.isArray(events) || !Array.isArray(players)) {
      throw new Error("Expected one prepared schedule per Monday with events and player coverage.");
    }
    included.add(weekStart);
    // The reader addresses players by roster position. Null means their work was not supplied.
    const selectedPlayers = Array(athletes.length).fill(null);
    for (const player of players) {
      if (player === null) continue;
      const { playerName, sessions } = player;
      const index = roster.get(playerName);
      if (!hasTitle(playerName) || index === undefined || index < 0 || selectedPlayers[index] || !Array.isArray(sessions)) {
        throw new Error("Each prepared schedule player must match one distinct athlete on this team's roster.");
      }
      selectedPlayers[index] = { playerName, sessions: sessions.map((s, i) => selectSession(s, weekStart, i)) };
    }
    const selectedEvents = events.map(event => selectEvent(event, weekStart)).sort((a, b) =>
      a.date.localeCompare(b.date) || (a.startTime ?? "24:00").localeCompare(b.startTime ?? "24:00"));
    return { weekStart, events: selectedEvents, players: selectedPlayers };
  });
  return { asOf, timezone, weeks: selectedWeeks };
}
