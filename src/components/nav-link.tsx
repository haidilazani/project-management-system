"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type Props = { href: string; children: ReactNode; exact?: boolean };

function useActive({ href, exact = false }: Props) {
  const path = usePathname();
  return exact ? path === href : path === href || path.startsWith(`${href}/`);
}

export function NavLink(props: Props) {
  const active = useActive(props);
  return (
    <Link
      href={props.href}
      aria-current={active ? "page" : undefined}
      className={`group/link flex items-center gap-2 rounded-control px-3 py-1.5 text-sm transition-colors ${active ? "bg-well font-medium text-ink" : "text-muted hover:text-ink"}`}
    >
      <span aria-hidden className={`font-mono ${active ? "" : "opacity-0 group-hover/link:opacity-50"}`}>
        &gt;
      </span>
      <span className="min-w-0 flex-1">{props.children}</span>
    </Link>
  );
}

export function TabLink(props: Props) {
  const active = useActive(props);
  return (
    <Link
      href={props.href}
      aria-current={active ? "page" : undefined}
      className={`group/link font-mono text-sm whitespace-nowrap transition-colors ${active ? "font-medium text-ink" : "text-muted hover:text-ink"}`}
    >
      <Bracket show={active}>[</Bracket>
      {props.children}
      <Bracket show={active}>]</Bracket>
    </Link>
  );
}

function Bracket({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <span aria-hidden className={`px-1 ${show ? "" : "opacity-0 group-hover/link:opacity-50"}`}>
      {children}
    </span>
  );
}
