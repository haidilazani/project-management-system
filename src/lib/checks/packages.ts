import { createHash } from "node:crypto";
import type { Finding } from "./scan";

/** Looks installed npm packages up in the public OSV database. Only package names and versions are sent. */

const API = process.env.OSV_API_URL || "https://api.osv.dev";
const MAX_PACKAGES = 5000;
const NAME = /^(@[\w.~-]+\/)?[\w.~-]+$/;

export const isLockfile = (path: string) => /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(path);

type Installed = { name: string; version: string; path: string; line: number | null; dev: boolean };
type LockEntry = { version?: string; resolved?: string; link?: boolean; dev?: boolean; name?: string; dependencies?: Record<string, LockEntry> };

/** Every package from the public npm registry in a lockfile. Private registries, git and local packages are left out. */
export function installed(path: string, text: string): Installed[] {
  const lines = text.split(/\r?\n/);
  const out = new Map<string, Installed>();
  const add = (name: string, version: string | undefined, line: number | null, dev = false) => {
    if (!version || !NAME.test(name) || !/^\d+\.\d+\.\d+/.test(version)) return;
    const key = `${name}@${version}`;
    const had = out.get(key);
    if (had) had.dev &&= dev;
    else out.set(key, { name, version, path, line, dev });
  };
  const isPublic = (url?: string) => !url || /^https:\/\/registry\.(npmjs\.org|yarnpkg\.com)\//.test(url);

  if (/\.json$/.test(path)) {
    let lock: { packages?: Record<string, LockEntry>; dependencies?: Record<string, LockEntry> };
    try {
      lock = JSON.parse(text);
    } catch {
      return [];
    }
    const at = new Map<string, number>();
    lines.forEach((l, i) => {
      const key = /^\s*"([^"]+)":\s*\{/.exec(l)?.[1];
      if (key && !at.has(key)) at.set(key, i + 1);
    });
    if (lock.packages) {
      for (const [key, p] of Object.entries(lock.packages)) {
        if (!key.includes("node_modules/") || p.link || !isPublic(p.resolved)) continue;
        add(p.name ?? key.slice(key.lastIndexOf("node_modules/") + 13), p.version, at.get(key) ?? null, p.dev);
      }
    } else {
      const walk = (deps: Record<string, LockEntry> = {}) => {
        for (const [name, p] of Object.entries(deps)) {
          if (isPublic(p.resolved)) add(name, p.version, at.get(name) ?? null, p.dev);
          walk(p.dependencies);
        }
      };
      walk(lock.dependencies);
    }
  } else if (/yarn\.lock$/.test(path)) {
    let name = "";
    let start = 0;
    let version = "";
    const done = (resolved?: string) => {
      if (name && isPublic(resolved)) add(name, version, start);
      name = "";
    };
    lines.forEach((l, i) => {
      const head = /^"?((?:@[^/"\s]+\/)?[^@"\s]+)@(?!workspace:|file:|link:|git)[^\s].*:\s*$/.exec(l);
      if (/^\S/.test(l)) done();
      if (head) [name, start, version] = [head[1], i + 1, ""];
      version = /^\s+"?version"?:?\s+"?([^"\s]+)"?/.exec(l)?.[1] ?? version;
      const resolved = /^\s+resolved\s+"([^"]+)"/.exec(l)?.[1];
      if (resolved) done(resolved);
    });
    done();
  } else {
    let inPackages = false;
    lines.forEach((l, i) => {
      if (/^\S/.test(l)) inPackages = l.startsWith("packages:");
      const p = inPackages && /^ {2}'?\/?((?:@[^/\s]+\/)?[^@/\s']+)[@/](\d[^:('"\s]*)/.exec(l);
      // A tarball on the next line means it came from somewhere other than the registry.
      if (p && !/tarball:/.test(lines[i + 1] ?? "")) add(p[1], p[2], i + 1);
    });
  }
  return [...out.values()];
}

type Range = { type: string; events: { introduced?: string; fixed?: string; last_affected?: string }[] };
type Vuln = {
  id: string;
  summary?: string;
  withdrawn?: string;
  database_specific?: { severity?: string };
  affected?: { package?: { name: string; ecosystem: string }; ranges?: Range[] }[];
};

function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, ...pre] = v.split("+")[0].split("-");
    return { core: core.split(".").map(Number), pre: pre.join("-") };
  };
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if ((x.core[i] || 0) !== (y.core[i] || 0)) return (x.core[i] || 0) - (y.core[i] || 0);
  if (x.pre === y.pre) return 0;
  return !x.pre ? 1 : !y.pre ? -1 : x.pre.localeCompare(y.pre, "en", { numeric: true });
}

/** The version that fixes this problem for someone on `version`. */
function fixFor(v: Vuln, name: string, version: string): string | null {
  for (const a of v.affected ?? []) {
    if (a.package?.name !== name || a.package.ecosystem !== "npm") continue;
    for (const { type, events } of a.ranges ?? []) {
      if (type !== "SEMVER") continue;
      let from: string | null = null;
      for (const e of events) {
        if (e.introduced) from = e.introduced;
        if (e.fixed && from !== null && compareVersions(version, from) >= 0 && compareVersions(version, e.fixed) < 0) return e.fixed;
      }
    }
  }
  return null;
}

async function ask<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    headers: body && { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`The vulnerability database answered ${res.status}`);
  return (await res.json()) as T;
}

const RANK: Record<string, 1 | 2 | 3> = { CRITICAL: 1, HIGH: 1, MODERATE: 2, MEDIUM: 2, LOW: 3 };
const WORD: Record<string, string> = { CRITICAL: "critical", HIGH: "high", MODERATE: "moderate", MEDIUM: "moderate", LOW: "low" };

export async function vulnerablePackages(packages: Installed[]): Promise<Finding[]> {
  const list = packages.slice(0, MAX_PACKAGES);
  const batches: Installed[][] = [];
  for (let i = 0; i < list.length; i += 1000) batches.push(list.slice(i, i + 1000));
  const affected: { p: Installed; ids: string[] }[] = [];
  await Promise.all(
    batches.map(async (batch) => {
      const { results } = await ask<{ results: { vulns?: { id: string }[] }[] }>("/v1/querybatch", {
        queries: batch.map((p) => ({ package: { name: p.name, ecosystem: "npm" }, version: p.version })),
      });
      results.forEach((r, i) => r.vulns?.length && affected.push({ p: batch[i], ids: r.vulns.map((v) => v.id) }));
    }),
  );

  const details = new Map<string, Vuln>();
  const ids = [...new Set(affected.flatMap((a) => a.ids))].slice(0, 300);
  let next = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        details.set(id, await ask<Vuln>(`/v1/vulns/${encodeURIComponent(id)}`));
      }
    }),
  );

  return affected.flatMap(({ p, ids: all }) => {
    const vulns = all.map((id) => details.get(id) ?? { id }).filter((v) => !v.withdrawn);
    if (!vulns.length) return [];
    const level = (v: Vuln) => (v.id.startsWith("MAL-") ? "CRITICAL" : (v.database_specific?.severity ?? "").toUpperCase());
    vulns.sort((a, b) => (RANK[level(a)] ?? 2) - (RANK[level(b)] ?? 2) || Number(level(b) === "CRITICAL") - Number(level(a) === "CRITICAL") || a.id.localeCompare(b.id));
    const [worst] = vulns;
    const rank = RANK[level(worst)] ?? 2;
    const fixes = vulns.map((v) => fixFor(v, p.name, p.version));
    const best = fixes.filter((f) => f !== null).sort(compareVersions).at(-1);
    const parts = [
      worst.id.startsWith("MAL-")
        ? `${p.name} ${p.version} is reported as malicious. Remove it.`
        : `${p.name} ${p.version} has ${vulns.length === 1 ? "a known security problem" : `${vulns.length} known security problems`}${WORD[level(worst)] ? `, ${vulns.length === 1 ? "rated" : "the worst rated"} ${WORD[level(worst)]}` : ""}.`,
      best && fixes.every(Boolean) ? `Fixed in ${best}.` : best ? `${best} fixes some of them.` : "",
      p.dev ? "Only used while developing." : "",
    ];
    return [
      {
        rule: "vulnerable-package" as const,
        // A development tool doesn't reach users.
        severity: Math.min(3, rank + (p.dev && !worst.id.startsWith("MAL-") ? 1 : 0)) as 1 | 2 | 3,
        path: p.path,
        line: p.line,
        message: parts.filter(Boolean).join(" "),
        snippet: `${worst.id}${worst.summary ? `: ${worst.summary}` : ""}`.slice(0, 200),
        // A newly published problem makes a new finding, even if the older ones were dismissed.
        fingerprint: createHash("sha256")
          .update(`vulnerable-package|${p.path}|${p.name}@${p.version}|${vulns.map((v) => v.id).sort().join()}`)
          .digest("hex"),
      },
    ];
  });
}
