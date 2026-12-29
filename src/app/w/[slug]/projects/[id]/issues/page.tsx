import Link from "next/link";
import { ScrollRow } from "@/components/scroll-row";
import { Avatar, Badge, Card, EmptyState, LinkButton, chipClass } from "@/components/ui";
import { ISSUE_STATUSES, displayName, formatDate, label } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { Issue, Profile } from "@/lib/types";

type Row = Issue & { assignee: Profile | null };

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
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <ScrollRow aria-label="Filter issues" className="gap-2 sm:flex-wrap">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={href({ status: f.key })}
            aria-current={status === f.key ? "true" : undefined}
            className={chipClass(status === f.key)}
          >
            {f.text}
          </Link>
        ))}
        <Link
          href={href({ mine: mine ? "0" : "1" })}
          className={chipClass(mine)}
        >
          Assigned to me
        </Link>
        {filtered && (
          <Link href={href({ milestone: "" })} className={chipClass(true)} aria-label={`Stop filtering by ${filtered.title}`}>
            {filtered.title} x
          </Link>
        )}
        </ScrollRow>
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
                  <span className="font-mono text-xs text-faint max-sm:order-3 sm:min-w-14">
                    {project.code}-{i.number}
                  </span>
                  <div className="min-w-0 flex-1 max-sm:order-1 max-sm:basis-[calc(100%-3rem)] sm:min-w-52">
                    <div className={`text-sm font-medium max-sm:line-clamp-2 sm:truncate ${i.status === "closed" ? "text-faint line-through" : ""}`}>{i.title}</div>
                    <div className="text-xs text-faint">Opened {formatDate(i.created_at)}</div>
                  </div>
                  <span className="inline-flex max-sm:order-3 sm:w-10">
                    <Badge value={i.type} />
                  </span>
                  <span className="inline-flex max-sm:order-3 sm:w-20">
                    <Badge value={i.priority} />
                  </span>
                  <span className="inline-flex max-sm:order-3 sm:w-28">
                    <Badge value={i.status} />
                  </span>
                  <span className="inline-flex w-7 max-sm:order-2">{i.assignee && <Avatar size="sm" name={displayName(i.assignee)} />}</span>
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
