import { notFound } from "next/navigation";
import { createProject } from "@/app/actions/project";
import { Button, Card, ErrorNote, Field, PageHeader, inputClass } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { TEMPLATES } from "@/lib/templates";

export default async function NewProjectPage({ params, searchParams }: PageProps<"/w/[slug]/projects/new">) {
  const { slug } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { canManage } = await requireWorkspace(slug);
  if (!canManage) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New project" subtitle="Pick a template to start with ready-made documents." />
      <form action={createProject} className="space-y-6">
        <input type="hidden" name="slug" value={slug} />
        <ErrorNote message={error} />
        <Card className="space-y-4 p-5">
          <Field label="Project name">
            <input name="name" required className={inputClass} placeholder="Klinik Sejahtera booking system" />
          </Field>
          <Field label="Client">
            <input name="client_name" className={inputClass} placeholder="Klinik Sejahtera" />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Start date">
              <input name="start_date" type="date" className={inputClass} />
            </Field>
            <Field label="Target date">
              <input name="target_date" type="date" className={inputClass} />
            </Field>
          </div>
        </Card>

        <fieldset>
          <legend className="mb-3 font-mono text-sm font-medium">Template</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.map((t, i) => (
              <label
                key={t.key}
                className="group glass cursor-pointer p-4 transition-colors hover:border-edge has-[:checked]:border-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
              >
                <input type="radio" name="template_type" value={t.key} defaultChecked={i === 0} className="sr-only" />
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{t.label}</span>
                  <span aria-hidden className="font-mono text-xs whitespace-pre group-has-[:checked]:hidden">
                    ( )
                  </span>
                  <span aria-hidden className="hidden font-mono text-xs group-has-[:checked]:inline">
                    (*)
                  </span>
                </div>
                <div className="mt-1 text-xs text-muted">{t.description}</div>
                <div className="mt-3 font-mono text-xs text-faint">{t.sections.length} starter docs</div>
              </label>
            ))}
          </div>
        </fieldset>

        <Button>Create project</Button>
      </form>
    </div>
  );
}
