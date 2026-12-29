import { mask } from "./secrets";

export type LoggedError = { message: string; path: string; line: number };

const PLACE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|php|rb|java|kt|go|rs|cs|css|scss|json)(?:\?[^\s:)]{0,100})?(?::(\d{1,7})(?::\d{1,7})?|\((\d{1,7}),\d{1,7}\)|", line (\d{1,7}))/g;

/**
 * Finds the project's own files in a pasted error log. A stack trace gives one error, at its nearest line in the
 * project. Compiler output, where each line is its own error, gives one for each.
 */
export function readErrorLog(log: string, paths: string[]): LoggedError[] {
  const lines = log.slice(0, 200_000).replace(/\u001b\[[\d;]*m/g, "").split(/\r?\n/).slice(0, 3000);
  const byName = new Map<string, string[]>();
  for (const p of paths) {
    const name = p.slice(p.lastIndexOf("/") + 1);
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }

  /** The project file this text ends with. Logs name files from anywhere: a full disk path, a URL, or part of a path. */
  const fileAt = (before: string): string | null => {
    let text = before.replace(/\\/g, "/");
    try {
      text = decodeURI(text);
    } catch {
      // Not a URL.
    }
    const near = byName.get(text.slice(text.lastIndexOf("/") + 1).replace(/^.*[\s('"@]/, "")) ?? [];
    const full = near.filter((p) => text.endsWith(p) && !/[\w.-]/.test(text[text.length - p.length - 1] ?? "")).sort((a, b) => b.length - a.length);
    if (full[0]) return full[0];
    const part = /[^\s('"@]+$/.exec(text)?.[0].replace(/^(\.\/)+/, "") ?? "";
    const ends = near.filter((p) => p.endsWith(`/${part}`));
    return ends.length === 1 ? ends[0] : null;
  };

  const found: (LoggedError & { own: string | null })[] = [];
  let title = "";
  for (const raw of lines) {
    const text = raw.trim();
    if (!title && /(error|exception|warning|failed|panic)\b/i.test(text) && !/^at\s/.test(text)) title = text;
    if (/node_modules\/|\/\.next\/|node:internal/.test(text)) continue;
    for (const m of text.matchAll(PLACE)) {
      const extension = /^\.\w+/.exec(m[0])![0];
      const path = fileAt(text.slice(0, m.index) + extension);
      if (!path) continue;
      const rest = text.slice(m.index + m[0].length).replace(/^[\s:)-]+/, "");
      found.push({ path, line: Number(m[1] ?? m[2] ?? m[3]), message: "", own: /^(error|warning)\b.*\w/i.test(rest) ? rest : null });
      break;
    }
  }
  if (!found.length) return [];

  const say = (message: string) => mask(message).slice(0, 300) || "Error from a pasted log";
  const fallback = title || lines.find((l) => l.trim())?.trim() || "";
  const own = found.filter((f) => f.own);
  if (own.length) return own.slice(0, 20).map(({ path, line, own: message }) => ({ path, line, message: say(message!) }));
  // Python puts the nearest line last, everyone else first. It names the error on its last line, too.
  const python = /^Traceback \(most recent call last\)/m.test(log);
  const { path, line } = python ? found.at(-1)! : found[0];
  const last = [...lines].reverse().find((l) => /^\w[\w.]*(Error|Exception)\b/.test(l));
  return [{ path, line, message: say(python && last ? last : fallback) }];
}
