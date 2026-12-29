"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { CONNECT_COOKIE, branchExists, forgetUserToken, openConnect, pushFiles, userRepos, type Repo } from "@/lib/github";
import { requireProject } from "@/lib/project";
import { createAdminClient } from "@/lib/supabase/admin";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function linkRepo(formData: FormData) {
  const { user, project, workspace, base, canManage } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const fail = (message: string): never => redirect(`${base}/code/connect?error=${encodeURIComponent(message)}`);
  if (!canManage) fail("Only owners and planners can link a repo.");

  const jar = await cookies();
  const connect = openConnect(jar.get(CONNECT_COOKIE)?.value);
  if (!connect?.token || connect.user !== user.id || connect.project !== project.id) {
    return redirect(`${base}/code?error=${encodeURIComponent("The GitHub sign-in expired. Connect again.")}`);
  }
  // Ask GitHub again rather than trusting the form.
  const repos = await userRepos(connect.token).catch(() => null);
  if (!repos) return fail("GitHub didn't answer. Try again.");
  const picked = repos.find((r) => String(r.repo_id) === s(formData, "repo_id"));
  if (!picked) return fail("Pick a repo you have access to.");
  const branch = s(formData, "main_branch") || picked.main_branch;
  const found = await branchExists(picked, branch).catch((e: Error) => {
    console.error("Could not read a repo while linking it:", e.message);
    return null;
  });
  if (found === null) return fail("The app couldn't read this repo with its own key. Check GITHUB_APP_PRIVATE_KEY and GITHUB_APP_CLIENT_ID, then deploy again.");
  if (!found) return fail(`${picked.full_name} has no branch called ${branch}.`);

  const { error } = await createAdminClient()
    .from("project_repos")
    .upsert({ ...picked, main_branch: branch, project_id: project.id, workspace_id: workspace.id, linked_by: user.id });
  if (error) return fail(error.message);
  await forgetUserToken(connect.token);
  jar.delete(CONNECT_COOKIE);
  revalidatePath(`/w/${workspace.slug}`, "layout");
  redirect(`${base}/code`);
}

export async function unlinkRepo(formData: FormData) {
  const { supabase, project, workspace, base } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const { data, error } = await supabase.from("project_repos").delete().eq("project_id", project.id).select("project_id");
  if (error || !data?.length) {
    redirect(`${base}/code?error=${encodeURIComponent(error?.message ?? "Only owners and planners can unlink a repo.")}`);
  }
  revalidatePath(`/w/${workspace.slug}`, "layout");
  redirect(`${base}/code`);
}

/** Tries again to load a push's diffs. Anyone who can see the push may ask. */
export async function reloadPush(formData: FormData) {
  const { supabase, project, base } = await requireProject(s(formData, "slug"), s(formData, "project_id"));
  const page = `${base}/code/pushes/${s(formData, "push_id")}`;
  const [{ data: push }, { data: repo }] = await Promise.all([
    supabase.from("code_pushes").select("id, repo_id, branch, before_sha, after_sha").eq("id", s(formData, "push_id")).eq("project_id", project.id).maybeSingle(),
    supabase.from("project_repos").select("installation_id, repo_id, full_name, main_branch").eq("project_id", project.id).maybeSingle<Repo>(),
  ]);
  if (!push || !repo || repo.repo_id !== push.repo_id) redirect(`${page}?error=${encodeURIComponent("That repo isn't linked any more.")}`);
  const files = await pushFiles(repo, { branch: push.branch, before: push.before_sha, after: push.after_sha }).catch(() => null);
  if (!files) redirect(`${page}?error=${encodeURIComponent("GitHub couldn't give the changes. The commits may have been replaced by a force push.")}`);
  const { error } = await createAdminClient().rpc("set_push_files", { push: push.id, files });
  if (error) redirect(`${page}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(page);
  redirect(page);
}

export async function setGithubUsername(formData: FormData) {
  const slug = s(formData, "slug");
  const { supabase, user } = await requireUser();
  const name = s(formData, "github_username").replace(/^@/, "");
  const { error } = await supabase.from("profiles").update({ github_username: name || null }).eq("id", user.id);
  if (error) redirect(`/w/${slug}/team?error=${encodeURIComponent("That doesn't look like a GitHub username.")}`);
  revalidatePath(`/w/${slug}/team`);
}
