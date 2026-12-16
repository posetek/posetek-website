import { useEffect, useState } from "react";
import { auth, cloud } from "../../lib/firebase";

// This flag only hides instructions on this device. It does not record a consent decision.
export async function playerNoticeKey(uid: string, playerId: string) {
  const input = new TextEncoder().encode(JSON.stringify([uid, playerId]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  return "posetek:guardian-info:" + Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

export function usePlayerGuardianInfo(uid?: string, playerId?: string) {
  const [notice, setNotice] = useState<{ uid: string; playerId: string; key: string; dismissed: boolean }>();
  useEffect(() => {
    if (!uid || !playerId || auth.currentUser?.uid !== uid) return;
    let live = true;
    void (async () => {
      const { data } = await cloud.httpsCallable("getGuardianWorkoutSms")({ playerId });
      if (!live || data?.status !== "parentRequired") return;
      const key = await playerNoticeKey(uid, playerId);
      let dismissed = false;
      try { dismissed = localStorage.getItem(key) === "1"; } catch { /* Private storage unavailable. */ }
      if (live && auth.currentUser?.uid === uid) setNotice({ uid, playerId, key, dismissed });
    })().catch(() => { /* Optional help must never interrupt the athlete workspace. */ });
    return () => { live = false; };
  }, [uid, playerId]);
  if (!notice || notice.uid !== uid || notice.playerId !== playerId || auth.currentUser?.uid !== uid) return null;
  return {
    dismissed: notice.dismissed,
    dismiss() {
      try { localStorage.setItem(notice.key, "1"); } catch { /* Still dismiss in this session. */ }
      setNotice({ ...notice, dismissed: true });
    },
  };
}
