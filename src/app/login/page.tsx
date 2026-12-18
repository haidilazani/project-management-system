import { signIn, signUp } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, inputClass } from "@/components/ui";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, notice, mode } = (await searchParams) as Record<string, string | undefined>;
  const isSignUp = mode === "signup";

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-xl font-semibold">{isSignUp ? "Create your account" : "Sign in"}</h1>
        <p className="mt-1 text-sm text-zinc-500">Docs, dev updates and issues for every client project.</p>
        <form action={isSignUp ? signUp : signIn} className="mt-6 space-y-4">
          <ErrorNote message={error} />
          {notice && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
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
        <p className="mt-4 text-center text-sm text-zinc-500">
          {isSignUp ? (
            <>
              Already have an account?{" "}
              <a href="/login" className="font-medium text-zinc-900 underline">
                Sign in
              </a>
            </>
          ) : (
            <>
              New here?{" "}
              <a href="/login?mode=signup" className="font-medium text-zinc-900 underline">
                Create an account
              </a>
            </>
          )}
        </p>
      </Card>
    </main>
  );
}
