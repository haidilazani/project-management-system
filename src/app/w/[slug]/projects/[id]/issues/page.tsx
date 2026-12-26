import Link from "next/link";
import { Avatar, Badge, Card, EmptyState, LinkButton } from "@/components/ui";
import { ISSUE_STATUSES, displayName, formatDate, label } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { Issue, Profile } from "@/lib/types";

type Row = Issue & { assignee: Profile | null };

const filterClass = (active: boolean) =>
  `rounded-control border px-3 py-1.5 font-mono text-xs transition-colors ${active ? "border-ink bg-ink text-paper" : "border-line bg-well text-muted hover:border-edge hover:text-ink"}`;

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 } as const;

export default async function IssuesPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/issues">) {
  const { slug, id } = await params;
  const sp = (await searchParams) as Record<string, string | undefined>;
  const status = sp.status ?? "active";
  const mine = sp.mine === "1";
  const milestone = /^[0-9a-f-]{36}$/i.test(sp.milestone ?? "") ? sp.milestone! : "";
  const { supabase, project, base, user } = await requireProject(slug, id);

  let query = supabase
    .from("issues")
    .select("*, assignee:profiles!issues_assignee_id_fkey(id, full_name, email, avatar_url)")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });
  if (status === "active") query = query.neq("status", "closed");
  else if (status !== "all") query = query.eq("status", status);
  if (mine) query = query.eq("assignee_id", user.id);
  if (milestone) query = query.eq("milestone_id", milestone);
  const [{ data }, { data: filtered }] = await Promise.all([
    query.returns<Row[]>(),
    milestone
      ? supabase.from("milestones").select("title").eq("id", milestone).maybeSingle<{ title: string }>()
      : Promise.resolve({ data: null }),
  ]);
  const issues = (data ?? []).sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const filters = [
    { key: "active", text: "Not closed" },
    ...ISSUE_STATUSES.map((s) => ({ key: s, text: label(s) })),
    { key: "all", text: "All" },
  ];
  const href = (next: Record<string, string>) => {
    const q = new URLSearchParams({ status, ...(mine ? { mine: "1" } : {}), ...(milestone ? { milestone } : {}), ...next });
    if (q.get("mine") === "0") q.delete("mine");
    if (!q.get("milestone")) q.delete("milestone");
    return `${base}/issues?${q}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={href({ status: f.key })}
            className={filterClass(status === f.key)}
          >
            {f.text}
          </Link>
        ))}
        <Link
          href={href({ mine: mine ? "0" : "1" })}
          className={filterClass(mine)}
        >
          Assigned to me
        </Link>
        {filtered && (
          <Link href={href({ milestone: "" })} className={filterClass(true)} aria-label={`Stop filtering by ${filtered.title}`}>
            {filtered.title} x
          </Link>
        )}
        <LinkButton href={`${base}/issues/new${milestone ? `?milestone=${milestone}` : ""}`} className="sm:ml-auto">
          New issue
        </LinkButton>
      </div>

      {issues.length ? (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {issues.map((i) => (
              <li key={i.id}>
                <Link href={`${base}/issues/${i.number}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 -outline-offset-2 transition-colors hover:bg-well">
                  <span className="min-w-14 font-mono text-xs text-faint">
                    {project.code}-{i.number}
                  </span>
                  <div className="min-w-52 flex-1">
                    <div className={`truncate text-sm font-medium ${i.status === "closed" ? "text-faint line-through" : ""}`}>{i.title}</div>
                    <div className="text-xs text-faint">Opened {formatDate(i.created_at)}</div>
                  </div>
                  <span className="inline-flex sm:w-10">
                    <Badge value={i.type} />
                  </span>
                  <span className="inline-flex sm:w-20">
                    <Badge value={i.priority} />
                  </span>
                  <span className="inline-flex sm:w-28">
                    <Badge value={i.status} />
                  </span>
                  {i.assignee ? <Avatar size="sm" name={displayName(i.assignee)} /> : <span className="w-7" />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState title="No issues match this filter" />
      )}
    </div>
  );
}
