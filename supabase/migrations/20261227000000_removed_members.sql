-- Removing someone from a workspace now also ends their access to its projects.
-- Both checks looked only at project_members, whose rows outlived the workspace membership.

create or replace function public.can_view_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects p
    where p.id = pid
      and (
        public.is_workspace_manager(p.workspace_id)
        or exists (
          select 1 from public.project_members pm
          join public.workspace_members wm on wm.workspace_id = p.workspace_id and wm.user_id = pm.user_id
          where pm.project_id = pid and pm.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.is_project_member(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_members pm
    join public.projects p on p.id = pm.project_id
    join public.workspace_members wm on wm.workspace_id = p.workspace_id and wm.user_id = pm.user_id
    where pm.project_id = pid and pm.user_id = auth.uid()
  );
$$;

-- From now on, take them off the project teams too, so adding them back doesn't restore old access.
create or replace function public.leave_projects()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.project_members where workspace_id = old.workspace_id and user_id = old.user_id;
  return null;
end;
$$;

create trigger leave_projects after delete on public.workspace_members
  for each row execute function public.leave_projects();
