import type { ChangedFile } from "@/lib/github";
import { ChangeMark, PatchView } from "./code-view";
import { Card, SectionTitle } from "./ui";

/** Files from GitHub with their diffs. A short list starts open. */
export function ChangedFiles({ files, namesOnly = false }: { files: ChangedFile[]; namesOnly?: boolean }) {
  return (
    <Card className="overflow-hidden">
      <SectionTitle className="border-b border-line px-4 py-3">
        {files.length} file{files.length === 1 ? "" : "s"} changed
      </SectionTitle>
      <ul className="divide-y divide-line">
        {files.map((f) => (
          <li key={f.path}>
            {namesOnly ? (
              <FileLine file={f} className="px-4 py-2" />
            ) : (
              <details open={files.length <= 5}>
                <summary className="cursor-pointer px-4 py-2 pointer-coarse:py-3 -outline-offset-2 hover:bg-well">
                  <FileLine file={f} className="inline-flex w-[calc(100%-1.25rem)] align-top" />
                </summary>
                {f.patch ? (
                  <PatchView patch={f.patch} />
                ) : (
                  <p className="px-4 pb-4 text-sm text-muted">
                    {f.change === "renamed" && !f.additions && !f.deletions ? "Renamed without changes." : "No line changes to show: the file is binary, empty or very large."}
                  </p>
                )}
              </details>
            )}
          </li>
        ))}
      </ul>
      {files.length >= 300 && <p className="border-t border-line px-4 py-3 text-xs text-muted">GitHub lists the first 300 files only.</p>}
    </Card>
  );
}

function FileLine({ file: f, className }: { file: ChangedFile; className: string }) {
  return (
    <span className={`flex items-baseline gap-4 font-mono text-sm ${className}`}>
      <span className="min-w-0 flex-1 break-all">
        {f.previous_path && <span className="text-muted">{f.previous_path} to </span>}
        {f.path}
      </span>
      {f.additions !== null && f.deletions !== null && (
        <span className="text-xs whitespace-nowrap text-muted">
          +{f.additions} -{f.deletions}
        </span>
      )}
      <ChangeMark change={f.change} />
    </span>
  );
}
