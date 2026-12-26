import { EntryShell } from "@/components/entry-shell";
import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <EntryShell>
      <h1 className="font-mono text-lg font-medium">Not found</h1>
      <p className="mt-1 text-sm text-muted">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <LinkButton href="/" className="mt-6">
        Go home
      </LinkButton>
    </EntryShell>
  );
}
