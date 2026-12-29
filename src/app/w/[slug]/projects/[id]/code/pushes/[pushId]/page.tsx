import Link from "next/link";
import { notFound } from "next/navigation";
import { reloadPush } from "@/app/actions/github";
import { ChangedFiles } from "@/components/changed-files";
import { Button, Card, ErrorNote, SectionTitle } from "@/components/ui";
import type { ChangedFile } from "@/lib/github";
import { displayName, formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { Profile } from "@/lib/types";

type Push = {
  id: string;
  repo_name: string;
  branch: string;
  forced: boolean;
  pusher_login: string;
  files_state: "names" | "ready" | "failed";
  created_at: string;
  profiles: Profile | null;
  code_commits: { sha: string; message: string; author_name: string; author_login: string | null; url: string; profiles: Profile | null }[];
  code_push_files: ChangedFile[];
};

export default async function PushPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/pushes/[pushId]">) {
  const { slug, id, pushId } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  if (!/^[0-9a-f-]{36}$/i.test(pushId)) notFound();

  const { data: push } = await supabase
    .from("code_pushes")
    .select(
      "id, repo_name, branch, forced, pusher_login, files_state, created_at, profiles(id, full_name, email, avatar_url), code_commits(sha, message, author_name, author_login, url, profiles(id, full_name, email, avatar_url)), code_push_files(path, previous_path, change, additions, deletions, patch)",
    )
    .eq("id", pushId)
    .eq("project_id", project.id)
    .order("position", { referencedTable: "code_commits", ascending: false })
    .order("path", { referencedTable: "code_push_files" })
    .maybeSingle<Push>();
  if (!push) notFound();

  return (
    <div className="space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; Code
      </Link>
      <ErrorNote message={error} />
      <div>
        <h2 className="text-xl font-medium break-words">Push to {push.branch}</h2>
        <p className="mt-1 text-sm text-muted">
          {push.profiles ? displayName(push.profiles) : push.pusher_login}, {formatDate(push.created_at)}, {push.repo_name}
          {push.forced && ". This was a force push, so it replaced earlier commits."}
        </p>
      </div>
      <Card className="overflow-hidden">
        <SectionTitle className="border-b border-line px-4 py-3">
          {push.code_commits.length} commit{push.code_commits.length === 1 ? "" : "s"}
        </SectionTitle>
        <ul className="divide-y divide-line">
          {push.code_commits.map((c) => (
            <li key={c.sha} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2.5">
              <span className="min-w-48 flex-1 text-sm break-words whitespace-pre-wrap">{c.message}</span>
              <span className="text-xs text-muted">{c.profiles ? displayName(c.profiles) : (c.author_login ?? c.author_name)}</span>
              <a href={c.url} aria-label={`Commit ${c.sha.slice(0, 7)} on GitHub`} className="tap font-mono text-xs underline decoration-edge underline-offset-4 hover:decoration-ink">
                {c.sha.slice(0, 7)}
              </a>
            </li>
          ))}
        </ul>
        {!push.code_commits.length && <p className="px-4 py-4 text-sm text-muted">No new commits, for example a new branch or a branch moved back.</p>}
      </Card>
      {push.files_state !== "ready" && (
        <form action={reloadPush} className="flex flex-wrap items-center gap-3 rounded-control border border-line bg-well px-4 py-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="project_id" value={project.id} />
          <input type="hidden" name="push_id" value={push.id} />
          <p className="flex-1 text-sm">{push.files_state === "failed" ? "The line changes couldn't be loaded." : "The line changes are still loading."}</p>
          <Button tone="secondary">Load changes</Button>
        </form>
      )}
      {(push.code_push_files.length > 0 || push.files_state === "ready") && (
        <ChangedFiles files={push.code_push_files} namesOnly={push.files_state !== "ready"} />
      )}
    </div>
  );
}
