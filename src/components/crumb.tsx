"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Where you are, above the page title. */
export function Crumb({ slug, projects }: { slug: string; projects: { id: string; name: string }[] }) {
  const rest = usePathname().split("/").slice(3);
  const home = `/w/${slug}`;
  let trail: { text: string; href?: string }[] = [{ text: "Dashboard" }];
  if (rest[0] === "team") trail = [{ text: "Dashboard", href: home }, { text: "Team" }];
  if (rest[0] === "projects") {
    const project = projects.find((p) => p.id === rest[1]);
    const page = { timeline: "Timeline", docs: "Docs", updates: "Dev log", code: "Code", issues: "Issues" }[rest[2] ?? ""];
    trail = [{ text: "Dashboard", href: home }];
    if (project) trail.push({ text: project.name, href: page && `${home}/projects/${project.id}` });
    else if (rest[1] === "new") trail.push({ text: "New project" });
    if (page) trail.push({ text: page });
  }

  return (
    <nav aria-label="Breadcrumb" className="mb-4 sm:mb-8 pointer-coarse:-mt-3.5">
      <ol className="flex items-center gap-2 font-mono text-xs text-muted">
        <li aria-hidden>::</li>
        {trail.map((t, i) => (
          <li key={t.text} className={`flex items-center gap-2 ${i === 1 ? "min-w-0" : ""}`}>
            {i > 0 && <span aria-hidden>/</span>}
            {t.href ? (
              <Link href={t.href} className="truncate hover:text-ink pointer-coarse:py-3.5">
                {t.text}
              </Link>
            ) : (
              <span aria-current="page" className="truncate text-ink">
                {t.text}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
