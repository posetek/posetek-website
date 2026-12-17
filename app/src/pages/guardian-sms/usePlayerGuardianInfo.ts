import { useEffect, useState } from "react";
import { privateLink, setupFrom } from "./playerSetup";
import type { Setup } from "./playerSetup";
import { auth, cloud } from "../../lib/firebase";

// This flag only hides instructions on this device. It does not record a consent decision.
export async function playerNoticeKey(uid: string, playerId: string) {
  const input = new TextEncoder().encode(JSON.stringify([uid, playerId]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  return "posetek:guardian-info:" + Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

export function usePlayerGuardianInfo(uid?: string, playerId?: string) {
  const [notice, setNotice] = useState<{ uid: string; playerId: string; setup: Setup; key?: string; dismissed: boolean }>();
  useEffect(() => {
    if (!uid || !playerId || auth.currentUser?.uid !== uid) return;
    let live = true;
    const current = () => live && auth.currentUser?.uid === uid;
    void (async () => {
      const reply = await cloud.httpsCallable("getPlayerReminderSetup")({ playerId }).catch(() => null);
      if (!current()) return;
      const setup = setupFrom(reply?.data);
      if (setup) {
        setNotice({ uid, playerId, setup, dismissed: setup.status !== "available" });
        return;
      }
      // Retain the existing linked-account instructions while phone setup is inactive.
      const { data } = await cloud.httpsCallable("getGuardianWorkoutSms")({ playerId });
      if (!current() || data?.status !== "parentRequired") return;
      const key = await playerNoticeKey(uid, playerId);
      let dismissed = false;
      try { dismissed = localStorage.getItem(key) === "1"; } catch { /* Private storage unavailable. */ }
      if (current()) setNotice({ uid, playerId, setup: { status: "linkedHelp" }, key, dismissed });
    })().catch(() => { /* Optional help must never interrupt the athlete workspace. */ });
    return () => { live = false; };
  }, [uid, playerId]);
  if (!notice || notice.uid !== uid || notice.playerId !== playerId || auth.currentUser?.uid !== uid) return null;
  return {
    setup: notice.setup,
    dismissed: notice.dismissed,
    dismiss() {
      if (notice.key) {
        try { localStorage.setItem(notice.key, "1"); } catch { /* Still dismiss in this session. */ }
      }
      setNotice(prev => prev === notice ? { ...prev, dismissed: true } : prev);
    },
    async choose(action: "create" | "skip") {
      if (!("scopeToken" in notice.setup) || auth.currentUser?.uid !== uid) throw new Error("Unavailable");
      const { data } = await cloud.httpsCallable("setPlayerReminderSetup")({
        playerId, action, scopeToken: notice.setup.scopeToken,
      });
      const setup = setupFrom(data);
      if (auth.currentUser?.uid !== uid || !setup || !("scopeToken" in setup)
        || setup.scopeToken === notice.setup.scopeToken || (action === "skip" && setup.status !== "skipped")) {
        throw new Error("Unavailable");
      }
      setNotice(prev => prev === notice ? { ...prev, setup, dismissed: prev.dismissed || action === "skip" } : prev);
      if (action === "create") return privateLink(data);
    },
  };
}

export type PlayerNotice = NonNullable<ReturnType<typeof usePlayerGuardianInfo>>;
