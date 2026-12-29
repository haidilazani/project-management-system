import { NextResponse, type NextRequest } from "next/server";
import type { FileStep } from "@/lib/code";
import { requireProject } from "@/lib/project";

/** Sends the browser to a one-minute link that always downloads and never opens the file. */
export async function GET(request: NextRequest, { params }: RouteContext<"/w/[slug]/projects/[id]/code/download">) {
  const { slug, id } = await params;
  const { supabase, project } = await requireProject(slug, id);
  const path = request.nextUrl.searchParams.get("path") ?? "";
  const version = Number(request.nextUrl.searchParams.get("v"));

  const { data } = await supabase.rpc("code_file_history", { pid: project.id, file_path: path });
  const step = ((data ?? []) as FileStep[]).find((h) => h.number <= version);
  if (!step?.sha256) return new NextResponse("File not found", { status: 404 });

  const { data: link, error } = await supabase.storage
    .from("code")
    .createSignedUrl(`${project.id}/${step.sha256}`, 60, { download: path.slice(path.lastIndexOf("/") + 1) });
  if (error || !link) return new NextResponse("Could not prepare the download", { status: 502 });
  return NextResponse.redirect(link.signedUrl);
}
