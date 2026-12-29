import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { linkRepo } from "@/app/actions/github";
import { Button, Card, EmptyState, ErrorNote, Field, SectionTitle, Select, inputClass } from "@/components/ui";
import { CONNECT_COOKIE, installUrl, openConnect, userRepos } from "@/lib/github";
import { requireProject } from "@/lib/project";

export default async function ConnectRepoPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/connect">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { project, user, base, canManage } = await requireProject(slug, id);
  if (!canManage) notFound();

  const connect = openConnect((await cookies()).get(CONNECT_COOKIE)?.value);
  const start = `/api/github/connect?${new URLSearchParams({ slug, project: project.id })}`;
  if (!connect?.token || connect.user !== user.id || connect.project !== project.id) {
    return (
      <EmptyState title="Sign in with GitHub to pick a repo">
        <a href={start} className="underline">
          Continue to GitHub
        </a>
      </EmptyState>
    );
  }
  const repos = await userRepos(connect.token).catch(() => null);
  if (!repos) {
    return (
      <EmptyState title="GitHub didn't answer">
        <a href={start} className="underline">
          Try again
        </a>
      </EmptyState>
    );
  }

  return (
    <div className="max-w-xl space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; Code
      </Link>
      <Card className="p-5">
        <SectionTitle>Link a GitHub repo</SectionTitle>
        <p className="mt-1 text-sm text-muted">The app can only read code. It never writes to your repo.</p>
        {repos.length > 0 ? (
          <form action={linkRepo} className="mt-4 space-y-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="project_id" value={project.id} />
            <ErrorNote message={error} />
            <Field label="Repo">
              <Select name="repo_id" options={repos.map((r) => ({ value: String(r.repo_id), label: r.full_name }))} />
            </Field>
            <Field label="Main branch" hint="Leave empty to use the repo's default branch. Only commits here close tasks.">
              <input name="main_branch" className={inputClass} placeholder={repos.length === 1 ? repos[0].main_branch : "Default branch"} />
            </Field>
            <Button>Link repo</Button>
          </form>
        ) : (
          <p className="mt-4 text-sm">The app isn&apos;t installed on any repo you can open yet.</p>
        )}
        <a href={installUrl()} className="tap mt-4 inline-block text-sm underline decoration-edge underline-offset-4 hover:decoration-ink">
          {repos.length ? "Not listed? Choose which repos the app can read" : "Install it on GitHub"}
        </a>
      </Card>
    </div>
  );
}
