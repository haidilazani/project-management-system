import Link from "next/link";
import { deleteUpdate, postUpdate } from "@/app/actions/project";
import { Avatar, Button, Card, EmptyState, ErrorNote, Field, inputClass } from "@/components/ui";
import { displayName, formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { DevUpdate, Issue } from "@/lib/types";

type UpdateWithLinks = DevUpdate & { update_issue_links: { issues: Pick<Issue, "number" | "title"> | null }[] };

export default async function UpdatesPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/updates">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base, user, canManage } = await requireProject(slug, id);

  const [{ data: updates }, { data: openIssues }] = await Promise.all([
    supabase
      .from("dev_updates")
      .select(
        "id, project_id, author_id, body, update_date, created_at, profiles(id, full_name, email, avatar_url), update_issue_links(issues(number, title))",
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
      .limit(30),
  ]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        {updates?.length ? (
          updates.map((u) => (
            <Card key={u.id} className="p-4">
              <div className="mb-2 flex items-center gap-2 text-sm">
                <Avatar size="sm" name={displayName(u.profiles)} />
                <span className="font-medium">{displayName(u.profiles)}</span>
                <span className="text-zinc-400">· {formatDate(u.update_date)}</span>
                {(u.author_id === user.id || canManage) && (
                  <form action={deleteUpdate} className="ml-auto">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="project_id" value={project.id} />
                    <input type="hidden" name="update_id" value={u.id} />
                    <button className="text-xs text-zinc-400 hover:text-red-600">Delete</button>
                  </form>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm">{u.body}</p>
              {u.update_issue_links.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {u.update_issue_links.map(
                    (l) =>
                      l.issues && (
                        <Link
                          key={l.issues.number}
                          href={`${base}/issues/${l.issues.number}`}
                          className="rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 hover:bg-zinc-200"
                        >
                          #{l.issues.number} {l.issues.title}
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

      <Card className="h-fit p-4">
        <h2 className="mb-3 font-semibold">Post an update</h2>
        <form action={postUpdate} className="space-y-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="project_id" value={project.id} />
          <ErrorNote message={error} />
          <Field label="Date">
            <input name="update_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className={inputClass} />
          </Field>
          <Field label="What happened">
            <textarea
              name="body"
              rows={6}
              required
              className={inputClass}
              placeholder={"Done: login page and API\nNext: payment integration\nBlockers: waiting on client's logo"}
            />
          </Field>
          {openIssues && openIssues.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-zinc-800">Related issues</legend>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {openIssues.map((i) => (
                  <label key={i.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="issue_ids" value={i.id} />
                    <span className="text-zinc-400">#{i.number}</span>
                    <span className="truncate">{i.title}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Button className="w-full">Post update</Button>
        </form>
      </Card>
    </div>
  );
}
