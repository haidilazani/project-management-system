import { structuredPatch } from "diff";
import type { Change } from "@/lib/code";

type Hunk = { oldStart: number; newStart: number; lines: string[] };

export const CHANGE: Record<Change | "renamed", { glyph: string; text: string }> = {
  added: { glyph: "[+]", text: "New" },
  modified: { glyph: "[~]", text: "Changed" },
  removed: { glyph: "[-]", text: "Removed" },
  renamed: { glyph: "[>]", text: "Renamed" },
};

export function ChangeMark({ change }: { change: Change | "renamed" }) {
  return (
    <span className={`font-mono text-xs whitespace-nowrap ${change === "removed" ? "text-signal" : ""}`}>
      <span aria-hidden>{CHANGE[change].glyph} </span>
      {CHANGE[change].text}
    </span>
  );
}

const numberCell = "w-8 px-1 text-right sm:w-12 sm:px-2 align-top text-faint select-none";

export function SourceView({ text }: { text: string }) {
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <div className="overflow-x-auto py-2">
      <table className="w-full font-mono text-xs leading-5">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i} id={`L${i + 1}`} className="target:bg-well">
              <td className={numberCell}>{i + 1}</td>
              <td className="pr-4 pl-2 whitespace-pre">{line || " "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Line by line changes, with a few unchanged lines around each. */
export function DiffView({ before, after }: { before: string; after: string }) {
  const patch = structuredPatch("", "", before, after, undefined, undefined, { context: 3, timeout: 2000 });
  if (!patch) return <p className="px-4 py-6 text-sm text-muted">These two versions are too different to compare line by line.</p>;
  if (!patch.hunks.length) return <p className="px-4 py-6 text-sm text-muted">No lines changed.</p>;
  return <Hunks hunks={patch.hunks} />;
}

/** A diff as GitHub sends it. */
export function PatchView({ patch }: { patch: string }) {
  const hunks: Hunk[] = [];
  for (const line of patch.split("\n")) {
    const start = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (start) hunks.push({ oldStart: Number(start[1]), newStart: Number(start[2]), lines: [] });
    else hunks.at(-1)?.lines.push(line);
  }
  return <Hunks hunks={hunks} />;
}

function Hunks({ hunks }: { hunks: Hunk[] }) {
  return (
    <div className="overflow-x-auto pb-2">
      <table className="w-full font-mono text-xs leading-5">
        <caption className="sr-only">Changed lines</caption>
        <thead className="sr-only">
          <tr>
            <th>Old line</th>
            <th>New line</th>
            <th>Change</th>
            <th>Text</th>
          </tr>
        </thead>
        {hunks.map((hunk) => {
          let oldLine = hunk.oldStart;
          let newLine = hunk.newStart;
          return (
            <tbody key={`${hunk.oldStart}-${hunk.newStart}`}>
              <tr>
                <td colSpan={4} className="border-y border-line bg-well px-4 py-1 text-muted">
                  Line {hunk.newStart || hunk.oldStart}
                </td>
              </tr>
              {hunk.lines.map((line, i) => {
                const sign = line[0];
                if (sign === "\\") {
                  return (
                    <tr key={i} className="text-faint">
                      <td colSpan={3} />
                      <td className="pl-2">(no line break at the end)</td>
                    </tr>
                  );
                }
                const removed = sign === "-";
                const added = sign === "+";
                return (
                  <tr key={i} className={removed ? "bg-signal/10 text-signal" : added ? "bg-ink/10 font-medium" : "text-muted"}>
                    <td className={numberCell}>{added ? "" : oldLine++}</td>
                    <td className={numberCell}>{removed ? "" : newLine++}</td>
                    <td className="w-4 text-center select-none">{removed ? "-" : added ? "+" : ""}</td>
                    <td className="pr-4 pl-2 whitespace-pre">{line.slice(1) || " "}</td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
