import type { ReactNode } from "react";
import "./guardian-workout.css";

export function GuardianWorkoutShell({ children, onSignOut, busy }: {
  children: ReactNode;
  onSignOut: () => void;
  busy: boolean;
}) {
  return <main className="gw-shell ph-no-capture" data-clarity-mask="true">
    <div className="gw-card">
      <header>
        <strong>POSETEK</strong>
        <button type="button" disabled={busy} onClick={onSignOut}>Sign out</button>
      </header>
      <h1>Workout reminders</h1>
      {children}
    </div>
  </main>;
}
