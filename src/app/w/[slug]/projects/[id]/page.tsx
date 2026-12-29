import Link from "next/link";
import {
  addProjectMember,
  deleteProject,
  removeProjectMember,
  setFocus,
  updateProject,
} from "@/app/actions/project";
import { AtRiskHint } from "@/components/at-risk-hint";
import { ConfirmButton } from "@/components/confirm-button";
import { Avatar, Badge, Button, Card, ErrorNote, Field, SectionTitle, Select, inputClass } from "@/components/ui";
import { FOCUSES, HEALTHS, PHASES, displayName, formatDate, label } from "@/lib/labels";
import { currentMilestone, daysLate, progress, projectMilestones, timing } from "@/lib/milestones";
import { requireProject } from "@/lib/project";
import type { DevUpdate, Issue, Milestone, Profile, ProjectMember } from "@/lib/types";

export default async function ProjectOverview({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const ctx = await requireProject(slug, id);
  const { supabase, project, base, canManage, user, workspace, today } = ctx;

  const [{ data: members }, { data: updates }, { data: issues }, { data: wsMembers }, milestones] = await Promise.all([
    supabase
      .from("project_members")
      .select("id, project_id, user_id, focus, profiles(id, full_name, email, avatar_url)")
      .eq("project_id", project.id)
      .order("created_at")
      .returns<ProjectMember[]>(),
    supabase
      .from("dev_updates")
      .select("id, project_id, author_id, milestone_id, headline, body, update_date, created_at, profiles(id, full_name, email, avatar_url)")
      .eq("project_id", project.id)
      .order("update_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(3)
      .returns<DevUpdate[]>(),
    supabase
      .from("issues")
      .select("id, number, title, status, priority, type")
      .eq("project_id", project.id)
      .neq("status", "closed")
      .order("created_at", { ascending: false })
      .returns<Pick<Issue, "id" | "number" | "title" | "status" | "priority" | "type">[]>(),
    canManage
      ? supabase
          .from("workspace_members")
          .select("user_id, profiles(id, full_name, email, avatar_url)")
          .eq("workspace_id", workspace.id)
          .returns<{ user_id: string; profiles: Profile | null }[]>()
      : Promise.resolve({ data: [] as { user_id: string; profiles: Profile | null }[] }),
    projectMilestones(supabase, project.id),
  ]);

  const onProject = new Set((members ?? []).map((m) => m.user_id));
  const addable = (wsMembers ?? []).filter((m) => !onProject.has(m.user_id));
  const focusOptions = FOCUSES.map((f) => ({ value: f, label: label(f) }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        <ErrorNote message={error} />
        <AtRiskHint slug={slug} project={project} late={milestones.filter((m) => daysLate(m, today) > 0).length} canManage={canManage} />
        <RightNow milestone={currentMilestone(milestones)} anyMilestones={milestones.length > 0} latest={updates?.[0]} today={today} base={base} />
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <SectionTitle>Latest dev updates</SectionTitle>
            <Link href={`${base}/updates`} className="tap text-sm text-muted hover:text-ink">
              View all
            </Link>
          </div>
          {updates?.length ? (
            <ul className="divide-y divide-line">
              {updates.map((u) => (
                <li key={u.id} className="px-4 py-3">
                  <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                    <Avatar size="sm" name={displayName(u.profiles)} />
                    {displayName(u.profiles)}, {formatDate(u.update_date)}
                  </div>
                  {u.headline && <p className="text-sm font-medium break-words">{u.headline}</p>}
                  <p className="line-clamp-3 whitespace-pre-wrap text-sm break-words">{u.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted">No updates yet.</p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <SectionTitle>Open issues ({issues?.length ?? 0})</SectionTitle>
            <Link href={`${base}/issues/new`} className="tap text-sm text-muted hover:text-ink">
              Report an issue
            </Link>
          </div>
          {issues?.length ? (
            <ul className="divide-y divide-line">
              {issues.slice(0, 8).map((i) => (
                <li key={i.id}>
                  <Link href={`${base}/issues/${i.number}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 -outline-offset-2 transition-colors hover:bg-well">
                    <span className="min-w-14 font-mono max-sm:min-w-0 text-xs text-faint">
                      {project.code}-{i.number}
                    </span>
                    <span className="min-w-40 flex-1 text-sm max-sm:order-first max-sm:line-clamp-2 max-sm:basis-full sm:truncate">{i.title}</span>
                    <span className="flex gap-4">
                      <Badge value={i.type} />
                      <Badge value={i.priority} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted">No open issues.</p>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-4">
          <SectionTitle className="mb-4">Team</SectionTitle>
          <ul className="space-y-3">
            {(members ?? []).map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <Avatar size="sm" name={displayName(m.profiles)} />
                <span className="flex-1 truncate text-sm">{displayName(m.profiles)}</span>
                {canManage || m.user_id === user.id ? (
                  <form action={setFocus} className="flex items-center gap-1">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <Select name="focus" defaultValue={m.focus} options={focusOptions} compact className="w-28" aria-label={`Focus for ${displayName(m.profiles)}`} />
                    <button className="text-xs text-muted hover:text-ink pointer-coarse:px-2.5 pointer-coarse:py-3.5">Set</button>
                  </form>
                ) : (
                  <Badge value={m.focus} />
                )}
                {canManage && m.user_id === user.id && <span className="w-4 pointer-coarse:w-8" />}
                {canManage && m.user_id !== user.id && (
                  <form action={removeProjectMember}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <button className="w-4 font-mono text-xs text-signal pointer-coarse:w-8 pointer-coarse:py-3.5" title="Remove from project" aria-label={`Remove ${displayName(m.profiles)} from project`}>
                      x
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {canManage && addable.length > 0 && (
            <form action={addProjectMember} className="mt-4 flex gap-2 border-t border-line pt-4">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <Select
                name="user_id"
                options={addable.map((m) => ({ value: m.user_id, label: displayName(m.profiles) }))}
                compact
                className="min-w-0 flex-1"
                aria-label="Person to add"
              />
              <Button tone="secondary" className="!py-1">
                Add
              </Button>
            </form>
          )}
        </Card>

        {canManage && (
          <Card className="p-4">
            <SectionTitle className="mb-4">Project settings</SectionTitle>
            <form action={updateProject} className="space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <Field label="Name">
                <input name="name" defaultValue={project.name} required className={inputClass} />
              </Field>
              <Field label="Short code" hint={`Used for tasks, like ${project.code}-12, and in commit messages.`}>
                <input name="code" defaultValue={project.code} required pattern="[A-Za-z][A-Za-z0-9]{1,9}" title="2 to 10 letters and digits, starting with a letter" className={`${inputClass} uppercase`} />
              </Field>
              <Field label="Client">
                <input name="client_name" defaultValue={project.client_name ?? ""} className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phase">
                  <Select name="phase" defaultValue={project.phase} options={PHASES.map((p) => ({ value: p, label: label(p) }))} />
                </Field>
                <Field label="Health">
                  <Select name="health" defaultValue={project.health} options={HEALTHS.map((h) => ({ value: h, label: label(h) }))} />
                </Field>
                <Field label="Start">
                  <input name="start_date" type="date" defaultValue={project.start_date ?? ""} className={inputClass} />
                </Field>
                <Field label="Target">
                  <input name="target_date" type="date" defaultValue={project.target_date ?? ""} className={inputClass} />
                </Field>
              </div>
              <Button className="w-full">Save</Button>
            </form>
            <form action={deleteProject} className="mt-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <ConfirmButton tone="danger" className="w-full" message="Delete this project and all its docs, updates and issues?">
                Delete project
              </ConfirmButton>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

function RightNow({
  milestone,
  anyMilestones,
  latest,
  today,
  base,
}: {
  milestone?: Milestone;
  anyMilestones: boolean;
  latest?: DevUpdate;
  today: string;
  base: string;
}) {
  const { total, closed, percent } = milestone ? progress(milestone) : { total: 0, closed: 0, percent: 0 };
  const late = !!milestone && daysLate(milestone, today) > 0;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <SectionTitle>Right now</SectionTitle>
        <Link href={`${base}/timeline`} className="tap text-sm text-muted hover:text-ink">
          Timeline
        </Link>
      </div>
      {milestone ? (
        <>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="text-lg font-medium break-words">{milestone.title}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Badge value={milestone.status} />
                <span className={`font-mono text-xs ${late ? "font-medium text-signal" : "text-muted"}`}>{timing(milestone, today)}</span>
              </div>
            </div>
            <span className="font-dot text-5xl leading-none font-black">{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={`Progress of ${milestone.title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="mt-4 h-3 overflow-hidden rounded-[4px] border border-edge bg-glass-solid"
          >
            <div
              className={`h-full transition-[width] duration-700 motion-reduce:transition-none ${late ? "bg-signal" : "bg-ink"}`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">{total ? `${closed} of ${total} tasks closed` : "No tasks yet"}</p>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">{anyMilestones ? "Every milestone is done." : "No milestones yet."}</p>
      )}
      <div className="mt-4 border-t border-line pt-3 text-sm">
        {latest ? (
          <>
            <p className="text-xs text-muted">
              Latest update, {displayName(latest.profiles)}, {formatDate(latest.update_date)}
            </p>
            <p className="mt-0.5 line-clamp-2 break-words">{latest.headline ?? latest.body}</p>
          </>
        ) : (
          <p className="text-muted">No updates yet.</p>
        )}
      </div>
    </Card>
  );
}
