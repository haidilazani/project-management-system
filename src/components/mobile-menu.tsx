"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** Collapsible workspace menu for small screens. Closes on a followed link, a new page, Escape or a tap outside. */
export function MobileMenu({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();

  // Search moves to a new page without a link being clicked.
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      // Escape in the search box closes only the search box.
      if (e.key !== "Escape" || !ref.current?.open || ref.current.querySelector("dialog[open]")) return;
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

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
        <span className="font-mono text-sm whitespace-nowrap text-muted">
          <span className="group-open:hidden">[+] Menu</span>
          <span className="hidden group-open:inline">[-] Close</span>
        </span>
      </summary>
      <div className="flex max-h-[75dvh] flex-col overflow-y-auto overscroll-contain border-t border-line p-3">{children}</div>
    </details>
  );
}
