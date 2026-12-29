import Link from "next/link";
import { createMilestone, deleteMilestone, setMilestoneDone, updateMilestone } from "@/app/actions/milestone";
import { ActivityFeed } from "@/components/activity-feed";
import { AtRiskHint } from "@/components/at-risk-hint";
import { ConfirmButton } from "@/components/confirm-button";
import { MilestoneTimeline } from "@/components/milestone-timeline";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, LinkButton, SectionTitle, Select, inputClass } from "@/components/ui";
import { displayName, formatDate } from "@/lib/labels";
import { daysLate, progress, projectMilestones, timing } from "@/lib/milestones";
import { requireProject } from "@/lib/project";
import type { ActivityEvent, Milestone, Profile } from "@/lib/types";

export default async function TimelinePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/timeline">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, workspace, base, canManage, today } = await requireProject(slug, id);

  const [milestones, { data: events }, { data: members }] = await Promise.all([
    projectMilestones(supabase, project.id),
    supabase
      .from("activity_events")
      .select("*, projects(code), profiles(id, full_name, email, avatar_url)")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .limit(40)
      .returns<ActivityEvent[]>(),
    canManage
      ? supabase
          .from("workspace_members")
          .select("profiles(id, full_name, email, avatar_url)")
          .eq("workspace_id", workspace.id)
          .returns<{ profiles: Profile | null }[]>()
      : Promise.resolve({ data: [] as { profiles: Profile | null }[] }),
  ]);
  const people = (members ?? []).map((m) => m.profiles).filter((p): p is Profile => !!p);
  const late = milestones.filter((m) => daysLate(m, today) > 0);
  const ids = (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="project_id" value={project.id} />
    </>
  );

  return (
    <div className="space-y-6">
      <ErrorNote message={error} />
      <AtRiskHint slug={slug} project={project} late={late.length} canManage={canManage} />

      {canManage && milestones.length > 0 && (
        <LinkButton tone="secondary" href="#new-milestone" className="w-full lg:hidden">
          New milestone
        </LinkButton>
      )}

      {milestones.length ? (
        <Card className="overflow-hidden">
          <SectionTitle className="px-4 pt-4">Milestones</SectionTitle>
          <MilestoneTimeline milestones={milestones} today={today} />
        </Card>
      ) : (
        <EmptyState title="No milestones yet">
          {canManage ? "Add the first one below, then put tasks in it." : "A planner or owner can add milestones."}
        </EmptyState>
      )}

      <div className={`grid grid-cols-1 gap-6 ${canManage ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
        <div className="min-w-0 space-y-6">
          {milestones.length > 0 && (
            <Card className="overflow-hidden">
              <SectionTitle className="border-b border-line px-4 py-3">Details</SectionTitle>
              <ul className="divide-y divide-line">
                {milestones.map((m) => {
                  const { total, closed, percent } = progress(m);
                  const isLate = daysLate(m, today) > 0;
                  return (
                    <li key={m.id} id={`milestone-${m.id}`} className="px-4 md:scroll-mt-4 py-4">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <h3 className="min-w-40 flex-1 font-medium break-words">{m.title}</h3>
                        <Badge value={m.status} />
                        <span className={`font-mono text-xs ${isLate ? "font-medium text-signal" : "text-muted"}`}>{timing(m, today)}</span>
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {formatDate(m.start_date)} to {formatDate(m.due_date)}
                        {m.original_due_date !== m.due_date && `, originally ${formatDate(m.original_due_date)}`}
                        {m.completed_date && `, completed ${formatDate(m.completed_date)}`}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                        <Link href={`${base}/issues?status=all&milestone=${m.id}`} className="tap underline decoration-edge underline-offset-4 hover:decoration-ink">
                          {total ? `${closed} of ${total} tasks closed, ${percent}%` : "No tasks yet"}
                        </Link>
                        <Link href={`${base}/issues/new?milestone=${m.id}`} className="tap text-muted hover:text-ink">
                          Add a task
                        </Link>
                      </div>
                      {canManage && (
                        <div className="mt-3 space-y-3">
                          {(m.status === "done" || closed === total) && (
                            <form action={setMilestoneDone}>
                              {ids}
                              <input type="hidden" name="milestone_id" value={m.id} />
                              <input type="hidden" name="done" value={m.status === "done" ? "0" : "1"} />
                              <Button tone={m.status === "ready_for_review" ? "primary" : "secondary"}>
                                {m.status === "done" ? "Reopen" : "Confirm done"}
                              </Button>
                            </form>
                          )}
                          <details>
                            <summary className="tap w-fit cursor-pointer text-sm text-muted hover:text-ink">Edit</summary>
                            <form action={updateMilestone} className="mt-3 space-y-3">
                              {ids}
                              <input type="hidden" name="milestone_id" value={m.id} />
                              <MilestoneFields people={people} milestone={m} today={today} />
                              <Button>Save</Button>
                            </form>
                            <form action={deleteMilestone} className="mt-3">
                              {ids}
                              <input type="hidden" name="milestone_id" value={m.id} />
                              <ConfirmButton tone="danger" message="Delete this milestone? Its tasks and updates are kept.">
                                Delete milestone
                              </ConfirmButton>
                            </form>
                          </details>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card className="overflow-hidden">
            <SectionTitle className="border-b border-line px-4 py-3">Activity</SectionTitle>
            {events?.length ? (
              <ActivityFeed events={events} timezone={workspace.timezone} href={() => base} />
            ) : (
              <p className="px-4 py-6 text-sm text-muted">Nothing yet. Updates, closed tasks and milestone changes show up here.</p>
            )}
          </Card>
        </div>

        {canManage && (
          <Card id="new-milestone" className="h-fit p-5">
            <SectionTitle className="mb-4">New milestone</SectionTitle>
            <form action={createMilestone} className="space-y-3">
              {ids}
              <MilestoneFields people={people} today={today} />
              <Button className="w-full">Add milestone</Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

function MilestoneFields({ people, milestone, today }: { people: Profile[]; milestone?: Milestone; today: string }) {
  return (
    <>
      <Field label="Title">
        <input name="title" required maxLength={200} defaultValue={milestone?.title} className={inputClass} placeholder={milestone ? undefined : "Login and accounts"} />
      </Field>
      <Field label="Owner">
        <Select
          key={milestone?.owner_id}
          name="owner_id"
          defaultValue={milestone?.owner_id ?? ""}
          options={[{ value: "", label: "No owner" }, ...people.map((p) => ({ value: p.id, label: displayName(p) }))]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start">
          <input name="start_date" type="date" required defaultValue={milestone?.start_date ?? today} className={inputClass} />
        </Field>
        <Field label="Due">
          <input name="due_date" type="date" required defaultValue={milestone?.due_date} className={inputClass} />
        </Field>
      </div>
    </>
  );
}
