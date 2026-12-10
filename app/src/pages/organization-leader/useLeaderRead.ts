import { useEffect, useState } from "react";
import { auth } from "../../lib/firebase";

type ReadState<T> = { key: string; data?: T; error?: string };
// The key also guards the first render after changing scope, before effect cleanup.
export function useLeaderRead<T>(uid: string, key: string, load: () => Promise<T>, onResult?: (data: T | null) => void, enabled = true) {
  const [result, setResult] = useState<ReadState<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const currentKey = JSON.stringify([uid, key, attempt]);
  useEffect(() => {
    let active = true;
    function current() { return active && auth.currentUser?.uid === uid; }
    if (enabled && current()) void load().then(data => {
      if (current()) { setResult({ key: currentKey, data }); onResult?.(data); }
    }).catch((error: unknown) => {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const denied = /permission-denied|unauthenticated/.test(code);
      const message = denied ? "Access to this organization is unavailable."
        : "The requested information is unavailable. Try again.";
      if (current()) { setResult({ key: currentKey, error: message }); if (denied) onResult?.(null); }
    });
    return () => { active = false; };
  }, [uid, currentKey, load, onResult, enabled]);
  const current = result?.key === currentKey && auth.currentUser?.uid === uid ? result : null;
  return { data: current?.data, error: current?.error, attempt, retry: () => setAttempt(value => value + 1) };
}
