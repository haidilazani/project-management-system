"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";

/** A row of links that scrolls sideways on small screens, starting with the current one in view. */
export function ScrollRow({ className = "", ...props }: ComponentProps<"nav">) {
  const ref = useRef<HTMLElement>(null);
  const path = usePathname();

  useEffect(() => {
    const row = ref.current;
    const current = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !current) return;
    // Moves only this row. scrollIntoView could move the page as well.
    const offset = current.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += offset - (row.clientWidth - current.offsetWidth) / 2;
  }, [path]);

  return <nav ref={ref} className={`scroll-row flex ${className}`} {...props} />;
}
