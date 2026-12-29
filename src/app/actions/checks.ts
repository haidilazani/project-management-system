"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readErrorLog } from "@/lib/checks/error-log";
import { findingHref } from "@/lib/checks/findings";
import { mask } from "@/lib/checks/secrets";
import { codeVersions, readText, showable } from "@/lib/code";
import type { Manifest } from "@/lib/code-upload";
import { repoFile, repoHead, repoTree } from "@/lib/github";
import { projectRepo, requireProject } from "@/lib/project";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function findingToIssue(formData: FormData) {
  const { supabase, workspace, base } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const { data, error } = await supabase.rpc("finding_to_issue", { fid: s(formData, "finding_id") });
  if (error) redirect(`${base}/code/bugs?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${workspace.slug}`, "layout");
  redirect(`${base}/issues/${data}`);
}

export async function dismissFinding(formData: FormData) {
  const { supabase, base } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const { error } = await supabase.rpc("dismiss_finding", { fid: s(formData, "finding_id"), dismissed: s(formData, "dismissed") === "yes" });
  if (error) redirect(`${base}/code/bugs?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`${base}/code`, "layout");
}

export type Pasted = { error?: string; log?: string; places?: { path: string; line: number; href: string }[] };

/** Finds where a pasted error log points in the project's current code, and keeps those places as possible bugs. */
export async function pasteErrorLog(_: Pasted, formData: FormData): Promise<Pasted> {
  const { supabase, project, base } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const log = s(formData, "log");
  if (!log) return { error: "Paste an error log first." };

  let paths: string[];
  let source: string;
  let read: (path: string) => Promise<string | undefined>;
  try {
    const repo = await projectRepo(supabase, project.id);
    if (repo) {
      const [tree, sha] = await Promise.all([repoTree(repo), repoHead(repo)]);
      paths = tree.files.map((f) => f.path);
      source = `${repo.full_name}@${sha}`;
      read = async (path) => showable(await repoFile(repo, path, sha)).text;
    } else {
      const [latest] = await codeVersions(supabase, project.id);
      if (!latest) return { error: "There is no code to match this with yet.", log };
      const { data, error } = await supabase.rpc("code_manifest", { pid: project.id, version_number: latest.number });
      if (error) return { error: error.message, log };
      const manifest = data as Manifest;
      paths = Object.keys(manifest);
      source = `v${latest.number}`;
      read = async (path) => (await readText(supabase, project.id, manifest[path].h)).text;
    }
  } catch {
    return { error: "The code couldn't be loaded. Try again in a moment.", log };
  }

  const places = readErrorLog(log, paths);
  if (!places.length) {
    return { error: "This log doesn't name a file in the current code. Logs from a built site often name built files, so try the error from a development run.", log };
  }
  const texts = new Map<string, string[]>();
  for (const path of new Set(places.map((p) => p.path))) texts.set(path, (await read(path).catch(() => undefined))?.split(/\r?\n/) ?? []);
  for (const { path, line, message } of places) {
    const lineText = mask(texts.get(path)?.[line - 1]?.trim() ?? "").slice(0, 200) || null;
    const { error } = await supabase.rpc("add_pasted_error", { pid: project.id, error_message: message, file_path: path, file_line: line, line_text: lineText, code_source: source });
    if (error) return { error: error.message, log };
  }
  revalidatePath(`${base}/code`, "layout");
  return { places: places.map(({ path, line }) => ({ path, line, href: findingHref(base, { path, line }, source) })) };
}
