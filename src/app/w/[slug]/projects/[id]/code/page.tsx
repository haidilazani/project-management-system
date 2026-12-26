import Link from "next/link";
import { Avatar, Card, EmptyState, SectionTitle } from "@/components/ui";
import { codeVersions, fileHref } from "@/lib/code";
import type { Manifest } from "@/lib/code-upload";
import { displayName, formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";

type Folder = { folders: Map<string, Folder>; files: { name: string; path: string; size: number }[] };

function toTree(manifest: Manifest): Folder {
  const root: Folder = { folders: new Map(), files: [] };
  for (const path of Object.keys(manifest).sort((a, b) => a.localeCompare(b))) {
    const parts = path.split("/");
    const name = parts.pop()!;
    let at = root;
    for (const part of parts) {
      if (!at.folders.has(part)) at.folders.set(part, { folders: new Map(), files: [] });
      at = at.folders.get(part)!;
    }
    at.files.push({ name, path, size: manifest[path].s });
  }
  return root;
}

const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export default async function CodePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code">) {
  const { slug, id } = await params;
  const { v } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);

  const versions = await codeVersions(supabase, project.id);
  const latest = versions[0];
  if (!latest) {
    return (
      <EmptyState title="No code yet">
        Attach files, a folder or a zip when you post in the{" "}
        <Link href={`${base}/updates`} className="underline">
          dev log
        </Link>
        .
      </EmptyState>
    );
  }
  const shown = versions.find((x) => String(x.number) === v) ?? latest;
  const { data: manifest, error } = await supabase.rpc("code_manifest", { pid: project.id, version_number: shown.number });
  if (error) throw new Error(error.message);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="h-fit overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-4 py-3">
          <SectionTitle>{shown === latest ? "Latest files" : `Files in version ${shown.number}`}</SectionTitle>
          <span className="text-xs text-muted">
            {shown.file_count} file{shown.file_count === 1 ? "" : "s"}, version {shown.number}
            {shown !== latest && (
              <>
                {". "}
                <Link href={`${base}/code`} className="underline underline-offset-4 hover:text-ink">
                  Show latest
                </Link>
              </>
            )}
          </span>
        </div>
        <div className="p-2">
          <Tree folder={toTree(manifest as Manifest)} open={shown.file_count <= 60} href={(path) => fileHref(base, path, shown.number)} />
        </div>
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
  );
}

function Tree({ folder, open, href }: { folder: Folder; open: boolean; href: (path: string) => string }) {
  return (
    <ul className="font-mono text-sm">
      {[...folder.folders].map(([name, inner]) => (
        <li key={name}>
          <details open={open}>
            <summary className="cursor-pointer rounded-control px-2 py-1 hover:bg-well">{name}/</summary>
            <div className="ml-3 border-l border-line pl-2">
              <Tree folder={inner} open={open} href={href} />
            </div>
          </details>
        </li>
      ))}
      {folder.files.map((f) => (
        <li key={f.path}>
          <Link href={href(f.path)} prefetch={false} className="flex justify-between gap-4 rounded-control px-2 py-1 hover:bg-well">
            <span className="min-w-0 truncate">{f.name}</span>
            <span className="shrink-0 text-xs text-faint">{size(f.size)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
