import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { MobileMenu } from "@/components/mobile-menu";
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

  const menu = (
    <>
      <nav aria-label="Workspace" className="space-y-0.5">
        <NavLink href={`/w/${slug}`} exact>
          Dashboard
        </NavLink>
        <NavLink href={`/w/${slug}/team`}>Team</NavLink>
      </nav>
      <div className="mt-6 flex items-center justify-between px-3 font-mono text-xs text-faint">
        <span>Projects ({projects?.length ?? 0})</span>
        {role !== "developer" && (
          <Link href={`/w/${slug}/projects/new`} className="text-muted hover:text-ink" title="New project" aria-label="New project">
            [+]
          </Link>
        )}
      </div>
      <nav aria-label="Projects" className="mt-2 flex-1 space-y-0.5 md:overflow-y-auto">
        {(projects ?? []).map((p) => (
          <NavLink key={p.id} href={`/w/${slug}/projects/${p.id}`}>
            <span className="block truncate">{p.name}</span>
          </NavLink>
        ))}
        {!projects?.length && <p className="px-3 text-xs text-faint">No projects yet</p>}
      </nav>
      {otherWorkspaces.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          {otherWorkspaces.map((w) => (
            <Link key={w.slug} href={`/w/${w.slug}`} className="block truncate px-3 py-1 text-xs text-muted hover:text-ink">
              Switch to {w.name}
            </Link>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center gap-2 border-t border-line px-1 pt-3">
        <Avatar name={displayName(profile)} size="sm" />
        <span className="min-w-0 flex-1 truncate text-sm">{displayName(profile)}</span>
        <form action={signOut}>
          <button className="text-xs whitespace-nowrap text-muted hover:text-ink">Sign out</button>
        </form>
      </div>
    </>
  );

  return (
    <div className="min-h-dvh md:flex">
      <MobileMenu title={workspace.name}>{menu}</MobileMenu>
      <aside className="glass sticky top-3 my-3 ml-3 hidden h-[calc(100dvh-1.5rem)] w-60 shrink-0 flex-col p-3 md:flex">
        <Link href={`/w/${slug}`} className="mb-5 block rounded-control px-3 pt-2">
          <div className="truncate font-mono text-sm font-medium">{workspace.name}</div>
          <div className="text-xs text-muted">{label(role)}</div>
        </Link>
        {menu}
      </aside>
      <main className="min-w-0 flex-1 px-4 py-8 md:px-8 lg:px-10">{children}</main>
    </div>
  );
}
