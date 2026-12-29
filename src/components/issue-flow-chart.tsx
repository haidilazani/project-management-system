"use client";

import { useEffect, useId, useRef, useState } from "react";

export type FlowWeek = { label: string; opened: number; closed: number };

const HEIGHT = 240;
const PAD = { top: 12, right: 12, bottom: 28, left: 36 };
const DOT = 7;

/** Whole-number axis with at most four steps. */
function axis(max: number) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => s * 4 >= max) ?? Math.ceil(max / 4);
  const count = Math.max(2, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** Issues opened (dashed) and closed (solid, halftone fill) per week. */
export function IssueFlowChart({ weeks }: { weeks: FlowWeek[] }) {
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!wrap.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(wrap.current);
    return () => observer.disconnect();
  }, []);

  const ticks = axis(Math.max(...weeks.map((w) => Math.max(w.opened, w.closed))));
  const base = HEIGHT - PAD.bottom;
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const x = (i: number) => PAD.left + (i / (weeks.length - 1)) * plotW;
  const y = (v: number) => base - (v / ticks[ticks.length - 1]) * (base - PAD.top);
  // Flat at every point, so the line never overshoots the real counts.
  const line = (key: "opened" | "closed") =>
    weeks.reduce((d, w, i) => {
      if (!i) return `M${x(0)} ${y(w[key])}`;
      const mid = (x(i - 1) + x(i)) / 2;
      return `${d}C${mid} ${y(weeks[i - 1][key])} ${mid} ${y(w[key])} ${x(i)} ${y(w[key])}`;
    }, "");
  const labelEvery = Math.ceil(weeks.length / Math.max(2, Math.floor(plotW / 80)));
  const rows = Math.ceil((base - PAD.top) / DOT);
  const at = hover === null ? null : weeks[hover];

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden width="20" height="8" className="text-ink">
            <path d="M0 4h20" stroke="currentColor" strokeWidth="2" />
          </svg>
          Closed
        </span>
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden width="20" height="8" className="text-muted">
            <path d="M0 4h20" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
          </svg>
          Opened
        </span>
      </div>
      <div
        ref={wrap}
        className="relative touch-pan-y"
        onPointerMove={(e) => {
          const left = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left;
          setHover(Math.min(weeks.length - 1, Math.max(0, Math.round((left / plotW) * (weeks.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg aria-hidden width={width} height={HEIGHT} className="block max-w-full text-ink">
          <defs>
            <pattern id={`${id}-dots`} width={DOT} height={rows * DOT} y={PAD.top} patternUnits="userSpaceOnUse">
              {Array.from({ length: rows }, (_, r) => (
                <circle key={r} cx={DOT / 2} cy={(r + 0.5) * DOT} r={0.5 + 2.4 * (r / rows)} fill="currentColor" />
              ))}
            </pattern>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <path d={`M${PAD.left} ${y(t)}H${width - PAD.right}`} stroke="var(--line)" />
              <text x={PAD.left - 12} y={y(t) + 4} textAnchor="end" className="fill-muted font-mono text-[11px]">
                {t}
              </text>
            </g>
          ))}
          {weeks.map(
            (w, i) =>
              i % labelEvery === 0 && (
                <text
                  key={w.label}
                  x={x(i)}
                  y={HEIGHT - 6}
                  textAnchor={i === 0 ? "start" : i === weeks.length - 1 ? "end" : "middle"}
                  className="fill-muted font-mono text-[11px]"
                >
                  {w.label}
                </text>
              ),
          )}
          <path d={`${line("closed")}V${base}H${x(0)}Z`} fill={`url(#${id}-dots)`} opacity="0.4" />
          <path d={line("opened")} fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 5" />
          <path d={line("closed")} fill="none" stroke="currentColor" strokeWidth="2" />
          {at && hover !== null && (
            <g>
              <path d={`M${x(hover)} ${PAD.top}V${base}`} stroke="var(--edge)" />
              <circle cx={x(hover)} cy={y(at.opened)} r="4" fill="var(--muted)" stroke="var(--glass-solid)" strokeWidth="2" />
              <circle cx={x(hover)} cy={y(at.closed)} r="4" fill="currentColor" stroke="var(--glass-solid)" strokeWidth="2" />
            </g>
          )}
        </svg>
        {at && hover !== null && (
          <div
            className="pointer-events-none absolute top-2 rounded-control border border-line bg-glass-solid px-3 py-2 font-mono text-xs whitespace-nowrap"
            style={x(hover) > width / 2 ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}
          >
            <div className="text-muted">Week of {at.label}</div>
            <div className="mt-1">{at.closed} closed</div>
            <div>{at.opened} opened</div>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Issues opened and closed per week</caption>
        <thead>
          <tr>
            <th scope="col">Week of</th>
            <th scope="col">Opened</th>
            <th scope="col">Closed</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.label}>
              <th scope="row">{w.label}</th>
              <td>{w.opened}</td>
              <td>{w.closed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
