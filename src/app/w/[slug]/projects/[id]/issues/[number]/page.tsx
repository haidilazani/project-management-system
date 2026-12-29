import Link from "next/link";
import { notFound } from "next/navigation";
import { addComment, updateIssue } from "@/app/actions/issue";
import { Avatar, Badge, Button, Card, ErrorNote, Field, LinkButton, Select, inputClass } from "@/components/ui";
import { findingHref, latestCheck, sourceName, type FindingRow } from "@/lib/checks/findings";
import { ISSUE_STATUSES, ISSUE_TYPES, PRIORITIES, displayName, formatDate, label } from "@/lib/labels";
import { projectMilestones } from "@/lib/milestones";
import { projectPeople, projectRepo, requireProject } from "@/lib/project";
import type { Issue, IssueComment, LinkKind, Profile } from "@/lib/types";

type Row = Issue & { reporter: Profile | null };

export default async function IssuePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/issues/[number]">) {
  const { slug, id, number } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const ctx = await requireProject(slug, id);
  const { supabase, project, base } = ctx;
  if (!/^\d+$/.test(number)) notFound();

  const { data: issue } = await supabase
    .from("issues")
    .select("*, reporter:profiles!issues_reporter_id_fkey(id, full_name, email, avatar_url)")
    .eq("project_id", project.id)
    .eq("number", Number(number))
    .maybeSingle<Row>();
  if (!issue) notFound();

  const [{ data: comments }, { data: links }, people, milestones, { data: commits }, repo, { data: findings }, check] = await Promise.all([
    supabase
      .from("issue_comments")
      .select("id, issue_id, author_id, body, created_at, profiles(id, full_name, email, avatar_url)")
      .eq("issue_id", issue.id)
      .order("created_at")
      .returns<IssueComment[]>(),
    supabase
      .from("update_issue_links")
      .select("kind, dev_updates(id, headline, body, update_date)")
      .eq("issue_id", issue.id)
      .returns<{ kind: LinkKind; dev_updates: { id: string; headline: string | null; body: string; update_date: string } | null }[]>(),
    projectPeople(ctx),
    projectMilestones(supabase, project.id),
    supabase
      .from("commit_issue_links")
      .select("push_id, sha, code_commits(message, author_name, author_login)")
      .eq("issue_id", issue.id)
      .returns<{ push_id: string; sha: string; code_commits: { message: string; author_name: string; author_login: string | null } | null }[]>(),
    projectRepo(supabase, project.id),
    supabase
      .from("code_findings")
      .select("id, rule, path, line, status, found_in, resolved_in")
      .eq("issue_id", issue.id)
      .returns<Pick<FindingRow, "id" | "rule" | "path" | "line" | "status" | "found_in" | "resolved_in">[]>(),
    latestCheck(supabase, project.id),
  ]);

  const hidden = (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="project_id" value={project.id} />
      <input type="hidden" name="issue_id" value={issue.id} />
      <input type="hidden" name="number" value={issue.number} />
    </>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <Link href={`${base}/issues`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
          &lt; All issues
        </Link>
        <ErrorNote message={error} />
        <div>
          <div className="flex items-baseline gap-x-3 max-sm:flex-col">
            <span className="font-mono whitespace-nowrap text-faint">
              {project.code}-{issue.number}
            </span>
            <h2 className="max-w-full min-w-0 text-xl font-medium break-words">{issue.title}</h2>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
            <Badge value={issue.status} />
            <Badge value={issue.type} />
            <Badge value={issue.priority} />
          </div>
          <p className="mt-2 text-xs text-muted">
            Reported by {displayName(issue.reporter)} on {formatDate(issue.created_at)}
          </p>
        </div>

        <LinkButton tone="secondary" href="#issue-fields" className="w-full lg:hidden">
          Status and assignee
        </LinkButton>

        <Card className="p-4">
          <p className="whitespace-pre-wrap text-sm">{issue.description || <span className="text-faint">No description.</span>}</p>
          {(findings ?? []).map((f) => (
            <p key={f.id} className="mt-3 text-sm text-muted">
              {f.status === "resolved" ? (
                `The code check no longer finds this in ${sourceName(f.resolved_in!)}.`
              ) : (
                <Link href={findingHref(base, f, f.rule === "pasted-error" || !check ? f.found_in : check.source)} prefetch={false} className="font-mono text-xs break-all underline decoration-edge underline-offset-4 hover:text-ink">
                  Open {f.path}
                  {f.line ? `:${f.line}` : ""}
                </Link>
              )}
            </p>
          ))}
        </Card>

        <h3 className="pt-2 font-mono text-sm font-medium">Comments</h3>
        {(comments ?? []).map((c) => (
          <Card key={c.id} className="p-4">
            <div className="mb-1 flex items-center gap-2 text-xs text-muted">
              <Avatar size="sm" name={displayName(c.profiles)} />
              {displayName(c.profiles)}, {formatDate(c.created_at)}
            </div>
            <p className="whitespace-pre-wrap text-sm">{c.body}</p>
          </Card>
        ))}
        <form action={addComment} className="space-y-2">
          {hidden}
          <textarea name="body" rows={3} required className={inputClass} placeholder="Add a comment" aria-label="Comment" />
          <Button>Comment</Button>
        </form>
      </div>

      <div id="issue-fields" className="space-y-4">
        <Card className="p-4">
          <form action={updateIssue} className="space-y-3">
            {hidden}
            <Field label="Status">
              <Select key={issue.status} name="status" defaultValue={issue.status} options={ISSUE_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
            </Field>
            <Field label="Priority">
              <Select name="priority" defaultValue={issue.priority} options={PRIORITIES.map((p) => ({ value: p, label: label(p) }))} />
            </Field>
            <Field label="Type">
              <Select name="type" defaultValue={issue.type} options={ISSUE_TYPES.map((t) => ({ value: t, label: label(t) }))} />
            </Field>
            <Field label="Assignee">
              <Select
                name="assignee_id"
                defaultValue={issue.assignee_id ?? ""}
                options={[{ value: "", label: "Unassigned" }, ...people.map((p) => ({ value: p.id, label: displayName(p) }))]}
              />
            </Field>
            <Field label="Milestone">
              <Select
                key={issue.milestone_id}
                name="milestone_id"
                defaultValue={issue.milestone_id ?? ""}
                options={[{ value: "", label: "No milestone" }, ...milestones.map((m) => ({ value: m.id, label: m.title }))]}
              />
            </Field>
            <Button className="w-full">Update</Button>
          </form>
        </Card>

        {commits && commits.length > 0 && (
          <Card className="p-4">
            <h3 className="mb-3 font-mono text-sm font-medium">Finished by commit</h3>
            <ul className="space-y-2">
              {commits.map((c) => (
                <li key={c.sha} className="text-sm">
                  <Link href={`${base}/code/pushes/${c.push_id}`} className="line-clamp-2 break-words hover:underline hover:underline-offset-4">
                    {c.code_commits?.message.split("\n")[0]}
                  </Link>
                  <div className="text-xs text-faint">
                    {c.code_commits?.author_login ?? c.code_commits?.author_name}, <span className="font-mono">{c.sha.slice(0, 7)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {repo && issue.status !== "closed" && (
          <p className="px-1 text-xs text-muted">
            Write{" "}
            <code className="font-mono text-ink">
              fixes {project.code}-{issue.number}
            </code>{" "}
            in a commit on {repo.main_branch} to close this.
          </p>
        )}

        {links && links.length > 0 && (
          <Card className="p-4">
            <h3 className="mb-3 font-mono text-sm font-medium">In dev updates</h3>
            <ul className="space-y-2">
              {links.map(
                (l) =>
                  l.dev_updates && (
                    <li key={l.dev_updates.id} className="text-sm">
                      <div className="text-xs text-faint">{l.kind === "finishes" ? "Finished" : "Mentioned"} {formatDate(l.dev_updates.update_date)}</div>
                      <div className="line-clamp-2">{l.dev_updates.headline ?? l.dev_updates.body}</div>
                    </li>
                  ),
              )}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
