"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (v: string) => (v === "" ? null : v);

export async function createIssue(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase, user } = await requireWorkspace(slug);
  const base = `/w/${slug}/projects/${projectId}/issues`;
  const title = s(formData, "title");
  if (!title) redirect(`${base}/new?error=${encodeURIComponent("Title is required.")}`);

  const { data, error } = await supabase
    .from("issues")
    .insert({
      project_id: projectId,
      title,
      description: orNull(s(formData, "description")),
      type: s(formData, "type") || "bug",
      priority: s(formData, "priority") || "medium",
      assignee_id: orNull(s(formData, "assignee_id")),
      milestone_id: orNull(s(formData, "milestone_id")),
      reporter_id: user.id,
      number: 0, // replaced by the set_issue_number trigger
    })
    .select("number")
    .single();
  if (error || !data) redirect(`${base}/new?error=${encodeURIComponent(error?.message ?? "Failed")}`);
  revalidatePath(`/w/${slug}`, "layout");
  redirect(`${base}/${data.number}`);
}

export async function updateIssue(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const number = s(formData, "number");
  const { supabase } = await requireWorkspace(slug);
  const patch: Record<string, string | null> = {};
  for (const key of ["title", "description", "type", "status", "priority", "assignee_id", "milestone_id"]) {
    if (formData.has(key)) patch[key] = orNull(s(formData, key));
  }
  const { error } = await supabase.from("issues").update(patch).eq("id", s(formData, "issue_id"));
  const base = `/w/${slug}/projects/${projectId}/issues/${number}`;
  if (error) redirect(`${base}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}`, "layout");
}

export async function addComment(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const number = s(formData, "number");
  const { supabase, user } = await requireWorkspace(slug);
  const body = s(formData, "body");
  const base = `/w/${slug}/projects/${projectId}/issues/${number}`;
  if (!body) redirect(base);
  const { error } = await supabase
    .from("issue_comments")
    .insert({ issue_id: s(formData, "issue_id"), author_id: user.id, body });
  if (error) redirect(`${base}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(base);
}
