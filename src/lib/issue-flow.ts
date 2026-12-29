const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Monday 00:00 UTC, `weeks - 1` weeks before the current one. */
export function flowStart(weeks: number, now = Date.now()): Date {
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) - (weeks - 1) * 7);
  return day;
}

/** Counts issues opened and closed in each week from `start`. */
export function issueFlow(issues: { created_at: string; closed_at: string | null }[], start: Date, weeks: number) {
  const buckets = Array.from({ length: weeks }, (_, i) => ({
    label: new Date(start.getTime() + i * WEEK).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    opened: 0,
    closed: 0,
  }));
  const bucket = (date: string) => buckets[Math.floor((new Date(date).getTime() - start.getTime()) / WEEK)];
  for (const issue of issues) {
    const opened = bucket(issue.created_at);
    if (opened) opened.opened++;
    const closed = issue.closed_at && bucket(issue.closed_at);
    if (closed) closed.closed++;
  }
  return buckets;
}
