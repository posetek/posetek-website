import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import FeedPage, { ActivityCard, SharingSettings } from "./FeedPage";
import { createSocialApi, ownerStillHasFeedAccess } from "./api";
import { socialCallableNames } from "./contracts";
import type { SocialActivity, SocialRequests, SocialResponses, SocialCallableName } from "./contracts";
import { accessRevoked, completedVideoReview, moderationActions, commentCountText, formatMeasurement, initials, mergeActivities, openReportAge } from "./model";
import { communityPanel, communityPanelPath, communityPersonPath } from "./navigation";
import { PLAYER_TABS, communityPath, playerTabPath } from "../athlete-portal/player/PlayerShell";

// No test connects to Firebase, reads an account, or performs a network write.
vi.mock("../../lib/firebase", () => ({
  auth: { currentUser: { uid: "user-1" }, onAuthStateChanged: vi.fn(), signOut: vi.fn() },
  cloud: { httpsCallable: vi.fn(() => { throw new Error("Unexpected Firebase call in offline test"); }) },
}));

const activity: SocialActivity = {
  id: "activity-1", playerId: "player-1", authorUid: "user-1", authorName: "Alex Sample",
  teamName: "Example team", title: "Shooting session", subtitle: "2 measured reps",
  kind: "session", occurredAt: 1789603200000,
  metrics: [{ label: "Best", value: 58.4, unit: "mph" }], chart: [53.2, 58.4],
  score: 108.3, partial: false, drill: "shooting", repCount: 2, canViewVideo: true,
  mine: true, audience: "team", hidden: false, kudos: 8, liked: false, comments: 3,
};

const unshared = { audience: "organization", automatic: true, videos: false, shareWorkouts: false } as const;
const consentRequest = { sharingDisclosureVersion: 1, expectedUid: "user-1", expectedSharing: unshared, expectedSharingRevision: null } as const;

function renderPage(path: string): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><FeedPage /></MemoryRouter>);
}

describe("feed offline rendering", () => {
  it("marks capped comment counts without displaying a false zero", () => {
    expect(commentCountText(30, true)).toBe("30+");
    expect(commentCountText(0, true)).toBe("");
    expect(commentCountText(0)).toBe("0");
  });
  it("keeps the live design preview, sample evidence, filters and navigation", () => {
    const html = renderPage("/feed?preview=1");
    expect(html).toContain("Design preview · sample activity · no account changes");
    expect(html).toContain("Jamie Rivera");
    expect(html).toContain("Sam Chen");
    expect(html).toContain("Taylor Brooks");
    expect(html).toContain("58.4 mph");
    expect(html).toContain('aria-label="Activity audience"');
    expect(html).toContain('href="/athlete?view=workouts&amp;preview=1"');
    expect(html.match(/class="social-card"/g)).toHaveLength(3);
    expect(html).not.toContain("Sign out");
  });

  it("does not render sample athlete data on authenticated routes before auth resolves", () => {
    const html = renderPage("/feed?organizationId=club-1");
    expect(html).toContain("Loading your community");
    expect(html).not.toContain("Jamie Rivera");
    expect(html).not.toContain("Sam Chen");
    expect(html).not.toContain("Taylor Brooks");
  });

  it("connection deep links open the people panel", () => {
    const html = renderPage("/feed?preview=1&connect=player-2");
    expect(html).toContain("Stronger connections.");
    expect(html).toContain("Search loaded members by name");
    expect(html).not.toContain('class="social-card"');
  });

  it.each(['', '&panel=people', '&panel=settings'])('keeps shared player chrome throughout Community %s', panel => {
    const html = renderPage(`/feed.html?preview=1${panel}`);
    const navigation = html.match(/<nav class="player-bottom-nav"[\s\S]*?<\/nav>/)?.[0] || '';
    expect(navigation.match(/<a /g)).toHaveLength(4);
    expect(PLAYER_TABS.map(tab => tab.label)).toEqual(['Home', 'Coach', 'Workouts', 'Stats']);
    for (const tab of PLAYER_TABS) expect(navigation).toContain(`>${tab.label}</span>`);
    expect(navigation).not.toContain('>Community</span>');
    // The feed is the Home destination, as in the app.
    expect(navigation.match(/aria-current="page"/g)).toHaveLength(1);
    expect(navigation).toMatch(/aria-current="page"[^>]*>.*?>Home<\/span>/);
    expect(html).toContain('aria-label="Community sections"');
    expect(html).toContain('Find people');
    expect(html).toContain('Sharing settings');
    expect(html).not.toContain('class="social-header"');
    expect(html).not.toContain('class="social-bottom"');
    expect((html.match(/<main /g) || [])).toHaveLength(1);
  });

  it('retains chrome while loading without enabling self-player navigation before authorization', () => {
    const html = renderPage('/feed.html?activity=activity-1&organizationId=club-1');
    const navigation = html.match(/<nav class="player-bottom-nav"[\s\S]*?<\/nav>/)?.[0] || '';
    expect(navigation.match(/aria-disabled="true"/g)).toHaveLength(4);
    expect(html).toContain('Loading your community');
  });

  it('does not expose moderation or a blank panel through an athlete URL', () => {
    const html = renderPage('/feed?preview=1&panel=moderation');
    expect(html).toContain('Better together');
    expect(html).not.toContain('>Reports</span>');
  });

  it("retains athlete-preview warnings and stays within the preview on player tabs", () => {
    const html = renderPage("/feed?preview=1&viewAsPlayerId=player-1&organizationId=club-1");
    expect(html).toContain("Read-only athlete preview");
    expect(html).toContain("Account actions are disabled.");
    expect(html).not.toContain('href="/athlete');
    expect(html).toContain('href="/admin"');
  });

  it("exposes chart evidence and disables writes while viewing another athlete", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/feed?viewAsPlayerId=player-1"]}>
        <ActivityCard activity={activity} organizationId="club-1" preview={false} onChange={() => {}} onPerson={() => {}} />
      </MemoryRouter>,
    );
    expect(html).toContain('aria-label="Last 2 rep results: 53.2, 58.4"');
    expect(html).toContain("108");
    expect(html).toContain("benchmark rating");
    expect(html).toContain('disabled="" aria-pressed="false"');
    expect(html).toContain('<select disabled=""');
    expect(html).toContain("Watch saved rep");
    expect(html).toContain("Hide activity from others");
  });

  it("presents separate workout and video choices before sharing any history", () => {
    const html = renderPage("/feed?preview=1&panel=settings");
    expect(html).toContain("past and future completed workouts");
    expect(html).toContain("accepted connections, including those in other organizations");
    expect(html).toMatch(/<input type="checkbox"\/>Share my workouts and drill results/);
    expect(html).toMatch(/<input type="checkbox" disabled=""\/>Share saved rep videos/);
  });

  it("cannot save opt-in against a server that still returns legacy defaults", () => {
    const html = renderToStaticMarkup(<MemoryRouter><SharingSettings organizationId="club-1" preview={false}
      context={{ uid: "user-1", playerId: "player-1", preferences: { audience: "organization", automatic: true, videos: true } }}
      onSave={() => {}} /></MemoryRouter>);
    expect(html).toContain("sharing settings are unavailable");
    expect(html).not.toContain("<form");
  });

  it.each([false, true])("permits only withdrawal of stored sharing grants when Community is paused (%s)", granted => {
    const html = renderToStaticMarkup(<MemoryRouter><SharingSettings organizationId="club-1" preview={false}
      context={{ uid: "user-1", playerId: "player-1", enabled: false, sharingRevision: "current",
        preferences: { ...unshared, shareWorkouts: granted, videos: granted } }} onSave={() => {}} /></MemoryRouter>);
    expect(html).toContain("Community access is paused.");
    expect(html).toContain('<select disabled="">');
    expect(html).toMatch(/<input type="checkbox" disabled="" checked=""\/>Automatically include/);
    const consent = granted ? 'checked=""' : 'disabled=""';
    expect(html).toContain(`<input type="checkbox" ${consent}/>Share my workouts`);
    expect(html).toContain(`<input type="checkbox" ${consent}/>Share saved rep videos`);
    expect(html).toContain('<button class="social-primary" disabled="">Save preferences');
  });

  it("takes an owner to Sharing settings before they can publish an unshared workout", () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/feed?organizationId=club-1"]}><ActivityCard activity={activity}
      organizationId="club-1" preview={false} onChange={() => {}} onPerson={() => {}} /></MemoryRouter>);
    expect(html).toContain("To share this activity, allow workout sharing");
    expect(html).toContain('href="/feed?organizationId=club-1&amp;panel=settings"');
    expect(html).toContain('<select disabled=""');
  });

  it("shows the saved feed choice and the original iPhone audience on an outdoor activity", () => {
    const run = { ...activity, audience: 'private', outdoorAudience: 'team' } satisfies SocialActivity;
    const html = renderToStaticMarkup(<MemoryRouter><ActivityCard activity={run} organizationId="org"
      preview={false} onChange={() => {}} onPerson={() => {}} /></MemoryRouter>);
    expect(html).toMatch(/<option value="private" selected="">Only me<\/option>/);
    expect(html).toContain("Your iPhone audience is set to Team only.");
    expect(html).toContain("Friends in my organization");
  });

  it.each([true, false])("routes reporting to the right content for an owned or peer activity: %s", mine => {
    const html = renderToStaticMarkup(<MemoryRouter><ActivityCard activity={{ ...activity, mine }}
      organizationId="club-1" preview={false} onChange={() => {}} onPerson={() => {}} /></MemoryRouter>);
    expect(html).toContain(mine ? "Report a comment on this activity" : "Report a problem");
    if (mine) expect(html).not.toContain("Send report");
    else expect(html).toContain("Send report");
  });
  it.each([
    { label: "owner", mine: true, eligible: true, preview: false, search: "", show: true },
    { label: "private or older server", mine: true, eligible: false, preview: false, search: "", show: false },
    { label: "peer", mine: false, eligible: true, preview: false, search: "", show: false },
    { label: "athlete preview", mine: true, eligible: true, preview: false, search: "?viewAsPlayerId=p", show: false },
    { label: "sample", mine: true, eligible: true, preview: true, search: "", show: false },
  ])("shows the recording review disclosure and submission control for $label", ({mine, eligible, preview, search, show}) => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/feed" + search]}>
      <ActivityCard activity={{ ...activity, mine, canSubmitVideoForReview: eligible }} preview={preview} onChange={() => {}} onPerson={() => {}} />
    </MemoryRouter>);
    expect(html.includes("Preview video for review")).toBe(show);
    expect(html).not.toContain("Submit video for review");
    expect(html.includes("let a PoseTek moderator watch it")).toBe(show);
  });
  it("marks reports at the three-day response target and handles unknown receipt times", () => {
    const createdAt = 86_400_000;
    expect(openReportAge(createdAt, createdAt)).toBe("Received less than an hour ago");
    expect(openReportAge(createdAt, createdAt + 72 * 3_600_000 - 1)).toBe("Open for 2 days");
    expect(openReportAge(createdAt, createdAt + 72 * 3_600_000)).toBe("Open for 3 days · 3-day response due");
    expect(openReportAge(Number.NaN)).toBe("Receipt time unavailable");
  });
});

describe('Community route context', () => {
  const scoped = '?viewAsPlayerId=player-1&organizationId=club-1&preview=1&activity=a-1&connect=p-2&extra=retained';
  it('keeps legacy aliases and viewer scope through panel changes and browser history', () => {
    const settings = communityPanelPath('/feed.html', scoped, 'settings');
    expect(settings).toBe('/feed.html?viewAsPlayerId=player-1&organizationId=club-1&preview=1&activity=a-1&connect=p-2&extra=retained&panel=settings');
    expect(communityPanel(settings.split('?')[1])).toBe('settings');
    expect(communityPanel(scoped)).toBe('people');
    expect(communityPanelPath('/feed.html', settings.split('?')[1], 'feed')).toBe('/feed.html?viewAsPlayerId=player-1&organizationId=club-1&preview=1&extra=retained');
    expect(communityPanel('?panel=unknown')).toBe('feed');
  });
  it('opens a selected person without retaining a stale activity or panel', () => {
    const path = communityPersonPath('/feed.html', scoped + '&panel=settings', 'player /3');
    expect(path).toContain('connect=player+%2F3');
    expect(path).toContain('viewAsPlayerId=player-1');
    expect(path).not.toContain('activity=');
    expect(path).not.toContain('panel=');
    expect(communityPanel(path.split('?')[1])).toBe('people');
  });
  it('separates player navigation context from feed deep links and private profile tokens', () => {
    expect(playerTabPath('training', '?preview=1&activity=a-1&connect=p-2&organizationId=club-1', '/feed.html')).toBe('/athlete?view=training&preview=1');
    expect(communityPath('?preview=1&view=training&session=s1&rep=r1&share=private-token')).toBe('/feed?preview=1');
    expect(playerTabPath('feed', '?preview=1&view=training')).toBe('/feed?preview=1');
    expect(playerTabPath('home', scoped, '/feed.html')).toContain('/feed.html?');
    expect(playerTabPath('home', scoped, '/feed.html')).toContain('viewAsPlayerId=player-1');
    expect(playerTabPath('home', scoped, '/feed.html')).not.toContain('/athlete');
  });
});

describe("social callable transport", () => {
  const safetyVersion = "social-safety-v1";
  const check = { checkSocialSafety: true };
  const capability = { data: { uid: "user-1", safetyVersion } };

  it("preserves read payloads and guards writes and moderation with the same contract as mobile", async () => {
    const requests = {
      getSocialContext: { organizationId: "club-1" },
      getSocialFeed: { scope: "friends", cursor: { time: 1234, id: "last" } },
      getSocialActivity: { id: "activity-1" },
      getSocialComments: { id: "activity-1", cursor: { time: 5678, id: "comment-1" } },
      getSocialPeople: { playerId: "player-1", cursor: "player-2" },
      getSocialMedia: { id: "activity-1", repId: "rep-1" },
      getSocialAdminDirectory: { organizationId: "club-1" },
      setSocialKudos: { id: "activity-1", liked: true },
      saveSocialComment: { id: "activity-1", commentId: "uuid-1", text: "Great session!" },
      setSocialVisibility: { id: "activity-1", audience: "friends", hidden: false, sharingDisclosureVersion: 1, expectedSharingRevision: "current" },
      socialConnection: { playerId: "player-2", action: "accept" },
      saveSocialPreferences: { ...unshared, ...consentRequest, audience: "team", shareWorkouts: true },
      reportSocialActivity: { id: "activity-1", commentId: "comment-3", reason: "Please review", submissionId: "00000000-0000-4000-8000-000000000003" },
      moderateSocialActivity: { id: "activity-1", hidden: true },
    } satisfies SocialRequests;
    const payload = { ok: true, safetyVersion };
    const invoke = vi.fn(async (data: unknown) =>
      (data as typeof check).checkSocialSafety ? capability : { data: payload });
    const httpsCallable = vi.fn(() => invoke);
    const api = createSocialApi({ httpsCallable });
    for (const name of socialCallableNames) {
      expect(await api(name, requests[name])).toBe(payload);
      expect(httpsCallable).toHaveBeenLastCalledWith(name);
      if (name.startsWith("get")) expect(invoke).toHaveBeenLastCalledWith(requests[name]);
      else {
        expect(httpsCallable.mock.calls.at(-2)).toEqual(["getSocialContext"]);
        expect(invoke.mock.calls.slice(-2)).toEqual([[check], [{ safetyVersion, expectedUid: "user-1", request: requests[name] }]]);
      }
    }
    expect(httpsCallable).toHaveBeenCalledTimes(21);
  });

  it("rejects every mutation for athlete previews before contacting the backend", async () => {
    const httpsCallable = vi.fn();
    const api = createSocialApi({ httpsCallable });
    const requests = {
      setSocialKudos: { id: "activity-1", liked: true },
      saveSocialComment: { id: "activity-1", commentId: "uuid-1", remove: true },
      setSocialVisibility: { id: "activity-1", audience: "private", hidden: true },
      socialConnection: { playerId: "player-2", action: "block" },
      saveSocialPreferences: { ...unshared, ...consentRequest, audience: "private", automatic: false },
      reportSocialActivity: { id: "activity-1", reason: "Please review" },
      moderateSocialActivity: { id: "activity-1", hidden: true },
    } satisfies Partial<SocialRequests>;
    for (const name of Object.keys(requests) as (keyof typeof requests)[]) {
      await expect(api(name, { ...requests[name], viewAsPlayerId: "player-1" })).rejects.toThrow("read-only");
    }
    expect(httpsCallable).not.toHaveBeenCalled();
  });

  it.each([{}, { uid: "user-1" }, { safetyVersion, uid: "another" }])("withholds the report on a stale capability or wrong account %o", async data => {
    const invoke = vi.fn(async () => ({ data }));
    const api = createSocialApi({ httpsCallable: () => invoke });
    await expect(api("reportSocialActivity", { id: "post", commentId: "comment", reason: "Report" })).rejects.toThrow("unavailable");
    expect(invoke).toHaveBeenCalledExactlyOnceWith(check);
  });

  it.each([{ ok: true }, { ok: false, safetyVersion }])("does not confirm a missing or legacy acknowledgement %o", async data => {
    const invoke = vi.fn().mockResolvedValueOnce(capability).mockResolvedValueOnce({ data });
    const api = createSocialApi({ httpsCallable: () => invoke });
    await expect(api("reportSocialActivity", { id: "post", commentId: "comment", reason: "Report" })).rejects.toThrow("did not confirm");
  });

  it("binds video submissions to the owner and preview, and blocks athlete preview access to moderation", async () => {
    const proof = { repId: "rep", expiresAt: 1000, previewToken: "exact-object" };
    const invoke = vi.fn().mockResolvedValueOnce(capability)
      .mockResolvedValueOnce({ data: { ...proof, url: "https://example.test/clip", safetyVersion } })
      .mockResolvedValueOnce(capability).mockResolvedValueOnce({ data: { status: "pending", safetyVersion } });
    const api = createSocialApi({ httpsCallable: () => invoke });
    const preview = { id: activity.id, action: "previewForReview", expectedUid: "user-1" } as const;
    const submit = { ...preview, action: "submitForReview", ...proof } as const;
    await expect(api("getSocialMedia", { ...preview, expectedUid: "another" })).rejects.toThrow("account changed");
    await expect(api("getSocialMedia", { ...submit, viewAsPlayerId: "athlete" })).rejects.toThrow("read-only");
    await expect(api("getSocialMedia", { ...preview, viewAsPlayerId: "athlete" })).rejects.toThrow("read-only");
    await expect(api("moderateSocialActivity", { viewAsPlayerId: "athlete" })).rejects.toThrow("read-only");
    expect(invoke).not.toHaveBeenCalled();
    await expect(api("getSocialMedia", preview)).resolves.toMatchObject(proof);
    await expect(api("getSocialMedia", submit)).resolves.toMatchObject({ status: "pending" });
    expect(invoke.mock.calls).toEqual([[check], [{ safetyVersion, expectedUid: "user-1", request: preview }], [check], [{ safetyVersion, expectedUid: "user-1", request: submit }]]);
  });

  it("keeps preview reads available to server authorization", async () => {
    const result: SocialResponses["getSocialActivity"] = activity;
    const invoke = vi.fn(async () => ({ data: result }));
    const api = createSocialApi({ httpsCallable: () => invoke });
    const request = { id: activity.id, viewAsPlayerId: "player-1" };
    expect(await api("getSocialActivity", request)).toBe(result);
    expect(invoke).toHaveBeenCalledExactlyOnceWith(request);
  });

  it("propagates permission and availability failures to the UI", async () => {
    const denied = new Error("This activity is no longer available to you.");
    const api = createSocialApi({ httpsCallable: () => async () => { throw denied; } });
    await expect(api("getSocialActivity", { id: "gone" })).rejects.toBe(denied);
  });

  it("documents every callable used by the recovered UI with no deployed runtime dependency", () => {
    const source = readFileSync(new URL("./FeedPage.jsx", import.meta.url), "utf8");
    const used = [...new Set([...source.matchAll(/callSocial\((["'`])([^"'`]+)\1/g)].map(match => match[2]))].sort();
    expect(used).toEqual([...socialCallableNames].sort());
    expect(source).not.toMatch(/from ["'](?:https?:|.*(?:index-|firebase-|rolldown-runtime-))/);
    const names: SocialCallableName[] = [...socialCallableNames];
    expect(names).toHaveLength(14);
  });
});

describe("moderation decisions", () => {
  it("uses the actions for each report, including an empty list and two independent decisions", () => {
    const report = { resolved: true, resolution: "hide", targetUid: "target" } as const;
    expect(moderationActions({ ...report, availableActions: [] })).toEqual([]);
    expect(moderationActions({ ...report, availableActions: ["restore", "suspend"] })).toEqual(["restore", "suspend"]);
    expect(moderationActions({ ...report, resolution: "suspend", availableActions: ["restore", "resume"] })).toEqual(["restore", "resume"]);
    expect(moderationActions({ ...report, resolution: "suspend", availableActions: ["hide", "removeComment", "resume"] })).toEqual(["hide", "resume"]);
    expect(moderationActions({ ...report, commentId: "c", availableActions: ["hide", "removeComment"] })).toEqual(["removeComment"]);
  });

  it("keeps the previous queue usable and never restores a permanently deleted comment", () => {
    const comment = { resolved: true, commentId: "c", targetUid: "target" };
    expect(moderationActions({ ...comment, resolved: false })).toEqual(["removeComment", "dismiss", "suspend"]);
    expect(moderationActions({ resolved: false })).toEqual(["hide", "dismiss"]);
    expect(moderationActions({ ...comment, resolution: "removeComment" })).toEqual(["restore"]);
    expect(moderationActions({ ...comment, resolution: "suspend" })).toEqual(["resume"]);
    expect(moderationActions({ ...comment, resolution: "commentDeleted" })).toEqual([]);
    expect(moderationActions({ ...comment, resolution: "commentDeleted", availableActions: ["restore", "resume"] })).toEqual(["resume"]);
  });

  it("requires coverage of the entire clip with sound, including before the final playback event", () => {
    const ranges = (...parts: [number, number][]) => ({
      length: parts.length, start: (index: number) => parts[index][0], end: (index: number) => parts[index][1],
    });
    const video = { duration: 10, played: ranges([0, 10]), muted: false, volume: 1 };
    expect(completedVideoReview(video, false)).toBe(true);
    expect(completedVideoReview(video, true)).toBe(false);
    for (const invalid of [
      { muted: true }, { volume: 0 }, { duration: NaN }, { duration: 0 },
      { played: ranges() }, { played: ranges([8, 10]) }, { played: ranges([0, 8]) },
      { played: ranges([0, 1], [9, 10]) },
    ]) expect(completedVideoReview({ ...video, ...invalid }, false)).toBe(false);
  });

  it("limits owner preview denials to one card only after confirming the same active viewer", async () => {
    const denied = { code: "functions/permission-denied" };
    const invoke = vi.fn().mockResolvedValueOnce({ data: { uid: "user-1", enabled: true } })
      .mockResolvedValueOnce({ data: { uid: "user-1", enabled: false } })
      .mockResolvedValueOnce({ data: { uid: "other", enabled: true } })
      .mockRejectedValueOnce(new Error("Offline"));
    const api = createSocialApi({ httpsCallable: () => invoke });
    const check = (error: unknown) => ownerStillHasFeedAccess(error, "user-1", "club", api);
    expect(await check({ code: "functions/unauthenticated" })).toBe(false);
    expect(await check({ code: "functions/failed-precondition" })).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
    expect(await check(denied)).toBe(true);
    expect(invoke).toHaveBeenCalledExactlyOnceWith({ organizationId: "club" });
    for (let i = 0; i < 3; i++) expect(await check(denied)).toBe(false);
  });

  it("keeps stale review errors local and still clears data on lost access", () => {
    const stale = { code: "functions/failed-precondition" };
    expect(accessRevoked(stale, "review")).toBe(false);
    expect(accessRevoked(stale, "feed")).toBe(true);
    for (const code of ["functions/permission-denied", "functions/unauthenticated"]) {
      expect(accessRevoked({ code }, "review")).toBe(true);
    }
  });
});

describe("feed presentation and pagination", () => {
  it("clears cards on denied access but keeps drafts on retryable failures", () => {
    for (const code of ["functions/permission-denied", "unauthenticated", "FAILED_PRECONDITION"]) {
      expect(accessRevoked({ code })).toBe(true);
    }
    for (const code of ["functions/unavailable", "deadline-exceeded", "aborted", "resource-exhausted"]) {
      expect(accessRevoked({ code })).toBe(false);
    }
  });

  it("preserves integer counts and measurement-specific precision", () => {
    expect(formatMeasurement(12, "")).toBe("12");
    expect(formatMeasurement(58.46, "mph")).toBe("58.5 mph");
    expect(formatMeasurement(3.456, "s")).toBe("3.46 s");
  });

  it("merges overlapping pages without duplicates or discarding refreshed card counts", () => {
    const old = [{ id: "one", kudos: 1 }, { id: "two", kudos: 2 }];
    const next = [{ id: "two", kudos: 3 }, { id: "three", kudos: 4 }];
    expect(mergeActivities(old, next)).toEqual([old[0], next[0], next[1]]);
    expect(old[1].kudos).toBe(2);
  });

  it("uses at most two name initials and accepts extra whitespace", () => {
    expect(initials("  Alex   Morgan  Sample ")).toBe("AM");
    expect(initials("You")).toBe("Y");
    expect(initials("")).toBe("");
  });
});
