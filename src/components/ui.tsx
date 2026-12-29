import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { MARK, PHASES, label } from "@/lib/labels";
import type { Phase } from "@/lib/types";

const SHADES = { 1: "shade-1", 2: "shade-2", 3: "shade-3", 4: "shade-4" };

export function Badge({ value, text }: { value: string; text?: string }) {
  const { shade, glyph, alert, quiet } = MARK[value] ?? {};
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs whitespace-nowrap ${alert ? "font-medium text-signal" : quiet ? "text-faint" : "text-ink"}`}
    >
      {shade && <span aria-hidden className={SHADES[shade]} />}
      {glyph && (
        <span aria-hidden className="whitespace-pre">
          {glyph}
        </span>
      )}
      {text ?? label(value)}
    </span>
  );
}

/** One phase as its halftone swatch. */
export function Shade({ phase, className = "" }: { phase: Phase; className?: string }) {
  return <span aria-hidden className={`${SHADES[(PHASES.indexOf(phase) + 1) as 1 | 2 | 3 | 4]} ${className}`} />;
}

/** The four phases as a halftone ramp, printed up to the current one. */
export function PhaseTrack({ phase }: { phase: Phase }) {
  const current = PHASES.indexOf(phase);
  return (
    <span className="inline-flex items-center gap-2 font-mono text-xs">
      <span aria-hidden className="inline-flex gap-1">
        {PHASES.map((p, i) => (
          <span key={p} className={`${SHADES[(i + 1) as 1 | 2 | 3 | 4]} ${i > current ? "opacity-20" : ""}`} />
        ))}
      </span>
      {label(phase)}
    </span>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  const dim = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-xs";
  return (
    <span
      title={name}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-control border border-line bg-glass-solid font-mono font-medium text-ink`}
    >
      {initials || "?"}
    </span>
  );
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-control px-4 py-2 font-mono text-sm font-medium whitespace-nowrap transition active:translate-y-px pointer-coarse:min-h-11 disabled:opacity-50";
const buttonTones = {
  primary: "border border-ink bg-ink text-paper hover:opacity-85",
  secondary: "border border-edge bg-well text-ink hover:border-ink",
  danger: "border border-signal/50 bg-well text-signal hover:border-signal",
};

export function Button({
  tone = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { tone?: keyof typeof buttonTones }) {
  return <button className={`${buttonBase} ${buttonTones[tone]} ${className}`} {...props} />;
}

export function LinkButton({
  tone = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { tone?: keyof typeof buttonTones }) {
  return <Link className={`${buttonBase} ${buttonTones[tone]} ${className}`} {...props} />;
}

const PRINTS = {
  sheets: "print-[url(/print-sheets.svg)]",
  sphere: "print-[url(/print-sphere.svg)]",
  alert: "print-[url(/print-alert.svg)]",
  folder: "print-[url(/print-folder.svg)]",
};

/** A small halftone picture. Decorative; size and colour come from `className`. */
export function Print({ name, className = "" }: { name: keyof typeof PRINTS; className?: string }) {
  return <span aria-hidden className={`block ${PRINTS[name]} ${className}`} />;
}

export const inputClass =
  "w-full rounded-control border border-edge bg-well px-3 py-2 text-base text-ink outline-none transition-colors hover:border-ink focus:border-ink focus:ring-1 focus:ring-ink sm:text-sm pointer-coarse:min-h-11";

/** A filter or view switch. */
export const chipClass = (active: boolean) =>
  `inline-flex items-center rounded-control border px-3 py-1.5 font-mono text-xs whitespace-nowrap transition-colors pointer-coarse:min-h-11 ${active ? "border-ink bg-ink text-paper" : "border-line bg-well text-muted hover:border-edge hover:text-ink"}`;

export function Field({ label: text, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block font-mono text-xs font-medium text-ink">{text}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Card({ children, id, className = "" }: { children: ReactNode; id?: string; className?: string }) {
  return <div id={id} className={`glass ${className}`}>{children}</div>;
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="font-dot text-3xl leading-none font-black break-words sm:text-5xl">{children}</h1>;
}

/** Heading for a panel or a group of panels. */
export function SectionTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`font-mono text-sm font-medium ${className}`}>{children}</h2>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <PageTitle>{title}</PageTitle>
        {subtitle && <div className="mt-2 text-sm text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="glass overflow-hidden text-center">
      <div className="px-6 pt-12 pb-6">
        <p className="font-mono text-sm font-medium">{title}</p>
        {children && <div className="mt-2 text-sm text-muted">{children}</div>}
      </div>
      <div aria-hidden className="halftone-bar h-20 opacity-25" />
    </div>
  );
}

export function ErrorNote({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex gap-2 rounded-control border border-signal/50 bg-well px-3 py-2 text-sm text-signal">
      <span aria-hidden className="font-mono">
        [!]
      </span>
      {message}
    </p>
  );
}

/** Native select with a drawn caret. `className` sizes the wrapper; `compact` is for inline rows. */
export function Select({
  options,
  className = "w-full",
  compact = false,
  ...rest
}: ComponentProps<"select"> & { options: { value: string; label: string }[]; compact?: boolean }) {
  return (
    <span className={`relative inline-block ${className}`}>
      <select className={`${inputClass} appearance-none truncate !pr-7 ${compact ? "!py-1 sm:!text-xs" : ""}`} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-glass-solid">
            {o.label}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-xs text-muted">
        v
      </span>
    </span>
  );
}
