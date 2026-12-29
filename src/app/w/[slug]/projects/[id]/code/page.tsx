import Link from "next/link";
import { unlinkRepo } from "@/app/actions/github";
import { ConfirmButton } from "@/components/confirm-button";
import { FileTree } from "@/components/file-tree";
import { Avatar, Card, EmptyState, ErrorNote, SectionTitle } from "@/components/ui";
import { findingCounts } from "@/lib/checks/findings";
import { codeVersions, fileHref } from "@/lib/code";
import type { Manifest } from "@/lib/code-upload";
import { GitHubError, githubReady, repoTree, type Repo } from "@/lib/github";
import { displayName, formatDate } from "@/lib/labels";
import { projectRepo, requireProject } from "@/lib/project";
import type { Profile } from "@/lib/types";

export default async function CodePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code">) {
  const { slug, id } = await params;
  const { v, source, error: problem } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base, canManage } = await requireProject(slug, id);

  const [repo, versions, counts] = await Promise.all([
    projectRepo(supabase, project.id),
    codeVersions(supabase, project.id),
    findingCounts(supabase, project.id),
  ]);
  const open = counts.reduce((n, c) => n + (c.status === "open" ? Number(c.count) : 0), 0);
  const bugs = (
    <Link href={`${base}/code/bugs`} className="glass flex items-baseline justify-between gap-4 px-4 py-3 font-mono text-sm transition-colors hover:bg-well">
      <span className="font-medium">Possible bugs</span>
      <span className="text-xs text-muted">{open ? `${open} open` : "None open"} &gt;</span>
    </Link>
  );
  if (repo && source !== "uploads" && !v) {
    return (
      <div className="space-y-4">
        <ErrorNote message={problem} />
        {bugs}
        <GitHubCode slug={slug} projectId={project.id} base={base} repo={repo} canManage={canManage} hasUploads={versions.length > 0} />
      </div>
    );
  }
  const connect = !repo && canManage && (
    <p className="text-sm text-muted">
      {githubReady() ? (
        <a href={`/api/github/connect?${new URLSearchParams({ slug, project: project.id })}`} className="underline decoration-edge underline-offset-4 hover:text-ink">
          Link a GitHub repo
        </a>
      ) : (
        "To link a GitHub repo, set up the GitHub App first. The README has the steps."
      )}
    </p>
  );

  const latest = versions[0];
  if (!latest) {
    return (
      <div className="space-y-4">
        <ErrorNote message={problem} />
        <EmptyState title="No code yet">
          Attach files, a folder or a zip when you post in the{" "}
          <Link href={`${base}/updates`} className="underline">
            dev log
          </Link>
          .
        </EmptyState>
        {connect}
      </div>
    );
  }
  const shown = versions.find((x) => String(x.number) === v) ?? latest;
  const { data: manifest, error } = await supabase.rpc("code_manifest", { pid: project.id, version_number: shown.number });
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-4">
      <ErrorNote message={problem} />
      {bugs}
      {repo ? (
        <p className="text-sm text-muted">
          These are older uploads.{" "}
          <Link href={`${base}/code`} className="underline underline-offset-4 hover:text-ink">
            Current code is on GitHub
          </Link>
        </p>
      ) : (
        connect
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="h-fit overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-4 py-3">
            <SectionTitle>{shown === latest && !repo ? "Latest files" : `Files in version ${shown.number}`}</SectionTitle>
            <span className="text-xs text-muted">
              {shown.file_count} file{shown.file_count === 1 ? "" : "s"}, version {shown.number}
              {shown !== latest && (
                <>
                  {". "}
                  <Link href={`${base}/code${repo ? "?source=uploads" : ""}`} className="underline underline-offset-4 hover:text-ink">
                    Show latest
                  </Link>
                </>
              )}
            </span>
          </div>
          <FileTree
            files={Object.entries(manifest as Manifest).map(([path, f]) => ({ path, size: f.s }))}
            href={(path) => fileHref(base, path, shown.number)}
          />
        </Card>

        <Card className="h-fit overflow-hidden">
          <SectionTitle className="border-b border-line px-4 py-3">Versions</SectionTitle>
          <ol className="divide-y divide-line">
            {versions.map((x) => (
              <li key={x.id}>
                <Link href={`${base}/code/versions/${x.number}`} className="block px-4 py-3 -outline-offset-2 transition-colors hover:bg-well">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Avatar size="sm" name={displayName(x.profiles)} />
                    <span className="font-mono font-medium text-ink">Version {x.number}</span>
                    <span className="ml-auto">{formatDate(x.created_at)}</span>
                  </div>
                  {x.dev_updates && <p className="mt-1.5 line-clamp-2 text-sm break-words">{x.dev_updates.headline ?? x.dev_updates.body}</p>}
                  <p className="mt-1 font-mono text-xs text-muted">
                    {x.added} new, {x.modified} changed, {x.removed} removed
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

type PushRow = { id: string; branch: string; is_main: boolean; pusher_login: string; commit_count: number; created_at: string; profiles: Profile | null; code_commits: { message: string }[] };

async function GitHubCode({
  slug,
  projectId,
  base,
  repo,
  canManage,
  hasUploads,
}: {
  slug: string;
  projectId: string;
  base: string;
  repo: Repo;
  canManage: boolean;
  hasUploads: boolean;
}) {
  const { supabase } = await requireProject(slug, projectId);
  const [tree, { data: pushes }] = await Promise.all([
    repoTree(repo).catch((e) => (e instanceof GitHubError ? e.status : 0)),
    supabase
      .from("code_pushes")
      .select("id, branch, is_main, pusher_login, commit_count, created_at, profiles(id, full_name, email, avatar_url), code_commits(message)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(30)
      .order("position", { referencedTable: "code_commits", ascending: false })
      .limit(1, { referencedTable: "code_commits" })
      .returns<PushRow[]>(),
  ]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-4 py-3">
            <SectionTitle>Latest files</SectionTitle>
            <span className="text-xs break-all text-muted">
              {repo.full_name}, {repo.main_branch}
            </span>
          </div>
          {typeof tree === "number" ? (
            <p className="px-4 py-6 text-sm text-muted">
              {tree === 409
                ? "This repo is empty."
                : tree === 404 || tree === 401 || tree === 403
                  ? "GitHub no longer lets the app read this repo or branch. A planner or owner can link it again."
                  : "GitHub didn't answer. Try again in a moment."}
            </p>
          ) : (
            <>
              <FileTree files={tree.files} href={(path) => `${base}/code/github?${new URLSearchParams({ path })}`} />
              {tree.truncated && <p className="border-t border-line px-4 py-3 text-xs text-muted">This repo is very large, so GitHub listed only part of it.</p>}
            </>
          )}
        </Card>
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted">
          {hasUploads && (
            <Link href={`${base}/code?source=uploads`} className="underline decoration-edge underline-offset-4 hover:text-ink">
              Older uploads
            </Link>
          )}
          {canManage && (
            <form action={unlinkRepo} className="ml-auto">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={projectId} />
              <ConfirmButton tone="danger" message={`Unlink ${repo.full_name}? Recorded pushes are kept, and code can be uploaded again.`}>
                Unlink repo
              </ConfirmButton>
            </form>
          )}
        </div>
      </div>

      <Card className="h-fit overflow-hidden">
        <SectionTitle className="border-b border-line px-4 py-3">Pushes</SectionTitle>
        <ol className="divide-y divide-line">
          {(pushes ?? []).map((p) => (
            <li key={p.id}>
              <Link href={`${base}/code/pushes/${p.id}`} className="block px-4 py-3 -outline-offset-2 transition-colors hover:bg-well">
                <div className="flex items-center gap-2 text-xs text-muted">
                  <Avatar size="sm" name={p.profiles ? displayName(p.profiles) : p.pusher_login} />
                  <span className="min-w-0 truncate font-medium text-ink">{p.profiles ? displayName(p.profiles) : p.pusher_login}</span>
                  <span className="ml-auto whitespace-nowrap">{formatDate(p.created_at)}</span>
                </div>
                {p.code_commits[0] && <p className="mt-1.5 line-clamp-2 text-sm break-words">{p.code_commits[0].message.split("\n")[0]}</p>}
                <p className={`mt-1 font-mono text-xs break-all ${p.is_main ? "" : "text-muted"}`}>
                  {p.commit_count} commit{p.commit_count === 1 ? "" : "s"} to {p.branch}
                </p>
              </Link>
            </li>
          ))}
        </ol>
        {!pushes?.length && <p className="px-4 py-6 text-sm text-muted">Pushes show up here from now on.</p>}
      </Card>
    </div>
  );
}
