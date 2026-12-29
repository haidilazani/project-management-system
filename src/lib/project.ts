import { notFound } from "next/navigation";
import { requireWorkspace } from "./auth";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Repo } from "./github";
import type { Profile, Project } from "./types";

export async function requireProject(slug: string, id: string) {
  const ctx = await requireWorkspace(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: project } = await ctx.supabase
    .from("projects")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle<Project>();
  if (!project) notFound();
  return { ...ctx, project, base: `/w/${slug}/projects/${id}` };
}

/** The GitHub repo this project's code comes from, if one is linked. */
export async function projectRepo(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("project_repos")
    .select("installation_id, repo_id, full_name, main_branch")
    .eq("project_id", projectId)
    .maybeSingle<Repo>();
  if (error) throw new Error(error.message);
  return data;
}

/** People on this project, for assignee pickers. */
export async function projectPeople(ctx: Awaited<ReturnType<typeof requireProject>>) {
  const { data } = await ctx.supabase
    .from("project_members")
    .select("profiles(id, full_name, email, avatar_url)")
    .eq("project_id", ctx.project.id)
    .returns<{ profiles: Profile | null }[]>();
  return (data ?? []).map((r) => r.profiles).filter((p): p is Profile => !!p);
}
