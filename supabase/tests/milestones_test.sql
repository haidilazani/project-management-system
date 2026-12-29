-- Milestones, activity feed and their RLS. Stops at the first failed check.
\set ON_ERROR_STOP 1
grant all on workspaces, profiles, workspace_members, projects, project_members, documents, dev_updates, issues, issue_comments, update_issue_links, attachments to authenticated;

create schema t;
create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', what; end if;
  raise notice 'ok  %', what;
end $$;
create function t.fails(stmt text, what text, pattern text default '%') returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm not like pattern then raise exception 'FAILED: % (wrong error: %)', what, sqlerrm; end if;
    raise notice 'ok  %', what; return;
  end;
  raise exception 'FAILED: % (no error)', what;
end $$;
create function t.rows(stmt text) returns bigint language plpgsql as $$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end $$;
create function t.act_as(who text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || who, false) $$;
grant usage on schema t to authenticated, anon;

-- ---- Existing data survived the migration
select t.ok((select kind = 'mentions' from update_issue_links where issue_id = '30000000-0000-0000-0000-000000000001'), 'old links become mentions');
select t.ok((select headline is null and milestone_id is null from dev_updates where id = '40000000-0000-0000-0000-000000000001'), 'old update kept without a headline');
select t.ok((select audience = 'team' and headline = 'fixed src/secret.ts' from activity_events where dev_update_id = '40000000-0000-0000-0000-000000000001'), 'old update backfilled for the team only');
select t.ok((select timezone = 'Asia/Kuala_Lumpur' from workspaces where slug = 'old-ws'), 'old workspace is on Malaysia time');

-- ---- People: a1 owner, a2 planner, a3 developer on P1, a4 developer not on P1, a5 outsider
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000000a' || n)::uuid, 'm' || n || '@x.com' from generate_series(1, 5) n;
set role authenticated;
select t.act_as('a1');
select create_workspace('Mile', 'mile') as ws \gset
select add_workspace_member(:'ws', 'm2@x.com', 'planner'), add_workspace_member(:'ws', 'm3@x.com', 'developer'), add_workspace_member(:'ws', 'm4@x.com', 'developer') \g /dev/null
insert into projects (workspace_id, name) values (:'ws', 'P1') returning id as p1 \gset
insert into projects (workspace_id, name) values (:'ws', 'P2') returning id as p2 \gset
insert into project_members (project_id, user_id) values (:'p1', '00000000-0000-0000-0000-0000000000a3');

-- ---- Planner creates milestones
select t.act_as('a2');
insert into milestones (project_id, title, start_date, due_date, original_due_date, status, completed_date)
  values (:'p1', 'Login', '2026-12-01', '2026-12-20', '2020-01-01', 'done', '2020-01-01') returning id as m1 \gset
insert into milestones (project_id, title, start_date, due_date, original_due_date)
  values (:'p2', 'Other', '2026-12-01', '2026-12-20', '2026-12-20') returning id as m2 \gset
select t.ok((select original_due_date = '2026-12-20' and status = 'planned' and completed_date is null and workspace_id = :'ws' from milestones where id = :'m1'), 'new milestone starts planned with its own due date as the original');
select t.fails(format('insert into milestones (project_id, title, start_date, due_date, original_due_date, owner_id) values (%L, ''x'', ''2026-12-01'', ''2026-12-02'', ''2026-12-02'', ''00000000-0000-0000-0000-0000000000a5'')', :'p1'), 'milestone owner must be in the workspace', '%must be in this workspace%');
update milestones set due_date = '2026-12-24', original_due_date = '2026-12-24' where id = :'m1';
select t.ok((select due_date = '2026-12-24' and original_due_date = '2026-12-20' from milestones where id = :'m1'), 'moving the due date keeps the original');
select t.ok((select headline = '20 Dec 2026 to 24 Dec 2026' and audience = 'team' from activity_events where milestone_id = :'m1' and kind = 'milestone_due_moved'), 'due date move is logged for the team');
select t.fails(format('update milestones set status = ''ready_for_review'' where id = %L', :'m1'), 'planner cannot hand-set a derived status', '%follows its tasks%');
insert into issues (project_id, title, number, reporter_id) values (:'p2', 'p2 task', 0, auth.uid()) returning id as other_task \gset

-- ---- Team developer
select t.act_as('a3');
select t.ok((select count(*) = 1 from milestones), 'team developer sees only their project''s milestones');
select t.fails(format('insert into milestones (project_id, title, start_date, due_date, original_due_date) values (%L, ''x'', ''2026-12-01'', ''2026-12-02'', ''2026-12-02'')', :'p1'), 'developer cannot create milestones', '%row-level security%');
select t.ok(t.rows(format('update milestones set status = ''done'' where id = %L', :'m1')) = 0, 'developer cannot update milestones');
select t.ok(t.rows(format('delete from milestones where id = %L', :'m1')) = 0, 'developer cannot delete milestones');
insert into issues (project_id, title, number, reporter_id, milestone_id) values (:'p1', 'secret bug', 0, auth.uid(), :'m1') returning id as t1 \gset
insert into issues (project_id, title, number, reporter_id, milestone_id) values (:'p1', 'form', 0, auth.uid(), :'m1') returning id as t2 \gset
select t.fails(format('insert into issues (project_id, title, number, reporter_id, milestone_id) values (%L, ''x'', 0, auth.uid(), %L)', :'p1', :'m2'), 'task cannot use another project''s milestone', '%foreign key%');
select t.ok((select status = 'planned' from milestones where id = :'m1'), 'adding tasks does not start a milestone');

select t.fails(format('select post_update(%L, %L, '' '', ''b'', ''2026-12-10'', ''{}'', ''{}'')', :'p1', :'m1'), 'headline is required', '%headline%');
select t.fails(format('select post_update(%L, null, ''h'', ''b'', ''2026-12-10'', ''{}'', array[%L]::uuid[])', :'p1', :'other_task'), 'an update cannot finish another project''s task', '%same project%');
select t.ok((select count(*) = 0 from dev_updates), 'a failed post leaves nothing behind');
select t.fails(format('select post_update(%L, null, ''h'', ''b'', ''2026-12-10'', ''{}'', ''{}'')', :'p2'), 'developer cannot post to a project they are not on', '%row-level security%');

select post_update(:'p1', :'m1', 'Login page works', 'changed src/login.ts', '2026-12-10', array[:'t1', :'t2']::uuid[], array[:'t1']::uuid[]) as u1 \gset
select t.ok((select status = 'in_progress' from milestones where id = :'m1'), 'first update starts the milestone');
select t.ok((select count(*) = 1 from issues where milestone_id = :'m1' and status = 'closed'), 'finishes closes its task, mentions does not');
select t.ok((select count(*) = 1 from update_issue_links where issue_id = :'t1' and kind = 'finishes') and (select count(*) = 1 from update_issue_links where issue_id = :'t2' and kind = 'mentions'), 'finishes wins when a task is sent as both');
select post_update(:'p1', :'m1', 'Form works', 'done', '2026-12-11', '{}', array[:'t2']::uuid[]) as u2 \gset
select t.ok((select status = 'ready_for_review' from milestones where id = :'m1'), 'all tasks closed makes it ready for review');
select t.ok((select count(*) = 1 from activity_events where milestone_id = :'m1' and kind = 'milestone_ready' and audience = 'workspace'), 'ready is announced once, to the workspace');
update issues set status = 'open' where id = :'t2';
select t.ok((select status = 'in_progress' from milestones where id = :'m1'), 'reopening a task moves it back to in progress');
select t.fails(format('update dev_updates set project_id = %L, milestone_id = null where id = %L', :'p2', :'u1'), 'author cannot move an update to a project they cannot see', '%row-level security%');

select t.fails(format('insert into activity_events (workspace_id, project_id, kind, audience, project_name) values (%L, %L, ''update_posted'', ''workspace'', ''x'')', :'ws', :'p1'), 'nobody writes events directly', '%permission denied%');
select t.fails('update activity_events set headline = ''x''', 'nobody edits events', '%permission denied%');
select t.fails('delete from activity_events', 'nobody deletes events', '%permission denied%');
select t.fails(format('select log_activity(%L, null, ''update_posted'', ''workspace'', ''fake'')', :'p1'), 'event writer is not callable', '%permission denied%');
select t.fails(format('select recalc_milestone(%L)', :'m1'), 'recalc is not callable', '%permission denied%');

-- ---- Planner confirms
select t.act_as('a2');
select t.fails(format('update milestones set status = ''done'' where id = %L', :'m1'), 'cannot confirm done with open tasks', '%open task%');
update issues set status = 'closed' where id = :'t2';
update milestones set status = 'done' where id = :'m1';
select t.ok((select status = 'done' and completed_date = (now() at time zone 'Asia/Kuala_Lumpur')::date from milestones where id = :'m1'), 'done records the date in the workspace timezone');
update issues set status = 'open' where id = :'t2';
select t.ok((select status = 'done' from milestones where id = :'m1'), 'done stays done until a planner reopens it');
update issues set status = 'closed' where id = :'t2';
update milestones set status = 'in_progress' where id = :'m1';
select t.ok((select status = 'ready_for_review' and completed_date is null from milestones where id = :'m1'), 'reopening with every task closed lands on ready for review');

-- ---- Developer in the workspace but not on the project
select t.act_as('a4');
select t.ok((select count(*) = 0 from milestones), 'non-team developer sees no milestones');
select t.ok((select count(*) = 0 from dev_updates), 'non-team developer sees no update bodies');
select t.ok((select count(*) = 2 from activity_events where kind = 'update_posted' and project_name = 'P1' and milestone_title = 'Login' and actor_id is not null and headline in ('Login page works', 'Form works')), 'non-team developer sees update headlines');
select t.ok((select bool_and(kind in ('update_posted', 'milestone_ready', 'milestone_done')) from activity_events), 'non-team developer sees only headlines, ready and done');
select t.ok((select count(*) = 0 from activity_events where headline like '%secret%' or headline like '%src/%' or issue_id is not null), 'no task titles or file names reach them');

-- ---- Visits
select mark_activity_seen(:'ws');
select t.ok((select count(*) = 1 from activity_reads), 'visit recorded');
reset role;
update activity_reads set last_seen_at = '2026-01-02', previous_seen_at = '2026-01-01' where workspace_id = :'ws';
set role authenticated;
select mark_activity_seen(:'ws');
select t.ok((select previous_seen_at = '2026-01-02' from activity_reads), 'coming back after a break starts a new visit');
select mark_activity_seen(:'ws');
select t.ok((select previous_seen_at = '2026-01-02' from activity_reads), 'reloading stays in the same visit');
select t.act_as('a1');
select t.ok((select count(*) = 0 from activity_reads), 'visits are private, even from the owner');
select t.fails(format('insert into activity_reads (workspace_id, user_id) values (%L, ''00000000-0000-0000-0000-0000000000a3'')', :'ws'), 'cannot write someone else''s visit', '%row-level security%');
select t.fails('update workspaces set timezone = ''Mars/Base''', 'unknown timezone is refused', '%time zone%');

-- ---- Outsider and signed-out visitors
select t.act_as('a5');
select t.ok((select count(*) = 0 from milestones) and (select count(*) = 0 from activity_events), 'outsider sees nothing');
select t.fails(format('select mark_activity_seen(%L)', :'ws'), 'outsider cannot record a visit', '%row-level security%');
select t.fails(format('select post_update(%L, null, ''h'', ''b'', ''2026-12-10'', ''{}'', ''{}'')', :'p1'), 'outsider cannot post', '%row-level security%');
set role anon;
select t.fails('select * from activity_events', 'signed-out visitor cannot read the feed', '%permission denied%');
select t.fails(format('select mark_activity_seen(%L)', :'ws'), 'signed-out visitor cannot call RPCs', '%permission denied%');

-- ---- Removal, renames and deletes
set role authenticated;
select t.act_as('a1');
update projects set name = 'P1 renamed' where id = :'p1';
update milestones set title = 'Login v2' where id = :'m1';
select t.ok((select bool_and(project_name = 'P1 renamed') and bool_and(milestone_title is null or milestone_title = 'Login v2') from activity_events where project_id = :'p1'), 'renames reach old events');
delete from dev_updates where id = :'u1';
select t.ok((select count(*) = 0 from activity_events where headline = 'Login page works'), 'deleting an update removes its headline');
delete from workspace_members where workspace_id = :'ws' and user_id = '00000000-0000-0000-0000-0000000000a3';
select t.act_as('a3');
select t.ok((select count(*) = 0 from milestones) and (select count(*) = 0 from activity_events), 'someone removed from the workspace loses milestones and feed');
select t.ok((select count(*) = 0 from projects) and (select count(*) = 0 from issues) and (select count(*) = 0 from dev_updates), 'and the project, its issues and its updates');
select t.act_as('a1');
select t.ok((select count(*) = 0 from project_members where user_id = '00000000-0000-0000-0000-0000000000a3'), 'and their place on the project team');
select t.act_as('a1');
delete from milestones where id = :'m1';
select t.ok((select count(*) = 2 and bool_and(milestone_id is null) from issues where project_id = :'p1'), 'deleting a milestone keeps its tasks');
insert into milestones (project_id, title, start_date, due_date, original_due_date) values (:'p1', 'Last', '2026-12-01', '2026-12-20', '2026-12-20') returning id as m3 \gset
update issues set milestone_id = :'m3' where project_id = :'p1';
delete from projects where id = :'p1';
select t.ok((select count(*) = 0 from activity_events where project_id = :'p1') and (select count(*) = 0 from milestones where id = :'m3'), 'deleting a project cleans up');
\echo ALL MILESTONE CHECKS PASSED
