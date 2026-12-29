import Link from "next/link";

type Entry = { path: string; size: number };
type Folder = { folders: Map<string, Folder>; files: (Entry & { name: string })[] };

function toTree(entries: Entry[]): Folder {
  const root: Folder = { folders: new Map(), files: [] };
  for (const entry of [...entries].sort((a, b) => a.path.localeCompare(b.path))) {
    const parts = entry.path.split("/");
    const name = parts.pop()!;
    let at = root;
    for (const part of parts) {
      if (!at.folders.has(part)) at.folders.set(part, { folders: new Map(), files: [] });
      at = at.folders.get(part)!;
    }
    at.files.push({ ...entry, name });
  }
  return root;
}

const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Files in folders. Small projects start fully open. */
export function FileTree({ files, href }: { files: Entry[]; href: (path: string) => string }) {
  return (
    <div className="p-2">
      <Branch folder={toTree(files)} open={files.length <= 60} href={href} />
    </div>
  );
}

function Branch({ folder, open, href }: { folder: Folder; open: boolean; href: (path: string) => string }) {
  return (
    <ul className="font-mono text-sm">
      {[...folder.folders].map(([name, inner]) => (
        <li key={name}>
          <details open={open}>
            <summary className="cursor-pointer rounded-control px-2 py-1 pointer-coarse:py-3 hover:bg-well">{name}/</summary>
            <div className="ml-3 border-l border-line pl-2">
              <Branch folder={inner} open={open} href={href} />
            </div>
          </details>
        </li>
      ))}
      {folder.files.map((f) => (
        <li key={f.path}>
          <Link href={href(f.path)} prefetch={false} className="flex justify-between gap-4 rounded-control px-2 py-1 pointer-coarse:py-3 hover:bg-well">
            <span className="min-w-0 truncate">{f.name}</span>
            <span className="shrink-0 text-xs text-faint">{size(f.size)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
