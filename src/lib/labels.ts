import type { Focus, Health, IssueStatus, IssueType, Phase, Priority, Role } from "./types";

export const PHASES: Phase[] = ["planning", "building", "testing", "live"];
export const HEALTHS: Health[] = ["on_track", "at_risk", "blocked"];
export const FOCUSES: Focus[] = ["planning", "building", "testing", "idle"];
export const ISSUE_TYPES: IssueType[] = ["bug", "fix", "error", "task"];
export const ISSUE_STATUSES: IssueStatus[] = ["open", "in_progress", "in_review", "closed"];
export const PRIORITIES: Priority[] = ["low", "medium", "high", "urgent"];
export const ROLES: Role[] = ["owner", "planner", "developer"];

export function label(value: string): string {
  const s = value.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const TONE: Record<string, string> = {
  // phase
  planning: "bg-violet-100 text-violet-800",
  building: "bg-blue-100 text-blue-800",
  testing: "bg-amber-100 text-amber-800",
  live: "bg-emerald-100 text-emerald-800",
  // health
  on_track: "bg-emerald-100 text-emerald-800",
  at_risk: "bg-amber-100 text-amber-800",
  blocked: "bg-red-100 text-red-800",
  // focus
  idle: "bg-zinc-100 text-zinc-600",
  // issue status
  open: "bg-sky-100 text-sky-800",
  in_progress: "bg-blue-100 text-blue-800",
  in_review: "bg-violet-100 text-violet-800",
  closed: "bg-zinc-100 text-zinc-600",
  // priority
  low: "bg-zinc-100 text-zinc-600",
  medium: "bg-sky-100 text-sky-800",
  high: "bg-amber-100 text-amber-800",
  urgent: "bg-red-100 text-red-800",
  // type
  bug: "bg-red-50 text-red-700",
  fix: "bg-emerald-50 text-emerald-700",
  error: "bg-orange-50 text-orange-700",
  task: "bg-zinc-100 text-zinc-700",
  // role
  owner: "bg-zinc-900 text-white",
  planner: "bg-violet-100 text-violet-800",
  developer: "bg-blue-100 text-blue-800",
};

export function displayName(p?: { full_name: string | null; email: string | null } | null): string {
  return p?.full_name || p?.email || "Unknown";
}

export function formatDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
