// Keep the same disclosure contract in the coach-report callable and the share builder.
function testDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const stamp = new Date(value + "T00:00:00Z");
  return Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 10) === value;
}

function string(value, max = 140) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function unique(values, message) {
  if (new Set(values).size !== values.length) throw new Error(message);
}

const timedStations = new Set(["Left dribble", "Right dribble", "Sprint", "Change of direction"]);

function selectOrganizationSeries(row, scoped) {
  const { test, ageBasis, unit, description, groups, teamMean, teamCount, metric, timingScope, protocolKey, protocolLabel } = row;
  const minimum = scoped ? 1 : 5;
  if (!string(test) || !["team-band", "recorded-age"].includes(ageBasis) ||
      !["s", "m/s", "in", "ft", "mph", "m", "cm"].includes(unit) || !string(description, 500) ||
      !Array.isArray(groups) || groups.length > 30 ||
      !(teamCount === null || (Number.isSafeInteger(teamCount) && teamCount >= 0)) ||
      !(teamMean === null || (Number.isFinite(teamMean) && teamMean > 0 && teamCount >= minimum))) {
    throw new Error("Invalid organization test series.");
  }
  const timing = metric === "completionTime";
  let timingFields = {};
  if (timing) {
    if (!scoped || !timedStations.has(test) || unit !== "s") throw new Error("Invalid completion-time station or unit.");
    if (timingScope === "as-tested") {
      if (protocolKey !== undefined || protocolLabel !== undefined || teamMean !== null || teamCount !== null) {
        throw new Error("An as-tested completion-time series cannot have a single protocol or team reference.");
      }
      timingFields = { metric, timingScope };
    } else {
      if (timingScope !== undefined || !string(protocolKey) || protocolKey.trim() !== protocolKey || !string(protocolLabel)) {
        throw new Error("Invalid completion-time protocol.");
      }
      timingFields = { metric, protocolKey, protocolLabel };
    }
  } else if (metric !== undefined || timingScope !== undefined || protocolKey !== undefined || protocolLabel !== undefined || (scoped && unit === "s")) {
    throw new Error("Unexpected completion-time fields or seconds on a physical measurement.");
  }
  const points = groups.map(({ age, mean, count, status }) => {
    if (!Number.isInteger(age) || age < 4 || age > 30 ||
        !(count === null || (Number.isSafeInteger(count) && count >= 0)) ||
        !["published", "unavailable", "small-group", "incompatible"].includes(status) ||
        (status === "published" ? (!Number.isFinite(mean) || mean <= 0 || count == null || count < minimum) : mean !== null) ||
        (status === "small-group" && !(count > 0 && count < 5))) throw new Error("Invalid organization age group.");
    return { age, count, mean, status };
  }).sort((a, b) => a.age - b.age);
  unique(points.map(row => row.age), "Repeated organization age group.");
  return { test, ageBasis, unit, description, groups: points, teamMean, teamCount, ...timingFields };
}

function selectReportContext({ gender, assessments, organizationPathway }) {
  const out = {};
  if (gender !== undefined) {
    if (!["boys", "girls"].includes(gender)) throw new Error("Invalid report team gender.");
    out.gender = gender;
  }
  if (assessments != null) {
    if (!Array.isArray(assessments) || assessments.length > 256) throw new Error("Invalid assessments.");
    out.assessments = assessments.map(({ id, label, startDate, endDate }) => {
      if (!string(id) || !string(label) || !testDate(startDate) || !testDate(endDate) || startDate > endDate) {
        throw new Error("Invalid assessment period.");
      }
      return { id, label, startDate, endDate };
    }).sort((a, b) => b.endDate.localeCompare(a.endDate) || a.label.localeCompare(b.label));
    unique(out.assessments.map(row => row.id), "Repeated assessment.");
  }
  if (organizationPathway != null) {
    const { through, series, gender: cohortGender, twoMarkerTests } = organizationPathway;
    const scoped = cohortGender !== undefined;
    // Each verified timing setup has a separate series for both age groupings.
    const seriesLimit = scoped ? 256 : 120;
    if (!testDate(through) || !Array.isArray(series) || series.length > seriesLimit || (scoped && cohortGender !== gender)) {
      throw new Error("Invalid organization pathway or team gender mismatch.");
    }
    const selected = series.map(row => selectOrganizationSeries(row, scoped));
    unique(selected.map(row => JSON.stringify([row.test, row.ageBasis, row.unit, row.metric, row.timingScope, row.protocolKey])), "Repeated organization test series.");
    if (twoMarkerTests !== undefined) {
      if (!scoped || !Array.isArray(twoMarkerTests) || twoMarkerTests.length > timedStations.size ||
          twoMarkerTests.some(test => !timedStations.has(test) || !selected.some(row => row.test === test)) ||
          selected.some(row => row.metric === "completionTime" && !twoMarkerTests.includes(row.test))) {
        throw new Error("Invalid two-marker station inventory.");
      }
      unique(twoMarkerTests, "Repeated two-marker station.");
    }
    out.organizationPathway = { through, ...(scoped && { gender: cohortGender }),
      ...(twoMarkerTests !== undefined && { twoMarkerTests: [...twoMarkerTests] }), series: selected };
  }
  return out;
}

function selectHistoryReportFields({ history }, assessments, selectMetrics) {
  if (history == null) return {};
  if (!Array.isArray(history) || !Array.isArray(assessments) || history.length > assessments.length) throw new Error("Invalid athlete testing history.");
  const entries = history.map(({ assessmentId, notes, metrics }) => {
    const period = assessments.find(a => a.id === assessmentId);
    if (!period || !Array.isArray(notes) || notes.length > 30 || !notes.every(n => string(n, 500))) throw new Error("Unknown assessment or invalid notes.");
    const selected = selectMetrics(metrics);
    if (!Array.isArray(selected) || selected.some(m => m.result != null && (!testDate(m.date) || m.date < period.startDate || m.date > period.endDate))) {
      throw new Error("A history measurement falls outside its assessment.");
    }
    unique(selected.map(m => m.label), "Repeated assessment test.");
    return { assessmentId, notes, metrics: selected };
  });
  unique(entries.map(r => r.assessmentId), "Repeated athlete assessment.");
  return { history: entries };
}

module.exports = { selectReportContext, selectHistoryReportFields };
