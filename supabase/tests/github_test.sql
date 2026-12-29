-- GitHub links, pushes and closing tasks. Runs after milestones_test.sql (uses its t.* helpers and people a1 to a5).
\set ON_ERROR_STOP 1
reset role;
grant usage on schema t to service_role;
create function t.c(sha text, msg text, login text, closes jsonb default '[]') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('sha', sha, 'message', msg, 'author_name', 'Name', 'author_login', login, 'url', 'https://github.com/x',
    'at', '2026-12-10T10:00:00Z', 'added', '["new.ts"]'::jsonb, 'modified', '["src/secret.ts"]'::jsonb, 'removed', '[]'::jsonb, 'closes', closes)) $$;
create function t.push(branch text, after text, commits jsonb, repo bigint default 77, inst bigint default 5) returns bigint language sql as $$
  select count(*) from record_github_push(inst, repo, 'acme/hr', branch, 'b0', after, false, 'OctoDev', commits) $$;

select t.ok((select code = 'OP' from projects where id = '20000000-0000-0000-0000-000000000001'), 'existing projects get a code from their name');

set role authenticated;
select t.act_as('a1');
select create_workspace('Git', 'git-ws') as ws \gset
select add_workspace_member(:'ws', 'm2@x.com', 'planner'), add_workspace_member(:'ws', 'm3@x.com', 'developer'), add_workspace_member(:'ws', 'm4@x.com', 'developer') \g /dev/null
insert into projects (workspace_id, name, code) values (:'ws', 'People', ' hr ') returning id as p1, code as code1 \gset
insert into projects (workspace_id, name) values (:'ws', 'Hotel Rooms') returning id as p2, code as code2 \gset
select t.ok(:'code1' = 'HR' and :'code2' = 'HR2', 'codes are tidied and never clash');
select t.fails(format('insert into projects (workspace_id, name, code) values (%L, ''x'', ''HR'')', :'ws'), 'a code is used once per workspace', '%projects_code_unique%');
select t.fails(format('update projects set code = ''H-R'' where id = %L', :'p1'), 'codes are letters and digits', '%projects_code_format%');
insert into projects (workspace_id, name) values (:'ws', '123'), (:'ws', '电商') returning code;
insert into project_members (project_id, user_id) values (:'p1', '00000000-0000-0000-0000-0000000000a3');
insert into milestones (project_id, title, start_date, due_date, original_due_date) values (:'p1', 'M', '2026-12-01', '2026-12-20', '2026-12-20') returning id as m1 \gset
insert into issues (project_id, title, number, reporter_id, milestone_id) values (:'p1', 'one', 0, auth.uid(), :'m1'), (:'p1', 'two', 0, auth.uid(), :'m1');
insert into issues (project_id, title, number, reporter_id) values (:'p1', 'three', 0, auth.uid()), (:'p2', 'other', 0, auth.uid());

select t.act_as('a3');
update profiles set github_username = 'octodev' where id = auth.uid();
select t.fails('update profiles set github_username = ''../x'' where id = auth.uid()', 'odd usernames are refused', '%github_username%');
select t.ok(t.rows('update profiles set github_username = ''mine'' where id <> auth.uid()') = 0, 'nobody sets someone else''s username');

-- ---- Nobody signed in can write GitHub data
select t.act_as('a1');
select t.fails(format('insert into project_repos (project_id, workspace_id, installation_id, repo_id, full_name, main_branch) values (%L, %L, 5, 77, ''acme/hr'', ''main'')', :'p1', :'ws'), 'even an owner cannot link a repo without the server''s check', '%permission denied%');
select t.fails('select record_github_push(5, 77, ''a'', ''main'', ''a'', ''b'', false, ''x'', ''[]'')', 'nobody can fake a push', '%permission denied%');
select t.fails(format('select set_push_files(%L, ''[]'')', :'p1'), 'nor its files', '%permission denied%');

-- ---- The server links and records
set role service_role;
select set_config('request.jwt.claim.sub', '', false);
insert into project_repos (project_id, workspace_id, installation_id, repo_id, full_name, main_branch) values (:'p1', :'ws', 5, 77, 'acme/old-name', 'main');
select t.ok(t.push('main', 'x1', t.c('x1', 'm', 'octodev'), 78) = 0, 'a repo nobody linked is ignored');
select t.ok(t.push('main', 'x1', t.c('x1', 'm', 'octodev'), 77, 6) = 0, 'the installation must match too');

select t.ok(t.push('feature', 'f1', t.c('f1', 'fixes HR-1', 'OctoDev', '[{"code":"HR","number":1}]')) = 1, 'pushes to other branches are recorded');
reset role;
select t.ok((select status = 'open' from issues where project_id = :'p1' and number = 1), 'but close nothing');
select t.ok((select full_name = 'acme/hr' from project_repos where project_id = :'p1'), 'a renamed repo is followed');
set role service_role;
select t.ok(t.push('main', 'm1', t.c('m1', 'fixes HR-1', 'OctoDev', '[{"code":"hr","number":1},{"code":"HR2","number":1},{"code":"HR","number":99}]')) = 1, 'main branch push recorded');
select t.ok(t.push('main', 'm1', t.c('m1', 'fixes HR-1', 'OctoDev', '[{"code":"HR","number":1}]')) = 0, 'the same push delivered twice counts once');
reset role;
select t.ok((select status = 'closed' and closed_at is not null from issues where project_id = :'p1' and number = 1), 'fixes HR-1 on main closes task 1');
select t.ok((select status = 'open' from issues where project_id = :'p2' and number = 1), 'a project not linked to this repo is untouched');
select t.ok((select status = 'in_progress' from milestones where id = :'m1'), 'closing a task from a commit starts its milestone');
select t.ok((select actor_id = '00000000-0000-0000-0000-0000000000a3' from activity_events where project_id = :'p1' and kind = 'task_closed'), 'the commit author is credited by GitHub username');
select t.ok((select count(*) = 2 and bool_and(pusher_id = '00000000-0000-0000-0000-0000000000a3') from code_pushes where project_id = :'p1'), 'so is the pusher');
select t.ok((select count(*) = 1 from commit_issue_links where project_id = :'p1' and sha = 'm1'), 'the closing commit is linked to the task');
select t.ok((select count(*) = 2 and bool_and(audience = 'team') from activity_events where project_id = :'p1' and kind = 'code_pushed'), 'pushes are team-only events');
set role service_role;
select t.push('main', 'm2', t.c('m2', 'fixes HR-2', 'stranger', '[{"code":"HR","number":2}]')) \g /dev/null
reset role;
select t.ok((select actor_id is null and actor_name = 'stranger' from activity_events where project_id = :'p1' and kind = 'task_closed' and issue_number = 2), 'an unknown author shows as their GitHub name');
select t.ok((select status = 'ready_for_review' from milestones where id = :'m1'), 'closing the last task from a commit makes the milestone ready');
update issues set status = 'open' where project_id = :'p1' and number = 2;
set role service_role;
select record_github_push(5, 77, 'acme/hr', 'main', 'b1', 'm2', true, 'OctoDev', t.c('m2', 'fixes HR-2', 'stranger', '[{"code":"HR","number":2}]')) \g /dev/null
reset role;
select t.ok((select status = 'open' from issues where project_id = :'p1' and number = 2), 'an old commit sent again leaves a reopened task open');
delete from code_pushes where before_sha = 'b1' and project_id = :'p1';
select id as push1 from code_pushes where after_sha = 'm1' and project_id = :'p1' \gset
set role service_role;
select set_push_files(:'push1', '[{"path":"a.ts","previous_path":"b.ts","change":"renamed","additions":1,"deletions":2,"patch":"@@ -1 +1 @@"}]');
select set_push_files(:'push1', null);
reset role;
select t.ok((select files_state = 'ready' from code_pushes where id = :'push1') and (select count(*) = 1 and bool_and(path = 'a.ts') from code_push_files where push_id = :'push1'), 'diffs replace the file names, and a late failure cannot undo them');

-- ---- Reading
set role authenticated;
select t.act_as('a3');
select t.ok((select count(*) = 3 from code_pushes) and (select count(*) = 3 from code_commits) and (select count(*) > 0 from code_push_files) and (select count(*) = 1 from project_repos), 'project team reads pushes, commits, files and the repo');
select t.ok(t.rows('delete from project_repos') = 0, 'developer cannot unlink');
select t.fails('delete from code_pushes', 'pushes cannot be deleted', '%permission denied%');
select t.fails('update code_commits set message = ''x''', 'commits cannot be edited', '%permission denied%');
insert into dev_updates (project_id, author_id, body, headline) values (:'p1', auth.uid(), 'b', 'h') returning id as u1 \gset
reset role;
insert into storage.objects (bucket_id, name) values ('code', :'p1' || '/' || repeat('a', 64));
set role authenticated;
select t.fails(format('select create_code_version(%L, %L, ''few'', ''[{"path":"a","sha256":"%s"}]'')', :'p1', :'u1', repeat('a', 64)), 'no uploads while a repo is linked', '%from GitHub%');
select set_config('app.actor', '00000000-0000-0000-0000-0000000000a1', false), set_config('app.actor_name', 'boss', false) \g /dev/null
update issues set status = 'closed' where project_id = :'p1' and number = 3;
select t.ok((select actor_id = auth.uid() and actor_name is null from activity_events where project_id = :'p1' and issue_number = 3), 'a signed-in person cannot act under another name');
select t.act_as('a4');
select t.ok((select count(*) = 0 from code_pushes) and (select count(*) = 0 from code_commits) and (select count(*) = 0 from code_push_files) and (select count(*) = 0 from project_repos) and (select count(*) = 0 from commit_issue_links), 'developer not on the project sees none of it');
select t.ok((select count(*) = 0 from activity_events where kind in ('code_pushed', 'task_closed')), 'nor in the feed');
select t.act_as('a5');
select t.ok((select count(*) = 0 from code_pushes) and (select count(*) = 0 from project_repos), 'outsider sees none of it');
set role anon;
select t.fails('select * from code_push_files', 'signed-out visitor cannot read pushes', '%permission denied%');
select t.fails('select record_github_push(5, 77, ''a'', ''main'', ''a'', ''b'', false, ''x'', ''[]'')', 'signed-out visitor cannot fake a push', '%permission denied%');

set role authenticated;
select t.act_as('a2');
select t.ok(t.rows('delete from project_repos') = 1, 'planner can unlink');
select t.ok((select count(*) = 3 from code_pushes), 'unlinking keeps the history');
select t.ok(create_code_version(:'p1', (select id from post_update(:'p1', null, 'h', 'b', '2026-12-10', '{}', '{}') id), 'few', jsonb_build_array(jsonb_build_object('path', 'a', 'sha256', repeat('a', 64)))) = 1, 'uploads work again after unlinking');
delete from projects where id = :'p1';
select t.ok((select count(*) = 0 from code_pushes), 'deleting a project deletes its pushes');
\echo ALL GITHUB CHECKS PASSED
