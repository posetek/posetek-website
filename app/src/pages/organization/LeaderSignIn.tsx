import { useState, type FormEvent } from "react";
import { auth } from "../../lib/firebase";
import { accountError } from "../landing/account-entry";

export default function LeaderSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      await auth.signInWithEmailAndPassword(String(fields.get("email") ?? "").trim(), String(fields.get("password") ?? ""));
      // The entry's Auth observer verifies the organization before mounting the report.
    } catch (cause) {
      setError(accountError(cause, "Sign-in could not be completed. Please try again."));
      setBusy(false);
    }
  }

  return <>
    <p>Sign in with the email and password PoseTek set up for your organization.</p>
    <form method="post" aria-label="Organization leader sign-in" onSubmit={signIn} aria-busy={busy}>
      <label htmlFor="leader-email">Email</label>
      <input id="leader-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      <label htmlFor="leader-password">Password</label>
      <input id="leader-password" name="password" type="password" autoComplete="current-password" required />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
    <a className="leader-help" href="/support">Get sign-in help</a>
  </>;
}
