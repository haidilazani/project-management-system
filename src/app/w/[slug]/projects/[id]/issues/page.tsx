import Link from "next/link";
import { Avatar, Badge, Card, EmptyState, LinkButton } from "@/components/ui";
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
  const { supabase, project, base, user } = await requireProject(slug, id);

  let query = supabase
    .from("issues")
    .select("*, assignee:profiles!issues_assignee_id_fkey(id, full_name, email, avatar_url)")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });
  if (status === "active") query = query.neq("status", "closed");
  else if (status !== "all") query = query.eq("status", status);
  if (mine) query = query.eq("assignee_id", user.id);
  const { data } = await query.returns<Row[]>();
  const issues = (data ?? []).sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const filters = [
    { key: "active", text: "Not closed" },
    ...ISSUE_STATUSES.map((s) => ({ key: s, text: label(s) })),
    { key: "all", text: "All" },
  ];
  const href = (next: Record<string, string>) => {
    const q = new URLSearchParams({ status, ...(mine ? { mine: "1" } : {}), ...next });
    if (q.get("mine") === "0") q.delete("mine");
    return `${base}/issues?${q}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={href({ status: f.key })}
            className={`rounded-full px-3 py-1 text-sm ${status === f.key ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50"}`}
          >
            {f.text}
          </Link>
        ))}
        <Link
          href={href({ mine: mine ? "0" : "1" })}
          className={`rounded-full px-3 py-1 text-sm ${mine ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50"}`}
        >
          Assigned to me
        </Link>
        <LinkButton href={`${base}/issues/new`} className="ml-auto">
          New issue
        </LinkButton>
      </div>

      {issues.length ? (
        <Card>
          <ul className="divide-y divide-zinc-100">
            {issues.map((i) => (
              <li key={i.id}>
                <Link href={`${base}/issues/${i.number}`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
                  <span className="w-10 text-xs text-zinc-400">#{i.number}</span>
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-sm font-medium ${i.status === "closed" ? "text-zinc-400 line-through" : ""}`}>{i.title}</div>
                    <div className="text-xs text-zinc-400">Opened {formatDate(i.created_at)}</div>
                  </div>
                  <Badge value={i.type} />
                  <Badge value={i.priority} />
                  <Badge value={i.status} />
                  {i.assignee ? <Avatar size="sm" name={displayName(i.assignee)} /> : <span className="w-6" />}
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
