"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";
import { getTemplate } from "@/lib/templates";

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
  for (const key of ["name", "client_name", "phase", "health", "start_date", "target_date"]) {
    if (formData.has(key)) patch[key] = orNull(s(formData, key));
  }
  const { error } = await supabase.from("projects").update(patch).eq("id", projectId);
  if (error) redirect(`/w/${slug}/projects/${projectId}?error=${encodeURIComponent(error.message)}`);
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
  const { supabase } = await requireWorkspace(slug);
  const { error } = await supabase.from("projects").delete().eq("id", s(formData, "project_id"));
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

export async function postUpdate(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase, user } = await requireWorkspace(slug);
  const base = `/w/${slug}/projects/${projectId}/updates`;
  const body = s(formData, "body");
  if (!body) redirect(`${base}?error=${encodeURIComponent("Write something first.")}`);

  const { data, error } = await supabase
    .from("dev_updates")
    .insert({
      project_id: projectId,
      author_id: user.id,
      body,
      update_date: s(formData, "update_date") || new Date().toISOString().slice(0, 10),
    })
    .select("id")
    .single();
  if (error || !data) redirect(`${base}?error=${encodeURIComponent(error?.message ?? "Failed")}`);

  const issueIds = formData.getAll("issue_ids").map(String).filter(Boolean);
  if (issueIds.length) {
    await supabase.from("update_issue_links").insert(issueIds.map((issue_id) => ({ dev_update_id: data.id, issue_id })));
  }
  revalidatePath(`/w/${slug}`, "layout");
  redirect(base);
}

export async function deleteUpdate(formData: FormData) {
  const slug = s(formData, "slug");
  const projectId = s(formData, "project_id");
  const { supabase } = await requireWorkspace(slug);
  await supabase.from("dev_updates").delete().eq("id", s(formData, "update_id"));
  revalidatePath(`/w/${slug}/projects/${projectId}/updates`);
}
