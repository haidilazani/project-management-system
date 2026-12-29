import Link from "next/link";
import { dismissFinding, findingToIssue } from "@/app/actions/checks";
import { CheckButton } from "@/components/check-button";
import { ErrorLogForm } from "@/components/error-log-form";
import { ScrollRow } from "@/components/scroll-row";
import { Badge, Card, EmptyState, ErrorNote, SectionTitle, chipClass } from "@/components/ui";
import { RULES, findingCounts, findingHref, latestCheck, sourceName, type AnyRule, type FindingRow, type FindingStatus } from "@/lib/checks/findings";
import { codeVersions } from "@/lib/code";
import { projectRepo, requireProject } from "@/lib/project";

const TABS: [FindingStatus, string][] = [
  ["open", "Open"],
  ["issue", "Has an issue"],
  ["dismissed", "Dismissed"],
  ["resolved", "Resolved"],
];
const PAGE = 100;
const LEVEL = { 1: "high", 2: "medium", 3: "low" };
const EMPTY: Record<FindingStatus, string> = {
  open: "Nothing open",
  issue: "No finding has an issue",
  dismissed: "Nothing dismissed",
  resolved: "Nothing resolved yet",
};

const small = "rounded-control border border-edge bg-well px-2.5 py-1 font-mono text-xs whitespace-nowrap inline-flex items-center pointer-coarse:min-h-11 transition-colors hover:border-ink";
export default async function BugsPage({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]/code/bugs">) {
  const { slug, id } = await params;
  const query = (await searchParams) as Record<string, string | undefined>;
  const { supabase, project, base } = await requireProject(slug, id);
  const status = TABS.find(([key]) => key === query.show)?.[0] ?? "open";
  const rule = query.rule && query.rule in RULES ? (query.rule as AnyRule) : undefined;
  const page = Math.max(1, Math.min(1000, Number.parseInt(query.page ?? "1", 10) || 1));

  let select = supabase
    .from("code_findings")
    .select("id, rule, severity, path, line, message, snippet, status, found_in, resolved_in, issues(number)")
    .eq("project_id", project.id)
    .eq("status", status);
  if (rule) select = select.eq("rule", rule);
  const [check, counts, repo, versions, { data: findings, error }] = await Promise.all([
    latestCheck(supabase, project.id),
    findingCounts(supabase, project.id),
    projectRepo(supabase, project.id),
    codeVersions(supabase, project.id),
    select
      .order("severity")
      .order("path")
      .order("line")
      .order("id")
      .range((page - 1) * PAGE, page * PAGE - 1)
      .returns<FindingRow[]>(),
  ]);
  if (error) throw new Error(error.message);

  const here = counts.filter((c) => c.status === status);
  const total = (list: typeof counts) => list.reduce((n, c) => n + Number(c.count), 0);
  const shown = rule ? total(here.filter((c) => c.rule === rule)) : total(here);
  const href = (next: { show?: FindingStatus; rule?: AnyRule; page?: number }) => {
    const q = new URLSearchParams();
    if (next.show && next.show !== "open") q.set("show", next.show);
    if (next.rule) q.set("rule", next.rule);
    if (next.page && next.page > 1) q.set("page", String(next.page));
    return `${base}/code/bugs${q.size ? `?${q}` : ""}`;
  };
  const hasCode = !!repo || versions.length > 0;
  // A run that never reported back has stopped.
  // eslint-disable-next-line react-hooks/purity -- a server component, rendered once per request
  const running = check?.state === "running" && Date.now() - Date.parse(check.started_at) < 120_000;
  const behind = check && !repo && versions[0] && check.source !== `v${versions[0].number}`;

  return (
    <div className="space-y-4">
      <Link href={`${base}/code`} className="tap block w-fit font-mono text-sm text-muted hover:text-ink">
        &lt; Code
      </Link>
      <ErrorNote message={query.error} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
            <div className="min-w-48 flex-1">
              <SectionTitle>Possible bugs</SectionTitle>
              <p className="mt-1 text-xs text-muted">
                {!hasCode
                  ? "There is no code to check yet."
                  : !check
                    ? "This code hasn't been checked yet."
                    : running
                      ? `Checking ${sourceName(check.source)}.`
                      : check.state === "running"
                        ? "The last check stopped before it finished."
                        : check.state === "failed"
                          ? check.note
                          : `Checked ${check.files_checked} of ${check.files_total} files in ${sourceName(check.source)}.${check.note ? ` ${check.note}` : ""}`}
                {behind && !running && ` Version ${versions[0].number} hasn't been checked.`}
              </p>
            </div>
            {hasCode && (
              <CheckButton slug={slug} projectId={project.id} running={running}>
                {check?.state === "partial" ? "Check the rest" : check ? "Check again" : "Check now"}
              </CheckButton>
            )}
          </Card>

          <ScrollRow aria-label="Status" className="gap-2 sm:flex-wrap">
            {TABS.map(([key, text]) => (
              <Link key={key} href={href({ show: key })} aria-current={key === status ? "page" : undefined} className={chipClass(key === status)}>
                {text} {total(counts.filter((c) => c.status === key))}
              </Link>
            ))}
          </ScrollRow>
          {here.length > 1 && (
            <nav aria-label="Kind" className="flex flex-wrap gap-x-4 gap-y-1 text-xs pointer-coarse:[&>a]:py-3">
              <Link href={href({ show: status })} aria-current={rule ? undefined : "page"} className={rule ? "text-muted hover:text-ink" : "underline underline-offset-4"}>
                All kinds
              </Link>
              {(Object.keys(RULES) as AnyRule[]).map((key) => {
                const n = total(here.filter((c) => c.rule === key));
                return n ? (
                  <Link key={key} href={href({ show: status, rule: key })} aria-current={rule === key ? "page" : undefined} className={rule === key ? "underline underline-offset-4" : "text-muted hover:text-ink"}>
                    {RULES[key]} {n}
                  </Link>
                ) : null;
              })}
            </nav>
          )}

          {findings?.length ? (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {findings.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-80">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <Badge value={LEVEL[f.severity]} />
                        <span className="text-xs text-muted">{RULES[f.rule]}</span>
                      </div>
                      <p className="mt-1.5 text-sm break-words">{f.message}</p>
                      {f.status === "resolved" ? (
                        <p className="mt-1 font-mono text-xs break-all text-muted">
                          {f.path}
                          {f.line ? `:${f.line}` : ""}, gone in {sourceName(f.resolved_in!)}
                        </p>
                      ) : (
                        <Link
                          href={findingHref(base, f, f.rule === "pasted-error" || !check ? f.found_in : check.source)}
                          prefetch={false}
                          className="tap mt-1 block w-fit font-mono text-xs break-all text-muted underline decoration-edge underline-offset-4 hover:text-ink"
                        >
                          {f.path}
                          {f.line ? `:${f.line}` : ""}
                        </Link>
                      )}
                      {f.snippet && <code className="mt-2 block overflow-x-auto rounded-control border border-line bg-well px-2 py-1 text-xs whitespace-pre">{f.snippet}</code>}
                    </div>
                    <div className="flex items-center gap-2">
                      {f.issues ? (
                        <Link href={`${base}/issues/${f.issues.number}`} className={small}>
                          {project.code}-{f.issues.number}
                        </Link>
                      ) : (
                        f.status === "open" && (
                          <form action={findingToIssue}>
                            <Hidden slug={slug} projectId={project.id} finding={f.id} />
                            <button className={small}>Make issue</button>
                          </form>
                        )
                      )}
                      {(f.status === "open" || f.status === "dismissed") && (
                        <form action={dismissFinding}>
                          <Hidden slug={slug} projectId={project.id} finding={f.id} />
                          <input type="hidden" name="dismissed" value={f.status === "open" ? "yes" : "no"} />
                          <button className={small}>{f.status === "open" ? "Dismiss" : "Bring back"}</button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {shown > PAGE && (
                <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
                  {page > 1 ? <Link href={href({ show: status, rule, page: page - 1 })}>&lt; Previous</Link> : <span />}
                  <span>
                    {(page - 1) * PAGE + 1} to {Math.min(page * PAGE, shown)} of {shown}
                  </span>
                  {page * PAGE < shown ? <Link href={href({ show: status, rule, page: page + 1 })}>Next &gt;</Link> : <span />}
                </div>
              )}
            </Card>
          ) : (
            <EmptyState title={EMPTY[status]} />
          )}
        </div>

        <div className="space-y-4">
          <Card className="h-fit overflow-hidden">
            <SectionTitle className="border-b border-line px-4 py-3">Paste an error</SectionTitle>
            <ErrorLogForm slug={slug} projectId={project.id} />
          </Card>
          <p className="px-1 text-xs text-muted">
            Code is read, never run. JavaScript and TypeScript get every check. Other text files are searched for secrets, merge conflicts and TODO notes. Package names and versions are looked up in the public OSV database.
          </p>
        </div>
      </div>
    </div>
  );
}

function Hidden({ slug, projectId, finding }: { slug: string; projectId: string; finding: string }) {
  return (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="finding_id" value={finding} />
    </>
  );
}
