import Link from "next/link";
import { ActivityFeed } from "@/components/activity-feed";
import { IssueFlowChart } from "@/components/issue-flow-chart";
import { LiveRefresh } from "@/components/live-refresh";
import { MarkSeen } from "@/components/mark-seen";
import { Avatar, Badge, Card, EmptyState, LinkButton, PageHeader, PhaseTrack, Print, SectionTitle, Shade } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { flowStart, issueFlow } from "@/lib/issue-flow";
import { PHASES, displayName, formatDate, label } from "@/lib/labels";
import type { ActivityEvent, Focus, Issue, Phase, Profile, Project, ProjectMember } from "@/lib/types";

const FLOW_WEEKS = 12;
const VISIT_GAP = 30 * 60 * 1000; // same as mark_activity_seen

export default async function DashboardPage({ params }: PageProps<"/w/[slug]">) {
  const { slug } = await params;
  const { supabase, user, workspace, canManage } = await requireWorkspace(slug);
  const since = flowStart(FLOW_WEEKS);

  const [{ data: projects }, { data: members }, { data: openIssues }, { data: updates }, { data: recent }, { data: me }, { data: events }, { data: visit }] = await Promise.all([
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
    supabase
      .from("issues")
      .select("created_at, closed_at")
      .eq("workspace_id", workspace.id)
      .or(`created_at.gte.${since.toISOString()},closed_at.gte.${since.toISOString()}`)
      .returns<{ created_at: string; closed_at: string | null }[]>(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle<{ full_name: string | null }>(),
    supabase
      .from("activity_events")
      .select("*, projects(code), profiles(id, full_name, email, avatar_url)")
      .eq("workspace_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(12)
      .returns<ActivityEvent[]>(),
    supabase
      .from("activity_reads")
      .select("previous_seen_at, last_seen_at")
      .eq("workspace_id", workspace.id)
      .maybeSingle<{ previous_seen_at: string; last_seen_at: string }>(),
  ]);

  const list = projects ?? [];
  // This render happens before the visit is recorded, so after a break the last visit is still last_seen_at.
  const away = !!visit && new Date().getTime() - Date.parse(visit.last_seen_at) > VISIT_GAP;
  const newSince = away ? visit.last_seen_at : visit?.previous_seen_at;
  const lastUpdate = new Map<string, string>();
  for (const u of updates ?? []) if (!lastUpdate.has(u.project_id)) lastUpdate.set(u.project_id, u.update_date);

  const phaseCount = (phase: Phase) => list.filter((p) => p.phase === phase).length;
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
    <div>
      <LiveRefresh workspaceId={workspace.id} />
      <MarkSeen workspaceId={workspace.id} latest={events?.[0]?.id} />
      <PageHeader
        title={me?.full_name ? `Welcome back ${me.full_name}` : "Welcome back"}
        actions={canManage && <LinkButton href={`/w/${slug}/projects/new`}>New project</LinkButton>}
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        <Stat label="Active projects" value={list.length} print="sheets" />
        <Stat label="Open issues" value={openIssues?.length ?? 0} print="sphere" />
        <Stat label="High or urgent" value={pressing} print="alert" alert={pressing > 0} className="sm:max-xl:col-span-2" />
      </div>

      <Card className="mb-4 overflow-hidden">
        <SectionTitle className="border-b border-line px-4 py-3">What&apos;s new</SectionTitle>
        {events?.length ? (
          <ActivityFeed
            events={events}
            timezone={workspace.timezone}
            href={(id) => (projectById.has(id) ? `/w/${slug}/projects/${id}` : null)}
            showProject
            newSince={newSince}
          />
        ) : (
          <p className="px-4 py-6 text-sm text-muted">Nothing yet. Updates from every project show up here.</p>
        )}
      </Card>

      <Card className="mb-4 p-5">
        <SectionTitle className="mb-3">Issues over the last {FLOW_WEEKS} weeks</SectionTitle>
        {recent?.length ? (
          <IssueFlowChart weeks={issueFlow(recent, since, FLOW_WEEKS)} />
        ) : (
          <p className="py-10 text-sm text-muted">No issues opened or closed in this period.</p>
        )}
      </Card>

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
        <Card className="p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <SectionTitle>Your projects</SectionTitle>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-muted">
              {PHASES.map((phase) => (
                <li key={phase} className="inline-flex items-center gap-1.5">
                  <Shade phase={phase} className="text-ink" />
                  {phaseCount(phase)} {label(phase).toLowerCase()}
                </li>
              ))}
            </ul>
          </div>
          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {list.map((p) => {
              const team = (members ?? []).filter((m) => m.project_id === p.id);
              const issues = (openIssues ?? []).filter((i) => i.project_id === p.id);
              const urgent = issues.filter((i) => i.priority === "urgent" || i.priority === "high").length;
              const href = `/w/${slug}/projects/${p.id}`;
              return (
                <li key={p.id} className="flex flex-col rounded-control border border-line bg-well p-4">
                  <div className="flex items-start justify-between gap-4">
                    <Print name="folder" className="h-[49px] w-[70px] sm:h-[70px] sm:w-[100px] opacity-70" />
                    <div className="flex items-center gap-1">
                      {team.length > 3 && <span className="mr-1 font-mono text-xs text-muted">+{team.length - 3}</span>}
                      {team.slice(0, 3).map((m) => (
                        <Avatar key={m.id} size="sm" name={displayName(m.profiles)} />
                      ))}
                    </div>
                  </div>
                  <h3 className="mt-4 font-medium">{p.name}</h3>
                  <p className="mt-0.5 text-sm text-muted">
                    {p.client_name ?? "No client set"}
                    {p.target_date && `, due ${formatDate(p.target_date)}`}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <PhaseTrack phase={p.phase} />
                    <Badge value={p.health} />
                  </div>
                  <div className="mt-3 mb-4 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted">
                    <span>
                      {issues.length} open issue{issues.length === 1 ? "" : "s"}
                      {urgent > 0 && <span className="font-medium text-signal">, {urgent} high or urgent</span>}
                    </span>
                    <span>{lastUpdate.has(p.id) ? `Updated ${formatDate(lastUpdate.get(p.id))}` : "No updates yet"}</span>
                  </div>
                  <div className="mt-auto flex items-center gap-2">
                    <LinkButton tone="secondary" href={href} aria-label={`Open ${p.name}`} className="flex-1">
                      Open
                    </LinkButton>
                    <Link
                      href={`${href}/updates`}
                      aria-label={`Dev log for ${p.name}`}
                      className="flex-1 rounded-control px-4 py-2 text-center font-mono text-sm pointer-coarse:py-3 text-muted hover:text-ink"
                    >
                      Dev log
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {people.size > 0 && (
        <section className="mt-4">
          <Card>
            <SectionTitle className="border-b border-line px-4 py-3">Who&apos;s doing what</SectionTitle>
            <ul className="divide-y divide-line">
              {[...people.entries()].map(([id, person]) => (
                <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar name={displayName(person.profile)} />
                  <span className="truncate font-medium max-sm:min-w-0 max-sm:flex-1 sm:w-40">{displayName(person.profile)}</span>
                  <div className="flex flex-1 flex-wrap gap-x-5 gap-y-1 max-sm:basis-full">
                    {person.work.length === 0 && <span className="text-sm text-faint">Not active on a project</span>}
                    {person.work.map((w) => (
                      <span key={w.project.id} className="inline-flex items-center gap-2 text-sm">
                        <Badge value={w.focus} />
                        <span className="text-muted">{w.project.name}</span>
                      </span>
                    ))}
                  </div>
                  <span className="w-full text-xs text-muted sm:w-auto">{person.openIssues} open issue{person.openIssues === 1 ? "" : "s"} assigned</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}

function Stat({
  label: text,
  value,
  print,
  alert = false,
  className = "",
}: {
  label: string;
  value: number;
  print: "sheets" | "sphere" | "alert";
  alert?: boolean;
  className?: string;
}) {
  return (
    <Card className={`flex overflow-hidden ${className}`}>
      <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
        <div className="text-xs text-muted sm:text-sm">{text}</div>
        <div className="mt-2 font-dot text-4xl leading-none font-black sm:text-5xl">{value}</div>
      </div>
      <div className="hidden w-32 items-center justify-center border-l border-line bg-well sm:flex">
        <Print name={print} className={`size-20 ${alert ? "text-signal" : "opacity-80"}`} />
      </div>
    </Card>
  );
}
