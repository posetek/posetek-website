export function PlayerGuardianInfo({ onDismiss }: { onDismiss?: () => void }) {
  return <aside className="v4-card">
    <h2>Workout reminders for parents</h2>
    <p>Only a parent or legal guardian can choose text reminders. Ask PoseTek staff for a parent invitation code. Your parent can link your profile in the app, verify their email and sign in at posetek.net/signin with their own account.</p>
    {onDismiss && <button type="button" className="text-button" onClick={onDismiss}>Got it</button>}
  </aside>;
}
