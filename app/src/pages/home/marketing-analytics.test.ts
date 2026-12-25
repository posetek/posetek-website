import { afterEach, describe, expect, it, vi } from "vitest";
import { filterMarketingEvent } from "./marketing-analytics";
import { isMarketingAction } from "./marketing-events";

function browse(url: string, browser: Record<string, unknown> = {}, preference = "accepted") {
  vi.stubGlobal("location", new URL(url));
  vi.stubGlobal("navigator", browser);
  vi.stubGlobal("localStorage", { getItem: () => preference });
}

afterEach(() => vi.unstubAllGlobals());

describe("public marketing analytics", () => {
  it("retains allowed campaign attribution while removing submitted data and arbitrary URLs", () => {
    const page = "https://posetek.net/coaches/?utm_source=meta&utm_campaign=Winter+Clubs&email=example%40example.invalid&fbclid=person-123#private";
    browse(page);
    const result = filterMarketingEvent({
      uuid: "event-fixture", event: "marketing_coaches_enquiry_submitted",
      $set: { email: "example@example.invalid" },
      properties: {
        token: "phc_fixture", distinct_id: "anonymous", $session_id: "session", $current_url: page,
        $referrer: "https://example.com/signed-in?token=secret", $email: "example@example.invalid",
        fbclid: "person-123", placement: "contact", $elements: [{ text: "example@example.invalid" }],
      },
    });
    expect(result).not.toHaveProperty("$set");
    expect(result?.properties).toEqual({
      token: "phc_fixture", distinct_id: "anonymous", $session_id: "session", $current_url: "https://posetek.net/coaches?utm_source=meta&utm_campaign=Winter+Clubs",
      $pathname: "/coaches", $referrer: "https://example.com", $process_person_profile: false, $geoip_disable: true,
      marketing_page: "coaches", utm_source: "meta", utm_campaign: "Winter Clubs", placement: "contact",
    });
  });

  it("blocks person, recording and unknown interaction events", () => {
    browse("https://posetek.net/");
    for (const event of ["$identify", "$snapshot", "marketing_unknown", "marketing_performance_test_selected"]) {
      expect(filterMarketingEvent({ uuid: "event-fixture", event, properties: { selection: "user-supplied" } })).toBeNull();
    }
    expect(isMarketingAction("tab_selected", "performance_tests")).toBe(true);
    browse("https://posetek.net/performance-tests/?utm_source=campaign");
    const visit = filterMarketingEvent({ uuid: "event-fixture", event: "$pageview", properties: {} });
    expect(visit?.properties).toMatchObject({ marketing_page: "performance_tests", utm_source: "campaign" });
    expect(isMarketingAction("constructor", "coaches")).toBe(false);
    for (const selection of ["tests", "technique", "ball-mastery", "how-it-works"]) {
      expect(isMarketingAction("performance_station_selected", selection)).toBe(true);
    }
    for (const selection of ["toeTaps", "control", "rolls", "lab_shooting", "lab_passing", "lab_dribbling"]) {
      expect(isMarketingAction("performance_test_selected", selection)).toBe(true);
    }
  });

  it("honors browser privacy signals, declined preferences, and the public route boundary", () => {
    for (const [route, browser, preference] of [
      ["/", { globalPrivacyControl: true }, "accepted"],
      ["/coaches", { doNotTrack: "1" }, "accepted"],
      ["/app/", {}, "declined"],
      ["/report", {}, "accepted"],
      ["/signin", {}, "accepted"],
      ["/privacy", {}, "accepted"],
    ] as const) {
      browse("https://posetek.net" + route, browser, preference);
      expect(filterMarketingEvent({ uuid: "event-fixture", event: "$pageview", properties: {} })).toBeNull();
    }
  });

  it("drops email-like campaign and referrer value injection", () => {
    browse("https://posetek.net/app/?utm_source=person%40example.invalid");
    const result = filterMarketingEvent({
      uuid: "event-fixture", event: "$pageview",
      properties: { $referrer: "javascript:alert(1)", utm_campaign: "call me@example.invalid", $referring_domain: "person@example.invalid" },
    });
    expect(result?.properties?.$current_url).toBe("https://posetek.net/app");
    expect(result?.properties).not.toHaveProperty("utm_source");
    expect(result?.properties).not.toHaveProperty("utm_campaign");
    expect(result?.properties).not.toHaveProperty("$referrer");
    expect(result?.properties).not.toHaveProperty("$referring_domain");
  });
});
