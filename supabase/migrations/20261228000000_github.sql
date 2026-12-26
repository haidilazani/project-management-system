-- GitHub connection: a repo linked to a project, the pushes it receives, and tasks closed from commit messages.
-- GitHub data is written only by the server (service_role), after it has checked GitHub's signature or the
-- person's own GitHub access. People read it through the usual project rules.

-- ---------------------------------------------------------------------------
-- Project short codes ("HR" in HR-12) and GitHub usernames
-- ---------------------------------------------------------------------------

alter table public.projects add column code text;

-- Initials of a longer name, or the start of a single word. A number is added if the workspace already uses it.
create or replace function public.free_project_code(ws uuid, project_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare words text[]; base text; candidate text; n int := 1;
begin
  words := array(select w from regexp_split_to_table(upper(project_name), '[^A-Z0-9]+') w where w <> '');
  if array_length(words, 1) >= 2 then
    select string_agg(left(w, 1), '' order by i) into base from unnest(words[1:4]) with ordinality t(w, i);
  else
    base := left(words[1], 3);
  end if;
  if base is null or base !~ '^[A-Z][A-Z0-9]+$' then
    base := 'PR';
  end if;
  candidate := base;
  while exists (select 1 from public.projects where workspace_id = ws and code = candidate) loop
    n := n + 1;
    candidate := base || n;
  end loop;
  return candidate;
end;
$$;

do $$
declare p record;
begin
  for p in select id, workspace_id, name from public.projects order by created_at loop
    update public.projects set code = public.free_project_code(p.workspace_id, p.name) where id = p.id;
  end loop;
end $$;

alter table public.projects
  alter column code set not null,
  add constraint projects_code_format check (code ~ '^[A-Z][A-Z0-9]{1,9}$'),
  add constraint projects_code_unique unique (workspace_id, code);

create or replace function public.set_project_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.code is null or trim(new.code) = '' then
    perform pg_advisory_xact_lock(hashtext('code' || new.workspace_id::text));
    new.code := public.free_project_code(new.workspace_id, new.name);
  else
    new.code := upper(trim(new.code));
  end if;
  return new;
end;
$$;

create trigger set_project_code before insert or update of code on public.projects
  for each row execute function public.set_project_code();

alter table public.profiles add column github_username text
  check (github_username ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,38})$');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.project_repos (
  project_id uuid primary key references public.projects (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  installation_id bigint not null,
  repo_id bigint not null,
  full_name text not null,
  main_branch text not null,
  linked_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.code_pushes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  repo_id bigint not null,
  repo_name text not null,
  branch text not null,
  is_main boolean not null,
  before_sha text not null,
  after_sha text not null,
  forced boolean not null default false,
  pusher_login text not null,
  pusher_id uuid references public.profiles (id) on delete set null,
  commit_count int not null,
  -- 'names': only file names so far. 'ready': diffs loaded. 'failed': GitHub couldn't give them.
  files_state text not null default 'names' check (files_state in ('names', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  -- GitHub may deliver the same push more than once
  unique (project_id, branch, before_sha, after_sha)
);

create table public.code_commits (
  push_id uuid not null references public.code_pushes (id) on delete cascade,
  sha text not null,
  position int not null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  message text not null,
  author_name text not null,
  author_login text,
  author_id uuid references public.profiles (id) on delete set null,
  url text not null,
  committed_at timestamptz,
  primary key (push_id, sha)
);

create table public.code_push_files (
  push_id uuid not null references public.code_pushes (id) on delete cascade,
  path text not null,
  project_id uuid not null references public.projects (id) on delete cascade,
  previous_path text,
  change text not null check (change in ('added', 'modified', 'removed', 'renamed')),
  additions int,
  deletions int,
  -- Null for binary and very large files
  patch text,
  primary key (push_id, path)
);

-- Tasks a commit closed.
create table public.commit_issue_links (
  push_id uuid not null,
  sha text not null,
  issue_id uuid not null references public.issues (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  primary key (push_id, sha, issue_id),
  foreign key (push_id, sha) references public.code_commits (push_id, sha) on delete cascade
);

create index on public.project_repos (repo_id);
create index on public.code_pushes (project_id, created_at desc);
create index on public.commit_issue_links (issue_id);

-- ---------------------------------------------------------------------------
-- Activity: pushes, and people who aren't signed in here
-- ---------------------------------------------------------------------------

alter table public.activity_events add column actor_name text;
alter table public.activity_events drop constraint activity_events_kind_check;
alter table public.activity_events add constraint activity_events_kind_check check (kind in (
  'update_posted', 'task_closed', 'task_reopened',
  'milestone_created', 'milestone_started', 'milestone_ready', 'milestone_done', 'milestone_reopened', 'milestone_due_moved',
  'code_uploaded', 'code_pushed'
));

-- A webhook has no signed-in user, so record_github_push names the person in app.actor and app.actor_name.
-- For anyone who is signed in, auth.uid() always wins.
create or replace function public.log_activity(
  pid uuid, mid uuid, event_kind text, event_audience text, line text default null, upd uuid default null, iss uuid default null
) returns void language sql security definer set search_path = public as $$
  insert into public.activity_events
    (workspace_id, project_id, milestone_id, dev_update_id, issue_id, actor_id, actor_name, kind, audience, project_name, milestone_title, headline, issue_number)
  select p.workspace_id, p.id, m.id, upd, iss,
         (select id from public.profiles where id = coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid)),
         case when auth.uid() is null then nullif(current_setting('app.actor_name', true), '') end,
         event_kind, event_audience, p.name, m.title, line, (select number from public.issues where id = iss)
  from public.projects p left join public.milestones m on m.id = mid
  where p.id = pid;
$$;

-- ---------------------------------------------------------------------------
-- Server-only functions
-- ---------------------------------------------------------------------------

-- The one workspace member with this GitHub username, or null if there is none or it is claimed twice.
create or replace function public.member_by_github(ws uuid, login text)
returns uuid language sql stable security definer set search_path = public as $$
  select case when count(*) = 1 then (array_agg(p.id))[1] end
  from public.profiles p join public.workspace_members wm on wm.user_id = p.id and wm.workspace_id = ws
  where lower(p.github_username) = lower(login);
$$;

-- Records one push for every project linked to the repo and closes the tasks its commits finish.
-- commits: [{sha, message, author_name, author_login, url, at, added: [], modified: [], removed: [], closes: [{code, number}]}]
-- Tasks close only on the project's main branch, and only in projects linked to this repo.
create or replace function public.record_github_push(
  installation bigint, repo bigint, repo_full_name text, branch_name text, before_commit text, after_commit text,
  was_forced boolean, pusher text, commits jsonb
) returns table (push_id uuid, project_id uuid, main_branch text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r record; c record; t record; pid uuid; who uuid; total int := jsonb_array_length(commits);
begin
  for r in
    select pr.*, p.code from public.project_repos pr join public.projects p on p.id = pr.project_id
    where pr.repo_id = repo and pr.installation_id = installation
  loop
    if r.full_name <> repo_full_name then
      update public.project_repos set full_name = repo_full_name where project_id = r.project_id;
    end if;

    who := public.member_by_github(r.workspace_id, pusher);
    insert into public.code_pushes
      (workspace_id, project_id, repo_id, repo_name, branch, is_main, before_sha, after_sha, forced, pusher_login, pusher_id, commit_count)
    values (r.workspace_id, r.project_id, repo, repo_full_name, branch_name, branch_name = r.main_branch, before_commit, after_commit,
            was_forced, pusher, who, total)
    on conflict (project_id, branch, before_sha, after_sha) do nothing
    returning id into pid;
    continue when pid is null; -- delivered before

    insert into public.code_commits (push_id, sha, position, workspace_id, project_id, message, author_name, author_login, author_id, url, committed_at)
    select pid, x ->> 'sha', i, r.workspace_id, r.project_id, left(x ->> 'message', 10000), coalesce(x ->> 'author_name', 'Unknown'),
           x ->> 'author_login', public.member_by_github(r.workspace_id, x ->> 'author_login'), x ->> 'url', (x ->> 'at')::timestamptz
    from jsonb_array_elements(commits) with ordinality e(x, i)
    on conflict do nothing;

    -- File names now; diffs follow. A file's last change in the push decides how it is shown.
    insert into public.code_push_files (push_id, path, project_id, change)
    select distinct on (path) pid, path, r.project_id, change
    from jsonb_array_elements(commits) with ordinality e(x, i),
         lateral (
           select jsonb_array_elements_text(coalesce(x -> 'added', '[]')) as path, 'added' as change
           union all select jsonb_array_elements_text(coalesce(x -> 'modified', '[]')), 'modified'
           union all select jsonb_array_elements_text(coalesce(x -> 'removed', '[]')), 'removed'
         ) f
    order by path, i desc;

    perform set_config('app.actor', coalesce(who::text, ''), true), set_config('app.actor_name', pusher, true);
    perform public.log_activity(r.project_id, null, 'code_pushed', 'team',
      total || case when total = 1 then ' commit' else ' commits' end || ' to ' || branch_name
      || coalesce(': ' || left(split_part(commits -> -1 ->> 'message', E'\n', 1), 140), ''));

    if branch_name = r.main_branch then
      for c in select x, x ->> 'sha' as sha, x ->> 'author_login' as login, x ->> 'author_name' as author
               from jsonb_array_elements(commits) with ordinality e(x, i) order by i
      loop
        -- Whoever wrote the commit closed the task, even if someone else merged it.
        perform set_config('app.actor', coalesce(public.member_by_github(r.workspace_id, c.login)::text, ''), true),
                set_config('app.actor_name', coalesce(c.login, c.author, pusher), true);
        for t in
          select distinct i.id
          from jsonb_array_elements(coalesce(c.x -> 'closes', '[]')) k
          join public.issues i on i.project_id = r.project_id and i.number = (k ->> 'number')::int
          where upper(k ->> 'code') = r.code and i.status <> 'closed'
            -- A force push can send old commits again; they don't close a task that was reopened since.
            and not exists (select 1 from public.commit_issue_links l where l.issue_id = i.id and l.sha = c.sha)
        loop
          insert into public.commit_issue_links (push_id, sha, issue_id, project_id) values (pid, c.sha, t.id, r.project_id);
        end loop;
      end loop;
    end if;
    perform set_config('app.actor', '', true), set_config('app.actor_name', '', true);

    push_id := pid; project_id := r.project_id; main_branch := r.main_branch;
    return next;
  end loop;
end;
$$;

-- Linking a commit to a task closes the task.
create or replace function public.on_commit_link()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.start_milestone((select milestone_id from public.issues where id = new.issue_id));
  update public.issues set status = 'closed' where id = new.issue_id and status <> 'closed';
  return null;
end;
$$;

create trigger on_commit_link after insert on public.commit_issue_links
  for each row execute function public.on_commit_link();

-- Replaces a push's file names with GitHub's comparison, or marks it failed when files is null.
create or replace function public.set_push_files(push uuid, files jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare owner_project uuid;
begin
  if files is null then
    update public.code_pushes set files_state = 'failed' where id = push and files_state <> 'ready';
    return;
  end if;
  select project_id into owner_project from public.code_pushes where id = push for update;
  if owner_project is null then return; end if;
  delete from public.code_push_files where push_id = push;
  insert into public.code_push_files (push_id, path, project_id, previous_path, change, additions, deletions, patch)
  select push, f ->> 'path', owner_project, f ->> 'previous_path', f ->> 'change', (f ->> 'additions')::int, (f ->> 'deletions')::int, f ->> 'patch'
  from jsonb_array_elements(files) f
  on conflict do nothing;
  update public.code_pushes set files_state = 'ready' where id = push;
end;
$$;

-- While a repo is linked, GitHub is the only source of current code.
create or replace function public.no_upload_when_linked()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.project_repos where project_id = new.project_id) then
    raise exception 'This project gets its code from GitHub. Push it there instead of uploading.';
  end if;
  return new;
end;
$$;

create trigger no_upload_when_linked before insert on public.code_versions
  for each row execute function public.no_upload_when_linked();

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------

alter table public.project_repos enable row level security;
alter table public.code_pushes enable row level security;
alter table public.code_commits enable row level security;
alter table public.code_push_files enable row level security;
alter table public.commit_issue_links enable row level security;

create policy "project team reads repo" on public.project_repos
  for select using (public.can_view_project(project_id));
create policy "managers unlink repo" on public.project_repos
  for delete using (public.can_manage_project(project_id));
create policy "project team reads pushes" on public.code_pushes
  for select using (public.can_view_project(project_id));
create policy "project team reads commits" on public.code_commits
  for select using (public.can_view_project(project_id));
create policy "project team reads push files" on public.code_push_files
  for select using (public.can_view_project(project_id));
create policy "project team reads closing commits" on public.commit_issue_links
  for select using (public.can_view_project(project_id));

revoke all on public.project_repos, public.code_pushes, public.code_commits, public.code_push_files, public.commit_issue_links
  from anon, authenticated;
grant select, delete on public.project_repos to authenticated;
grant select on public.code_pushes, public.code_commits, public.code_push_files, public.commit_issue_links to authenticated;
grant select, insert, update, delete on public.project_repos to service_role;
grant select on public.code_pushes, public.projects, public.profiles to service_role;

revoke execute on function
  public.free_project_code(uuid, text),
  public.member_by_github(uuid, text),
  public.record_github_push(bigint, bigint, text, text, text, text, boolean, text, jsonb),
  public.set_push_files(uuid, jsonb)
from public, anon, authenticated;
grant execute on function
  public.record_github_push(bigint, bigint, text, text, text, text, boolean, text, jsonb),
  public.set_push_files(uuid, jsonb)
to service_role;

-- Trigger functions never need to be called directly. (Triggers keep working without this permission.)
revoke execute on function
  public.handle_new_user(), public.leave_projects(), public.no_upload_when_linked(), public.on_commit_link(), public.on_code_version_deleted(),
  public.on_dev_update(), public.on_issue_progress(), public.on_milestone_change(), public.on_update_link(),
  public.set_issue_number(), public.set_project_code(), public.set_workspace_from_issue(), public.set_workspace_from_project(),
  public.set_workspace_from_update(), public.sync_activity_project_name(), public.zz_guard_milestone()
from public, anon, authenticated;
alter function public.touch_updated_at() set search_path = public;
alter function public.set_issue_closed_at() set search_path = public;
