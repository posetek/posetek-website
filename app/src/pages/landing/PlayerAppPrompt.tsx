import { useEffect, useRef, useState } from "react";
import { appStoreQrImage, appStoreUrl } from "./player-app-store";

export function AppStoreQr() {
  const [qr, setQr] = useState("");

  useEffect(() => {
    // A computer can hand off to a phone without a third-party QR service.
    if (!window.matchMedia("(min-width: 768px) and (pointer: fine)").matches) return;
    let active = true;
    void appStoreQrImage().then(image => { if (active) setQr(image); })
      .catch(() => { /* The direct link and web account remain available. */ });
    return () => { active = false; };
  }, []);

  return qr ? <figure>
    <img src={qr} width="148" height="148" alt="PoseTek on the App Store" />
    <figcaption>Scan with your iPhone camera</figcaption>
  </figure> : null;
}

export default function PlayerAppPrompt({ accountCreated, onContinue }: {
  accountCreated: boolean;
  onContinue: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Get the PoseTek app";
    heading.current?.focus();
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <main className="pt-landing player-app-prompt">
      <section className="login-card" aria-labelledby="player-app-title">
        <img className="player-app-icon" src="/apple-touch-icon.png" width="64" height="64" alt="" />
        <p className="login-kicker">{accountCreated ? "Account created" : "Signed in"}</p>
        <h1 className="modal-title" id="player-app-title" ref={heading} tabIndex={-1}>Get the PoseTek app</h1>
        <p className="login-support">
          On your iPhone, log in with the same email and password you used here.
          {accountCreated && " You won’t need your player code again."}
        </p>
        <AppStoreQr />
        <div className="existing-session">
          <a className="submit-btn" href={appStoreUrl} target="_blank" rel="noopener noreferrer">Download on the App Store</a>
          <button className="secondary-action" type="button" onClick={onContinue}>Continue on the web</button>
        </div>
        {accountCreated && <p className="login-support">Check your inbox for the verification email.</p>}
      </section>
    </main>
  );
}
