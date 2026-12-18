-- Project Management System: initial schema
-- Multi-tenant: every row belongs to a workspace; row-level security enforces access.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text unique,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'planner', 'developer')),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  client_name text,
  template_type text not null default 'blank',
  phase text not null default 'planning' check (phase in ('planning', 'building', 'testing', 'live')),
  health text not null default 'on_track' check (health in ('on_track', 'at_risk', 'blocked')),
  owner_id uuid references public.profiles (id) on delete set null,
  start_date date,
  target_date date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  focus text not null default 'idle' check (focus in ('planning', 'building', 'testing', 'idle')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  section text,
  content jsonb not null default '{"text": ""}'::jsonb,
  position int not null default 0,
  author_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dev_updates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 20000),
  update_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  number int not null,
  title text not null check (char_length(title) between 1 and 300),
  description text,
  type text not null default 'bug' check (type in ('bug', 'fix', 'error', 'task')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'in_review', 'closed')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid references public.profiles (id) on delete set null,
  reporter_id uuid references public.profiles (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, number)
);

create table public.issue_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  issue_id uuid not null references public.issues (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.update_issue_links (
  dev_update_id uuid not null references public.dev_updates (id) on delete cascade,
  issue_id uuid not null references public.issues (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  primary key (dev_update_id, issue_id)
);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  parent_type text not null check (parent_type in ('issue', 'document', 'update')),
  parent_id uuid not null,
  storage_path text not null,
  file_name text not null,
  size_bytes bigint,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index on public.workspace_members (user_id);
create index on public.projects (workspace_id);
create index on public.project_members (user_id);
create index on public.documents (project_id, position);
create index on public.dev_updates (project_id, update_date desc);
create index on public.issues (project_id, status);
create index on public.issues (assignee_id);
create index on public.issue_comments (issue_id);
create index on public.attachments (parent_type, parent_id);

-- ---------------------------------------------------------------------------
-- Access helpers (security definer so policies don't recurse through RLS)
-- ---------------------------------------------------------------------------

create or replace function public.workspace_role(ws uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.workspace_members
  where workspace_id = ws and user_id = auth.uid();
$$;

create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where workspace_id = ws and user_id = auth.uid());
$$;

create or replace function public.is_workspace_manager(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.workspace_role(ws) in ('owner', 'planner'), false);
$$;

create or replace function public.can_view_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects p
    where p.id = pid
      and (
        public.is_workspace_manager(p.workspace_id)
        or exists (select 1 from public.project_members pm where pm.project_id = pid and pm.user_id = auth.uid())
      )
  );
$$;

create or replace function public.is_project_member(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members where project_id = pid and user_id = auth.uid());
$$;

create or replace function public.can_manage_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and public.is_workspace_manager(p.workspace_id));
$$;

create or replace function public.shares_workspace_with(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['workspaces','profiles','projects','project_members','documents','dev_updates','issues','issue_comments']
  loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- Create a profile whenever someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Child rows always take workspace_id from their parent, so a client can't spoof it.
create or replace function public.set_workspace_from_project()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select workspace_id into new.workspace_id from public.projects where id = new.project_id;
  if new.workspace_id is null then
    raise exception 'project not found';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['project_members','documents','dev_updates','issues','attachments']
  loop
    execute format('create trigger set_workspace before insert or update of project_id on public.%I for each row execute function public.set_workspace_from_project()', t);
  end loop;
end $$;

create or replace function public.set_workspace_from_issue()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select workspace_id into new.workspace_id from public.issues where id = new.issue_id;
  return new;
end;
$$;

create trigger set_workspace before insert on public.issue_comments
  for each row execute function public.set_workspace_from_issue();

create or replace function public.set_workspace_from_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select workspace_id into new.workspace_id from public.dev_updates where id = new.dev_update_id;
  return new;
end;
$$;

create trigger set_workspace before insert on public.update_issue_links
  for each row execute function public.set_workspace_from_update();

-- Issue numbers count up per project.
create or replace function public.set_issue_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.project_id::text));
  select coalesce(max(number), 0) + 1 into new.number from public.issues where project_id = new.project_id;
  return new;
end;
$$;

create trigger set_issue_number before insert on public.issues
  for each row execute function public.set_issue_number();

create or replace function public.set_issue_closed_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'closed' and old.status is distinct from 'closed' then
    new.closed_at := now();
  elsif new.status <> 'closed' then
    new.closed_at := null;
  end if;
  return new;
end;
$$;

create trigger set_issue_closed_at before update of status on public.issues
  for each row execute function public.set_issue_closed_at();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Create a workspace and make the caller its owner.
create or replace function public.create_workspace(ws_name text, ws_slug text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.workspaces (name, slug) values (ws_name, ws_slug) returning id into new_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end;
$$;

-- Owners add an existing user (who has signed up) to their workspace by email.
create or replace function public.add_workspace_member(ws uuid, member_email text, member_role text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid; mid uuid;
begin
  if public.workspace_role(ws) is distinct from 'owner' then
    raise exception 'only owners can add members';
  end if;
  if member_role not in ('owner', 'planner', 'developer') then
    raise exception 'invalid role';
  end if;
  select id into uid from public.profiles where lower(email) = lower(member_email);
  if uid is null then
    raise exception 'no account with that email yet: ask them to sign up first';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (ws, uid, member_role)
  on conflict (workspace_id, user_id) do update set role = excluded.role
  returning id into mid;
  return mid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.workspaces enable row level security;
alter table public.profiles enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.documents enable row level security;
alter table public.dev_updates enable row level security;
alter table public.issues enable row level security;
alter table public.issue_comments enable row level security;
alter table public.update_issue_links enable row level security;
alter table public.attachments enable row level security;

-- workspaces (created through create_workspace)
create policy "members read workspace" on public.workspaces
  for select using (public.is_workspace_member(id));
create policy "owners update workspace" on public.workspaces
  for update using (public.workspace_role(id) = 'owner');
create policy "owners delete workspace" on public.workspaces
  for delete using (public.workspace_role(id) = 'owner');

-- profiles
create policy "read own and teammates' profiles" on public.profiles
  for select using (id = auth.uid() or public.shares_workspace_with(id));
create policy "update own profile" on public.profiles
  for update using (id = auth.uid());

-- workspace_members (added through add_workspace_member)
create policy "members read members" on public.workspace_members
  for select using (public.is_workspace_member(workspace_id));
create policy "owners change roles" on public.workspace_members
  for update using (public.workspace_role(workspace_id) = 'owner');
create policy "owners remove members, members leave" on public.workspace_members
  for delete using (public.workspace_role(workspace_id) = 'owner' or user_id = auth.uid());

-- projects
-- Checks the row's own columns (not a lookup by id), so INSERT ... RETURNING works.
create policy "view projects" on public.projects
  for select using (public.is_workspace_manager(workspace_id) or public.is_project_member(id));
create policy "managers create projects" on public.projects
  for insert with check (public.is_workspace_manager(workspace_id));
create policy "managers update projects" on public.projects
  for update using (public.is_workspace_manager(workspace_id));
create policy "managers delete projects" on public.projects
  for delete using (public.is_workspace_manager(workspace_id));

-- project_members
create policy "view project members" on public.project_members
  for select using (public.can_view_project(project_id));
create policy "managers add project members" on public.project_members
  for insert with check (public.can_manage_project(project_id));
create policy "managers or self update focus" on public.project_members
  for update using (public.can_manage_project(project_id) or user_id = auth.uid());
create policy "managers remove project members" on public.project_members
  for delete using (public.can_manage_project(project_id));

-- documents
create policy "view documents" on public.documents
  for select using (public.can_view_project(project_id));
create policy "project members write documents" on public.documents
  for insert with check (public.can_view_project(project_id));
create policy "project members edit documents" on public.documents
  for update using (public.can_view_project(project_id));
create policy "managers or authors delete documents" on public.documents
  for delete using (public.can_manage_project(project_id) or author_id = auth.uid());

-- dev_updates
create policy "view updates" on public.dev_updates
  for select using (public.can_view_project(project_id));
create policy "project members post updates" on public.dev_updates
  for insert with check (public.can_view_project(project_id) and author_id = auth.uid());
create policy "authors edit updates" on public.dev_updates
  for update using (author_id = auth.uid());
create policy "managers or authors delete updates" on public.dev_updates
  for delete using (public.can_manage_project(project_id) or author_id = auth.uid());

-- issues
create policy "view issues" on public.issues
  for select using (public.can_view_project(project_id));
create policy "project members create issues" on public.issues
  for insert with check (public.can_view_project(project_id) and reporter_id = auth.uid());
create policy "project members update issues" on public.issues
  for update using (public.can_view_project(project_id));
create policy "managers delete issues" on public.issues
  for delete using (public.can_manage_project(project_id));

-- issue_comments
create policy "view comments" on public.issue_comments
  for select using (exists (select 1 from public.issues i where i.id = issue_id and public.can_view_project(i.project_id)));
create policy "project members comment" on public.issue_comments
  for insert with check (
    author_id = auth.uid()
    and exists (select 1 from public.issues i where i.id = issue_id and public.can_view_project(i.project_id))
  );
create policy "authors edit comments" on public.issue_comments
  for update using (author_id = auth.uid());
create policy "authors delete comments" on public.issue_comments
  for delete using (author_id = auth.uid());

-- update_issue_links
create policy "view links" on public.update_issue_links
  for select using (exists (select 1 from public.dev_updates u where u.id = dev_update_id and public.can_view_project(u.project_id)));
create policy "project members link" on public.update_issue_links
  for insert with check (exists (select 1 from public.dev_updates u where u.id = dev_update_id and public.can_view_project(u.project_id)));
create policy "project members unlink" on public.update_issue_links
  for delete using (exists (select 1 from public.dev_updates u where u.id = dev_update_id and public.can_view_project(u.project_id)));

-- attachments
create policy "view attachments" on public.attachments
  for select using (public.can_view_project(project_id));
create policy "project members upload" on public.attachments
  for insert with check (public.can_view_project(project_id) and uploaded_by = auth.uid());
create policy "managers or uploaders delete attachments" on public.attachments
  for delete using (public.can_manage_project(project_id) or uploaded_by = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage bucket for attachments: path = <workspace_id>/<project_id>/<file>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public) values ('attachments', 'attachments', false)
on conflict (id) do nothing;

create policy "project members read files" on storage.objects
  for select using (bucket_id = 'attachments' and public.can_view_project(((storage.foldername(name))[2])::uuid));
create policy "project members upload files" on storage.objects
  for insert with check (bucket_id = 'attachments' and public.can_view_project(((storage.foldername(name))[2])::uuid));
create policy "project members delete files" on storage.objects
  for delete using (bucket_id = 'attachments' and public.can_view_project(((storage.foldername(name))[2])::uuid));

-- Live dashboard updates
alter publication supabase_realtime add table public.projects, public.project_members, public.dev_updates, public.issues;
