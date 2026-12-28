// Run after publishing the Coaches page. Dry-run unless --apply is explicit.
// Netlify API guide: https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api/#hooks
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const site_id = "b1ccf990-286c-4367-bb67-ca0d9ea2a020";
const recipients = ["nolanj@posetek.net", "dylank@posetek.net"];
const event = "submission_created";
const formName = "club-interest";
const production = "https://posetek.net/coaches/";

function api(operation, params) {
  const raw = execFileSync("netlify", ["api", operation, "--data", JSON.stringify(params)], {
    encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(raw);
}

export async function configureClubAlerts({ apply = false, request = fetch, call = api } = {}) {
  const response = await request(production, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !/^https:\/\/posetek\.net\/coaches\/?$/.test(response.url)) {
    throw new Error("Could not verify the production Coaches page.");
  }
  // Form detection on previews alone must never activate this subscription.
  const forms = (await response.text()).match(/<form\b[^>]*>[\s\S]*?<\/form>/gi) ?? [];
  // Netlify can rewrite the hidden form and its injected input with single quotes.
  const registered = forms.some(form => /<form\b[^>]*\sid=(["'])club-interest\1/.test(form)
    && /<input\b(?=[^>]*\sname=(["'])form-name\1)(?=[^>]*\svalue=(["'])club-interest\2)[^>]*>/.test(form));
  if (!registered) return ["Waiting for the production Coaches form."];
  const matches = call("listSiteForms", { site_id }).filter(form => form.name === formName);
  const id = matches[0]?.id;
  if (matches.length !== 1 || typeof id !== "string" || !id.trim()) {
    throw new Error("Expected one registered Coaches form with a valid ID.");
  }
  const scoped = { site_id, form_id: id, event };
  const read = () => call("listHooksBySiteId", scoped);
  const find = (hooks, email) => hooks.filter(hook => hook.type === "email" && hook.event === event
    && hook.data?.email?.toLowerCase() === email && (!hook.form_id || hook.form_id === id));
  const messages = [];
  const pending = [];
  for (const email of recipients) {
    const existing = find(read(), email);
    if (!existing.length && !apply) {
      messages.push("Would add Coaches alerts for " + email);
      continue;
    }
    if (!existing.length) {
      call("createHookBySiteId", { site_id, body: { ...scoped, type: "email", data: { email } } });
    }
    const confirmed = existing.length ? existing : find(read(), email);
    if (confirmed.length !== 1 || confirmed[0].disabled || confirmed[0].verified === false) {
      pending.push(email);
      continue;
    }
    messages.push("Coaches notification configured for " + email + ". Check recipient confirmation before relying on delivery.");
  }
  if (pending.length) {
    throw new Error("Check the Coaches notification and recipient confirmation for " + pending.join(", "));
  }
  return messages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--apply")) {
    throw new Error("Usage: node scripts/club-alerts.mjs [--apply]");
  }
  for (const status of await configureClubAlerts({ apply: args[0] === "--apply" })) console.log(status);
}
