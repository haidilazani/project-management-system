-- Code uploads: numbered versions of a project's files, attached to dev updates.
-- A version lists every file in the project at that point (path and hash). File contents are stored once
-- per project in the private "code" bucket at <project_id>/<sha256>, so unchanged files cost nothing.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Counts up only, so deleting the newest version never reuses its number.
alter table public.projects add column last_code_version int not null default 0;

create table public.code_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  number int not null,
  dev_update_id uuid references public.dev_updates (id) on delete set null,
  author_id uuid references public.profiles (id) on delete set null,
  scope text not null check (scope in ('few', 'whole')),
  -- Compared with the version before it
  added int not null default 0,
  modified int not null default 0,
  removed int not null default 0,
  file_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, number)
);

create table public.code_files (
  version_id uuid not null references public.code_versions (id) on delete cascade,
  path text not null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null,
  primary key (version_id, path)
);

create index on public.code_versions (dev_update_id);
create index on public.code_files (project_id, path);
create index on public.code_files (project_id, sha256);

alter table public.activity_events drop constraint activity_events_kind_check;
alter table public.activity_events add constraint activity_events_kind_check check (kind in (
  'update_posted', 'task_closed', 'task_reopened',
  'milestone_created', 'milestone_started', 'milestone_ready', 'milestone_done', 'milestone_reopened', 'milestone_due_moved',
  'code_uploaded'
));

-- ---------------------------------------------------------------------------
-- Internal functions
-- ---------------------------------------------------------------------------

-- A second check on what the browser should already have skipped: unsafe paths, dependencies, git data, .env files.
create or replace function public.code_path_allowed(path text)
returns boolean language sql immutable set search_path = public as $$
  select char_length(path) between 1 and 500
    and path !~ '[[:cntrl:]\\]'
    and path !~ '(^|/)(\.{0,2})(/|$)'
    and path !~* '(^|/)(node_modules|\.git)/'
    and path !~* '(^|/)\.env[^/]*$';
$$;

create or replace function public.code_changes_between(old_version uuid, new_version uuid)
returns table (path text, change text, sha256 text, old_sha256 text)
language sql stable security invoker set search_path = public as $$
  select coalesce(n.path, o.path),
         case when o.path is null then 'added' when n.path is null then 'removed' else 'modified' end,
         n.sha256, o.sha256
  from (select * from public.code_files where version_id = new_version) n
  full join (select * from public.code_files where version_id = old_version) o on o.path = n.path
  where n.sha256 is distinct from o.sha256;
$$;

create or replace function public.count_code_version(vid uuid)
returns void language sql security definer set search_path = public as $$
  update public.code_versions v
  set added = c.added, modified = c.modified, removed = c.removed,
      file_count = (select count(*) from public.code_files where version_id = vid)
  from (
    select count(*) filter (where change = 'added') as added,
           count(*) filter (where change = 'modified') as modified,
           count(*) filter (where change = 'removed') as removed
    from public.code_changes_between(
      (select p.id from public.code_versions p join public.code_versions me on me.id = vid
       where p.project_id = me.project_id and p.number < me.number order by p.number desc limit 1),
      vid)
  ) c
  where v.id = vid;
$$;

-- After a version is deleted, the next one is compared with the one before the gap.
create or replace function public.on_code_version_deleted()
returns trigger language plpgsql security definer set search_path = public as $$
declare following uuid;
begin
  select id into following from public.code_versions
  where project_id = old.project_id and number > old.number order by number limit 1;
  if following is not null then
    perform public.count_code_version(following);
  end if;
  return null;
end;
$$;

create trigger on_code_version_deleted after delete on public.code_versions
  for each row execute function public.on_code_version_deleted();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Every file in a version (the latest by default) as one JSON object, {path: {h: hash, s: size}}.
create or replace function public.code_manifest(pid uuid, version_number int default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_object_agg(f.path, jsonb_build_object('h', f.sha256, 's', f.size_bytes)), '{}')
  from public.code_files f
  where f.version_id = (
    select id from public.code_versions
    where project_id = pid and (version_number is null or number = version_number)
    order by number desc limit 1
  );
$$;

-- What a version changed, as a JSON list.
create or replace function public.code_changes(pid uuid, version_number int)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.path), '[]')
  from public.code_changes_between(
    (select id from public.code_versions where project_id = pid and number < version_number order by number desc limit 1),
    (select id from public.code_versions where project_id = pid and number = version_number)
  ) c;
$$;

-- The versions that added, changed or removed one file, newest first.
create or replace function public.code_file_history(pid uuid, file_path text)
returns jsonb language sql stable security invoker set search_path = public as $$
  with steps as (
    select v.number, v.author_id, v.created_at, f.sha256, lag(f.sha256) over (order by v.number) as old_sha256
    from public.code_versions v
    left join public.code_files f on f.version_id = v.id and f.path = file_path
    where v.project_id = pid
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'number', number, 'author_id', author_id, 'created_at', created_at, 'sha256', sha256, 'old_sha256', old_sha256,
    'change', case when old_sha256 is null then 'added' when sha256 is null then 'removed' else 'modified' end
  ) order by number desc), '[]')
  from steps where sha256 is distinct from old_sha256;
$$;

-- Which of these hashes still have to be uploaded.
create or replace function public.missing_code_blobs(pid uuid, hashes text[])
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_project(pid) then
    raise exception 'project not found';
  end if;
  return array(
    select distinct h from unnest(hashes) h
    where not exists (select 1 from storage.objects o where o.bucket_id = 'code' and o.name = pid || '/' || h)
  );
end;
$$;

-- Records a version from files already in the bucket. Returns its number, or null if nothing changed.
-- files: [{"path": "src/a.ts", "sha256": "..."}]. Only scope 'whole' removes files that aren't listed.
create or replace function public.create_code_version(pid uuid, upd uuid, version_scope text, files jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare previous uuid; created uuid; next_number int; bad text; v public.code_versions;
begin
  if not public.can_view_project(pid) then
    raise exception 'project not found';
  end if;
  if not exists (select 1 from public.dev_updates where id = upd and project_id = pid and author_id = auth.uid()) then
    raise exception 'code can only be attached to your own update';
  end if;
  if version_scope is null or version_scope not in ('few', 'whole') then
    raise exception 'say whether this is a few files or the whole project';
  end if;
  if files is null or jsonb_typeof(files) <> 'array' or jsonb_array_length(files) = 0 then
    raise exception 'no files to save';
  end if;

  select f ->> 'path' into bad from jsonb_array_elements(files) f
  where public.code_path_allowed(f ->> 'path') is not true or (f ->> 'sha256') ~ '^[0-9a-f]{64}$' is not true limit 1;
  if found then
    raise exception 'this file can''t be uploaded: %', coalesce(bad, '(no path)');
  end if;

  -- Locks the project, so two uploads at once get different numbers and build on each other.
  update public.projects set last_code_version = last_code_version + 1 where id = pid returning last_code_version into next_number;
  select id into previous from public.code_versions where project_id = pid order by number desc limit 1;

  insert into public.code_versions (workspace_id, project_id, number, dev_update_id, author_id, scope)
  select workspace_id, pid, next_number, upd, auth.uid(), version_scope from public.projects where id = pid
  returning id into created;

  -- The size comes from storage, not from the caller.
  insert into public.code_files (version_id, path, workspace_id, project_id, sha256, size_bytes)
  select created, f ->> 'path', p.workspace_id, pid, f ->> 'sha256', coalesce((o.metadata ->> 'size')::bigint, 0)
  from jsonb_array_elements(files) f
  join public.projects p on p.id = pid
  join storage.objects o on o.bucket_id = 'code' and o.name = pid || '/' || (f ->> 'sha256');
  if (select count(*) from public.code_files where version_id = created) <> jsonb_array_length(files) then
    raise exception 'some files did not finish uploading. Try again.';
  end if;

  if version_scope = 'few' and previous is not null then
    insert into public.code_files (version_id, path, workspace_id, project_id, sha256, size_bytes)
    select created, path, workspace_id, project_id, sha256, size_bytes from public.code_files where version_id = previous
    on conflict (version_id, path) do nothing;
  end if;
  if (select count(*) from public.code_files where version_id = created) > 5000 then
    raise exception 'a project can hold up to 5000 files';
  end if;

  perform public.count_code_version(created);
  select * into v from public.code_versions where id = created;
  if v.added + v.modified + v.removed = 0 then
    delete from public.code_versions where id = created;
    update public.projects set last_code_version = next_number - 1 where id = pid;
    return null;
  end if;

  perform public.log_activity(pid, (select milestone_id from public.dev_updates where id = upd), 'code_uploaded', 'team',
    'Version ' || next_number || ': ' || v.added || ' new, ' || v.modified || ' changed, ' || v.removed || ' removed');
  return next_number;
end;
$$;

-- post_update plus its code, all or nothing.
create or replace function public.post_update_with_code(
  pid uuid, mid uuid, headline text, body text, on_date date, mentions uuid[], finishes uuid[], version_scope text, files jsonb
) returns int language plpgsql security invoker set search_path = public as $$
begin
  return public.create_code_version(pid, public.post_update(pid, mid, headline, body, on_date, mentions, finishes), version_scope, files);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and grants. Versions are written only by create_code_version and never edited.
-- ---------------------------------------------------------------------------

alter table public.code_versions enable row level security;
alter table public.code_files enable row level security;

create policy "project team reads versions" on public.code_versions
  for select using (public.can_view_project(project_id));
create policy "managers delete versions" on public.code_versions
  for delete using (public.can_manage_project(project_id));
create policy "project team reads code files" on public.code_files
  for select using (public.can_view_project(project_id));

revoke all on public.code_versions, public.code_files from anon, authenticated;
grant select, delete on public.code_versions to authenticated;
grant select on public.code_files to authenticated;

revoke execute on function
  public.code_path_allowed(text),
  public.code_changes_between(uuid, uuid),
  public.count_code_version(uuid),
  public.code_manifest(uuid, int),
  public.code_changes(uuid, int),
  public.code_file_history(uuid, text),
  public.missing_code_blobs(uuid, text[]),
  public.create_code_version(uuid, uuid, text, jsonb),
  public.post_update_with_code(uuid, uuid, text, text, date, uuid[], uuid[], text, jsonb)
from public, anon, authenticated;
grant execute on function
  public.code_changes_between(uuid, uuid),
  public.code_manifest(uuid, int),
  public.code_changes(uuid, int),
  public.code_file_history(uuid, text),
  public.missing_code_blobs(uuid, text[]),
  public.create_code_version(uuid, uuid, text, jsonb),
  public.post_update_with_code(uuid, uuid, text, text, date, uuid[], uuid[], text, jsonb)
to authenticated;

-- ---------------------------------------------------------------------------
-- Private bucket. No update policy: stored files can't be overwritten.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit) values ('code', 'code', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- The project in <project_id>/<sha256>, or null for any other name.
create or replace function public.code_object_project(object_name text)
returns uuid language sql immutable set search_path = public as $$
  select case when object_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{64}$'
    then split_part(object_name, '/', 1)::uuid end;
$$;

create policy "project team reads code" on storage.objects
  for select to authenticated using (bucket_id = 'code' and public.can_view_project(public.code_object_project(name)));
create policy "project team uploads code" on storage.objects
  for insert to authenticated with check (bucket_id = 'code' and public.can_view_project(public.code_object_project(name)));
create policy "managers delete unused code" on storage.objects
  for delete to authenticated using (
    bucket_id = 'code'
    and public.can_manage_project(public.code_object_project(name))
    and not exists (
      select 1 from public.code_files f
      where f.project_id = public.code_object_project(name) and f.sha256 = split_part(name, '/', 2)
    )
  );
