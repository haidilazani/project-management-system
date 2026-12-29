"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Phase } from "@/lib/types";
import { Shade } from "./ui";

const PAGES = [
  { path: "", text: "Overview" },
  { path: "/timeline", text: "Timeline" },
  { path: "/docs", text: "Docs" },
  { path: "/updates", text: "Dev log" },
  { path: "/code", text: "Code" },
  { path: "/issues", text: "Issues" },
];

/** Projects as folders. The current one starts open; the caret opens any other without leaving the page. */
export function ProjectTree({ slug, projects }: { slug: string; projects: { id: string; name: string; phase: Phase }[] }) {
  const path = usePathname();
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  return (
    <ul className="space-y-0.5">
      {projects.map((p) => {
        const base = `/w/${slug}/projects/${p.id}`;
        const active = path === base || path.startsWith(`${base}/`);
        const open = toggled[p.id] ?? active;
        return (
          <li key={p.id}>
            <div className={`flex items-center rounded-control text-sm ${active ? "font-medium text-ink" : "text-muted hover:text-ink"}`}>
              <Link href={base} className="flex min-w-0 flex-1 items-center gap-3 rounded-control py-2 pl-3 pointer-coarse:py-3">
                <Shade phase={p.phase} />
                <span className="truncate">{p.name}</span>
              </Link>
              <button
                type="button"
                aria-expanded={open}
                aria-label={`Pages in ${p.name}`}
                onClick={() => setToggled((t) => ({ ...t, [p.id]: !open }))}
                className="rounded-control px-3 py-2 font-mono text-xs pointer-coarse:px-4 pointer-coarse:py-3.5"
              >
                <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>
                  &gt;
                </span>
              </button>
            </div>
            {open && (
              <ul className="mb-2 ml-[19px] border-l border-line pl-3">
                {PAGES.map(({ path: sub, text }) => {
                  const href = base + sub;
                  const current = sub ? path === href || path.startsWith(`${href}/`) : path === href;
                  return (
                    <li key={text}>
                      <Link
                        href={href}
                        aria-current={current ? "page" : undefined}
                        className={`block rounded-control px-3 py-1 text-sm pointer-coarse:py-3 ${current ? "font-medium text-ink" : "text-muted hover:text-ink"}`}
                      >
                        {text}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
