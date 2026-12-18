import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-sm text-zinc-500">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/" className="text-sm underline">
        Go home
      </Link>
    </main>
  );
}
