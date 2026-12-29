import { setGithubUsername } from "@/app/actions/github";
import { addMember, changeRole, removeMember, setTimezone } from "@/app/actions/workspace";
import { Avatar, Badge, Button, Card, ErrorNote, Field, PageHeader, SectionTitle, Select, inputClass } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { ROLES, displayName, label } from "@/lib/labels";
import type { Profile, Role } from "@/lib/types";

export default async function TeamPage({ params, searchParams }: PageProps<"/w/[slug]/team">) {
  const { slug } = await params;
  const { error } = (await searchParams) as Record<string, string | undefined>;
  const { supabase, user, workspace, role } = await requireWorkspace(slug);
  const isOwner = role === "owner";

  const [{ data: members }, { data: focus }] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("id, user_id, role, profiles(id, full_name, email, avatar_url, github_username)")
      .eq("workspace_id", workspace.id)
      .order("created_at")
      .returns<{ id: string; user_id: string; role: Role; profiles: (Profile & { github_username: string | null }) | null }[]>(),
    supabase
      .from("project_members")
      .select("user_id, focus, projects(name)")
      .eq("workspace_id", workspace.id)
      .neq("focus", "idle")
      .returns<{ user_id: string; focus: string; projects: { name: string } | null }[]>(),
  ]);

  const roleOptions = ROLES.map((r) => ({ value: r, label: label(r) }));

  return (
    <div className="max-w-4xl">
      <PageHeader title="Team" subtitle={`${members?.length ?? 0} members in ${workspace.name}`} />
      <ErrorNote message={error} />

      <Card className="mt-4">
        <ul className="divide-y divide-line">
          {(members ?? []).map((m) => {
            const work = (focus ?? []).filter((f) => f.user_id === m.user_id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Avatar name={displayName(m.profiles)} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {displayName(m.profiles)} {m.user_id === user.id && <span className="text-xs text-faint">(you)</span>}
                  </div>
                  <div className="text-xs text-muted [overflow-wrap:anywhere]">
                    {m.profiles?.email}
                    {m.profiles?.github_username && `, ${m.profiles.github_username} on GitHub`}
                  </div>
                  {work.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                      {work.map((w, i) => (
                        <span key={i} className="inline-flex items-center gap-2">
                          <Badge value={w.focus} />
                          {w.projects?.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {isOwner && m.user_id !== user.id ? (
                  <div className="flex flex-wrap items-center gap-2 max-sm:basis-full">
                    <form action={changeRole} className="flex min-w-0 items-center gap-2">
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="member_id" value={m.id} />
                      <Select name="role" defaultValue={m.role} options={roleOptions} className="w-32" aria-label={`Role for ${displayName(m.profiles)}`} />
                      <Button tone="secondary">Save</Button>
                    </form>
                    <form action={removeMember}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="member_id" value={m.id} />
                      <Button tone="danger">Remove</Button>
                    </form>
                  </div>
                ) : (
                  <Badge value={m.role} />
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="mt-6 p-5">
        <SectionTitle>Your GitHub username</SectionTitle>
        <p className="mt-1 text-sm text-muted">Puts your name on the commits and pushes you make.</p>
        <form action={setGithubUsername} className="mt-4 flex flex-wrap gap-3">
          <input type="hidden" name="slug" value={slug} />
          <input
            name="github_username"
            aria-label="GitHub username"
            defaultValue={members?.find((m) => m.user_id === user.id)?.profiles?.github_username ?? ""}
            maxLength={40}
            autoCapitalize="none"
            spellCheck={false}
            className={`${inputClass} !w-72 max-w-full`}
          />
          <Button tone="secondary">Save</Button>
        </form>
      </Card>

      {isOwner && (
        <Card className="mt-6 p-5">
          <SectionTitle>Add a member</SectionTitle>
          <p className="mt-1 text-sm text-muted">They need to create an account first. Email invites come in a later version.</p>
          <form action={addMember} className="mt-4 grid gap-3 md:grid-cols-[1fr_160px_auto] md:items-end">
            <input type="hidden" name="slug" value={slug} />
            <Field label="Email">
              <input name="email" type="email" required className={inputClass} />
            </Field>
            <Field label="Role">
              <Select name="role" defaultValue="developer" options={roleOptions} />
            </Field>
            <Button>Add</Button>
          </form>
        </Card>
      )}

      {isOwner && (
        <Card className="mt-6 p-5">
          <SectionTitle>Timezone</SectionTitle>
          <p className="mt-1 text-sm text-muted">Decides when a day starts, so when a milestone counts as late.</p>
          <form action={setTimezone} className="mt-4 flex flex-wrap gap-3">
            <input type="hidden" name="slug" value={slug} />
            <Select
              key={workspace.timezone}
              name="timezone"
              aria-label="Timezone"
              defaultValue={workspace.timezone}
              className="w-72 max-w-full"
              options={[...new Set([workspace.timezone, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort().map((z) => ({ value: z, label: z.replace(/_/g, " ") }))}
            />
            <Button tone="secondary">Save</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
