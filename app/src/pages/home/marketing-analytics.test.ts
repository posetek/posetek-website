import { afterEach, describe, expect, it, vi } from "vitest";
import { filterMarketingEvent, installMarketingAnalytics } from "./marketing-analytics";
import { isMarketingAction, reportEnquirySubmitted } from "./marketing-events";

const capture = vi.hoisted(() => vi.fn());
vi.mock("posthog-js", () => ({
  default: { init: vi.fn(), capture, opt_out_capturing: vi.fn(), set_config: vi.fn() },
}));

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
    expect(isMarketingAction("performance_station_viewed", "tests")).toBe(false);
    expect(isMarketingAction("performance_station_selected", "tests")).toBe(false);
    for (const selection of ["toeTaps", "control", "rolls", "lab_shooting", "lab_passing", "lab_dribbling"]) {
      expect(isMarketingAction("performance_test_selected", selection)).toBe(true);
    }
  });

  it("matches enquiry placement to the originating page and omits the submitted email", () => {
    const result = (placement: string) => filterMarketingEvent({
      uuid: "event-fixture", event: "marketing_coaches_enquiry_submitted",
      properties: { placement, email: "private@example.invalid" },
    });
    browse("https://posetek.net/performance-tests/");
    const event = result("performance");
    expect(event?.properties).toMatchObject({ marketing_page: "performance_tests", placement: "performance" });
    expect(event?.properties).not.toHaveProperty("email");
    expect(result("hero")).toBeNull();
    browse("https://posetek.net/coaches/");
    expect(result("performance")).toBeNull();
    expect(result("hero")?.properties).toMatchObject({ marketing_page: "coaches", placement: "hero" });
  });

  it("allows only known station IDs on Performance Tests and strips unrelated properties", () => {
    const event = (station: unknown) => filterMarketingEvent({
      uuid: "event-fixture", event: "marketing_performance_station_viewed",
      properties: { station, selection: "untrusted", text: "private" },
    });
    browse("https://posetek.net/performance-tests/");
    for (const id of ["technique", "tests", "ball-mastery", "how-it-works"]) {
      const result = event(id);
      expect(result?.properties).toMatchObject({ station: id, marketing_page: "performance_tests" });
      expect(result?.properties).not.toHaveProperty("selection");
      expect(result?.properties).not.toHaveProperty("text");
    }
    expect(event("unknown")).toBeNull();
    expect(event(undefined)).toBeNull();
    browse("https://posetek.net/");
    expect(event("tests")).toBeNull();
  });

  it("observes after consent, counts each half-visible station once and stops on withdrawal", async () => {
    const stations = [{ id: "technique" }, { id: "tests" }, { id: "other" }];
    const page = { id: "main-content", querySelectorAll: () => stations };
    const accept = new EventTarget(), decline = new EventTarget();
    const panel = { querySelector: (selector: string) => selector.includes("accept") ? accept : decline };
    const observe = vi.fn(), disconnect = vi.fn();
    let emit: (target: { id: string }, ratio: number) => void;
    vi.stubGlobal("IntersectionObserver", class {
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
      constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
        expect(options.threshold).toContain(0.5);
        emit = (target, ratio) => callback([
          { target, isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry,
        ], this as unknown as IntersectionObserver);
      }
    });
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", Object.assign(new EventTarget(), { querySelector: () => page }));
    browse("https://posetek.net/performance-tests/");
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    capture.mockClear();
    installMarketingAnalytics(panel as unknown as HTMLElement, "phc_fixture", "https://example.invalid");
    expect(observe).not.toHaveBeenCalled();
    accept.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(observe).toHaveBeenCalledTimes(4));
    emit!(page, 0.2);
    emit!(stations[0], 0.49);
    emit!(stations[2], 1);
    expect(capture.mock.calls).toEqual([["marketing_performance_tests_viewed"]]);
    emit!(stations[0], 0.5);
    emit!(stations[0], 1);
    expect(capture.mock.calls[1]).toEqual(["marketing_performance_station_viewed", { station: "technique" }]);
    reportEnquirySubmitted("performance");
    expect(capture.mock.calls[2]).toEqual(["marketing_coaches_enquiry_submitted", { placement: "performance" }]);
    decline.dispatchEvent(new Event("click"));
    expect(disconnect).toHaveBeenCalledOnce();
    emit!(stations[1], 1);
    reportEnquirySubmitted("performance");
    expect(capture).toHaveBeenCalledTimes(3);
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
