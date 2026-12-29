import Link from "next/link";
import { displayName } from "@/lib/labels";
import type { ActivityEvent } from "@/lib/types";
import { Avatar } from "./ui";

const VERB: Record<ActivityEvent["kind"], string> = {
  update_posted: "posted an update",
  task_closed: "closed a task",
  task_reopened: "reopened a task",
  milestone_created: "added a milestone",
  milestone_started: "started a milestone",
  milestone_ready: "finished every task, ready for review",
  milestone_done: "confirmed a milestone as done",
  milestone_reopened: "work resumed on a milestone",
  milestone_due_moved: "moved a due date",
  code_uploaded: "uploaded code",
  code_pushed: "pushed code",
};

/**
 * Activity, newest first. `href` gives a project's address, or null when the reader can't open it.
 * Items after `newSince` are marked.
 */
export function ActivityFeed({
  events,
  timezone,
  href,
  showProject = false,
  newSince,
}: {
  events: ActivityEvent[];
  timezone: string;
  href: (projectId: string) => string | null;
  showProject?: boolean;
  newSince?: string | null;
}) {
  const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone });

  return (
    <ul className="divide-y divide-line">
      {events.map((e) => {
        const who = e.profiles ? displayName(e.profiles) : (e.actor_name ?? "Unknown");
        const base = href(e.project_id);
        const target = base && (e.issue_number ? `${base}/issues/${e.issue_number}` : e.kind === "update_posted" ? `${base}/updates` : e.kind === "code_uploaded" || e.kind === "code_pushed" ? `${base}/code` : `${base}/timeline`);
        const isNew = !!newSince && Date.parse(e.created_at) > Date.parse(newSince);
        const line = e.headline ? `${e.issue_number ? `${e.projects?.code ?? "#"}${e.projects ? "-" : ""}${e.issue_number} ` : ""}${e.headline}` : e.milestone_title;
        const where = [showProject && e.project_name, e.headline && e.milestone_title].filter(Boolean).join(" / ");
        return (
          <li key={e.id} className="flex gap-3 px-4 py-3">
            <Avatar size="sm" name={who} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
                <span>
                  <span className="font-medium text-ink">{who}</span> {VERB[e.kind]}
                </span>
                {isNew && <span className="font-mono font-medium text-ink">[new]</span>}
                <time dateTime={e.created_at} className="whitespace-nowrap max-sm:basis-full sm:ml-auto text-faint">
                  {time.format(new Date(e.created_at))}
                </time>
              </div>
              <p className="mt-0.5 text-sm break-words">
                {target ? (
                  <Link href={target} className="tap hover:underline hover:underline-offset-4">
                    {line}
                  </Link>
                ) : (
                  line
                )}
              </p>
              {where && <p className="mt-0.5 text-xs break-words text-muted">{where}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
