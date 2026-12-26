import Link from "next/link";
import { Avatar, Badge, Card, EmptyState, LinkButton, PageHeader, PhaseTrack, SectionTitle } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { FOCUSES, PHASES, displayName, formatDate, label } from "@/lib/labels";
import type { Focus, Issue, Phase, Profile, Project, ProjectMember } from "@/lib/types";

export default async function DashboardPage({ params }: PageProps<"/w/[slug]">) {
  const { slug } = await params;
  const { supabase, workspace, canManage } = await requireWorkspace(slug);

  const [{ data: projects }, { data: members }, { data: openIssues }, { data: updates }] = await Promise.all([
    supabase
      .from("projects")
      .select("*")
      .eq("workspace_id", workspace.id)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .returns<Project[]>(),
    supabase
      .from("project_members")
      .select("id, project_id, user_id, focus, profiles(id, full_name, email, avatar_url)")
      .eq("workspace_id", workspace.id)
      .returns<ProjectMember[]>(),
    supabase
      .from("issues")
      .select("id, project_id, assignee_id, priority, status")
      .eq("workspace_id", workspace.id)
      .neq("status", "closed")
      .returns<Pick<Issue, "id" | "project_id" | "assignee_id" | "priority" | "status">[]>(),
    supabase
      .from("dev_updates")
      .select("project_id, update_date")
      .eq("workspace_id", workspace.id)
      .order("update_date", { ascending: false })
      .limit(500),
  ]);

  const list = projects ?? [];
  const lastUpdate = new Map<string, string>();
  for (const u of updates ?? []) if (!lastUpdate.has(u.project_id)) lastUpdate.set(u.project_id, u.update_date);

  const phaseCount = (phase: Phase) => list.filter((p) => p.phase === phase).length;
  const tallest = Math.max(1, ...PHASES.map(phaseCount));
  const pressing = (openIssues ?? []).filter((i) => i.priority === "urgent" || i.priority === "high").length;

  // Who is doing what, across all projects
  const people = new Map<string, { profile: Profile | null; work: { focus: Focus; project: Project }[]; openIssues: number }>();
  const projectById = new Map(list.map((p) => [p.id, p]));
  for (const m of members ?? []) {
    const project = projectById.get(m.project_id);
    if (!project) continue;
    const entry = people.get(m.user_id) ?? { profile: m.profiles ?? null, work: [], openIssues: 0 };
    if (m.focus !== "idle") entry.work.push({ focus: m.focus, project });
    people.set(m.user_id, entry);
  }
  for (const i of openIssues ?? []) {
    if (i.assignee_id && people.has(i.assignee_id)) people.get(i.assignee_id)!.openIssues++;
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Dashboard"
        subtitle={`${list.length} active project${list.length === 1 ? "" : "s"}`}
        actions={canManage && <LinkButton href={`/w/${slug}/projects/new`}>New project</LinkButton>}
      />

      <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_15rem]">
        <Card className="grid grid-cols-2 overflow-hidden sm:grid-cols-4">
          {PHASES.map((phase) => {
            const count = phaseCount(phase);
            return (
              <div key={phase} className="relative isolate h-40 p-4">
                <div className="font-mono text-xs text-muted">{label(phase)}</div>
                <div className="mt-1 font-dot text-5xl leading-none font-black">{count}</div>
                <div
                  aria-hidden
                  className="halftone-bar absolute inset-x-4 bottom-0 -z-10 opacity-55"
                  style={{ height: `${(count / tallest) * 55}%` }}
                />
              </div>
            );
          })}
        </Card>
        <Card className="flex flex-col justify-between gap-4 p-4">
          <div>
            <div className="font-mono text-xs text-muted">Open issues</div>
            <div className="mt-1 font-dot text-5xl leading-none font-black">{openIssues?.length ?? 0}</div>
          </div>
          <div className={`text-xs ${pressing ? "font-medium text-signal" : "text-muted"}`}>{pressing} high or urgent</div>
        </Card>
      </div>

      {list.length === 0 ? (
        <EmptyState title="No projects yet">
          {canManage ? (
            <Link href={`/w/${slug}/projects/new`} className="underline">
              Create your first project
            </Link>
          ) : (
            "A planner or owner can add you to a project."
          )}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => {
            const team = (members ?? []).filter((m) => m.project_id === p.id);
            const issues = (openIssues ?? []).filter((i) => i.project_id === p.id);
            const urgent = issues.filter((i) => i.priority === "urgent" || i.priority === "high").length;
            return (
              <Link key={p.id} href={`/w/${slug}/projects/${p.id}`} className="rounded-panel">
                <Card className="flex h-full flex-col p-5 transition-colors hover:border-edge">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{p.name}</div>
                      <div className="truncate text-sm text-muted">{p.client_name ?? "No client set"}</div>
                    </div>
                    <Badge value={p.health} />
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                    <PhaseTrack phase={p.phase} />
                    {p.target_date && <span className="text-xs text-muted">Due {formatDate(p.target_date)}</span>}
                  </div>
                  <div className="mt-4 mb-5 space-y-1.5 text-sm">
                    {FOCUSES.filter((f) => f !== "idle").map((f) => {
                      const who = team.filter((m) => m.focus === f);
                      if (!who.length) return null;
                      return (
                        <div key={f} className="flex items-center gap-2">
                          <span className="w-16 text-xs text-muted">{label(f)}</span>
                          <div className="flex gap-1">
                            {who.map((m) => (
                              <Avatar key={m.id} size="sm" name={displayName(m.profiles)} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-muted">
                    <span>
                      {issues.length} open issue{issues.length === 1 ? "" : "s"}
                      {urgent > 0 && <span className="font-medium text-signal">, {urgent} high or urgent</span>}
                    </span>
                    <span>{lastUpdate.has(p.id) ? `Updated ${formatDate(lastUpdate.get(p.id))}` : "No updates yet"}</span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {people.size > 0 && (
        <section className="mt-10">
          <Card>
            <SectionTitle className="border-b border-line px-4 py-3">Who&apos;s doing what</SectionTitle>
            <ul className="divide-y divide-line">
              {[...people.entries()].map(([id, person]) => (
                <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar name={displayName(person.profile)} />
                  <span className="w-40 truncate font-medium">{displayName(person.profile)}</span>
                  <div className="flex flex-1 flex-wrap gap-x-5 gap-y-1">
                    {person.work.length === 0 && <span className="text-sm text-faint">Not active on a project</span>}
                    {person.work.map((w) => (
                      <span key={w.project.id} className="inline-flex items-center gap-2 text-sm">
                        <Badge value={w.focus} />
                        <span className="text-muted">{w.project.name}</span>
                      </span>
                    ))}
                  </div>
                  <span className="w-full text-xs text-muted sm:w-auto">{person.openIssues} open issues assigned</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
