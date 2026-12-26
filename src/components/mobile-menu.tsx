"use client";

import { useRef, type ReactNode } from "react";

/** Collapsible workspace menu for small screens. Closes itself when a link inside is followed. */
export function MobileMenu({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className="group glass sticky top-3 z-10 mx-3 mt-3 md:hidden"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false;
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-panel px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="truncate font-mono text-sm font-medium">{title}</span>
        <span className="font-mono text-sm text-muted">
          <span className="group-open:hidden">[+] Menu</span>
          <span className="hidden group-open:inline">[-] Close</span>
        </span>
      </summary>
      <div className="flex max-h-[75dvh] flex-col overflow-y-auto border-t border-line p-3">{children}</div>
    </details>
  );
}
