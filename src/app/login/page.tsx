import { signIn, signUp } from "@/app/actions/auth";
import { EntryShell } from "@/components/entry-shell";
import { Button, ErrorNote, Field, inputClass } from "@/components/ui";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, notice, mode } = (await searchParams) as Record<string, string | undefined>;
  const isSignUp = mode === "signup";

  return (
    <EntryShell>
        <h1 className="font-mono text-lg font-medium">{isSignUp ? "Create your account" : "Sign in"}</h1>
        <p className="mt-1 text-sm text-muted">Docs, dev updates and issues for every client project.</p>
        <form action={isSignUp ? signUp : signIn} className="mt-6 space-y-4">
          <ErrorNote message={error} />
          {notice && <p className="rounded-control border border-line bg-well px-3 py-2 text-sm">{notice}</p>}
          {isSignUp && (
            <Field label="Full name">
              <input name="full_name" required className={inputClass} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <input name="email" type="email" required className={inputClass} autoComplete="email" />
          </Field>
          <Field label="Password">
            <input
              name="password"
              type="password"
              required
              minLength={8}
              className={inputClass}
              autoComplete={isSignUp ? "new-password" : "current-password"}
            />
          </Field>
          <Button className="w-full">{isSignUp ? "Create account" : "Sign in"}</Button>
        </form>
        <p className="mt-6 text-sm text-muted">
          {isSignUp ? (
            <>
              Already have an account?{" "}
              <a href="/login" className="tap font-medium text-ink underline">
                Sign in
              </a>
            </>
          ) : (
            <>
              New here?{" "}
              <a href="/login?mode=signup" className="tap font-medium text-ink underline">
                Create an account
              </a>
            </>
          )}
        </p>
    </EntryShell>
  );
}
