import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteDocument, saveDocument } from "@/app/actions/project";
import { ConfirmButton } from "@/components/confirm-button";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { DocumentRow } from "@/lib/types";

export default async function DocPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/docs/[docId]">) {
  const { slug, id, docId } = await params;
  const { error, saved } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, section, position, updated_at, content")
    .eq("id", docId)
    .eq("project_id", project.id)
    .maybeSingle<DocumentRow>();
  if (!doc) notFound();

  return (
    <div className="space-y-3">
      <Link href={`${base}/docs`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; All documents
      </Link>
      <ErrorNote message={error} />
      <Card className="p-4 sm:p-5">
        <form action={saveDocument} className="space-y-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="project_id" value={project.id} />
          <input type="hidden" name="doc_id" value={doc.id} />
          <input name="title" aria-label="Title" defaultValue={doc.title} className={`${inputClass} !text-lg font-medium`} />
          <textarea
            name="text"
            aria-label="Document text"
            defaultValue={doc.content?.text ?? ""}
            rows={24}
            className={`${inputClass} font-mono leading-relaxed`}
            placeholder="Write in Markdown…"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button>Save</Button>
            <span className="text-xs text-muted">
              {saved ? "Saved." : `Last edited ${formatDate(doc.updated_at)}`} Lines inside {"<!-- -->"} are writing prompts.
            </span>
          </div>
        </form>
      </Card>
      <form action={deleteDocument}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="project_id" value={project.id} />
        <input type="hidden" name="doc_id" value={doc.id} />
        <ConfirmButton tone="danger" message="Delete this document?">
          Delete document
        </ConfirmButton>
      </form>
    </div>
  );
}
