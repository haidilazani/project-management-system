import { createWorkspace } from "@/app/actions/workspace";
import { signOut } from "@/app/actions/auth";
import { EntryShell } from "@/components/entry-shell";
import { Button, ErrorNote, Field, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  await requireUser();
  const { error } = (await searchParams) as Record<string, string | undefined>;

  return (
    <EntryShell>
        <h1 className="font-mono text-lg font-medium">Set up your workspace</h1>
        <p className="mt-1 text-sm text-muted">
          A workspace holds your company&apos;s projects and team. You can invite people after this.
        </p>
        <form action={createWorkspace} className="mt-6 space-y-4">
          <ErrorNote message={error} />
          <Field label="Company or team name">
            <input name="name" required className={inputClass} placeholder="Acme Software Sdn Bhd" />
          </Field>
          <Field label="Workspace URL" hint="Lowercase letters, numbers and dashes. Leave blank to use the name.">
            <input name="slug" className={inputClass} placeholder="acme" pattern="[a-z0-9-]*" />
          </Field>
          <Button className="w-full">Create workspace</Button>
        </form>
        <form action={signOut} className="mt-6">
          <button className="tap text-sm text-muted underline">Sign out</button>
        </form>
    </EntryShell>
  );
}
