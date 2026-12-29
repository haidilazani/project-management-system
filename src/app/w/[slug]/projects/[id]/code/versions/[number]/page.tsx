import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteCodeVersion } from "@/app/actions/code";
import { ChangeMark } from "@/components/code-view";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, ErrorNote, SectionTitle } from "@/components/ui";
import { codeVersions, fileHref, type Change } from "@/lib/code";
import { displayName, formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";

export default async function CodeVersionPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/versions/[number]">) {
  const { slug, id, number } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base, canManage } = await requireProject(slug, id);

  const version = (await codeVersions(supabase, project.id)).find((v) => String(v.number) === number);
  if (!version) notFound();
  const { data } = await supabase.rpc("code_changes", { pid: project.id, version_number: version.number });
  const changes = (data ?? []) as { path: string; change: Change }[];

  return (
    <div className="max-w-3xl space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; Code
      </Link>
      <ErrorNote message={error} />
      <div>
        <h2 className="text-xl font-medium">Version {version.number}</h2>
        <p className="mt-1 text-sm text-muted">
          {displayName(version.profiles)}, {formatDate(version.created_at)}. Uploaded as{" "}
          {version.scope === "whole" ? "the whole project" : "a few files"}.
        </p>
        {version.dev_updates && <p className="mt-2 break-words">{version.dev_updates.headline ?? version.dev_updates.body}</p>}
        <Link href={`${base}/code?v=${version.number}`} className="tap mt-2 inline-block text-sm underline decoration-edge underline-offset-4 hover:decoration-ink">
          Browse all {version.file_count} files in this version
        </Link>
      </div>
      <Card className="overflow-hidden">
        <SectionTitle className="border-b border-line px-4 py-3">
          {version.added} new, {version.modified} changed, {version.removed} removed
        </SectionTitle>
        <ul className="divide-y divide-line">
          {changes.map((c) => (
            <li key={c.path}>
              <Link
                href={fileHref(base, c.path, version.number, "diff")}
                prefetch={false}
                className="flex items-baseline gap-4 px-4 py-2 font-mono text-sm pointer-coarse:py-3 -outline-offset-2 transition-colors hover:bg-well"
              >
                <span className="min-w-0 flex-1 break-all">{c.path}</span>
                <ChangeMark change={c.change} />
              </Link>
            </li>
          ))}
        </ul>
        {!changes.length && <p className="px-4 py-6 text-sm text-muted">Same files as the version before it.</p>}
      </Card>
      {canManage && (
        <form action={deleteCodeVersion}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="project_id" value={project.id} />
          <input type="hidden" name="number" value={version.number} />
          <ConfirmButton tone="danger" message={`Delete version ${version.number}? This can't be undone. Other versions keep their files.`}>
            Delete version
          </ConfirmButton>
        </form>
      )}
    </div>
  );
}
