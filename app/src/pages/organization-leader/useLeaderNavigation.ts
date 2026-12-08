import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { leaderNavigationSearch, readLeaderNavigation, readLeaderReportPreset, type LeaderNavigation } from "../../lib/organization-leader-path";

export function useLeaderNavigation(today: string, adminPreview = false) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = readLeaderNavigation(location.search, today, adminPreview);
  const canonical = leaderNavigationSearch(location.search, navigation);

  // Repair partial or malformed schedule links without inserting a phantom Back step.
  useEffect(() => {
    if (navigation.view === "schedule" && canonical !== location.search) {
      void navigate({ pathname: location.pathname, search: canonical, hash: location.hash },
        { replace: true, state: location.state, preventScrollReset: true });
    }
  }, [canonical, location, navigate, navigation.view]);

  function updateNavigation(patch: Partial<LeaderNavigation>, { replace = false } = {}) {
    const returning = navigation.view !== "schedule" && patch.view === "schedule";
    const saved = location.state?.leaderSchedule;
    const restored = returning && typeof saved === "string" ? readLeaderNavigation(saved, today, adminPreview) : navigation;
    const next = { ...navigation, weekStart: restored.weekStart, ...patch };
    const search = leaderNavigationSearch(location.search, next);
    if (search === location.search) return;
    const state = navigation.view === "schedule" && next.view !== "schedule"
      ? { ...location.state, leaderSchedule: leaderNavigationSearch("", navigation) }
      : location.state;
    void navigate({ pathname: location.pathname, search, hash: location.hash }, { replace, state, preventScrollReset: true });
  }
  function updateReportPreset(preset: "all" | "last7" | null) {
    const params = new URLSearchParams(location.search);
    if (preset) params.set("period", preset);
    else params.delete("period");
    const search = params.size ? "?" + params : "";
    if (search !== location.search) {
      void navigate({ pathname: location.pathname, search, hash: location.hash }, { state: location.state, preventScrollReset: true });
    }
  }
  return { navigation, updateNavigation, reportPreset: readLeaderReportPreset(location.search), updateReportPreset };
}
