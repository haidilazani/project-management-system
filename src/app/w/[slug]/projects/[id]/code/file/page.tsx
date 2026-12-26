import Link from "next/link";
import { notFound } from "next/navigation";
import { ChangeMark, DiffView, SourceView } from "@/components/code-view";
import { Card, LinkButton, SectionTitle } from "@/components/ui";
import { codeVersions, fileHref, readText, type FileStep } from "@/lib/code";
import { displayName, formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";

const tab = (active: boolean) =>
  `rounded-control border px-3 py-1.5 font-mono text-xs transition-colors ${active ? "border-ink bg-ink text-paper" : "border-line bg-well text-muted hover:border-edge hover:text-ink"}`;

export default async function CodeFilePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/file">) {
  const { slug, id } = await params;
  const { path, v, view } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  if (!path) notFound();

  const [{ data }, versions] = await Promise.all([
    supabase.rpc("code_file_history", { pid: project.id, file_path: path }),
    codeVersions(supabase, project.id),
  ]);
  const history = (data ?? []) as FileStep[];
  // The change that produced the file as it was in version v.
  const step = v && /^\d+$/.test(v) ? history.find((h) => h.number <= Number(v)) : history[0];
  if (!step) notFound();

  const diff = view === "diff" || step.change === "removed";
  const [now, before] = await Promise.all([
    readText(supabase, project.id, step.sha256),
    readText(supabase, project.id, diff ? step.old_sha256 : null),
  ]);
  const problem = now.problem ?? before.problem;
  const author = (n: number) => displayName(versions.find((x) => x.number === n)?.profiles);

  return (
    <div className="space-y-4">
      <Link href={`${base}/code`} className="block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; All files
      </Link>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="h-fit min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <h2 className="min-w-40 flex-1 font-mono text-sm font-medium break-all">{path}</h2>
            {step.change !== "removed" && (
              <>
                <Link href={fileHref(base, path, step.number)} aria-current={diff ? undefined : "page"} className={tab(!diff)}>
                  File
                </Link>
                <Link href={fileHref(base, path, step.number, "diff")} aria-current={diff ? "page" : undefined} className={tab(diff)}>
                  Changes
                </Link>
                <a href={`${base}/code/download?${new URLSearchParams({ path, v: String(step.number) })}`} className={tab(false)}>
                  Download
                </a>
              </>
            )}
          </div>
          {diff && (
            <p className="px-4 py-2 text-xs text-muted">
              <ChangeMark change={step.change} /> in version {step.number} by {author(step.number)}
            </p>
          )}
          {problem ? (
            <p className="px-4 py-6 text-sm text-muted">{problem}</p>
          ) : diff ? (
            <DiffView before={before.text ?? ""} after={now.text ?? ""} />
          ) : now.text ? (
            <SourceView text={now.text} />
          ) : (
            <p className="px-4 py-6 text-sm text-muted">This file is empty.</p>
          )}
        </Card>

        <Card className="h-fit overflow-hidden">
          <SectionTitle className="border-b border-line px-4 py-3">History</SectionTitle>
          <ol className="divide-y divide-line">
            {history.map((h) => (
              <li key={h.number}>
                <Link
                  href={fileHref(base, path, h.number, "diff")}
                  aria-current={h === step ? "true" : undefined}
                  className={`block px-4 py-2.5 text-sm -outline-offset-2 transition-colors hover:bg-well ${h === step ? "bg-well font-medium" : ""}`}
                >
                  <span className="flex justify-between gap-3">
                    <span className="font-mono">Version {h.number}</span>
                    <ChangeMark change={h.change} />
                  </span>
                  <span className="mt-0.5 block text-xs font-normal text-muted">
                    {author(h.number)}, {formatDate(h.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {versions.length > 0 && step.number !== history[0].number && (
            <div className="border-t border-line p-3">
              <LinkButton tone="secondary" href={fileHref(base, path)} className="w-full">
                Newest
              </LinkButton>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
