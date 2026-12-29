"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

export type JumpItem = { href: string; text: string; hint: string };

/** Sidebar search. Opens with "/" and jumps to a page or project by name. */
export function JumpBox({ items }: { items: JumpItem[] }) {
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const q = query.trim().toLowerCase();
  const matches = items.filter((i) => `${i.text} ${i.hint}`.toLowerCase().includes(q)).slice(0, 8);

  const open = () => {
    setQuery("");
    setIndex(0);
    dialog.current?.showModal();
  };
  const go = (item?: JumpItem) => {
    if (!item) return;
    dialog.current?.close();
    router.push(item.href);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
      // The menu is rendered for both desktop and mobile; only the visible one answers.
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || typing || !trigger.current?.offsetParent) return;
      e.preventDefault();
      trigger.current.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={open}
        className="flex w-full items-center gap-3 rounded-control border border-transparent px-3 py-2 text-left text-sm pointer-coarse:py-3 text-muted transition-colors hover:text-ink"
      >
        <span aria-hidden className="w-4 text-center font-mono text-xs">
          ?
        </span>
        <span className="flex-1">Search</span>
        <kbd className="pointer-coarse:hidden rounded-[6px] border border-line bg-well px-1.5 font-mono text-xs">/</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search pages and projects"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="glass mx-auto mt-4 sm:mt-[14dvh] w-[min(32rem,calc(100vw-2rem))] text-ink backdrop:bg-paper/60"
      >
        <div className="p-2">
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={matches[index] ? `${id}-${index}` : undefined}
            aria-label="Search pages and projects"
            placeholder="Go to a page or project"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") go(matches[index]);
              else if (e.key === "ArrowDown") setIndex((i) => Math.min(i + 1, matches.length - 1));
              else if (e.key === "ArrowUp") setIndex((i) => Math.max(i - 1, 0));
              else return;
              e.preventDefault();
            }}
            className="w-full bg-transparent px-3 py-3 font-mono text-base outline-none sm:text-sm"
          />
          <ul id={`${id}-list`} role="listbox" aria-label="Results" className="border-t border-line pt-2">
            {matches.map((m, i) => (
              <li
                key={m.href}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === index}
                onPointerMove={() => setIndex(i)}
                onClick={() => go(m)}
                className={`flex cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-sm pointer-coarse:py-3 ${i === index ? "bg-well" : ""}`}
              >
                <span aria-hidden className={`font-mono ${i === index ? "" : "opacity-0"}`}>
                  &gt;
                </span>
                <span className="min-w-0 flex-1 truncate">{m.text}</span>
                <span className="font-mono text-xs text-muted">{m.hint}</span>
              </li>
            ))}
          </ul>
          {!matches.length && <p className="px-3 py-4 text-sm text-muted">Nothing called &quot;{query}&quot;.</p>}
        </div>
      </dialog>
    </>
  );
}
