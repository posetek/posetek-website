import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { POLICY_CONTACT_EMAIL, POLICY_SECTIONS } from "../privacy/privacy-sections";
import SupportPage from "./SupportPage";
import { SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_QUESTIONS } from "./support-content";

const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/support"]}><SupportPage /></MemoryRouter>);

describe("support page", () => {
  it("gives App Review an easy way to contact us, matching the privacy policy's address", () => {
    expect(SUPPORT_EMAIL).toBe(POLICY_CONTACT_EMAIL);
    expect(html).toContain(`href="${SUPPORT_MAILTO.replace(/&/g, "&amp;")}"`);
    expect(html).toContain(`Email ${SUPPORT_EMAIL}`);
    expect(html).toContain("PoseTek Inc.");
  });

  it("answers every listed question once under a stable anchor", () => {
    expect(new Set(SUPPORT_QUESTIONS.map(entry => entry.id)).size).toBe(SUPPORT_QUESTIONS.length);
    const rendered = [...html.matchAll(/<div class="question" id="([^"]+)"/g)].map(match => match[1]);
    expect(rendered).toEqual(SUPPORT_QUESTIONS.map(entry => entry.id));
    for (const anchor of [...html.matchAll(/href="#([^"]+)"/g)].map(match => match[1])) expect(html).toContain(`id="${anchor}"`);
  });

  it("deep-links only to privacy policy sections that exist", () => {
    const targets = [...html.matchAll(/href="\/privacy#([^"]+)"/g)].map(match => match[1]);
    expect(targets.length).toBeGreaterThanOrEqual(3);
    const sections = new Set<string>(POLICY_SECTIONS.map(section => section.id));
    for (const target of targets) expect(sections.has(target)).toBe(true);
  });

  it("explains account deletion, which App Review asks for", () => {
    const answer = html.slice(html.indexOf('id="delete-account"'), html.indexOf('id="parents"'));
    expect(answer).toContain("Account settings → Delete account");
    expect(answer).toContain("no support email is required");
    expect(answer).toContain("Deletion is permanent");
    for (const text of ["Account menu (the initials button) → Account settings → Delete account", "AI conversations and memories",
      "community feed posts and comments", "about a day after you confirm", "Our policy is to complete deletion within 30 days"])
      expect(answer).toContain(text);
  });
  it("gives native consent routes without conflating withdrawal, media and account deletion", () => {
    for (const text of ["Account settings → AI sharing", "retry when connected", "Drill Settings",
      "off by default", "including queued media", "Diagnostic logs still send", "it is not account deletion",
      "does not delete their players’ accounts or recordings"]) expect(html).toContain(text);
  });

  it("directs parents to their own invitation", () => {
    expect(html).toContain("select Parent on the Create Account screen");
    expect(html).toContain("enter your parent code or link");
  });

  it("directs parents to email for their own deletion while the in-app option is held", () => {
    const email = `<a href="${SUPPORT_MAILTO}">${SUPPORT_EMAIL}</a>`;
    const answer = html.match(/<p>To delete your own parent login[\s\S]*?<\/p>/)?.[0] ?? "";
    for (const text of [`email ${email} from the email address on your parent account`,
      "This deletes your parent login and links to your children",
      "tell us whether to keep or delete their profile, recordings, results and training history",
      "Keeping the profile leaves your family without direct access",
      "Children with their own login or another linked parent keep their profiles",
      "Do not email identity documents or your child’s training records."]) expect(answer).toContain(text);
    expect(answer).not.toMatch(/receipt|in the (iPhone )?app|Account settings/i);
    const parents = html.slice(html.indexOf('id="parents"'));
    expect(parents).toContain("To delete your own parent account, email us from the email address on that account.");
    expect(html).not.toContain("Delete parent account");
  });

  it("explains how to report an AI Coach reply", () => {
    expect(html).toContain("Report response below the completed reply");
  });

  it("keeps the parent deletion exception consistent with the child’s account options", () => {
    const parents = html.slice(html.indexOf('id="parents"'));
    expect(parents).toContain("only linked parent, the child has no login and you choose to delete that profile");
    expect(parents).toContain("Children with their own login or another linked parent keep their profiles");
  });

  it("explains how to withdraw the Apple speech choice", () => {
    expect(html).toContain("Account settings → Stop sharing audio with Apple");
    expect(html).toContain("your account on this device");
  });

  it("describes the owner-only AI restriction without a staff exception", () => {
    const answer = html.slice(html.indexOf('id="ai-sharing"'), html.indexOf('id="diagnostic-media"'));
    expect(answer).toContain("AI-sharing permission covers your own athlete profile only.");
    expect(answer).toContain("AI for another athlete is temporarily unavailable to coaches, club administrators, PoseTek staff and linked parents or guardians.");
    expect(answer).not.toContain("Verified PoseTek staff administrators may use AI features");
  });

  it("explains workout and video opt-in, outdoor audience controls and Community reporting", () => {
    expect(html).toContain('href="/feed?panel=settings"');
    expect(html).toContain("Sharing saved rep videos with that audience is a separate choice");
    expect(html).toContain("Submit video for review");
    expect(html).toContain("Your audience can see it only after approval");
    expect(html).toContain("When your organization has outdoor sharing enabled");
    expect(html).toContain("Choose Only me to withdraw an existing share");
    expect(html).toContain("turn off Share future GPS activities with my organization");
    expect(html).toContain("People &amp; friends and select Block");
    expect(html).toContain("Report comment beside the comment");
    expect(html).toContain("On your own post, choose Report a comment on this activity");
  });
});
