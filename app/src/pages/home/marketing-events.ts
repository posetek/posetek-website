export const MARKETING_ACTIONS = {
  tab_selected: ["players", "coaches", "app", "performance_tests"],
  account_link_clicked: ["header"],
  app_store_clicked: ["players_hero", "players_training", "app_tour"],
  performance_test_selected: ["sprint", "jump", "broadJump", "dribbling", "changeOfDirection", "shooting",
    "toeTaps", "control", "rolls", "lab_shooting", "lab_passing", "lab_dribbling"],
  coaches_overview_clicked: ["hero"],
  app_tour_started: ["primary", "compact"],
} as const;

export function isMarketingAction(action: string, value: string): boolean {
  if (!Object.hasOwn(MARKETING_ACTIONS, action)) return false;
  return (MARKETING_ACTIONS[action as keyof typeof MARKETING_ACTIONS] as readonly string[]).includes(value);
}

// Station impressions come only from visibility, never a delegated click.
const performanceStations = ["technique", "tests", "ball-mastery", "how-it-works"];
export function isPerformanceStation(id: unknown): id is string {
  return typeof id === "string" && performanceStations.includes(id);
}

export const enquirySubmittedEvent = "posetek:club-enquiry-submitted";
export type EnquiryPlacement = "hero" | "contact" | "performance";

export function reportEnquirySubmitted(placement: EnquiryPlacement) {
  window.dispatchEvent(new CustomEvent<EnquiryPlacement>(enquirySubmittedEvent, { detail: placement }));
}
