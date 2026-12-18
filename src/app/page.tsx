import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export default async function Home() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("workspace_members")
    .select("workspaces(slug)")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle<{ workspaces: { slug: string } | null }>();

  if (!data?.workspaces) redirect("/onboarding");
  redirect(`/w/${data.workspaces.slug}`);
}
