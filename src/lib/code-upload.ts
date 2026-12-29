/** Browser-side reading, skipping and hashing of picked code. Files are only read, never run. */

export const MAX_FILES = 5000;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

export const SKIP_FOLDERS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".vercel", ".netlify",
  "dist", "build", "out", "coverage", "target", "__pycache__", ".venv", "venv", ".gradle", ".dart_tool", "__MACOSX",
]);

export type Manifest = Record<string, { h: string; s: number }>;
export type PickedFile = { path: string; size: number; bytes: () => Promise<ArrayBuffer> };
export type HashedFile = PickedFile & { sha256: string };
/** What was left out, and how many files each reason covers. */
export type Skipped = Map<string, number>;

function skipReason(path: string, size: number): string | null {
  const parts = path.split("/");
  const name = parts.pop()!;
  const folder = parts.find((p) => SKIP_FOLDERS.has(p));
  if (folder) return `${folder}/`;
  if (/^\.env/i.test(name)) return ".env files";
  if (name === ".DS_Store" || name === "Thumbs.db") return "system files";
  if (size > MAX_FILE_BYTES) return "files over 10 MB";
  return null;
}

const clean = (path: string) => path.replace(/\\/g, "/").replace(/^(\.?\/)+/, "").normalize("NFC");

function collect() {
  const files: PickedFile[] = [];
  const skipped: Skipped = new Map();
  let total = 0;
  /** Returns whether the file is wanted. */
  const keep = (path: string, size: number) => {
    const reason = skipReason(path, size);
    if (reason) {
      skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
      return false;
    }
    total += size;
    if (total > MAX_TOTAL_BYTES) throw new Error("That's more than 200 MB of files. Leave out large assets and try again.");
    return true;
  };
  return { files, skipped, keep };
}

/** Reads loose files, a folder, or a single zip. */
export async function readPicked(list: File[]): Promise<{ files: PickedFile[]; skipped: Skipped }> {
  const { files, skipped, keep } = collect();
  const only = list.length === 1 ? list[0] : null;

  if (only && /\.zip$/i.test(only.name) && !only.webkitRelativePath) {
    const { unzip } = await import("fflate");
    const packed = new Uint8Array(await only.arrayBuffer());
    const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
      unzip(
        packed,
        // Sizes are checked before anything is unpacked. An exception here would escape the promise.
        {
          filter: (f) => {
            if (f.name.endsWith("/")) return false;
            try {
              return keep(clean(f.name), f.originalSize);
            } catch (e) {
              reject(e);
              return false;
            }
          },
        },
        (err, data) => (err ? reject(new Error("That zip couldn't be read. It may be damaged or password protected.")) : resolve(data)),
      );
    });
    for (const [name, data] of Object.entries(entries)) {
      files.push({ path: clean(name), size: data.byteLength, bytes: async () => data.slice().buffer });
    }
  } else {
    for (const file of list) {
      const path = clean(file.webkitRelativePath || file.name);
      if (keep(path, file.size)) files.push({ path, size: file.size, bytes: () => file.arrayBuffer() });
    }
  }
  if (files.length > MAX_FILES) throw new Error(`That's ${files.length} files. A project can hold up to ${MAX_FILES}.`);
  return { files, skipped };
}

/**
 * Lines picked paths up with the project. A folder or zip usually wraps everything in one top folder, which is
 * dropped unless the project already uses it. A loose file takes the path of the one existing file with its name.
 */
export function placePaths<T extends { path: string }>(files: T[], existing: Manifest, scope: "few" | "whole"): T[] {
  const top = files[0]?.path.split("/")[0];
  if (top && files.every((f) => f.path.startsWith(`${top}/`))) {
    const inner = (f: T) => f.path.slice(top.length + 1);
    const asIs = files.filter((f) => f.path in existing).length;
    const unwrapped = files.filter((f) => inner(f) in existing).length;
    const unwrap = asIs === unwrapped ? scope === "whole" : unwrapped > asIs;
    return unwrap ? files.map((f) => ({ ...f, path: inner(f) })) : files;
  }
  if (scope === "whole") return files;
  const byName = new Map<string, string | null>();
  for (const path of Object.keys(existing)) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    byName.set(name, byName.has(name) ? null : path);
  }
  return files.map((f) => (f.path.includes("/") ? f : { ...f, path: byName.get(f.path) ?? f.path }));
}

export async function hashFiles(files: PickedFile[], onProgress: (done: number) => void): Promise<HashedFile[]> {
  if (!crypto.subtle) throw new Error("Uploading code needs a secure (https) address.");
  const out: HashedFile[] = [];
  for (const f of files) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await f.bytes()));
    out.push({ ...f, sha256: Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") });
    if (out.length % 25 === 0) onProgress(out.length);
  }
  return out;
}

export function compare(files: { path: string; sha256: string }[], existing: Manifest, scope: "few" | "whole") {
  const added = files.filter((f) => !(f.path in existing)).length;
  const modified = files.filter((f) => f.path in existing && existing[f.path].h !== f.sha256).length;
  const paths = new Set(files.map((f) => f.path));
  const removed = scope === "whole" ? Object.keys(existing).filter((p) => !paths.has(p)) : [];
  return { added, modified, removed, unchanged: files.length - added - modified };
}

/** Runs `work` on every item, a few at a time, and stops at the first error. */
export async function inParallel<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  let failed = false;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !failed) {
        try {
          await work(items[next++]);
        } catch (e) {
          failed = true;
          throw e;
        }
      }
    }),
  );
}
