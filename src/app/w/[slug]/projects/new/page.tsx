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
        <Card className="space-y-4 p-4">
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
          <legend className="mb-2 text-sm font-medium text-zinc-800">Template</legend>
          <div className="grid gap-3 md:grid-cols-3">
            {TEMPLATES.map((t, i) => (
              <label
                key={t.key}
                className="cursor-pointer rounded-lg border border-zinc-200 bg-white p-3 has-[:checked]:border-zinc-900 has-[:checked]:ring-1 has-[:checked]:ring-zinc-900"
              >
                <input type="radio" name="template_type" value={t.key} defaultChecked={i === 0} className="sr-only" />
                <div className="font-medium">{t.label}</div>
                <div className="text-xs text-zinc-500">{t.description}</div>
                <div className="mt-2 text-xs text-zinc-400">{t.sections.length} starter docs</div>
              </label>
            ))}
          </div>
        </fieldset>

        <Button>Create project</Button>
      </form>
    </div>
  );
}
