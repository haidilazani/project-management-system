"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";
import type { Manifest } from "@/lib/code-upload";

export async function deleteCodeVersion(formData: FormData) {
  const slug = String(formData.get("slug"));
  const projectId = String(formData.get("project_id"));
  const number = Number(formData.get("number"));
  const { supabase } = await requireWorkspace(slug);
  const code = `/w/${slug}/projects/${projectId}/code`;

  const { data: manifest } = await supabase.rpc("code_manifest", { pid: projectId, version_number: number });
  const { data, error } = await supabase.from("code_versions").delete().eq("project_id", projectId).eq("number", number).select("id");
  if (error || !data?.length) {
    redirect(`${code}/versions/${number}?error=${encodeURIComponent(error?.message ?? "Only owners and planners can delete versions.")}`);
  }
  // Storage policy refuses any file another version still uses, so asking for all of them is safe.
  const names = [...new Set(Object.values((manifest ?? {}) as Manifest).map((f) => `${projectId}/${f.h}`))];
  for (let i = 0; i < names.length; i += 1000) {
    const { error: failed } = await supabase.storage.from("code").remove(names.slice(i, i + 1000));
    if (failed) console.error("Deleted a code version but not all of its files:", failed.message);
  }
  revalidatePath(`/w/${slug}`, "layout");
  redirect(code);
}
