import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { Crumb } from "@/components/crumb";
import { JumpBox } from "@/components/jump-box";
import { MobileMenu } from "@/components/mobile-menu";
import { NavLink } from "@/components/nav-link";
import { ProjectTree } from "@/components/project-tree";
import { Avatar, Badge, LinkButton } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { PRIORITIES, displayName, label } from "@/lib/labels";
import type { Issue, Project } from "@/lib/types";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/w/[slug]">) {
  const { slug } = await params;
  const { supabase, user, workspace, role } = await requireWorkspace(slug);

  const [{ data: projects }, { data: profile }, { data: memberships }, { data: assigned }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, phase, code")
      .eq("workspace_id", workspace.id)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .returns<Pick<Project, "id" | "name" | "phase" | "code">[]>(),
    supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
    supabase.from("workspace_members").select("workspaces(name, slug)").eq("user_id", user.id),
    supabase
      .from("issues")
      .select("id, project_id, number, title, priority")
      .eq("workspace_id", workspace.id)
      .eq("assignee_id", user.id)
      .neq("status", "closed")
      .order("created_at")
      .returns<Pick<Issue, "id" | "project_id" | "number" | "title" | "priority">[]>(),
  ]);
  const otherWorkspaces = (memberships ?? [])
    .map((m) => m.workspaces as unknown as { name: string; slug: string } | null)
    .filter((w): w is { name: string; slug: string } => !!w && w.slug !== slug);

  const list = projects ?? [];
  const canManage = role !== "developer";
  // Highest priority first, oldest first within a priority. Issues in archived projects are left out.
  const next = (assigned ?? [])
    .filter((i) => list.some((p) => p.id === i.project_id))
    .sort((a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority))[0];
  const jumps = [
    { href: `/w/${slug}`, text: "Dashboard", hint: "Page" },
    { href: `/w/${slug}/team`, text: "Team", hint: "Page" },
    ...(canManage ? [{ href: `/w/${slug}/projects/new`, text: "New project", hint: "Page" }] : []),
    ...list.map((p) => ({ href: `/w/${slug}/projects/${p.id}`, text: p.name, hint: "Project" })),
  ];

  const menu = (
    <>
      <details className="group/switch shrink-0 rounded-control border border-line bg-well">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-control p-2 [&::-webkit-details-marker]:hidden">
          <Avatar name={workspace.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{workspace.name}</span>
            <span className="block text-xs text-muted">{label(role)}</span>
          </span>
          <span aria-hidden className="px-1 font-mono text-xs text-muted">
            <span className="group-open/switch:hidden">[+]</span>
            <span className="hidden group-open/switch:inline">[-]</span>
          </span>
        </summary>
        <div className="border-t border-line p-1">
          {otherWorkspaces.map((w) => (
            <Link key={w.slug} href={`/w/${w.slug}`} className="block truncate rounded-control px-3 py-1.5 text-sm text-muted pointer-coarse:py-3 hover:text-ink">
              {w.name}
            </Link>
          ))}
          <Link href="/onboarding" className="block rounded-control px-3 py-1.5 text-sm text-muted pointer-coarse:py-3 hover:text-ink">
            New workspace
          </Link>
        </div>
      </details>

      <div className="mt-3 shrink-0">
        <JumpBox items={jumps} />
      </div>
      <nav aria-label="Workspace" className="mt-3 shrink-0 space-y-0.5 border-t border-line pt-3">
        <NavLink href={`/w/${slug}`} exact glyph="::">
          Dashboard
        </NavLink>
        <NavLink href={`/w/${slug}/team`} glyph="@">
          Team
        </NavLink>
      </nav>

      <nav aria-label="Projects" className="mt-3 border-t border-line pt-3 md:min-h-24 md:flex-1 md:overflow-y-auto">
        <ProjectTree slug={slug} projects={list} />
        {!list.length && <p className="px-3 py-2 text-sm text-faint">No projects yet</p>}
        {canManage && (
          <NavLink href={`/w/${slug}/projects/new`} glyph="+">
            New project
          </NavLink>
        )}
      </nav>

      {next && (
        <div className="mt-3 shrink-0 rounded-control border border-line bg-well p-4 md:max-lg:hidden md:[@media(max-height:640px)]:hidden">
          <Badge value={next.priority} />
          <p className="mt-3 text-sm font-medium">Next up for you</p>
          <p className="mt-1 line-clamp-2 text-sm text-muted">
            {list.find((p) => p.id === next.project_id)?.code}-{next.number} {next.title}
          </p>
          <LinkButton tone="secondary" href={`/w/${slug}/projects/${next.project_id}/issues/${next.number}`} className="mt-4 w-full">
            Open issue
          </LinkButton>
        </div>
      )}
      <div className="mt-3 flex shrink-0 items-center gap-2 px-1">
        <Avatar name={displayName(profile)} size="sm" />
        <span className="min-w-0 flex-1 truncate text-sm">{displayName(profile)}</span>
        <form action={signOut}>
          <button className="tap text-xs whitespace-nowrap text-muted hover:text-ink">Sign out</button>
        </form>
      </div>
    </>
  );

  return (
    <div className="md:m-3 md:flex md:min-h-[calc(100dvh-1.5rem)] md:rounded-frame md:border md:border-line md:bg-paper/85">
      <MobileMenu title={workspace.name}>{menu}</MobileMenu>
      <aside className="hidden w-60 shrink-0 border-r border-line md:block lg:w-72">
        <div className="sticky top-3 flex h-[calc(100dvh-1.5rem)] flex-col p-4">{menu}</div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <Crumb slug={slug} projects={list} />
          {children}
        </div>
      </main>
    </div>
  );
}
