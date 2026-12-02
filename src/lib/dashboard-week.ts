export function dashboardWeek(weekStart: string, timeZone: string) {
  // The week starts on an organization calendar date. Use UTC to format and advance that date.
  const from = new Date(`${weekStart}T00:00:00Z`);
  const through = new Date(from);
  through.setUTCDate(through.getUTCDate() + 6);
  const dates = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  return {
    weekEnd: through.toISOString().slice(0, 10),
    period: `${dates.formatRange(from, through)} · ${timeZone}`,
  };
}
