import Link from "next/link";
import { deleteUpdate } from "@/app/actions/project";
import { UpdateForm } from "@/components/update-form";
import { Avatar, Card, EmptyState, ErrorNote, Field, LinkButton, SectionTitle, Select, inputClass } from "@/components/ui";
import { displayName, formatDate } from "@/lib/labels";
import { currentMilestone, projectMilestones } from "@/lib/milestones";
import { projectRepo, requireProject } from "@/lib/project";
import type { DevUpdate, Issue, LinkKind } from "@/lib/types";

type UpdateWithLinks = DevUpdate & { milestones: { title: string } | null; code_versions: { number: number }[]; update_issue_links: { kind: LinkKind; issues: Pick<Issue, "number" | "title"> | null }[] };

export default async function UpdatesPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/updates">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base, user, canManage, today } = await requireProject(slug, id);

  const [{ data: updates }, { data: openIssues }, milestones, repo] = await Promise.all([
    supabase
      .from("dev_updates")
      .select(
        "*, milestones(title), code_versions(number), profiles(id, full_name, email, avatar_url), update_issue_links(kind, issues(number, title))",
      )
      .eq("project_id", project.id)
      .order("update_date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<UpdateWithLinks[]>(),
    supabase
      .from("issues")
      .select("id, number, title")
      .eq("project_id", project.id)
      .neq("status", "closed")
      .order("number", { ascending: false })
      .limit(100),
    projectMilestones(supabase, project.id),
    projectRepo(supabase, project.id),
  ]);

  const active = milestones.filter((m) => m.status !== "done");
  const current = currentMilestone(milestones)?.id ?? "";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <LinkButton tone="secondary" href="#post-update" className="w-full lg:hidden">
          Post an update
        </LinkButton>
        {updates?.length ? (
          updates.map((u) => (
            <Card key={u.id} className="p-5">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <Avatar size="sm" name={displayName(u.profiles)} />
                <span className="font-medium">{displayName(u.profiles)}</span>
                <span className="text-faint">{formatDate(u.update_date)}</span>
                {u.milestones && <span className="min-w-0 truncate text-xs text-muted max-sm:order-last max-sm:basis-full">{u.milestones.title}</span>}
                {(u.author_id === user.id || canManage) && (
                  <form action={deleteUpdate} className="ml-auto">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="project_id" value={project.id} />
                    <input type="hidden" name="update_id" value={u.id} />
                    <button className="tap text-xs text-faint hover:text-signal">Delete</button>
                  </form>
                )}
              </div>
              {u.headline && <p className="mb-1 font-medium break-words">{u.headline}</p>}
              <p className="whitespace-pre-wrap text-sm break-words">{u.body}</p>
              {u.code_versions.map((v) => (
                <Link
                  key={v.number}
                  href={`${base}/code/versions/${v.number}`}
                  className="tap mt-3 block w-fit font-mono text-xs underline decoration-edge underline-offset-4 hover:decoration-ink"
                >
                  Code, version {v.number}
                </Link>
              ))}
              {u.update_issue_links.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                  {u.update_issue_links.map(
                    (l) =>
                      l.issues && (
                        <Link
                          key={l.issues.number}
                          href={`${base}/issues/${l.issues.number}`}
                          className="font-mono text-xs text-muted underline decoration-edge underline-offset-4 hover:text-ink"
                        >
                          {l.kind === "finishes" && "Finished "}
                          {project.code}-{l.issues.number} {l.issues.title}
                        </Link>
                      ),
                  )}
                </div>
              )}
            </Card>
          ))
        ) : (
          <EmptyState title="No dev updates yet">Post what got done, what&apos;s next and any blockers.</EmptyState>
        )}
      </div>

      <Card id="post-update" className="h-fit p-5">
        <SectionTitle className="mb-4">Post an update</SectionTitle>
        <UpdateForm projectId={project.id} repo={repo?.full_name}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="project_id" value={project.id} />
          <ErrorNote message={error} />
          <Field label="Date">
            <input name="update_date" type="date" defaultValue={today} className={inputClass} />
          </Field>
          {active.length > 0 && (
            <Field label="Milestone">
              <Select
                key={current}
                name="milestone_id"
                defaultValue={current}
                options={[{ value: "", label: "No milestone" }, ...active.map((m) => ({ value: m.id, label: m.title }))]}
              />
            </Field>
          )}
          <Field label="Headline" hint="Everyone in the workspace sees this line. Leave out code and file names.">
            <input name="headline" required maxLength={140} className={inputClass} placeholder="Login works end to end" />
          </Field>
          <Field label="What happened" hint="Only the project team, planners and owners see this.">
            <textarea
              name="body"
              rows={6}
              required
              className={inputClass}
              placeholder={"Done: login page and API\nNext: payment integration\nBlockers: waiting on client's logo"}
            />
          </Field>
          {openIssues && openIssues.length > 0 && (
            <fieldset className="min-w-0">
              <legend className="mb-1.5 font-mono text-xs font-medium">Tasks</legend>
              <div className="max-h-60 space-y-1.5 pr-1 overflow-y-auto">
                {openIssues.map((i) => (
                  <div key={i.id} className="flex items-center gap-2 text-sm">
                    <span className="font-mono text-xs whitespace-nowrap text-faint">
                      {project.code}-{i.number}
                    </span>
                    <span className="min-w-0 flex-1 truncate" title={i.title}>
                      {i.title}
                    </span>
                    <Select
                      name={`task_${i.id}`}
                      defaultValue=""
                      compact
                      className="w-28 shrink-0"
                      aria-label={`${project.code}-${i.number} ${i.title}`}
                      options={[
                        { value: "", label: "None" },
                        { value: "mentions", label: "Mentions" },
                        { value: "finishes", label: "Finishes" },
                      ]}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          )}
        </UpdateForm>
      </Card>
    </div>
  );
}
