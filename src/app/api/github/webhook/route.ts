import { after, NextResponse, type NextRequest } from "next/server";
import { githubSource, runCheck } from "@/lib/checks/run";
import { closedTasks } from "@/lib/commit-refs";
import { pushFiles, validSignature } from "@/lib/github";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

type PushCommit = {
  id: string;
  message: string;
  timestamp: string;
  url: string;
  author: { name: string; username?: string };
  added: string[];
  modified: string[];
  removed: string[];
};
type Payload = {
  action?: string;
  ref: string;
  before: string;
  after: string;
  forced: boolean;
  deleted: boolean;
  pusher: { name: string };
  commits: PushCommit[];
  repository: { id: number; full_name: string };
  installation?: { id: number };
  repositories_removed?: { id: number }[];
};

/** GitHub calls this. It is the one address that works without signing in, so nothing happens before the signature check. */
export async function POST(request: NextRequest) {
  const body = Buffer.from(await request.arrayBuffer());
  if (!validSignature(body, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Bad signature", { status: 401 });
  }
  const event = request.headers.get("x-github-event");
  const payload = JSON.parse(body.toString("utf8")) as Payload;
  const installation = payload.installation?.id;
  if (!installation) return new NextResponse("Ignored");
  const admin = createAdminClient();

  // Access was withdrawn on GitHub, so the links go too. Recorded pushes stay.
  if (event === "installation" && payload.action === "deleted") {
    const { error } = await admin.from("project_repos").delete().eq("installation_id", installation);
    return error ? failed(error.message) : new NextResponse("Unlinked");
  }
  if (event === "installation_repositories" && payload.repositories_removed?.length) {
    const { error } = await admin
      .from("project_repos")
      .delete()
      .eq("installation_id", installation)
      .in("repo_id", payload.repositories_removed.map((r) => r.id));
    return error ? failed(error.message) : new NextResponse("Unlinked");
  }
  if (event !== "push" || payload.deleted || !payload.ref.startsWith("refs/heads/")) return new NextResponse("Ignored");

  const branch = payload.ref.slice("refs/heads/".length);
  const { data, error } = await admin.rpc("record_github_push", {
    installation,
    repo: payload.repository.id,
    repo_full_name: payload.repository.full_name,
    branch_name: branch,
    before_commit: payload.before,
    after_commit: payload.after,
    was_forced: payload.forced,
    pusher: payload.pusher.name,
    commits: payload.commits.map((c) => ({
      sha: c.id,
      message: c.message.replaceAll("\0", ""), // Postgres can't store it
      author_name: c.author.name,
      author_login: c.author.username ?? null,
      url: c.url,
      at: c.timestamp,
      added: c.added,
      modified: c.modified,
      removed: c.removed,
      closes: closedTasks(c.message),
    })),
  });
  // A 500 shows as failed in the app's delivery list on GitHub, where it can be sent again.
  if (error) return failed(error.message);

  const recorded = data as { push_id: string; main_branch: string }[];
  // GitHub waits 10 seconds at most, so diffs are fetched after answering.
  const began = Date.now();
  after(async () => {
    const linked = (main_branch: string) => ({ installation_id: installation, repo_id: payload.repository.id, full_name: payload.repository.full_name, main_branch });
    for (const { push_id, main_branch } of recorded) {
      const files = await pushFiles(
        linked(main_branch),
        { branch, before: payload.before, after: payload.after },
      ).catch((e) => {
        console.error("Could not load a push's changes:", e.message);
        return null;
      });
      const { error: unsaved } = await admin.rpc("set_push_files", { push: push_id, files });
      if (unsaved) console.error("Could not save a push's changes:", unsaved.message);
    }

    // Only the main branch is the project's current code.
    const onMain = recorded.filter((r) => r.main_branch === branch);
    if (!onMain.length) return;
    const { data: pushes, error: unread } = await admin.from("code_pushes").select("id, project_id").in("id", onMain.map((r) => r.push_id));
    if (unread) console.error("Could not start a code check:", unread.message);
    for (const { project_id } of pushes ?? []) {
      try {
        await runCheck(project_id, await githubSource(linked(branch)), began);
      } catch (e) {
        console.error("Could not check a push:", (e as Error).message);
      }
    }
  });
  return new NextResponse(`Recorded for ${recorded.length} project(s)`, { status: 202 });
}

function failed(message: string) {
  console.error("GitHub webhook failed:", message);
  return new NextResponse("Could not save", { status: 500 });
}
