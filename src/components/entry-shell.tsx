import type { ReactNode } from "react";
import { AsciiField } from "./ascii-field";
import { Card } from "./ui";

/** Full-screen frame for pages outside a workspace: sign in, onboarding, not found. */
export function EntryShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative isolate grid min-h-dvh content-between gap-10 p-5 sm:p-8 lg:grid-cols-[1fr_26rem] lg:content-stretch">
      <AsciiField className="absolute inset-0 -z-10 bg-paper text-ink/45" />
      <p className="w-fit max-w-[11ch] self-start bg-paper px-3 py-2 font-dot text-4xl leading-none font-black sm:text-5xl lg:self-end lg:text-6xl">
        Project Management System
      </p>
      <Card className="w-full max-w-md self-center justify-self-center p-6 sm:p-8 lg:justify-self-end">{children}</Card>
    </main>
  );
}
