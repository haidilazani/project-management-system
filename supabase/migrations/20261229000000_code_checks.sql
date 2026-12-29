-- Code checks: possible bugs found in a project's current code, and errors people paste in.
-- The server reads the code and writes the results (service_role). The project team reads them, and can
-- dismiss a finding or turn it into an issue.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- The latest check of each project.
create table public.code_checks (
  project_id uuid primary key references public.projects (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Changes with every run, so a slow older run can't overwrite a newer one.
  run_id uuid not null default gen_random_uuid(),
  -- What was checked: 'v12' for an upload, 'owner/name@sha' for GitHub.
  source text not null,
  -- 'partial': time ran out, and the next run does the rest.
  state text not null default 'running' check (state in ('running', 'done', 'partial', 'failed')),
  files_total int not null default 0,
  files_checked int not null default 0,
  note text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- What each file looked like when it was last checked, so unchanged files are skipped. Server only.
create table public.code_check_files (
  project_id uuid primary key references public.projects (id) on delete cascade,
  files jsonb not null default '{}'
);

create table public.code_findings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Made from the rule, the path and the text of the line, so it survives the line moving.
  fingerprint text not null,
  rule text not null check (rule in (
    'parse-error', 'merge-marker', 'ignored-error', 'unused-variable', 'undefined-variable',
    'debug-line', 'secret', 'todo', 'vulnerable-package', 'pasted-error'
  )),
  severity smallint not null check (severity between 1 and 3), -- 1 is the most serious
  path text not null,
  line int,
  message text not null check (char_length(message) <= 1000),
  snippet text check (char_length(snippet) <= 300),
  found_in text not null,
  resolved_in text,
  resolved_at timestamptz,
  dismissed_by uuid references public.profiles (id) on delete set null,
  dismissed_at timestamptz,
  issue_id uuid references public.issues (id) on delete set null,
  status text not null generated always as (
    case when resolved_at is not null then 'resolved' when dismissed_at is not null then 'dismissed' when issue_id is not null then 'issue' else 'open' end
  ) stored,
  created_at timestamptz not null default now(),
  unique (project_id, fingerprint)
);

create index on public.code_findings (project_id, status, severity, path);
create index on public.code_findings (issue_id);

create trigger set_workspace_from_project before insert on public.code_checks
  for each row execute function public.set_workspace_from_project();
create trigger set_workspace_from_project before insert on public.code_findings
  for each row execute function public.set_workspace_from_project();

-- ---------------------------------------------------------------------------
-- Server-only functions
-- ---------------------------------------------------------------------------

-- Starts a run and returns {run, files}, or null if the same code is being checked right now.
create or replace function public.start_code_check(pid uuid, check_source text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare run uuid;
begin
  insert into public.code_checks as c (project_id, source) values (pid, check_source)
  on conflict (project_id) do update
    set run_id = gen_random_uuid(), source = excluded.source, state = 'running', started_at = now(), finished_at = null,
        files_total = 0, files_checked = 0, note = null
    where c.state <> 'running' or c.source <> excluded.source or c.started_at < now() - interval '2 minutes'
  returning run_id into run;
  if run is null then return null; end if;
  return jsonb_build_object('run', run, 'files', coalesce((select files from public.code_check_files where project_id = pid), '{}'));
end;
$$;

-- Saves a run. Returns false if a newer run has started since.
-- paths: every file in the current code. checked: the ones read in this run. files: what to remember for next time.
-- findings: [{fingerprint, rule, severity, path, line, message, snippet}]. packages_ok: false if the package check couldn't run.
create or replace function public.save_code_check(
  run uuid, new_state text, new_note text, paths jsonb, checked jsonb, files jsonb, findings jsonb, packages_ok boolean
) returns boolean language plpgsql security definer set search_path = public as $$
declare pid uuid; src text;
begin
  select project_id, source into pid, src from public.code_checks where run_id = run for update;
  if pid is null then return false; end if;

  if new_state <> 'failed' then
    insert into public.code_findings as f (project_id, workspace_id, fingerprint, rule, severity, path, line, message, snippet, found_in)
    select distinct on (x ->> 'fingerprint') pid, p.workspace_id, x ->> 'fingerprint', x ->> 'rule', (x ->> 'severity')::smallint, x ->> 'path',
           (x ->> 'line')::int, left(x ->> 'message', 1000), left(x ->> 'snippet', 300), src
    from jsonb_array_elements(findings) x join public.projects p on p.id = pid
    order by x ->> 'fingerprint'
    on conflict (project_id, fingerprint) do update
      set severity = excluded.severity, line = excluded.line, message = excluded.message, snippet = excluded.snippet,
          resolved_at = null, resolved_in = null;

    -- Gone from a file that was read again, or the file itself is gone. A pasted error can't be proven fixed
    -- by reading the code, so it stays until someone deals with it.
    update public.code_findings f set resolved_at = now(), resolved_in = src
    where f.project_id = pid and f.resolved_at is null
      and not exists (select 1 from jsonb_array_elements(findings) x where x ->> 'fingerprint' = f.fingerprint)
      and case when f.rule = 'vulnerable-package' then packages_ok
               else not paths ? f.path or (f.rule <> 'pasted-error' and checked ? f.path) end;

    insert into public.code_check_files (project_id, files) values (pid, save_code_check.files)
    on conflict (project_id) do update set files = excluded.files;
  end if;

  update public.code_checks
  set state = new_state, note = new_note, finished_at = now(), files_total = jsonb_array_length(paths),
      files_checked = (select count(*) from jsonb_each(save_code_check.files) f where f.value ->> 'h' <> '')
  where project_id = pid;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the project team can do with a finding
-- ---------------------------------------------------------------------------

create or replace function public.dismiss_finding(fid uuid, dismissed boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.code_findings
  set dismissed_at = case when dismissed then now() end, dismissed_by = case when dismissed then auth.uid() end
  where id = fid and public.can_view_project(project_id);
  if not found then raise exception 'finding not found'; end if;
end;
$$;

-- Makes an issue from a finding and returns its number. Asking twice gives the same issue.
create or replace function public.finding_to_issue(fid uuid)
returns int language plpgsql security definer set search_path = public as $$
declare f public.code_findings; made uuid; n int;
begin
  select * into f from public.code_findings where id = fid and public.can_view_project(project_id) for update;
  if f.id is null then raise exception 'finding not found'; end if;
  select number into n from public.issues where id = f.issue_id;
  if n is not null then return n; end if;

  insert into public.issues (project_id, title, description, type, priority, reporter_id, number)
  values (
    f.project_id,
    left(f.message, 200),
    'Found by the code check in ' || f.path || coalesce(', line ' || f.line, '') || '.' || coalesce(E'\n\n' || f.snippet, ''),
    case when f.rule = 'todo' then 'task' else 'bug' end,
    case f.severity when 1 then 'high' when 2 then 'medium' else 'low' end,
    auth.uid(), 0
  ) returning id, number into made, n;
  update public.code_findings set issue_id = made, dismissed_at = null, dismissed_by = null where id = fid;
  return n;
end;
$$;

-- How many findings of each kind. Runs as the reader, so row-level security applies.
create or replace function public.finding_counts(pid uuid)
returns table (status text, rule text, count bigint) language sql stable security invoker set search_path = public as $$
  select f.status, f.rule, count(*) from public.code_findings f where f.project_id = pid group by 1, 2;
$$;

-- Saves where a pasted error log points. Pasting the same error again brings it back.
create or replace function public.add_pasted_error(pid uuid, error_message text, file_path text, file_line int, line_text text, code_source text)
returns uuid language plpgsql security definer set search_path = public as $$
declare made uuid;
begin
  if not public.can_view_project(pid) then raise exception 'project not found'; end if;
  insert into public.code_findings as f (project_id, workspace_id, fingerprint, rule, severity, path, line, message, snippet, found_in)
  select pid, workspace_id, 'pasted:' || md5(error_message || '|' || file_path || '|' || coalesce(line_text, file_line::text, '')),
         'pasted-error', 1, file_path, file_line, left(error_message, 1000), left(line_text, 300), code_source
  from public.projects where id = pid
  on conflict (project_id, fingerprint) do update
    set line = excluded.line, found_in = excluded.found_in, resolved_at = null, resolved_in = null, dismissed_at = null, dismissed_by = null
  returning id into made;
  return made;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------

alter table public.code_checks enable row level security;
alter table public.code_check_files enable row level security; -- no policy: nobody but the server
alter table public.code_findings enable row level security;

create policy "project team reads checks" on public.code_checks
  for select using (public.can_view_project(project_id));
create policy "project team reads findings" on public.code_findings
  for select using (public.can_view_project(project_id));

revoke all on public.code_checks, public.code_check_files, public.code_findings from anon, authenticated;
grant select on public.code_checks, public.code_findings to authenticated;

revoke execute on function
  public.start_code_check(uuid, text),
  public.save_code_check(uuid, text, text, jsonb, jsonb, jsonb, jsonb, boolean),
  public.dismiss_finding(uuid, boolean),
  public.finding_counts(uuid),
  public.finding_to_issue(uuid),
  public.add_pasted_error(uuid, text, text, int, text, text)
from public, anon, authenticated;
grant execute on function
  public.start_code_check(uuid, text),
  public.save_code_check(uuid, text, text, jsonb, jsonb, jsonb, jsonb, boolean)
to service_role;
grant execute on function
  public.dismiss_finding(uuid, boolean),
  public.finding_counts(uuid),
  public.finding_to_issue(uuid),
  public.add_pasted_error(uuid, text, text, int, text, text)
to authenticated;

-- Open pages refresh when a check finishes.
alter publication supabase_realtime add table public.code_checks;
