import Link from "next/link";
import { notFound } from "next/navigation";
import { ChangedFiles } from "@/components/changed-files";
import { EmptyState } from "@/components/ui";
import { GitHubError, repoCommit } from "@/lib/github";
import { formatDate } from "@/lib/labels";
import { projectRepo, requireProject } from "@/lib/project";

export default async function CommitPage({ params }: PageProps<"/w/[slug]/projects/[id]/code/commits/[sha]">) {
  const { slug, id, sha } = await params;
  const { supabase, project, base } = await requireProject(slug, id);
  const repo = await projectRepo(supabase, project.id);
  if (!repo) notFound();
  const found = await repoCommit(repo, sha).catch((e) => {
    if (e instanceof GitHubError && (e.status === 404 || e.status === 422)) notFound();
    return null;
  });
  if (!found) return <EmptyState title="GitHub didn't answer">Try again in a moment.</EmptyState>;
  const { commit, files } = found;
  const [title, ...rest] = commit.message.split("\n");

  return (
    <div className="space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; Code
      </Link>
      <div>
        <h2 className="text-xl font-medium break-words">{title}</h2>
        {rest.join("\n").trim() && <p className="mt-2 text-sm break-words whitespace-pre-wrap">{rest.join("\n").trim()}</p>}
        <p className="mt-2 text-sm text-muted">
          {commit.login ?? commit.author}, {formatDate(commit.at)},{" "}
          <a href={commit.url} className="font-mono underline decoration-edge underline-offset-4 hover:decoration-ink">
            {commit.sha.slice(0, 7)} on GitHub
          </a>
        </p>
      </div>
      <ChangedFiles files={files} />
    </div>
  );
}
