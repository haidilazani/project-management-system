import { NextResponse, type NextRequest } from "next/server";
import { CONNECT_COOKIE, authorizeUrl, connectCookieOptions, githubReady, newConnect, sealConnect } from "@/lib/github";
import { requireProject } from "@/lib/project";

/** Starts linking a repo: sends a planner or owner to sign in with GitHub. */
export async function GET(request: NextRequest) {
  const { slug, project: id } = Object.fromEntries(request.nextUrl.searchParams);
  const { project, user, canManage } = await requireProject(slug ?? "", id ?? "");
  if (!canManage || !githubReady()) return new NextResponse("Not available", { status: 403 });

  const connect = newConnect(slug, project.id, user.id);
  const response = NextResponse.redirect(authorizeUrl(connect.state));
  response.cookies.set(CONNECT_COOKIE, sealConnect(connect), connectCookieOptions());
  return response;
}
