import { NextResponse, type NextRequest } from "next/server";
import { githubSource, runCheck, uploadSource } from "@/lib/checks/run";
import { codeVersions } from "@/lib/code";
import { projectRepo, requireProject } from "@/lib/project";

export const maxDuration = 60;

/** Checks a project's current code: the linked repo's main branch, or the latest upload. The code is read, never run. */
export async function POST(request: NextRequest) {
  const began = Date.now();
  // Other sites can't send JSON here without the browser asking first, and nothing allows them to.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { slug?: unknown; project_id?: unknown } | null;
  if (typeof body?.slug !== "string" || typeof body.project_id !== "string") return NextResponse.json({ error: "Which project?" }, { status: 400 });
  // A 404 for anyone who can't see the project.
  const { supabase, project } = await requireProject(body.slug, body.project_id);

  try {
    const repo = await projectRepo(supabase, project.id);
    if (repo) return NextResponse.json({ state: await runCheck(project.id, await githubSource(repo), began) });
    const [latest] = await codeVersions(supabase, project.id);
    if (!latest) return NextResponse.json({ error: "There is no code to check yet." }, { status: 409 });
    return NextResponse.json({ state: await runCheck(project.id, uploadSource(supabase, project.id, latest.number), began) });
  } catch (e) {
    console.error("Could not check a project's code:", (e as Error).message);
    return NextResponse.json({ error: "The check couldn't start. Try again in a moment." }, { status: 502 });
  }
}
