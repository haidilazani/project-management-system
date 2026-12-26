import Link from "next/link";
import {
  addProjectMember,
  deleteProject,
  removeProjectMember,
  setFocus,
  updateProject,
} from "@/app/actions/project";
import { ConfirmButton } from "@/components/confirm-button";
import { Avatar, Badge, Button, Card, ErrorNote, Field, SectionTitle, Select, inputClass } from "@/components/ui";
import { FOCUSES, HEALTHS, PHASES, displayName, formatDate, label } from "@/lib/labels";
import { requireProject } from "@/lib/project";
import type { DevUpdate, Issue, Profile, ProjectMember } from "@/lib/types";

export default async function ProjectOverview({ params, searchParams }: PageProps<"/w/[slug]/projects/[id]">) {
  const { slug, id } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const ctx = await requireProject(slug, id);
  const { supabase, project, base, canManage, user, workspace } = ctx;

  const [{ data: members }, { data: updates }, { data: issues }, { data: wsMembers }] = await Promise.all([
    supabase
      .from("project_members")
      .select("id, project_id, user_id, focus, profiles(id, full_name, email, avatar_url)")
      .eq("project_id", project.id)
      .order("created_at")
      .returns<ProjectMember[]>(),
    supabase
      .from("dev_updates")
      .select("id, project_id, author_id, body, update_date, created_at, profiles(id, full_name, email, avatar_url)")
      .eq("project_id", project.id)
      .order("update_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(3)
      .returns<DevUpdate[]>(),
    supabase
      .from("issues")
      .select("id, number, title, status, priority, type")
      .eq("project_id", project.id)
      .neq("status", "closed")
      .order("created_at", { ascending: false })
      .returns<Pick<Issue, "id" | "number" | "title" | "status" | "priority" | "type">[]>(),
    canManage
      ? supabase
          .from("workspace_members")
          .select("user_id, profiles(id, full_name, email, avatar_url)")
          .eq("workspace_id", workspace.id)
          .returns<{ user_id: string; profiles: Profile | null }[]>()
      : Promise.resolve({ data: [] as { user_id: string; profiles: Profile | null }[] }),
  ]);

  const onProject = new Set((members ?? []).map((m) => m.user_id));
  const addable = (wsMembers ?? []).filter((m) => !onProject.has(m.user_id));
  const focusOptions = FOCUSES.map((f) => ({ value: f, label: label(f) }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        <ErrorNote message={error} />
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <SectionTitle>Latest dev updates</SectionTitle>
            <Link href={`${base}/updates`} className="text-sm text-muted hover:text-ink">
              View all
            </Link>
          </div>
          {updates?.length ? (
            <ul className="divide-y divide-line">
              {updates.map((u) => (
                <li key={u.id} className="px-4 py-3">
                  <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                    <Avatar size="sm" name={displayName(u.profiles)} />
                    {displayName(u.profiles)}, {formatDate(u.update_date)}
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-sm">{u.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted">No updates yet.</p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <SectionTitle>Open issues ({issues?.length ?? 0})</SectionTitle>
            <Link href={`${base}/issues/new`} className="text-sm text-muted hover:text-ink">
              Report an issue
            </Link>
          </div>
          {issues?.length ? (
            <ul className="divide-y divide-line">
              {issues.slice(0, 8).map((i) => (
                <li key={i.id}>
                  <Link href={`${base}/issues/${i.number}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 -outline-offset-2 transition-colors hover:bg-well">
                    <span className="w-8 font-mono text-xs text-faint">#{i.number}</span>
                    <span className="min-w-40 flex-1 truncate text-sm">{i.title}</span>
                    <span className="flex gap-4">
                      <Badge value={i.type} />
                      <Badge value={i.priority} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted">No open issues.</p>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-4">
          <SectionTitle className="mb-4">Team</SectionTitle>
          <ul className="space-y-3">
            {(members ?? []).map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <Avatar size="sm" name={displayName(m.profiles)} />
                <span className="flex-1 truncate text-sm">{displayName(m.profiles)}</span>
                {canManage || m.user_id === user.id ? (
                  <form action={setFocus} className="flex items-center gap-1">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <Select name="focus" defaultValue={m.focus} options={focusOptions} compact className="w-28" aria-label={`Focus for ${displayName(m.profiles)}`} />
                    <button className="text-xs text-muted hover:text-ink">Set</button>
                  </form>
                ) : (
                  <Badge value={m.focus} />
                )}
                {canManage && m.user_id === user.id && <span className="w-4" />}
                {canManage && m.user_id !== user.id && (
                  <form action={removeProjectMember}>
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <button className="w-4 font-mono text-xs text-signal" title="Remove from project" aria-label={`Remove ${displayName(m.profiles)} from project`}>
                      x
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {canManage && addable.length > 0 && (
            <form action={addProjectMember} className="mt-4 flex gap-2 border-t border-line pt-4">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <Select
                name="user_id"
                options={addable.map((m) => ({ value: m.user_id, label: displayName(m.profiles) }))}
                compact
                className="min-w-0 flex-1"
                aria-label="Person to add"
              />
              <Button tone="secondary" className="!py-1">
                Add
              </Button>
            </form>
          )}
        </Card>

        {canManage && (
          <Card className="p-4">
            <SectionTitle className="mb-4">Project settings</SectionTitle>
            <form action={updateProject} className="space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <Field label="Name">
                <input name="name" defaultValue={project.name} required className={inputClass} />
              </Field>
              <Field label="Client">
                <input name="client_name" defaultValue={project.client_name ?? ""} className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phase">
                  <Select name="phase" defaultValue={project.phase} options={PHASES.map((p) => ({ value: p, label: label(p) }))} />
                </Field>
                <Field label="Health">
                  <Select name="health" defaultValue={project.health} options={HEALTHS.map((h) => ({ value: h, label: label(h) }))} />
                </Field>
                <Field label="Start">
                  <input name="start_date" type="date" defaultValue={project.start_date ?? ""} className={inputClass} />
                </Field>
                <Field label="Target">
                  <input name="target_date" type="date" defaultValue={project.target_date ?? ""} className={inputClass} />
                </Field>
              </div>
              <Button className="w-full">Save</Button>
            </form>
            <form action={deleteProject} className="mt-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="project_id" value={project.id} />
              <ConfirmButton tone="danger" className="w-full" message="Delete this project and all its docs, updates and issues?">
                Delete project
              </ConfirmButton>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
