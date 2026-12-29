import { unzipSync } from "fflate";
import { createCipheriv, createDecipheriv, createHash, createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";

/** Server-side GitHub App access. The app is read-only: it asks for repository contents and nothing else. */

const env = (name: string) => process.env[name] ?? "";
const WEB = env("GITHUB_URL") || "https://github.com";
const API = env("GITHUB_API_URL") || "https://api.github.com";

export function githubReady() {
  return ["GITHUB_APP_SLUG", "GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET", "GITHUB_APP_PRIVATE_KEY", "GITHUB_WEBHOOK_SECRET", "SUPABASE_SECRET_KEY"].every(env);
}

export class GitHubError extends Error {
  constructor(
    public status: number,
    path: string,
  ) {
    super(`GitHub answered ${status} for ${path}`);
  }
}

async function request(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "project-management-app",
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
  if (!res.ok) throw new GitHubError(res.status, path.split("?")[0]);
  return res;
}
const json = async <T>(token: string, path: string, init?: RequestInit) => (await (await request(token, path, init)).json()) as T;

// ---- Webhook signatures

/** Checks X-Hub-Signature-256 against the exact bytes received. False when no secret is set. */
export function validSignature(body: Buffer, header: string | null): boolean {
  const secret = env("GITHUB_WEBHOOK_SECRET");
  if (!secret || !header) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// ---- Acting as the app

function appToken(): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: now - 60, exp: now + 540, iss: env("GITHUB_APP_CLIENT_ID") })}`;
  // Hosts often store the key on one line with \n written out, and quotes may be pasted along with it.
  const key = env("GITHUB_APP_PRIVATE_KEY").trim().replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(key, "base64url")}`;
}

const tokens = new Map<string, { token: string; until: number }>();

/** A token that can only read this one repository. */
async function repoToken(installation: number, repo: number): Promise<string> {
  const key = `${installation}/${repo}`;
  const cached = tokens.get(key);
  if (cached && cached.until > Date.now()) return cached.token;
  const made = await json<{ token: string; expires_at: string }>(appToken(), `/app/installations/${installation}/access_tokens`, {
    method: "POST",
    body: JSON.stringify({ repository_ids: [repo], permissions: { contents: "read", metadata: "read" } }),
  });
  tokens.set(key, { token: made.token, until: Date.parse(made.expires_at) - 5 * 60_000 });
  return made.token;
}

export type Repo = { installation_id: number; repo_id: number; full_name: string; main_branch: string };
export type ChangedFile = {
  path: string;
  previous_path: string | null;
  change: "added" | "modified" | "removed" | "renamed";
  additions: number | null;
  deletions: number | null;
  patch: string | null;
};
export type Commit = { sha: string; message: string; author: string; login: string | null; at: string; url: string };

type ApiFile = { filename: string; previous_filename?: string; status: string; additions: number; deletions: number; patch?: string };
type ApiCommit = {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string } | null;
  files?: ApiFile[];
};

const MAX_PATCH = 200_000;
const toFile = (f: ApiFile): ChangedFile => ({
  path: f.filename,
  previous_path: f.status === "renamed" ? (f.previous_filename ?? null) : null,
  change: f.status === "added" || f.status === "copied" ? "added" : f.status === "removed" ? "removed" : f.status === "renamed" ? "renamed" : "modified",
  additions: f.additions,
  deletions: f.deletions,
  patch: f.patch && f.patch.length <= MAX_PATCH ? f.patch : null,
});
const toCommit = (c: ApiCommit): Commit => ({
  sha: c.sha,
  message: c.commit.message,
  author: c.commit.author?.name ?? "Unknown",
  login: c.author?.login ?? null,
  at: c.commit.author?.date ?? "",
  url: c.html_url,
});

/** Runs a read with the repo's own token. */
const read = async <T>(repo: Repo, path: string) => json<T>(await repoToken(repo.installation_id, repo.repo_id), `/repos/${repo.full_name}${path}`);

const NONE = /^0+$/;

/** What a push changed. GitHub lists at most 300 files. */
export async function pushFiles(repo: Repo, push: { branch: string; before: string; after: string }): Promise<ChangedFile[]> {
  // A new branch has no "before", so compare it with the main branch.
  const from = NONE.test(push.before) ? (push.branch === repo.main_branch ? null : repo.main_branch) : push.before;
  const { files } = from
    ? await read<{ files?: ApiFile[] }>(repo, `/compare/${encodeURIComponent(from)}...${push.after}`)
    : await read<ApiCommit>(repo, `/commits/${push.after}`);
  return (files ?? []).filter((f) => f.status !== "unchanged").map(toFile);
}

export async function repoTree(repo: Repo): Promise<{ files: { path: string; size: number }[]; truncated: boolean }> {
  const data = await read<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>(
    repo,
    `/git/trees/${encodeURIComponent(repo.main_branch)}?recursive=1`,
  );
  return { files: data.tree.filter((t) => t.type === "blob").map((t) => ({ path: t.path, size: t.size ?? 0 })), truncated: data.truncated };
}

/** "." and ".." would let a crafted path reach other GitHub addresses with the app's token. */
export const safePath = (path: string) => path.split("/").every((p) => p !== "" && p !== "." && p !== "..");

export async function repoFile(repo: Repo, path: string, ref: string): Promise<Buffer> {
  if (!safePath(path)) throw new GitHubError(404, "file");
  const token = await repoToken(repo.installation_id, repo.repo_id);
  const at = path.split("/").map(encodeURIComponent).join("/");
  const res = await request(token, `/repos/${repo.full_name}/contents/${at}?ref=${encodeURIComponent(ref)}`, {
    headers: { Accept: "application/vnd.github.raw+json" },
  });
  return Buffer.from(await res.arrayBuffer());
}

export async function repoHead(repo: Repo): Promise<string> {
  return (await read<{ commit: { sha: string } }>(repo, `/branches/${encodeURIComponent(repo.main_branch)}`)).commit.sha;
}

const MAX_ARCHIVE = 60 * 1024 * 1024;

/** The files of one commit, in a single download. `want` decides by path and size what is unpacked. */
export async function repoArchive(repo: Repo, sha: string, want: (path: string, size: number) => boolean): Promise<Map<string, Buffer>> {
  const token = await repoToken(repo.installation_id, repo.repo_id);
  const res = await request(token, `/repos/${repo.full_name}/zipball/${sha}`);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > MAX_ARCHIVE) throw new Error("This repo is too large to check. The limit is 60 MB zipped.");
    parts.push(part);
  }
  // GitHub wraps everything in one folder.
  const inner = (name: string) => name.slice(name.indexOf("/") + 1);
  let unpacked = 0;
  const files = unzipSync(Buffer.concat(parts), {
    filter: (f) => {
      if (f.name.endsWith("/") || !want(inner(f.name), f.originalSize)) return false;
      unpacked += f.originalSize;
      if (unpacked > 4 * MAX_ARCHIVE) throw new Error("This repo is too large to check.");
      return true;
    },
  });
  return new Map(Object.entries(files).map(([name, data]) => [inner(name), Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
}

export async function repoHistory(repo: Repo, path: string): Promise<Commit[]> {
  const q = new URLSearchParams({ sha: repo.main_branch, path, per_page: "20" });
  return (await read<ApiCommit[]>(repo, `/commits?${q}`)).map(toCommit);
}

export async function repoCommit(repo: Repo, sha: string): Promise<{ commit: Commit; files: ChangedFile[] }> {
  if (!/^[0-9a-f]{7,64}$/.test(sha)) throw new GitHubError(404, "commit");
  const data = await read<ApiCommit>(repo, `/commits/${sha}`);
  return { commit: toCommit(data), files: (data.files ?? []).map(toFile) };
}

export async function branchExists(repo: Repo, branch: string): Promise<boolean> {
  try {
    await read(repo, `/branches/${encodeURIComponent(branch)}`);
    return true;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return false;
    throw e;
  }
}

// ---- Acting as the person who connects a repo. Their token proves which repos they can open.

const site = () => env("NEXT_PUBLIC_SITE_URL").replace(/\/$/, "");

export const authorizeUrl = (state: string) =>
  `${WEB}/login/oauth/authorize?${new URLSearchParams({ client_id: env("GITHUB_APP_CLIENT_ID"), redirect_uri: `${site()}/api/github/callback`, state })}`;
export const installUrl = () => `${WEB}/apps/${env("GITHUB_APP_SLUG")}/installations/new`;

export async function userToken(code: string): Promise<string | null> {
  const res = await fetch(`${WEB}/login/oauth/access_token`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env("GITHUB_APP_CLIENT_ID"),
      client_secret: env("GITHUB_APP_CLIENT_SECRET"),
      code,
      redirect_uri: `${site()}/api/github/callback`,
    }),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { access_token?: string }).access_token ?? null;
}

export const userLogin = async (token: string) => (await json<{ login: string }>(token, "/user")).login;

/** Repos both the app and this person can open. */
export async function userRepos(token: string): Promise<Repo[]> {
  const { installations } = await json<{ installations: { id: number }[] }>(token, "/user/installations?per_page=100");
  const lists = await Promise.all(
    installations.map(async ({ id }) => {
      const repos: Repo[] = [];
      for (let page = 1; page <= 10; page++) {
        const { repositories } = await json<{ repositories: { id: number; full_name: string; default_branch: string }[] }>(
          token,
          `/user/installations/${id}/repositories?per_page=100&page=${page}`,
        );
        repos.push(...repositories.map((r) => ({ installation_id: id, repo_id: r.id, full_name: r.full_name, main_branch: r.default_branch })));
        if (repositories.length < 100) break;
      }
      return repos;
    }),
  );
  return lists.flat().sort((a, b) => a.full_name.localeCompare(b.full_name));
}

/** Best effort: the person's token isn't needed once the repo is linked. */
export async function forgetUserToken(token: string) {
  const basic = Buffer.from(`${env("GITHUB_APP_CLIENT_ID")}:${env("GITHUB_APP_CLIENT_SECRET")}`).toString("base64");
  await request("", `/applications/${env("GITHUB_APP_CLIENT_ID")}/token`, {
    method: "DELETE",
    headers: { Authorization: `Basic ${basic}` },
    body: JSON.stringify({ access_token: token }),
  }).catch((e) => console.error("Could not revoke a GitHub sign-in:", e.message));
}

// ---- The connect flow's cookie, encrypted because it briefly holds that token

export const CONNECT_COOKIE = "gh_connect";
export const CONNECT_MINUTES = 30;
export type Connect = { state: string; slug: string; project: string; user: string; until: number; token?: string };

const cookieKey = () => createHash("sha256").update(`connect-cookie:${env("GITHUB_APP_CLIENT_SECRET")}`).digest();

export const newConnect = (slug: string, project: string, user: string): Connect => ({
  state: randomBytes(24).toString("base64url"),
  slug,
  project,
  user,
  until: Date.now() + CONNECT_MINUTES * 60_000,
});

export function sealConnect(value: Connect): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cookieKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function openConnect(sealed: string | undefined): Connect | null {
  if (!sealed) return null;
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", cookieKey(), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const value = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as Connect;
    return value.until > Date.now() ? value : null;
  } catch {
    return null;
  }
}

export const connectCookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: site().startsWith("https://"),
  path: "/",
  maxAge: CONNECT_MINUTES * 60,
});
