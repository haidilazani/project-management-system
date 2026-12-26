import type { SupabaseClient } from "@supabase/supabase-js";
import type { Milestone } from "./types";

const DAY = 24 * 60 * 60 * 1000;

/** Today's date (YYYY-MM-DD) in the workspace's timezone. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Whole days from one YYYY-MM-DD to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

/** Progress is closed tasks out of all tasks, nothing else. */
export function progress(m: Milestone) {
  const total = m.issues.length;
  const closed = m.issues.filter((i) => i.status === "closed").length;
  return { total, closed, percent: total ? Math.floor((closed / total) * 100) : 0 };
}

export function daysLate(m: Milestone, today: string): number {
  return m.status === "done" ? 0 : Math.max(0, daysBetween(m.due_date, today));
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** "3 days left", "Due today", "Late by 2 days", or when it was completed. */
export function timing(m: Milestone, today: string): string {
  if (m.status === "done") {
    const over = m.completed_date ? daysBetween(m.due_date, m.completed_date) : 0;
    return over > 0 ? `Finished ${days(over)} after due` : "Finished on time";
  }
  const left = daysBetween(today, m.due_date);
  if (left < 0) return `Late by ${days(-left)}`;
  return left === 0 ? "Due today" : `${days(left)} left`;
}

/** The started milestone due soonest, otherwise the next planned one. Expects milestones ordered by due date. */
export function currentMilestone(milestones: Milestone[]): Milestone | undefined {
  return (
    milestones.find((m) => m.status === "in_progress" || m.status === "ready_for_review") ??
    milestones.find((m) => m.status === "planned")
  );
}

export async function projectMilestones(supabase: SupabaseClient, projectId: string): Promise<Milestone[]> {
  const { data, error } = await supabase
    .from("milestones")
    .select("*, issues(status), owner:profiles(id, full_name, email, avatar_url)")
    .eq("project_id", projectId)
    .order("due_date")
    .order("created_at")
    .returns<Milestone[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}
