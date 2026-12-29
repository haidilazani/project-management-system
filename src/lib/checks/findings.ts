import type { SupabaseClient } from "@supabase/supabase-js";
import { fileHref } from "@/lib/code";
import type { Rule } from "./scan";

export type FindingStatus = "open" | "issue" | "dismissed" | "resolved";
export type AnyRule = Rule | "pasted-error";
export interface FindingRow {
  id: string;
  rule: AnyRule;
  severity: 1 | 2 | 3;
  path: string;
  line: number | null;
  message: string;
  snippet: string | null;
  status: FindingStatus;
  found_in: string;
  resolved_in: string | null;
  issues: { number: number } | null;
}
export interface CodeCheck {
  source: string;
  state: "running" | "done" | "partial" | "failed";
  files_total: number;
  files_checked: number;
  note: string | null;
  started_at: string;
  finished_at: string | null;
}

/** In the order they are shown: what breaks or exposes things first. */
export const RULES: Record<AnyRule, string> = {
  "pasted-error": "Pasted errors",
  secret: "Exposed secrets",
  "merge-marker": "Merge conflicts",
  "parse-error": "Files that can't be read",
  "undefined-variable": "Undefined names",
  "vulnerable-package": "Vulnerable packages",
  "ignored-error": "Ignored errors",
  "debug-line": "Debug lines",
  "unused-variable": "Unused names",
  todo: "TODO and FIXME",
};

/** 'v3' as "version 3", 'owner/name@sha' as "commit 1a2b3c4". */
export const sourceName = (source: string) => (/^v\d+$/.test(source) ? `version ${source.slice(1)}` : `commit ${source.split("@").at(-1)!.slice(0, 7)}`);

/** Opens the file at its line, in the code the check read. */
export function findingHref(base: string, f: { path: string; line: number | null }, source: string) {
  const file = /^v\d+$/.test(source) ? fileHref(base, f.path, Number(source.slice(1))) : `${base}/code/github?${new URLSearchParams({ path: f.path })}`;
  return `${file}${f.line ? `#L${f.line}` : ""}`;
}

export async function latestCheck(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("code_checks")
    .select("source, state, files_total, files_checked, note, started_at, finished_at")
    .eq("project_id", projectId)
    .maybeSingle<CodeCheck>();
  if (error) throw new Error(error.message);
  return data;
}

export async function findingCounts(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase.rpc("finding_counts", { pid: projectId });
  if (error) throw new Error(error.message);
  return (data ?? []) as { status: FindingStatus; rule: AnyRule; count: number }[];
}
