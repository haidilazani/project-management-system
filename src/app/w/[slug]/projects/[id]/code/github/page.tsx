import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceView } from "@/components/code-view";
import { Card, SectionTitle } from "@/components/ui";
import { showable } from "@/lib/code";
import { GitHubError, repoFile, repoHistory } from "@/lib/github";
import { formatDate } from "@/lib/labels";
import { projectRepo, requireProject } from "@/lib/project";

/** One file as it is now on the repo's main branch. */
export default async function GitHubFilePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/github">) {
  const { slug, id } = await params;
  const { path } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  const repo = await projectRepo(supabase, project.id);
  if (!repo || !path) notFound();

  const [content, history] = await Promise.all([
    repoFile(repo, path, repo.main_branch).then(showable, (e) => {
      if (e instanceof GitHubError && e.status === 404) notFound();
      return { text: undefined, problem: "GitHub didn't give this file. Try again in a moment." };
    }),
    repoHistory(repo, path).catch(() => []),
  ]);

  return (
    <div className="space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; All files
      </Link>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="h-fit min-w-0 overflow-hidden">
          <h2 className="border-b border-line px-4 py-3 font-mono text-sm font-medium break-all">{path}</h2>
          {content.text ? <SourceView text={content.text} /> : <p className="px-4 py-6 text-sm text-muted">{content.problem ?? "This file is empty."}</p>}
        </Card>
        <Card className="h-fit overflow-hidden">
          <SectionTitle className="border-b border-line px-4 py-3">History</SectionTitle>
          <ol className="divide-y divide-line">
            {history.map((c) => (
              <li key={c.sha}>
                <Link href={`${base}/code/commits/${c.sha}`} prefetch={false} className="block px-4 py-2.5 text-sm -outline-offset-2 transition-colors hover:bg-well">
                  <span className="line-clamp-2 break-words">{c.message.split("\n")[0]}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {c.login ?? c.author}, {formatDate(c.at)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {!history.length && <p className="px-4 py-4 text-sm text-muted">No history to show.</p>}
        </Card>
      </div>
    </div>
  );
}
