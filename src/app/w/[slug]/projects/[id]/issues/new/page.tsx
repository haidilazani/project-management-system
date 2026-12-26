import { createIssue } from "@/app/actions/issue";
import { Button, Card, ErrorNote, Field, SectionTitle, Select, inputClass } from "@/components/ui";
import { ISSUE_TYPES, PRIORITIES, displayName, label } from "@/lib/labels";
import { projectPeople, requireProject } from "@/lib/project";

export default async function NewIssuePage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/issues/new">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const ctx = await requireProject(slug, id);
  const people = await projectPeople(ctx);

  return (
    <Card className="max-w-2xl p-5">
      <SectionTitle className="mb-4">New issue</SectionTitle>
      <form action={createIssue} className="space-y-4">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="project_id" value={ctx.project.id} />
        <ErrorNote message={error} />
        <Field label="Title">
          <input name="title" required className={inputClass} placeholder="Checkout fails when voucher is applied" />
        </Field>
        <Field label="Description" hint="Steps to reproduce, what you expected, what happened.">
          <textarea name="description" rows={8} className={inputClass} />
        </Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Type">
            <Select name="type" defaultValue="bug" options={ISSUE_TYPES.map((t) => ({ value: t, label: label(t) }))} />
          </Field>
          <Field label="Priority">
            <Select name="priority" defaultValue="medium" options={PRIORITIES.map((p) => ({ value: p, label: label(p) }))} />
          </Field>
          <Field label="Assignee">
            <Select
              name="assignee_id"
              defaultValue=""
              options={[{ value: "", label: "Unassigned" }, ...people.map((p) => ({ value: p.id, label: displayName(p) }))]}
            />
          </Field>
        </div>
        <Button>Create issue</Button>
      </form>
    </Card>
  );
}
