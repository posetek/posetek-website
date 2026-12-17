import { useEffect, useRef, useState } from "react";
import { privateLink, setupFrom } from "./playerSetup";
import type { Setup } from "./playerSetup";
import { useForegroundReport } from "../../lib/foreground-report";
import { auth, cloud } from "../../lib/firebase";

// This flag only hides instructions on this device. It does not record a consent decision.
export async function playerNoticeKey(uid: string, playerId: string) {
  const input = new TextEncoder().encode(JSON.stringify([uid, playerId]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  return "posetek:guardian-info:" + Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

export function usePlayerGuardianInfo(uid?: string, playerId?: string) {
  const [notice, setNotice] = useState<{ uid: string; playerId: string; setup: Setup; key?: string; dismissed: boolean }>();
  const [revision, refresh] = useState(0);
  const operation = useRef({ generation: 0, writing: false });
  useForegroundReport({
    key: JSON.stringify([uid, playerId]), enabled: !!uid && !!playerId,
    busy: false, refresh: () => { if (!operation.current.writing) refresh(v => v + 1); },
  });
  useEffect(() => {
    if (!uid || !playerId || auth.currentUser?.uid !== uid) return;
    const lifetime = operation.current;
    const version = ++lifetime.generation;
    const current = () => lifetime.generation === version && auth.currentUser?.uid === uid;
    void (async () => {
      const reply = await cloud.httpsCallable("getPlayerReminderSetup")({ playerId }).catch(() => null);
      if (!current()) return;
      const setup = setupFrom(reply?.data);
      if (setup) {
        setNotice(prev => {
          const sameOffer = prev?.uid === uid && prev.playerId === playerId && "scopeToken" in prev.setup
            && "scopeToken" in setup && prev.setup.scopeToken === setup.scopeToken;
          return { uid, playerId, setup, dismissed: setup.status !== "available" || (sameOffer && prev.dismissed) };
        });
        return;
      }
      // Retain the existing linked-account instructions while phone setup is inactive.
      const { data } = await cloud.httpsCallable("getGuardianWorkoutSms")({ playerId });
      if (!current()) return;
      if (data?.status !== "parentRequired") { setNotice(undefined); return; }
      const key = await playerNoticeKey(uid, playerId);
      let dismissed = false;
      try { dismissed = localStorage.getItem(key) === "1"; } catch { /* Private storage unavailable. */ }
      if (current()) setNotice({ uid, playerId, setup: { status: "linkedHelp" }, key, dismissed });
    })().catch(() => { /* Optional help must never interrupt the athlete workspace. */ });
    return () => { ++lifetime.generation; lifetime.writing = false; };
  }, [uid, playerId, revision]);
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
      if (operation.current.writing || !("scopeToken" in notice.setup) || auth.currentUser?.uid !== uid) throw new Error("Unavailable");
      const version = ++operation.current.generation;
      operation.current.writing = true;
      try {
        const { data } = await cloud.httpsCallable("setPlayerReminderSetup")({
          playerId, action, scopeToken: notice.setup.scopeToken,
        });
        const setup = setupFrom(data);
        if (version !== operation.current.generation || auth.currentUser?.uid !== uid || !setup || !("scopeToken" in setup)
          || setup.scopeToken === notice.setup.scopeToken || (action === "skip" && setup.status !== "skipped")) {
          throw new Error("Unavailable");
        }
        setNotice(prev => prev === notice ? { ...prev, setup, dismissed: prev.dismissed || action === "skip" } : prev);
        const link = action === "create" ? privateLink(data) : undefined;
        if (link) return { ...link, scopeToken: setup.scopeToken };
      } finally {
        if (version === operation.current.generation) operation.current.writing = false;
      }
    },
  };
}

export type PlayerNotice = NonNullable<ReturnType<typeof usePlayerGuardianInfo>>;
