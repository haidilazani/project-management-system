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

/**
 * How each value is drawn. `shade` is a halftone swatch for things that come in degrees (1 light to 4 solid),
 * `glyph` is a character for everything else. `alert` is the only thing that brings colour into the UI.
 */
export const MARK: Record<string, { shade?: 1 | 2 | 3 | 4; glyph?: string; alert?: boolean; quiet?: boolean }> = {
  // phase and focus
  planning: { shade: 1 },
  building: { shade: 2 },
  testing: { shade: 3 },
  live: { shade: 4 },
  idle: { glyph: "[ ]", quiet: true },
  // health
  on_track: { glyph: "[=]" },
  at_risk: { glyph: "[!]" },
  blocked: { glyph: "[x]", alert: true },
  // issue status
  open: { glyph: "[ ]" },
  in_progress: { glyph: "[>]" },
  in_review: { glyph: "[?]" },
  closed: { glyph: "[x]", quiet: true },
  // milestone status, plus "late", which is worked out from the date
  planned: { shade: 1 },
  ready_for_review: { glyph: "[?]" },
  done: { glyph: "[x]", quiet: true },
  late: { glyph: "[!]", alert: true },
  // priority
  low: { shade: 1, quiet: true },
  medium: { shade: 2 },
  high: { shade: 3, alert: true },
  urgent: { shade: 4, alert: true },
};

export function displayName(p?: { full_name: string | null; email: string | null } | null): string {
  return p?.full_name || p?.email || "Unknown";
}

export function formatDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: d.length === 10 ? "UTC" : undefined });
}
