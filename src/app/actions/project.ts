"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";
import { getTemplate } from "@/lib/templates";
import type { LinkKind } from "@/lib/types";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (v: string) => (v === "" ? null : v);

export async function createProject(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase, user, workspace } = await requireWorkspace(slug);
  const template = getTemplate(s(formData, "template_type") || "blank");
  const name = s(formData, "name");
  if (!name) redirect(`/w/${slug}/projects/new?error=${encodeURIComponent("Project name is required.")}`);

  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      workspace_id: workspace.id,
      name,
      client_name: orNull(s(formData, "client_name")),
      template_type: template.key,
      start_date: orNull(s(formData, "start_date")),
      target_date: orNull(s(formData, "target_date")),
      owner_id: user.id,
    })
    .select("id")
    .single();
  if (error || !project) {
    redirect(`/w/${slug}/projects/new?error=${encodeURIComponent(error?.message ?? "Could not create project.")}`);
  }

  await supabase.from("project_members").insert({ project_id: project.id, user_id: user.id, focus: "planning" });
  await supabase.from("documents").insert(
    template.sections.map((sec, i) => ({
      project_id: project.id,
      title: sec.title,
      section: template.label,
      position: i,
      author_id: user.id,
      content: { text: `<!-- ${sec.prompt} -->\n` },
    })),
  );

  revalidatePath(`/w/${slug}`);
  redirect(`/w/${slug}/projects/${project.id}`);
}

export async function updateProject(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase } = await requireWorkspace(slug);
  const patch: Record<string, string | null> = {};
  for (const key of ["name", "code", "client_name", "phase", "health", "start_date", "target_date"]) {
    if (formData.has(key)) patch[key] = orNull(s(formData, key));
  }
  const { error } = await supabase.from("projects").update(patch).eq("id", projectId);
  if (error) {
    const message = error.message.includes("projects_code_unique")
      ? "Another project already uses that short code."
      : error.message.includes("projects_code_format")
        ? "A short code is 2 to 10 letters and digits, starting with a letter."
        : error.message;
    redirect(`/w/${slug}/projects/${projectId}?error=${encodeURIComponent(message)}`);
  }
  revalidatePath(`/w/${slug}`, "layout");
}

export async function addProjectMember(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase } = await requireWorkspace(slug);
  const { error } = await supabase
    .from("project_members")
    .insert({ project_id: projectId, user_id: s(formData, "user_id"), focus: s(formData, "focus") || "idle" });
  if (error) redirect(`/w/${slug}/projects/${projectId}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}`, "layout");
}

export async function removeProjectMember(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase } = await requireWorkspace(slug);
  await supabase.from("project_members").delete().eq("id", s(formData, "member_id"));
  revalidatePath(`/w/${slug}`, "layout");
}

export async function setFocus(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase } = await requireWorkspace(slug);
  await supabase.from("project_members").update({ focus: s(formData, "focus") }).eq("id", s(formData, "member_id"));
  revalidatePath(`/w/${slug}`, "layout");
}

export async function deleteProject(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase, canManage } = await requireWorkspace(slug);
  if (canManage) {
    // Stored code can only be removed while its project exists and no version uses it.
    await supabase.from("code_versions").delete().eq("project_id", projectId);
    for (;;) {
      const { data: stored } = await supabase.storage.from("code").list(projectId, { limit: 1000 });
      if (!stored?.length) break;
      const { data: gone } = await supabase.storage.from("code").remove(stored.map((f) => `${projectId}/${f.name}`));
      if (!gone?.length) break;
    }
  }
  const { error } = await supabase.from("projects").delete().eq("id", projectId);
  if (error) redirect(`/w/${slug}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}`, "layout");
  redirect(`/w/${slug}`);
}

// ---- Documents ----

export async function createDocument(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase, user } = await requireWorkspace(slug);
  const { count } = await supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("project_id", projectId);
  const { data, error } = await supabase
    .from("documents")
    .insert({
      project_id: projectId,
      title: s(formData, "title") || "Untitled",
      position: count ?? 0,
      author_id: user.id,
    })
    .select("id")
    .single();
  if (error || !data) redirect(`/w/${slug}/projects/${projectId}/docs?error=${encodeURIComponent(error?.message ?? "Failed")}`);
  redirect(`/w/${slug}/projects/${projectId}/docs/${data.id}`);
}

export async function saveDocument(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const docId = s(formData, "doc_id");
  const { supabase } = await requireWorkspace(slug);
  const { error } = await supabase
    .from("documents")
    .update({ title: s(formData, "title") || "Untitled", content: { text: String(formData.get("text") ?? "") } })
    .eq("id", docId);
  const base = `/w/${slug}/projects/${projectId}/docs/${docId}`;
  if (error) redirect(`${base}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}/projects/${projectId}/docs`, "layout");
  redirect(`${base}?saved=1`);
}

export async function deleteDocument(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase } = await requireWorkspace(slug);
  await supabase.from("documents").delete().eq("id", s(formData, "doc_id"));
  revalidatePath(`/w/${slug}/projects/${projectId}/docs`);
  redirect(`/w/${slug}/projects/${projectId}/docs`);
}

// ---- Dev updates ----

/** The update's fields as post_update arguments, or null when something required is missing. */
function updateArgs(formData: FormData, today: string) {
  const headline = s(formData, "headline");
  const body = s(formData, "body");
  if (!headline || !body) return null;
  // Each task has its own field: task_<id> = "mentions" | "finishes" | ""
  const tasks = (kind: LinkKind) =>
    [...formData.entries()].filter(([k, v]) => k.startsWith("task_") && v === kind).map(([k]) => k.slice("task_".length));
  return {
    pid: s(formData, "project_id"),
    mid: orNull(s(formData, "milestone_id")),
    headline,
    body,
    on_date: s(formData, "update_date") || today,
    mentions: tasks("mentions"),
    finishes: tasks("finishes"),
  };
}

const INCOMPLETE = "Write a headline and what happened.";

export async function postUpdate(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase, today } = await requireWorkspace(slug);
  const base = `/w/${slug}/projects/${s(formData, "project_id")}/updates`;
  const args = updateArgs(formData, today);
  if (!args) redirect(`${base}?error=${encodeURIComponent(INCOMPLETE)}`);
  const { error } = await supabase.rpc("post_update", args);
  if (error) redirect(`${base}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}`, "layout");
  redirect(base);
}

/** Posts an update whose files the browser has already put in storage. `version` is null if no file changed. */
export async function postUpdateWithCode(formData: FormData): Promise<{ error?: string; version?: number | null }> {
  const slug = s(formData, "slug");
  const { supabase, today } = await requireWorkspace(slug);
  const args = updateArgs(formData, today);
  if (!args) return { error: INCOMPLETE };
  let files: unknown;
  try {
    files = JSON.parse(s(formData, "files"));
  } catch {
    return { error: "The file list was unreadable. Pick the files again." };
  }
  // The database checks every path, hash and permission again.
  const { data, error } = await supabase.rpc("post_update_with_code", { ...args, version_scope: s(formData, "scope"), files });
  if (error) return { error: error.message };
  revalidatePath(`/w/${slug}`, "layout");
  return { version: data as number | null };
}

export async function deleteUpdate(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase } = await requireWorkspace(slug);
  await supabase.from("dev_updates").delete().eq("id", s(formData, "update_id"));
  revalidatePath(`/w/${slug}`, "layout");
}
