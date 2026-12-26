import { notFound, redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { todayIn } from "./milestones";
import type { Role, Workspace } from "./types";

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Loads a workspace by slug and the signed-in user's role in it. 404s if not a member. */
export async function requireWorkspace(slug: string) {
  const { supabase, user } = await requireUser();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, name, slug, timezone")
    .eq("slug", slug)
    .maybeSingle<Workspace>();
  if (!workspace) notFound();

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .maybeSingle<{ role: Role }>();
  if (!membership) notFound();

  const role = membership.role;
  return {
    supabase,
    user,
    workspace,
    role,
    today: todayIn(workspace.timezone),
    canManage: role === "owner" || role === "planner",
  };
}
