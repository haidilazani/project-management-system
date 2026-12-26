"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireWorkspace } from "@/lib/auth";

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export async function createWorkspace(formData: FormData) {
  const { supabase } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  let slug = slugify(String(formData.get("slug") ?? "") || name);
  if (slug.length < 2) slug = `team-${Math.random().toString(36).slice(2, 8)}`;
  if (!name) redirect(`/onboarding?error=${encodeURIComponent("Give your workspace a name.")}`);

  const { error } = await supabase.rpc("create_workspace", { ws_name: name, ws_slug: slug });
  if (error) {
    const msg = error.code === "23505" ? "That workspace URL is taken. Try another." : error.message;
    redirect(`/onboarding?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/w/${slug}`);
}

export async function addMember(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { supabase, workspace } = await requireWorkspace(slug);
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "developer");
  const { error } = await supabase.rpc("add_workspace_member", {
    ws: workspace.id,
    member_email: email,
    member_role: role,
  });
  if (error) redirect(`/w/${slug}/team?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}/team`);
  redirect(`/w/${slug}/team`);
}

export async function setTimezone(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { supabase, workspace } = await requireWorkspace(slug);
  const { error } = await supabase
    .from("workspaces")
    .update({ timezone: String(formData.get("timezone")) })
    .eq("id", workspace.id);
  if (error) redirect(`/w/${slug}/team?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}`, "layout");
}

export async function changeRole(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { supabase } = await requireWorkspace(slug);
  const { error } = await supabase
    .from("workspace_members")
    .update({ role: String(formData.get("role")) })
    .eq("id", String(formData.get("member_id")));
  if (error) redirect(`/w/${slug}/team?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}/team`);
}

export async function removeMember(formData: FormData) {
  const slug = String(formData.get("slug"));
  const { supabase } = await requireWorkspace(slug);
  const { error } = await supabase.from("workspace_members").delete().eq("id", String(formData.get("member_id")));
  if (error) redirect(`/w/${slug}/team?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/w/${slug}/team`);
}
