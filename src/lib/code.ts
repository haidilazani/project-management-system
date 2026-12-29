import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "./types";

export const MAX_SHOWN_BYTES = 512 * 1024;

export interface CodeVersion {
  id: string;
  number: number;
  scope: "few" | "whole";
  added: number;
  modified: number;
  removed: number;
  file_count: number;
  created_at: string;
  profiles: Profile | null;
  dev_updates: { headline: string | null; body: string } | null;
}

export type Change = "added" | "modified" | "removed";
export interface FileStep {
  number: number;
  author_id: string | null;
  created_at: string;
  sha256: string | null;
  old_sha256: string | null;
  change: Change;
}

export async function codeVersions(supabase: SupabaseClient, projectId: string): Promise<CodeVersion[]> {
  const { data, error } = await supabase
    .from("code_versions")
    .select("id, number, scope, added, modified, removed, file_count, created_at, profiles(id, full_name, email, avatar_url), dev_updates(headline, body)")
    .eq("project_id", projectId)
    .order("number", { ascending: false })
    .returns<CodeVersion[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export const fileHref = (base: string, path: string, version?: number, view?: "diff") =>
  `${base}/code/file?${new URLSearchParams({ path, ...(version ? { v: String(version) } : {}), ...(view ? { view } : {}) })}`;

type Shown = { text: string; problem?: undefined } | { text?: undefined; problem: string };

export function showable(bytes: Buffer, max = MAX_SHOWN_BYTES): Shown {
  if (bytes.length > max) return { problem: "This file is too large to show here." };
  if (bytes.subarray(0, 8000).includes(0)) return { problem: "This isn't a text file." };
  return { text: bytes.toString("utf8") };
}

/** A stored file as text, or why it can't be shown. Contents are only ever displayed. */
export async function readText(
  supabase: SupabaseClient,
  projectId: string,
  sha256: string | null,
  max?: number,
): Promise<Shown> {
  if (!sha256) return { text: "" };
  const { data, error } = await supabase.storage.from("code").download(`${projectId}/${sha256}`);
  if (error || !data) return { problem: "This file couldn't be loaded from storage." };
  const bytes = Buffer.from(await data.arrayBuffer());
  // The uploader names the file by its hash, so check the name is honest.
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
    return { problem: "This file's contents don't match what was recorded for it, so it isn't shown." };
  }
  const shown = showable(bytes, max);
  return shown.problem ? { problem: `${shown.problem} Download it to open it.` } : shown;
}
