import { displayName, formatDate } from "@/lib/labels";
import { daysBetween, daysLate, progress, timing } from "@/lib/milestones";
import type { Milestone } from "@/lib/types";
import { Badge } from "./ui";

const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Dates along the top: weekly for a short span, then monthly, then every few months. */
function axisDates(from: string, span: number): string[] {
  const start = Date.parse(from);
  if (span <= 70) {
    const step = span <= 35 ? 7 : 14;
    return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => iso(start + i * step * DAY));
  }
  const every = Math.ceil(span / 30 / 8);
  const first = new Date(start);
  const dates: string[] = [];
  for (let i = 1; ; i += every) {
    const date = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1);
    if (date > start + span * DAY) return dates;
    dates.push(iso(date));
  }
}

/** Milestones as bars on a date axis. On phones each bar sits under its title, so the whole span fits. The fill is closed tasks out of all tasks. */
export function MilestoneTimeline({ milestones, today }: { milestones: Milestone[]; today: string }) {
  const all = milestones.flatMap((m) => [m.start_date, m.due_date, m.original_due_date]).concat(today).sort();
  const pad = Math.max(2, Math.round(daysBetween(all[0], all[all.length - 1]) * 0.04));
  const from = iso(Date.parse(all[0]) - pad * DAY);
  const span = daysBetween(from, all[all.length - 1]) + pad + 1;
  const at = (date: string, end = false) => ((daysBetween(from, date) + (end ? 1 : 0)) / span) * 100;
  const dates = axisDates(from, span).filter((d) => at(d) < 95);
  const phoneStep = Math.ceil(dates.length / 4);
  const todayAt = at(today) + 50 / span;

  return (
    <div className="overflow-x-auto">
      <div className="px-4 sm:min-w-[680px] pb-4">
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-[210px_minmax(0,1fr)]">
          <div className="max-sm:hidden" />
          <div aria-hidden className="relative h-12 font-mono text-[11px] text-muted">
            {dates.map((d, i) => (
              <span key={d} className={`absolute bottom-1 border-l border-edge pl-1 whitespace-nowrap ${i % phoneStep ? "max-sm:hidden" : ""}`} style={{ left: `${at(d)}%` }}>
                {new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
              </span>
            ))}
            <span
              className="absolute top-1 -translate-x-1/2 rounded-control bg-ink px-1.5 text-paper"
              style={{ left: `clamp(24px, ${todayAt}%, calc(100% - 24px))` }}
            >
              Today
            </span>
          </div>
        </div>

        <ul className="divide-y divide-line border-t border-line">
          {milestones.map((m) => {
            const { total, closed, percent } = progress(m);
            const late = daysLate(m, today);
            const left = at(m.start_date);
            const width = at(m.due_date, true) - left;
            const moved = m.original_due_date !== m.due_date;
            return (
              <li key={m.id} data-milestone={m.id} className="grid grid-cols-1 gap-x-4 sm:grid-cols-[210px_minmax(0,1fr)]">
                <div className="min-w-0 pt-3 sm:pb-3">
                  <a href={`#milestone-${m.id}`} className="block truncate text-sm font-medium hover:underline hover:underline-offset-4">
                    {m.title}
                  </a>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3">
                    <Badge value={m.status} />
                    {late > 0 && <Badge value="late" text={`Late ${late}d`} />}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted">{m.owner ? displayName(m.owner) : "No owner"}</p>
                </div>
                <div className="relative max-sm:h-[4.5rem]">
                  <span aria-hidden className="absolute inset-y-0 w-px bg-ink" style={{ left: `${todayAt}%` }} />
                  <div
                    role="progressbar"
                    aria-label={`${m.title}, ${formatDate(m.start_date)} to ${formatDate(m.due_date)}, ${timing(m, today)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    aria-valuetext={total ? `${closed} of ${total} tasks closed` : "No tasks yet"}
                    className={`absolute top-4 h-5 overflow-hidden rounded-[5px] border bg-glass-solid ${late ? "border-signal" : "border-edge"}`}
                    style={{ left: `${left}%`, width: `${width}%` }}
                  >
                    <div
                      className={`h-full transition-[width] duration-700 motion-reduce:transition-none ${m.status === "done" ? "bg-muted" : late ? "bg-signal" : "bg-ink"}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  {late > 0 && (
                    <span
                      aria-hidden
                      className="absolute top-[26px] border-t-2 border-dashed border-signal"
                      style={{ left: `${left + width}%`, width: `${Math.max(0, todayAt - left - width)}%` }}
                    />
                  )}
                  {moved && (
                    <span
                      title={`Original due date: ${formatDate(m.original_due_date)}`}
                      className="absolute top-2.5 h-8 border-l-2 border-dotted border-muted"
                      style={{ left: `${at(m.original_due_date, true)}%` }}
                    />
                  )}
                  <p
                    className="absolute top-11 rounded-[4px] bg-glass-solid pr-1 font-mono text-xs whitespace-nowrap text-muted"
                    style={left > 55 ? { right: `${100 - left - width}%` } : { left: `${left}%` }}
                  >
                    {total ? `${percent}% (${closed}/${total})` : "No tasks yet"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        {milestones.some((m) => m.original_due_date !== m.due_date) && (
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            <span aria-hidden className="h-4 border-l-2 border-dotted border-muted" />
            Original due date, before it was moved
          </p>
        )}
      </div>
    </div>
  );
}
