import Link from "next/link";
import { createDocument } from "@/app/actions/project";
import { Button, Card, EmptyState, ErrorNote, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { DocumentRow } from "@/lib/types";

export default async function DocsPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/docs">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  const { data: docs } = await supabase
    .from("documents")
    .select("id, title, section, position, updated_at, content")
    .eq("project_id", project.id)
    .order("position")
    .returns<DocumentRow[]>();

  return (
    <div className="space-y-4">
      <ErrorNote message={error} />
      <form action={createDocument} className="flex gap-2">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="project_id" value={project.id} />
        <input name="title" placeholder="New document title" aria-label="New document title" className={`${inputClass} max-w-sm`} />
        <Button>Add document</Button>
      </form>
      {docs?.length ? (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {docs.map((d) => {
              const text = (d.content?.text ?? "").replace(/<!--[\s\S]*?-->/g, "").trim();
              return (
                <li key={d.id}>
                  <Link href={`${base}/docs/${d.id}`} className="flex items-center gap-4 px-4 py-3 -outline-offset-2 transition-colors hover:bg-well">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{d.title}</div>
                      <div className="truncate text-sm text-muted">{text || "Empty: click to start writing"}</div>
                    </div>
                    <span className="hidden text-xs text-faint sm:block">Edited {formatDate(d.updated_at)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        <EmptyState title="No documents yet" />
      )}
    </div>
  );
}
