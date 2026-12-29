-- Milestones, live timeline and the "What's new" feed.
-- Adds tables and columns only; existing rows are kept.

-- ---------------------------------------------------------------------------
-- Workspace timezone: decides what "today" and "late" mean
-- ---------------------------------------------------------------------------

alter table public.workspaces add column timezone text not null default 'Asia/Kuala_Lumpur';

create or replace function public.check_timezone()
returns trigger language plpgsql set search_path = public as $$
begin
  perform now() at time zone new.timezone; -- raises on an unknown name
  return new;
end;
$$;

create trigger check_timezone before insert or update of timezone on public.workspaces
  for each row execute function public.check_timezone();

create or replace function public.workspace_today(ws uuid)
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone timezone)::date from public.workspaces where id = ws;
$$;

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  owner_id uuid references public.profiles (id) on delete set null,
  start_date date not null,
  due_date date not null,
  original_due_date date not null,
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'ready_for_review', 'done')),
  completed_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date <= due_date),
  unique (id, project_id)
);

-- The two-column keys mean a milestone can only be used inside its own project.
alter table public.issues
  add column milestone_id uuid,
  add constraint issues_milestone_fkey foreign key (milestone_id, project_id)
    references public.milestones (id, project_id) on delete set null (milestone_id);

alter table public.dev_updates
  add column milestone_id uuid,
  add column headline text check (char_length(headline) between 1 and 140 and headline !~ '[\r\n]'),
  add constraint dev_updates_milestone_fkey foreign key (milestone_id, project_id)
    references public.milestones (id, project_id) on delete set null (milestone_id);

comment on column public.dev_updates.headline is 'Shown to the whole workspace. Null on updates written before headlines existed.';

alter table public.update_issue_links
  add column kind text not null default 'mentions' check (kind in ('mentions', 'finishes'));

-- Written only by triggers. 'workspace' rows are readable by every member, so they must never
-- hold code, file names or issue details. Names are copied in because most readers can't open the project.
create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  milestone_id uuid references public.milestones (id) on delete set null,
  dev_update_id uuid references public.dev_updates (id) on delete cascade,
  issue_id uuid references public.issues (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in (
    'update_posted', 'task_closed', 'task_reopened',
    'milestone_created', 'milestone_started', 'milestone_ready', 'milestone_done', 'milestone_reopened', 'milestone_due_moved'
  )),
  audience text not null check (audience in ('workspace', 'team')),
  project_name text not null,
  milestone_title text,
  headline text,
  issue_number int,
  -- clock_timestamp keeps the order of events written in one transaction
  created_at timestamptz not null default clock_timestamp()
);

-- One row per person per workspace. Items after previous_seen_at are new to them.
create table public.activity_reads (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  previous_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index on public.milestones (project_id, due_date);
create index on public.issues (milestone_id);
create index on public.dev_updates (milestone_id);
create index on public.activity_events (workspace_id, created_at desc);
create index on public.activity_events (project_id, created_at desc);
create index on public.activity_events (milestone_id);
create index on public.activity_events (dev_update_id);
create index on public.activity_events (issue_id);

-- Existing updates join the feed for their team only: nobody wrote those first lines for the whole workspace.
insert into public.activity_events (workspace_id, project_id, dev_update_id, actor_id, kind, audience, project_name, headline, created_at)
select u.workspace_id, u.project_id, u.id, u.author_id, 'update_posted', 'team', p.name,
       left(split_part(u.body, E'\n', 1), 140), u.created_at
from public.dev_updates u join public.projects p on p.id = u.project_id;

-- ---------------------------------------------------------------------------
-- Internal functions (called by triggers only)
-- ---------------------------------------------------------------------------

create or replace function public.log_activity(
  pid uuid, mid uuid, event_kind text, event_audience text, line text default null, upd uuid default null, iss uuid default null
) returns void language sql security definer set search_path = public as $$
  insert into public.activity_events
    (workspace_id, project_id, milestone_id, dev_update_id, issue_id, actor_id, kind, audience, project_name, milestone_title, headline, issue_number)
  select p.workspace_id, p.id, m.id, upd, iss, (select id from public.profiles where id = auth.uid()),
         event_kind, event_audience, p.name, m.title, line, (select number from public.issues where id = iss)
  from public.projects p left join public.milestones m on m.id = mid
  where p.id = pid;
$$;

create or replace function public.start_milestone(mid uuid)
returns void language sql security definer set search_path = public as $$
  update public.milestones set status = 'in_progress' where id = mid and status = 'planned';
$$;

-- All tasks closed: ready for review. Otherwise a ready milestone goes back to in progress. Done is left alone.
create or replace function public.recalc_milestone(mid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare current_status text; total int; closed int;
begin
  -- The lock makes two people closing the last two tasks at once count each other's.
  select status into current_status from public.milestones where id = mid for no key update;
  if current_status is null or current_status = 'done' then
    return;
  end if;
  select count(*), count(*) filter (where status = 'closed') into total, closed
  from public.issues where milestone_id = mid;
  if total > 0 and closed = total then
    update public.milestones set status = 'ready_for_review' where id = mid and status <> 'ready_for_review';
  else
    update public.milestones set status = 'in_progress' where id = mid and status = 'ready_for_review';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger touch_updated_at before update on public.milestones
  for each row execute function public.touch_updated_at();

create trigger set_workspace before insert on public.milestones
  for each row execute function public.set_workspace_from_project();

-- Runs after set_workspace (triggers fire in name order).
create or replace function public.zz_guard_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
declare open_tasks int;
begin
  if tg_op = 'INSERT' then
    new.original_due_date := new.due_date;
    new.status := 'planned';
    new.completed_date := null;
  else
    if new.project_id <> old.project_id then
      raise exception 'a milestone cannot move to another project';
    end if;
    new.workspace_id := old.workspace_id;
    new.original_due_date := old.original_due_date;
    new.completed_date := old.completed_date;

    if new.status is distinct from old.status then
      if new.status = 'done' then
        select count(*) into open_tasks from public.issues where milestone_id = new.id and status <> 'closed';
        if open_tasks > 0 then
          raise exception 'This milestone still has % open task(s). Close or move them first.', open_tasks;
        end if;
        new.completed_date := public.workspace_today(new.workspace_id);
      elsif old.status = 'done' then
        new.status := 'in_progress';
        new.completed_date := null;
      elsif pg_trigger_depth() = 1 then
        raise exception 'milestone status follows its tasks and updates';
      end if;
    end if;
  end if;

  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.workspace_members where workspace_id = new.workspace_id and user_id = new.owner_id) then
    raise exception 'the milestone owner must be in this workspace';
  end if;
  return new;
end;
$$;

create trigger zz_guard_milestone before insert or update on public.milestones
  for each row execute function public.zz_guard_milestone();

create or replace function public.on_milestone_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.project_id, new.id, 'milestone_created', 'team');
    return null;
  end if;

  if new.title <> old.title then
    update public.activity_events set milestone_title = new.title where milestone_id = new.id;
  end if;
  if new.due_date <> old.due_date then
    perform public.log_activity(new.project_id, new.id, 'milestone_due_moved', 'team',
      to_char(old.due_date, 'FMDD Mon YYYY') || ' to ' || to_char(new.due_date, 'FMDD Mon YYYY'));
  end if;
  if new.status <> old.status then
    if new.status = 'done' then
      perform public.log_activity(new.project_id, new.id, 'milestone_done', 'workspace');
    elsif new.status = 'ready_for_review' then
      perform public.log_activity(new.project_id, new.id, 'milestone_ready', 'workspace');
    elsif old.status = 'planned' then
      perform public.log_activity(new.project_id, new.id, 'milestone_started', 'team');
    else
      perform public.log_activity(new.project_id, new.id, 'milestone_reopened', 'team');
    end if;
    if old.status = 'done' then
      perform public.recalc_milestone(new.id);
    end if;
  end if;
  return null;
end;
$$;

create trigger on_milestone_change after insert or update on public.milestones
  for each row execute function public.on_milestone_change();

create or replace function public.on_issue_progress()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'closed' then
      perform public.log_activity(new.project_id, new.milestone_id, 'task_closed', 'team', new.title, null, new.id);
    elsif old.status = 'closed' then
      perform public.log_activity(new.project_id, new.milestone_id, 'task_reopened', 'team', new.title, null, new.id);
    end if;
  end if;
  if tg_op <> 'INSERT' and old.milestone_id is not null then
    perform public.recalc_milestone(old.milestone_id);
  end if;
  if tg_op <> 'DELETE' and new.milestone_id is not null
     and (tg_op = 'INSERT' or new.milestone_id is distinct from old.milestone_id) then
    perform public.recalc_milestone(new.milestone_id);
  end if;
  return null;
end;
$$;

create trigger on_issue_progress after insert or delete or update of status, milestone_id on public.issues
  for each row execute function public.on_issue_progress();

create or replace function public.on_dev_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.project_id, new.milestone_id, 'update_posted',
      case when new.headline is null then 'team' else 'workspace' end,
      coalesce(new.headline, left(split_part(new.body, E'\n', 1), 140)), new.id);
  else
    update public.activity_events e
    set headline = coalesce(new.headline, left(split_part(new.body, E'\n', 1), 140)),
        audience = case when new.headline is null then 'team' else 'workspace' end,
        milestone_id = new.milestone_id,
        milestone_title = (select title from public.milestones where id = new.milestone_id)
    where e.dev_update_id = new.id;
  end if;
  if new.milestone_id is not null then
    perform public.start_milestone(new.milestone_id);
  end if;
  return null;
end;
$$;

create trigger on_dev_update after insert or update of headline, body, milestone_id on public.dev_updates
  for each row execute function public.on_dev_update();

-- Links used to accept any issue. Now that "finishes" closes tasks, both ends must be in the same project.
create or replace function public.set_workspace_from_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select u.workspace_id into new.workspace_id
  from public.dev_updates u join public.issues i on i.project_id = u.project_id
  where u.id = new.dev_update_id and i.id = new.issue_id;
  if new.workspace_id is null then
    raise exception 'the task and the update must be in the same project';
  end if;
  return new;
end;
$$;

create or replace function public.on_update_link()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.start_milestone((select milestone_id from public.issues where id = new.issue_id));
  if new.kind = 'finishes' then
    update public.issues set status = 'closed' where id = new.issue_id and status <> 'closed';
  end if;
  return null;
end;
$$;

create trigger on_update_link after insert on public.update_issue_links
  for each row execute function public.on_update_link();

create or replace function public.sync_activity_project_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.activity_events set project_name = new.name where project_id = new.id;
  return null;
end;
$$;

create trigger sync_activity_project_name after update of name on public.projects
  for each row when (new.name is distinct from old.name)
  execute function public.sync_activity_project_name();

-- ---------------------------------------------------------------------------
-- RPCs (run with the caller's own permissions)
-- ---------------------------------------------------------------------------

-- Saves an update, its task links and the closures they cause, all or nothing.
create or replace function public.post_update(
  pid uuid, mid uuid, headline text, body text, on_date date, mentions uuid[], finishes uuid[]
) returns uuid language plpgsql security invoker set search_path = public as $$
declare new_id uuid;
begin
  if coalesce(trim(headline), '') = '' then
    raise exception 'Write a headline first.';
  end if;
  insert into public.dev_updates (project_id, milestone_id, author_id, headline, body, update_date)
  values (pid, mid, auth.uid(), trim(post_update.headline), post_update.body, on_date)
  returning id into new_id;

  insert into public.update_issue_links (dev_update_id, issue_id, kind)
  select new_id, t, 'finishes' from (select distinct unnest(finishes) t) f
  union all
  select new_id, t, 'mentions' from (select distinct unnest(mentions) t) m where t <> all (coalesce(finishes, '{}'));
  return new_id;
end;
$$;

-- Records that the caller is looking at the feed. After 30 minutes away it counts as a new visit.
create or replace function public.mark_activity_seen(ws uuid)
returns void language sql security invoker set search_path = public as $$
  insert into public.activity_reads as r (workspace_id, user_id) values (ws, auth.uid())
  on conflict (workspace_id, user_id) do update
  set previous_seen_at = case when r.last_seen_at < now() - interval '30 minutes' then r.last_seen_at else r.previous_seen_at end,
      last_seen_at = now();
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------

alter table public.milestones enable row level security;
alter table public.activity_events enable row level security;
alter table public.activity_reads enable row level security;

create policy "view milestones" on public.milestones
  for select using (public.is_workspace_member(workspace_id) and public.can_view_project(project_id));
create policy "managers create milestones" on public.milestones
  for insert with check (public.can_manage_project(project_id));
create policy "managers update milestones" on public.milestones
  for update using (public.can_manage_project(project_id));
create policy "managers delete milestones" on public.milestones
  for delete using (public.can_manage_project(project_id));

create policy "read headlines, team reads all" on public.activity_events
  for select using (
    public.is_workspace_member(workspace_id)
    and (audience = 'workspace' or public.can_view_project(project_id))
  );

create policy "read own visits" on public.activity_reads
  for select using (user_id = auth.uid());
create policy "start own visits" on public.activity_reads
  for insert with check (user_id = auth.uid() and public.is_workspace_member(workspace_id));
create policy "update own visits" on public.activity_reads
  for update using (user_id = auth.uid() and public.is_workspace_member(workspace_id));

-- An author could move an update into a project they can't see, which would now reach its milestone.
alter policy "authors edit updates" on public.dev_updates
  using (author_id = auth.uid() and public.can_view_project(project_id));

revoke all on public.milestones, public.activity_events, public.activity_reads from anon, authenticated;
grant select, insert, update, delete on public.milestones to authenticated;
grant select on public.activity_events to authenticated;
grant select, insert, update on public.activity_reads to authenticated;

revoke execute on function
  public.log_activity(uuid, uuid, text, text, text, uuid, uuid),
  public.start_milestone(uuid),
  public.recalc_milestone(uuid),
  public.workspace_today(uuid),
  public.post_update(uuid, uuid, text, text, date, uuid[], uuid[]),
  public.mark_activity_seen(uuid)
from public, anon, authenticated;
grant execute on function
  public.post_update(uuid, uuid, text, text, date, uuid[], uuid[]),
  public.mark_activity_seen(uuid)
to authenticated;

alter publication supabase_realtime add table public.milestones, public.activity_events;
