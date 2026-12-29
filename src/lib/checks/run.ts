import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readText, showable } from "@/lib/code";
import { SKIP_FOLDERS, type Manifest } from "@/lib/code-upload";
import { GitHubError, repoArchive, repoHead, type Repo } from "@/lib/github";
import { createAdminClient } from "@/lib/supabase/admin";
import { installed, isLockfile, vulnerablePackages } from "./packages";
import { isCode, scanFile, settle, type Finding, type Scan } from "./scan";

/** Raise this when the rules change, so every file is read again. */
const RULES = 1;
const MAX_FILES = 5000;
const MAX_FILE = 512 * 1024;
const MAX_LOCKFILE = 10 * 1024 * 1024;
const MAX_FINDINGS = 2000;
/** The route may run for 60 seconds. This leaves time to save. */
const BUDGET_MS = 38_000;

const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|ai|sketch|fig|pdf|docx?|xlsx?|pptx?|zip|gz|tgz|rar|7z|jar|war|apk|ipa|exe|dll|so|dylib|bin|dat|db|sqlite3?|woff2?|ttf|otf|eot|mp[34]|m4[av]|mov|avi|webm|wav|ogg|flac|glb|gltf|wasm|map|snap)$/i;

function wanted(path: string, size: number): boolean {
  if (path.split("/").slice(0, -1).some((folder) => SKIP_FOLDERS.has(folder) || folder === "vendor")) return false;
  return isLockfile(path) ? size <= MAX_LOCKFILE : size <= MAX_FILE && !BINARY.test(path);
}

type Source = {
  label: string;
  load: () => Promise<{ path: string; hash: string }[]>;
  read: (path: string) => Promise<string | null>;
};

export function uploadSource(supabase: SupabaseClient, projectId: string, version: number): Source {
  let manifest: Manifest = {};
  return {
    label: `v${version}`,
    load: async () => {
      const { data, error } = await supabase.rpc("code_manifest", { pid: projectId, version_number: version });
      if (error) throw new Error(error.message);
      manifest = data as Manifest;
      return Object.entries(manifest).filter(([path, f]) => wanted(path, f.s)).map(([path, f]) => ({ path, hash: f.h }));
    },
    read: async (path) => (await readText(supabase, projectId, manifest[path].h, isLockfile(path) ? MAX_LOCKFILE : MAX_FILE)).text ?? null,
  };
}

/** The newest commit on the main branch, whichever push asked for the check. */
export async function githubSource(repo: Repo): Promise<Source> {
  const sha = await repoHead(repo);
  let files = new Map<string, Buffer>();
  return {
    label: `${repo.full_name}@${sha}`,
    load: async () => {
      files = await repoArchive(repo, sha, wanted);
      return [...files].map(([path, bytes]) => ({ path, hash: createHash("sha256").update(bytes).digest("hex") }));
    },
    read: async (path) => showable(files.get(path)!, isLockfile(path) ? MAX_LOCKFILE : MAX_FILE).text ?? null,
  };
}

/** What is remembered about a file: its contents' hash, and the names it provides to others. */
type Known = Record<string, { h: string; g?: string[] }>;
const providedBy = (known: Known) => new Set(Object.values(known).flatMap((k) => k.g ?? []));

export type CheckResult = "busy" | "replaced" | "done" | "partial" | "failed";

/** Checks a project's current code, reading only files that changed since the last check. */
export async function runCheck(projectId: string, source: Source, began = Date.now()): Promise<CheckResult> {
  const deadline = began + BUDGET_MS;
  const admin = createAdminClient();
  const { data: started, error } = await admin.rpc("start_code_check", { pid: projectId, check_source: source.label });
  if (error) throw new Error(error.message);
  if (!started) return "busy";
  const { run, files: before } = started as { run: string; files: Known };

  const save = async (state: "done" | "partial" | "failed", note: string | null, rest: Record<string, unknown>) => {
    const { data, error: unsaved } = await admin.rpc("save_code_check", { run, new_state: state, new_note: note, ...rest });
    if (unsaved) throw new Error(unsaved.message);
    return data ? state : "replaced";
  };

  try {
    const all = await source.load();
    const files = all.slice(0, MAX_FILES);
    const notes: string[] = [];
    if (all.length > MAX_FILES) notes.push(`Only the first ${MAX_FILES} files were checked.`);

    const known: Known = {};
    let waiting: typeof files = [];
    for (const f of files) {
      const old = before[f.path];
      if (old?.h === `${RULES}:${f.hash}`) known[f.path] = old;
      else {
        if (old?.g) known[f.path] = { h: "", g: old.g };
        waiting.push(f);
      }
    }
    // Declaration files first: they decide which names count as undefined.
    waiting.sort((a, b) => Number(b.path.endsWith(".d.ts")) - Number(a.path.endsWith(".d.ts")));

    const scans = new Map<string, Scan>();
    const scan = async (list: typeof files) => {
      let next = 0;
      await Promise.all(
        Array.from({ length: 12 }, async () => {
          while (next < list.length && Date.now() < deadline) {
            const f = list[next++];
            const text = isLockfile(f.path) ? null : await source.read(f.path);
            const result = text === null ? { findings: [], unresolved: [], provides: [] } : scanFile(f.path, text);
            scans.set(f.path, result);
            known[f.path] = { h: `${RULES}:${f.hash}`, ...(result.provides.length ? { g: [...new Set(result.provides)].slice(0, 500) } : {}) };
            // Parsing keeps the server busy, so let other requests through between files.
            await new Promise(setImmediate);
          }
        }),
      );
    };
    const providedBefore = providedBy(before);
    await scan(waiting);
    const provided = providedBy(known);
    if (Object.keys(before).length && (provided.size !== providedBefore.size || [...provided].some((n) => !providedBefore.has(n)))) {
      // Another file now defines, or stopped defining, a shared name. That can change any file's result.
      waiting = files.filter((f) => isCode(f.path) && !scans.has(f.path));
      for (const f of waiting) known[f.path] = { ...known[f.path], h: "" };
      await scan(waiting);
    }

    const locks = files.filter((f) => isLockfile(f.path));
    let packagesOk = true;
    let vulnerable: Finding[] = [];
    try {
      const lists = await Promise.all(locks.map(async (f) => installed(f.path, (await source.read(f.path)) ?? "")));
      vulnerable = await vulnerablePackages(lists.flat());
    } catch (e) {
      packagesOk = false;
      console.error("Package check failed:", (e as Error).message);
      notes.push("The package check couldn't reach the vulnerability database. Check again later.");
    }

    // Nuxt makes many names available without an import, so an undefined name there means little.
    const magic = files.some((f) => /(^|\/)nuxt\.config\.[^/]+$/.test(f.path));
    const findings = [...vulnerable, ...[...scans.values()].flatMap((s) => (magic ? s.findings : settle(s, provided)))].sort((a, b) => a.severity - b.severity);
    if (findings.length > MAX_FINDINGS) notes.push(`Only the ${MAX_FINDINGS} most serious findings are kept.`);

    // A finding that was cut is still there, so its file can't be used to mark anything resolved.
    const cut = new Set(findings.slice(MAX_FINDINGS).map((f) => f.path));
    if (locks.some((f) => cut.has(f.path))) packagesOk = false;

    for (const [path, k] of Object.entries(known)) if (!k.h && !k.g) delete known[path];
    const left = files.filter((f) => !known[f.path]?.h).length;
    return await save(left ? "partial" : "done", notes.join(" ") || null, {
      paths: files.map((f) => f.path),
      checked: [...scans.keys()].filter((path) => !cut.has(path)),
      files: known,
      findings: findings.slice(0, MAX_FINDINGS),
      packages_ok: packagesOk,
    });
  } catch (e) {
    console.error("Code check failed:", (e as Error).message);
    const note = e instanceof GitHubError ? "GitHub didn't give the code. Try again in a moment." : /too large/.test((e as Error).message) ? (e as Error).message : "The check stopped before it finished. Try again.";
    return await save("failed", note, { paths: [], checked: [], files: {}, findings: [], packages_ok: false });
  }
}
