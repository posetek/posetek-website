// This isolated page never loads the player application, analytics or a login.
const endpoint = "https://us-central1-kickai-69dd0.cloudfunctions.net/parentReminderVerification";
const origin = "https://posetek.net";
const version = "guardian-phone-sms-v1";
const key = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const unavailable = "This link is unavailable. Please ask the player to open a new link or contact team staff.";
const steps = { sendCode: "Send code", verifyCode: "Verify code", request: "Request reminders", withdraw: "Withdraw reminders" };

export function takeToken(win) {
  const { origin: host, pathname, hash, search } = win.location;
  win.history.replaceState(null, "", pathname);
  if (host !== origin || pathname !== "/team-reminders/verify/" || search || win.top !== win.self) return;
  const token = hash.slice(1);
  return key(token) ? token : undefined;
}

export async function post(data, signal) {
  const response = await fetch(endpoint, {
    method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
    referrerPolicy: "no-referrer", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }), signal,
  });
  if (!response.ok) throw new Error("Unavailable");
  return (await response.json()).result;
}

// The token, verification challenge and proof live only for this page visit.
// A second click cannot trigger a parallel request or advance an earlier step.
export function flow(token, disclosure, call = post) {
  let step = "open", challenge, proof, active, manageOnly = false;
  function close() {
    step = "closed";
    token = challenge = proof = undefined;
    active?.abort();
  }
  async function submit(input = {}) {
    const action = step;
    if (!key(token) || active || action === "closed") throw new Error("Unavailable");
    const data = { token, action };
    if (action === "sendCode") {
      const mobile = input.mobile?.trim();
      if (!mobile || !/^\+?[0-9 ().-]+$/.test(mobile) ||
        !/^1?[2-9]\d{2}[2-9]\d{6}$/.test(mobile.replace(/\D/g, "")) || input.codeConsent !== "on") throw new Error("Check number");
      Object.assign(data, { mobile, codeConsent: true });
    } else if (action === "verifyCode") {
      if (!/^\d{6}$/.test(input.code || "")) throw new Error("Check code");
      Object.assign(data, { challenge, code: input.code });
    } else if (action === "withdraw") {
      if (!manageOnly || input.confirmWithdrawal !== "on") throw new Error("Confirm withdrawal");
      data.proof = proof;
    } else if (action === "request") {
      const guardianName = input.guardianName?.trim();
      if (!guardianName || guardianName.length > 100 || !["parent", "legalGuardian"].includes(input.relationship)
        || input.agreed !== "on" || input.privacyAcknowledged !== "on") throw new Error("Check details");
      Object.assign(data, { proof, guardianName, relationship: input.relationship,
        disclosureVersion: version, agreed: true, privacyAcknowledged: true });
    }
    active = new AbortController();
    const timeout = setTimeout(() => active.abort(), 25_000);
    try {
      const result = await call(data, active.signal);
      if (active.signal.aborted || step !== action) throw new Error("Unavailable");
      if (action === "open" && result?.status === "available" && result.disclosureVersion === version
        && result.disclosure === disclosure && result.termsUrl === origin + "/team-reminders/terms/"
        && result.privacyUrl === origin + "/team-reminders/privacy/"
        && result.organizationName?.trim() && result.teamName?.trim()) {
        if (result.manageOnly !== undefined && typeof result.manageOnly !== "boolean") throw new Error("Unavailable");
        manageOnly = result.manageOnly === true;
        step = "sendCode";
        return { step, team: result.organizationName + " · " + result.teamName };
      }
      if (action === "sendCode" && result?.status === "codeSent" && key(result.challenge)) {
        challenge = result.challenge;
        step = "verifyCode";
      } else if (action === "verifyCode" && result?.status === "verified" && key(result.proof)) {
        proof = result.proof;
        challenge = undefined;
        step = manageOnly ? "withdraw" : "request";
      } else if ((action === "request" && result?.status === "pending")
        || (action === "withdraw" && result?.status === "revoked")) {
        close();
      } else throw new Error("Unavailable");
      return { step };
    } finally {
      clearTimeout(timeout);
      active = undefined;
    }
  }
  return { submit, close };
}

function start() {
  const el = id => document.getElementById(id);
  let session;
  try {
    session = flow(takeToken(window), el("disclosure").textContent);
  } catch {
    el("notice").textContent = unavailable;
    return;
  }
  const form = document.querySelector("form");
  const submit = form.querySelector("button[type=submit]");
  let step = "open", busy = false;
  const expiry = setTimeout(() => finish(unavailable), 15 * 60_000);
  function finish(message) {
    step = "closed";
    session.close();
    clearTimeout(expiry);
    form.reset();
    form.remove();
    el("team").textContent = "";
    el("notice").textContent = message;
  }
  window.addEventListener("pagehide", () => finish(unavailable), { once: true });
  el("skip").addEventListener("click", () => finish("No changes made. You can close this page."));
  async function advance(event) {
    event?.preventDefault();
    if (busy || step === "closed") return;
    const input = Object.fromEntries(new FormData(form));
    busy = true;
    submit.disabled = el("skip").disabled = true;
    el("error").textContent = "";
    if (event) el(step).disabled = true;
    try {
      const next = await session.submit(input);
      if (next.step === "closed") {
        finish(step === "withdraw" ? "Reminders withdrawn. You can close this page." : "Request received. Staff will review it before reminders can start. You can close this page.");
        return;
      }
      if (next.team) el("team").textContent = next.team;
      el("notice").textContent = "";
      step = next.step;
      form.reset();
      for (const id of Object.keys(steps)) el(id).hidden = el(id).disabled = id !== step;
      submit.textContent = steps[step];
      form.hidden = false;
      el(step).querySelector("legend").focus();
    } catch {
      if (step === "open") finish(unavailable);
      else if (step !== "closed") {
        el(step).disabled = false;
        el("error").textContent = step === "verifyCode"
          ? "We couldn’t verify the code. Check it or ask for a new link."
          : "We couldn’t confirm this step. Check the details or contact team staff.";
      }
    } finally {
      busy = false;
      if (step !== "closed") submit.disabled = el("skip").disabled = false;
    }
  }
  form.addEventListener("submit", advance);
  void advance();
}

if (typeof document !== "undefined") start();
