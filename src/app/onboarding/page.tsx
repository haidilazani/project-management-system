import { createWorkspace } from "@/app/actions/workspace";
import { signOut } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  await requireUser();
  const { error } = (await searchParams) as Record<string, string | undefined>;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-xl font-semibold">Set up your workspace</h1>
        <p className="mt-1 text-sm text-zinc-500">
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
        <form action={signOut} className="mt-4 text-center">
          <button className="text-sm text-zinc-500 underline">Sign out</button>
        </form>
      </Card>
    </main>
  );
}
