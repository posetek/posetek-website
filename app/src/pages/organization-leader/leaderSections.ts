/** Dashboard tabs in display order. The first is the one a leader lands on. */
export const LEADER_SECTIONS = [
  { id: "schedule", label: "Schedule", icon: "calendar_month" },
  { id: "overview", label: "Overview", icon: "space_dashboard" },
  { id: "coaches", label: "Coach activity", icon: "chat_bubble_outline" },
  { id: "recovery", label: "Player sign-in help", icon: "key" },
] as const;
