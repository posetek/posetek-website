import type { BeforeSendFn, CaptureResult } from "posthog-js";
import { enquirySubmittedEvent, isMarketingAction, isPerformanceStation, type EnquiryPlacement } from "./marketing-events";

const preferenceKey = "posetek-website-analytics";
const preferencesParameter = "website_analytics";
const promptRequested = "preferences";
const campaignNames = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id"];
const safeCampaignValue = /^[\p{L}\p{N} ._+-]{1,100}$/u;
const routes: Record<string, string> = { "/": "players", "/index.html": "players", "/coaches": "coaches", "/app": "app", "/performance-tests": "performance_tests" };
const sdkEvents = new Set(["$pageview", "$pageleave", "$autocapture"]);
const browsingProperties = new Set([
  "token", "distinct_id", "$device_id", "$session_id", "$window_id", "$process_person_profile", "$lib", "$lib_version",
  "$browser", "$browser_version", "$os", "$os_version", "$device_type", "$screen_height", "$screen_width",
  "$viewport_height", "$viewport_width", "$time_on_page", "$pageview_id", "$prev_pageview_id",
  "$prev_pageview_duration", "$prev_pageview_pathname", "$prev_pageview_max_scroll_percentage",
  "$prev_pageview_last_scroll_percentage", "$autocapture_event_type", "$event_type", "$is_autocapture_enabled",
]);

function campaignValue(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const text = value.trim();
  if (safeCampaignValue.test(text)) return text;
}

function safeAddress(value: unknown, includePath: boolean): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (!includePath) return url.origin;
    const route = url.pathname.replace(/\/$/, "") || "/";
    if (!Object.hasOwn(routes, route)) return;
    const clean = new URL(route, url.origin);
    for (const key of campaignNames) {
      const sanitized = campaignValue(url.searchParams.get(key));
      if (sanitized) clean.searchParams.set(key, sanitized);
    }
    return clean.href;
  } catch { /* Referrers can be absent or use the SDK's direct-traffic marker. */ }
}

function readPreference(): string | null {
  try { return localStorage.getItem(preferenceKey); }
  catch { return null; }
}

function canCapture(): boolean {
  const browser = navigator as Navigator & { globalPrivacyControl?: boolean };
  return !browser.globalPrivacyControl && browser.doNotTrack !== "1" && readPreference() !== "declined";
}

function pageName(): string | undefined {
  const pathname = location.pathname.replace(/\/$/, "") || "/";
  return Object.hasOwn(routes, pathname) ? routes[pathname] : undefined;
}

function validEnquiryPlacement(placement: unknown, page = pageName()): placement is EnquiryPlacement {
  return (page === "coaches" && (placement === "hero" || placement === "contact")) ||
    (page === "performance_tests" && placement === "performance");
}

export const filterMarketingEvent: BeforeSendFn = (result) => {
  const page = pageName();
  if (!result || !page || !canCapture()) return null;
  if (!sdkEvents.has(result.event) && !result.event.startsWith("marketing_")) return null;
  const raw = result.properties ?? {};
  const properties: NonNullable<CaptureResult["properties"]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (browsingProperties.has(key)) properties[key] = value;
  }
  const url = safeAddress(raw.$current_url ?? location.href, true);
  if (!url) return null;
  properties.$current_url = url;
  properties.$pathname = new URL(url).pathname;
  properties.$process_person_profile = false;
  properties.$geoip_disable = true;
  properties.marketing_page = page;
  for (const key of ["$referrer", "$initial_referrer"] as const) {
    if (raw[key] === "$direct") properties[key] = "$direct";
    else {
      const referrer = safeAddress(raw[key], false);
      if (referrer) properties[key] = referrer;
    }
  }
  for (const key of ["$referring_domain", "$initial_referring_domain"]) {
    const value = raw[key];
    if (typeof value === "string" && /^[a-z0-9.$-]{1,253}$/i.test(value)) properties[key] = value;
  }
  for (const key of campaignNames) {
    const value = campaignValue(raw[key]) ?? campaignValue(new URL(url).searchParams.get(key));
    if (value) properties[key] = value;
  }

  if (result.event === "marketing_coaches_enquiry_submitted") {
    if (!validEnquiryPlacement(raw.placement, page)) return null;
    properties.placement = raw.placement;
  } else if (result.event === "marketing_performance_station_viewed") {
    if (page !== "performance_tests" || !isPerformanceStation(raw.station)) return null;
    properties.station = raw.station;
  } else if (result.event !== "marketing_performance_tests_viewed" && !sdkEvents.has(result.event)) {
    if (typeof raw.selection !== "string" || !isMarketingAction(result.event.slice("marketing_".length), raw.selection)) return null;
    properties.selection = raw.selection;
  }
  return { uuid: result.uuid, event: result.event, timestamp: result.timestamp, properties };
};

export function installMarketingAnalytics(panel: HTMLElement, token: string, host: string) {
  if (!pageName() || !canCapture() && !new URL(location.href).searchParams.has(preferencesParameter)) return;
  const browser = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (browser.globalPrivacyControl || browser.doNotTrack === "1") return;
  let accepted = readPreference() === "accepted";
  let generation = 0;
  let stopCapture: (() => void) | undefined;

  async function start() {
    const run = ++generation;
    try {
      const { default: posthog } = await import("posthog-js");
      if (run !== generation || !accepted || !canCapture()) return;
      posthog.init(token, {
        api_host: host,
        defaults: "2026-08-30",
        person_profiles: "never",
        persistence: "sessionStorage",
        cross_subdomain_cookie: false,
        capture_pageview: true,
        capture_pageleave: true,
        respect_dnt: true,
        disable_session_recording: true,
        capture_heatmaps: false,
        capture_exceptions: false,
        disable_surveys: true,
        disable_product_tours: true,
        advanced_disable_flags: true,
        rageclick: false,
        mask_all_text: true,
        mask_all_element_attributes: true,
        autocapture: {
          dom_event_allowlist: ["click"],
          css_selector_allowlist: ["[data-marketing-interaction]"],
        },
        before_send: filterMarketingEvent,
      });

      const captureClick = (event: MouseEvent) => {
        if (!event.isTrusted || !(event.target instanceof Element)) return;
        const target = event.target.closest<HTMLElement>("[data-marketing-action]");
        const action = target?.dataset.marketingAction;
        const selection = target?.dataset.marketingSelection;
        if (action && selection && isMarketingAction(action, selection)) {
          const leaving = target instanceof HTMLAnchorElement &&
            new URL(target.href).pathname !== location.pathname;
          posthog.capture("marketing_" + action, { selection },
            leaving ? { send_instantly: true, transport: "fetch" } : undefined);
        }
      };
      const captureEnquiry = (event: Event) => {
        const placement: unknown = (event as CustomEvent<unknown>).detail;
        if (validEnquiryPlacement(placement)) posthog.capture("marketing_coaches_enquiry_submitted", { placement });
      };
      document.addEventListener("click", captureClick, true);
      window.addEventListener(enquirySubmittedEvent, captureEnquiry);
      const page = document.querySelector(".performance-tests-page");
      const viewed = new Set<string>();
      const observer = page && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((entries, source) => {
        if (run !== generation || !accepted || !canCapture()) return;
        for (const { target, isIntersecting, intersectionRatio } of entries) {
          if (!isIntersecting || viewed.has(target.id)) continue;
          if (target === page) {
            posthog.capture("marketing_performance_tests_viewed");
          } else {
            const station = target.id;
            if (intersectionRatio < 0.5 || !isPerformanceStation(station)) continue;
            posthog.capture("marketing_performance_station_viewed", { station });
          }
          viewed.add(target.id);
          source.unobserve(target);
        }
      }, { threshold: [0, 0.5] }) : null;
      if (observer && page) {
        observer.observe(page);
        page.querySelectorAll(".test-station").forEach(section => observer.observe(section));
      }
      stopCapture = () => {
        document.removeEventListener("click", captureClick, true);
        window.removeEventListener(enquirySubmittedEvent, captureEnquiry);
        observer?.disconnect();
        posthog.opt_out_capturing();
        posthog.set_config({ disable_persistence: true });
      };
    } catch {
      // A blocked or unavailable analytics SDK cannot affect page navigation or forms.
    }
  }

  const current = new URL(location.href);
  const openPreferences = current.searchParams.get(preferencesParameter) === promptRequested;
  if (openPreferences) {
    current.searchParams.delete(preferencesParameter);
    history.replaceState(history.state, "", current);
  }
  const update = (allow: boolean) => {
    accepted = allow;
    try { localStorage.setItem(preferenceKey, allow ? "accepted" : "declined"); }
    catch { /* Continue for the current document if storage is blocked. */ }
    if (!allow) {
      generation += 1;
      stopCapture?.();
    } else if (!stopCapture) {
      void start();
    }
    panel.hidden = true;
  };
  panel.querySelector("[data-accept-analytics]")?.addEventListener("click", () => update(true));
  panel.querySelector("[data-decline-analytics]")?.addEventListener("click", () => update(false));
  panel.hidden = !openPreferences && readPreference() !== null;
  if (accepted && !openPreferences) void start();
  window.addEventListener("storage", event => {
    if (event.key === preferenceKey && event.newValue !== "accepted") {
      accepted = false;
      generation += 1;
      stopCapture?.();
    }
  });
}
