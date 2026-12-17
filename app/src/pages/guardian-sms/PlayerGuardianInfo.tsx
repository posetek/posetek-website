import { useEffect, useRef, useState } from "react";
import type { PlayerNotice } from "./usePlayerGuardianInfo";
import type { privateLink } from "./playerSetup";
import "./player-guardian.css";

type Link = NonNullable<ReturnType<typeof privateLink>>;

function ParentCode({ link, close }: { link: Link; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void import("qrcode").then(encoder => {
      if (live && canvas.current) return encoder.default.toCanvas(canvas.current, link.url, { width: 280, margin: 4 });
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [link]);

  return <>
    <p>Ask your parent or legal guardian to scan this code with their phone. Keep it private. It expires at{" "}
      {new Date(link.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
    {!failed && <canvas ref={canvas} role="img" aria-label="Private QR code for your parent" />}
    {failed && <p role="status">Couldn’t draw the QR code. Try again from Account settings.</p>}
    <div className="pg-actions">
      {typeof navigator !== "undefined" && typeof navigator.share === "function" &&
        <button type="button" onClick={() => {
          if (Date.now() < link.expiresAt) void navigator.share({ title: "PoseTek parent reminders", url: link.url }).catch(() => {});
        }}>Share private link</button>}
      <button type="button" className="text-button" onClick={close}>Done</button>
    </div>
  </>;
}

export function PlayerGuardianInfo({ notice, settings = false }: { notice: PlayerNotice; settings?: boolean }) {
  const { setup } = notice;
  const manage = setup.status === "pending" || setup.status === "approved";
  const [handoff, setLink] = useState<(Link & { scopeToken: string })>();
  const link = "scopeToken" in setup && handoff?.scopeToken === setup.scopeToken ? handoff : undefined;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!link) return;
    const clear = () => setLink(undefined);
    const timer = setTimeout(() => {
      clear();
      setMessage("That link expired. You can create another one.");
    }, Math.max(0, link.expiresAt - Date.now()));
    const hide = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", clear);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", clear);
    };
  }, [link]);

  async function choose(action: "create" | "skip") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const next = await notice.choose(action);
      if (action === "create") {
        if (!next) throw new Error("Unavailable");
        if (document.visibilityState === "visible") setLink(next);
      }
    } catch {
      if (action === "skip") notice.dismiss();
      else setMessage("Setup is unavailable. Refresh the page or ask team staff for help.");
    } finally {
      setBusy(false);
    }
  }

  return <aside className="v4-card player-guardian ph-no-capture" data-clarity-mask="true">
    <h2>Workout reminders for parents</h2>
    {setup.status === "linkedHelp" && <>
      <p>Only a parent or legal guardian can choose text reminders. Ask PoseTek staff for a parent invitation code. Your parent can link your profile in the app, verify their email and sign in at posetek.net/signin with their own account.</p>
      {!settings && <button type="button" className="text-button" onClick={notice.dismiss}>Got it</button>}
    </>}
    {setup.status === "pending" && <p>Your parent’s request is awaiting staff review.</p>}
    {setup.status === "approved" && <p>Your parent’s reminder request is approved.</p>}
    {manage && <p>Your parent can reply STOP to a reminder or contact team staff to withdraw.</p>}
    {setup.status === "needsReview" && <p>Ask team staff to check your parent’s contact information.</p>}
    {"scopeToken" in setup && <>
      <p>{setup.organizationName} · {setup.teamName} · Parent phone ending in {setup.last4}</p>
      {link ? <ParentCode link={link} close={() => { setLink(undefined); if (!settings) notice.dismiss(); }} /> : <>
        <p>{manage
          ? "Your parent can scan a private code and verify their number to withdraw this request."
          : "Only your parent or legal guardian can choose optional workout texts."} The link expires in 15 minutes. Creating it sends no text and gives no access to player records.</p>
        <div className="pg-actions">
          <button type="button" disabled={busy} onClick={() => void choose("create")}>{manage ? "Manage parent reminders" : "Show parent QR code"}</button>
          {!settings && !manage && <button type="button" className="text-button" disabled={busy}
            onClick={() => void choose("skip")}>Skip for now</button>}
        </div>
        <p>{settings ? "Creating a new link replaces your previous one." : "You can return to this in Account settings."}</p>
      </>}
      {message && <p role="status">{message}</p>}
    </>}
  </aside>;
}
