"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { postUpdate, postUpdateWithCode } from "@/app/actions/project";
import { requestCheck } from "@/lib/checks/request";
import {
  compare,
  hashFiles,
  inParallel,
  placePaths,
  readPicked,
  type HashedFile,
  type Manifest,
  type Skipped,
} from "@/lib/code-upload";
import { createClient } from "@/lib/supabase/client";
import { Button, ErrorNote, inputClass } from "./ui";

type Scope = "few" | "whole";
type Picked = { source: string; raw: HashedFile[]; skipped: Skipped; existing: Manifest };

const EDITABLE = 20;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** The dev update form. `children` are its ordinary fields; this adds optional code and uploads it before posting. */
export function UpdateForm({ projectId, repo, children }: { projectId: string; repo?: string; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [files, setFiles] = useState<HashedFile[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [pending, startTransition] = useTransition();
  const reading = !!status && !pending;

  const clear = () => {
    setPicked(null);
    setFiles([]);
    setScope(null);
    setError(undefined);
  };

  const pick = async (list: File[], source: string) => {
    if (!list.length) return;
    clear();
    setNote(undefined);
    setStatus("Reading files");
    try {
      const { files: found, skipped } = await readPicked(list);
      if (!found.length) throw new Error("Nothing to upload: every file in there is one we skip.");
      const { data, error: failed } = await createClient().rpc("code_manifest", { pid: projectId });
      if (failed) throw new Error(failed.message);
      const raw = await hashFiles(found, (n) => setStatus(`Reading files, ${n} of ${found.length}`));
      setPicked({ source, raw, skipped, existing: data as Manifest });
    } catch (e) {
      setError(message(e));
    }
    setStatus(null);
  };

  const choose = (next: Scope) => {
    if (!picked) return;
    setScope(next);
    setError(undefined);
    setFiles(placePaths(picked.raw, picked.existing, next));
  };

  const submit = (data: FormData) =>
    startTransition(async () => {
      setError(undefined);
      setNote(undefined);
      try {
        const supabase = createClient();
        const byHash = new Map(files.map((f) => [f.sha256, f]));
        const { data: missing, error: failed } = await supabase.rpc("missing_code_blobs", { pid: projectId, hashes: [...byHash.keys()] });
        if (failed) throw new Error(failed.message);
        let done = 0;
        await inParallel(missing as string[], 6, async (hash) => {
          // Always stored as plain bytes, so nothing uploaded can be served as a page or script.
          const { error: refused } = await supabase.storage
            .from("code")
            .upload(`${projectId}/${hash}`, new Blob([await byHash.get(hash)!.bytes()]), { contentType: "application/octet-stream" });
          // Someone else uploading the same contents at the same moment is fine.
          if (refused && !/exists|duplicate/i.test(refused.message)) throw new Error(`Upload stopped: ${refused.message}`);
          setStatus(`Uploading, ${++done} of ${(missing as string[]).length}`);
        });
        setStatus("Posting");
        data.set("scope", scope!);
        data.set("files", JSON.stringify(files.map(({ path, sha256 }) => ({ path: path.trim(), sha256 }))));
        const result = await postUpdateWithCode(data);
        if (result.error) throw new Error(result.error);
        // Runs on its own. The Code tab shows the result, or a button to try again.
        if (result.version) void requestCheck(String(data.get("slug")), projectId);
        form.current?.reset();
        clear();
        setNote(result.version ? `Posted with version ${result.version}.` : "Posted. The code matches the latest version, so no new version was made.");
      } catch (e) {
        setError(message(e));
      }
      setStatus(null);
    });

  const change = picked && scope ? compare(files, picked.existing, scope) : null;
  const paths = files.map((f) => f.path.trim());
  const clash = new Set(paths).size !== paths.length || paths.includes("");

  return (
    <form
      ref={form}
      action={postUpdate}
      onSubmit={(e) => {
        if (!picked) return; // no code: the plain server action handles it
        e.preventDefault();
        if (!scope) return setError("Say whether this is a few files or the whole project.");
        if (clash) return setError("Every file needs its own path.");
        submit(new FormData(e.currentTarget));
      }}
      className="space-y-3"
    >
      {children}
      {repo && <p className="text-xs break-words text-muted">Code comes from {repo} on GitHub, so there is nothing to attach.</p>}
      <fieldset className="min-w-0 space-y-3" hidden={!!repo} disabled={pending || reading}>
        <legend className="mb-1.5 font-mono text-xs font-medium">Code (optional)</legend>
        {!picked && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <PickButton label="Files or zip" onPick={(l) => pick(l, l.length === 1 ? l[0].name : count(l.length, "file"))} />
              <PickButton label="Folder" folder onPick={(l) => pick(l, `${l[0]?.webkitRelativePath.split("/")[0]}/`)} />
            </div>
            <p className="text-xs text-muted">Dependencies, .git, build folders and .env files are left out.</p>
          </>
        )}
        {picked && (
          <div className="space-y-3 rounded-control border border-line bg-well p-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-medium">{picked.source}</span>
              <button type="button" onClick={clear} className="shrink-0 text-xs text-muted hover:text-ink">
                Remove
              </button>
            </div>
            {picked.skipped.size > 0 && (
              <p className="text-xs text-muted">
                Left out: {[...picked.skipped].map(([reason, n]) => `${reason} (${n})`).join(", ")}
              </p>
            )}
            <div role="radiogroup" aria-label="What is this?" className="space-y-1.5">
              {(
                [
                  ["few", "A few files", "Everything else in the project stays as it is."],
                  ["whole", "The whole project", "Files that aren't here are marked removed."],
                ] as const
              ).map(([value, text, hint]) => (
                <label key={value} className="flex cursor-pointer gap-2">
                  <input type="radio" name="scope_choice" checked={scope === value} onChange={() => choose(value)} className="mt-1 accent-ink" />
                  <span>
                    {text}
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {scope === "few" && files.length <= EDITABLE && (
              <div className="space-y-1.5">
                <p className="font-mono text-xs">Where each file goes in the project</p>
                {files.map((f, i) => (
                  <input
                    key={i}
                    value={f.path}
                    aria-label={`Path of ${picked.raw[i].path}`}
                    onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, path: e.target.value } : x)))}
                    className={`${inputClass} !px-2 !py-1 font-mono sm:!text-xs`}
                  />
                ))}
              </div>
            )}
            {change && (
              <div className="font-mono text-xs">
                <p>
                  {change.added} new, {change.modified} changed, {change.removed.length} removed, {change.unchanged} the same
                </p>
                {change.removed.length > 0 && (
                  <details className="mt-1 text-signal">
                    <summary className="cursor-pointer">{count(change.removed.length, "file")} will be marked removed</summary>
                    <ul className="mt-1 max-h-32 overflow-y-auto">
                      {change.removed.map((p) => (
                        <li key={p} className="break-all">
                          {p}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>
        )}
      </fieldset>
      <ErrorNote message={error} />
      <p role="status" className={status || note ? "font-mono text-xs text-muted" : "sr-only"}>
        {status ?? note}
      </p>
      <Button className="w-full" disabled={pending || reading}>
        Post update
      </Button>
    </form>
  );
}

function PickButton({ label, folder = false, onPick }: { label: string; folder?: boolean; onPick: (files: File[]) => void }) {
  return (
    <label className="cursor-pointer rounded-control border border-edge bg-well px-3 py-2 text-center font-mono text-sm transition-colors pointer-coarse:py-3 hover:border-ink has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
      {label}
      <input
        type="file"
        multiple
        webkitdirectory={folder ? "" : undefined}
        className="sr-only"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = ""; // so the same choice can be made again
          onPick(list);
        }}
      />
    </label>
  );
}
