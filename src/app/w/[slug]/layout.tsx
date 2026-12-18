import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { NavLink } from "@/components/nav-link";
import { Avatar } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { displayName, label } from "@/lib/labels";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/w/[slug]">) {
  const { slug } = await params;
  const { supabase, user, workspace, role } = await requireWorkspace(slug);

  const [{ data: projects }, { data: profile }, { data: memberships }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name")
      .eq("workspace_id", workspace.id)
      .is("archived_at", null)
      .order("updated_at", { ascending: false }),
    supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
    supabase.from("workspace_members").select("workspaces(name, slug)").eq("user_id", user.id),
  ]);
  const otherWorkspaces = (memberships ?? [])
    .map((m) => m.workspaces as unknown as { name: string; slug: string } | null)
    .filter((w): w is { name: string; slug: string } => !!w && w.slug !== slug);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 p-3">
        <Link href={`/w/${slug}`} className="mb-4 block px-3 pt-2">
          <div className="truncate font-semibold text-zinc-900">{workspace.name}</div>
          <div className="text-xs text-zinc-500">{label(role)}</div>
        </Link>
        <nav className="space-y-0.5">
          <NavLink href={`/w/${slug}`} exact>
            Dashboard
          </NavLink>
          <NavLink href={`/w/${slug}/team`}>Team</NavLink>
        </nav>
        <div className="mt-6 flex items-center justify-between px-3 text-xs font-medium uppercase tracking-wide text-zinc-400">
          <span>Projects</span>
          {role !== "developer" && (
            <Link href={`/w/${slug}/projects/new`} className="text-base leading-none text-zinc-500 hover:text-zinc-900" title="New project">
              +
            </Link>
          )}
        </div>
        <nav className="mt-1 flex-1 space-y-0.5 overflow-y-auto">
          {(projects ?? []).map((p) => (
            <NavLink key={p.id} href={`/w/${slug}/projects/${p.id}`}>
              <span className="block truncate">{p.name}</span>
            </NavLink>
          ))}
          {!projects?.length && <p className="px-3 text-xs text-zinc-400">No projects yet</p>}
        </nav>
        {otherWorkspaces.length > 0 && (
          <div className="border-t border-zinc-200 pt-2">
            {otherWorkspaces.map((w) => (
              <Link key={w.slug} href={`/w/${w.slug}`} className="block truncate px-3 py-1 text-xs text-zinc-500 hover:text-zinc-900">
                Switch to {w.name}
              </Link>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-zinc-200 px-2 pt-3">
          <Avatar name={displayName(profile)} size="sm" />
          <span className="flex-1 truncate text-sm text-zinc-700">{displayName(profile)}</span>
          <form action={signOut}>
            <button className="text-xs text-zinc-500 hover:text-zinc-900">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8">{children}</main>
    </div>
  );
}
