-- Code checks and possible bugs. Runs after github_test.sql (uses the t.* helpers and people a1 to a5).
\set ON_ERROR_STOP 1
reset role;
set role authenticated;
select t.act_as('a1');
select create_workspace('Checks', 'checks-ws') as ws \gset
select add_workspace_member(:'ws', 'm2@x.com', 'planner'), add_workspace_member(:'ws', 'm3@x.com', 'developer'), add_workspace_member(:'ws', 'm4@x.com', 'developer') \g /dev/null
insert into projects (workspace_id, name) values (:'ws', 'Checked') returning id as p1 \gset
insert into project_members (project_id, user_id) values (:'p1', '00000000-0000-0000-0000-0000000000a3');

select t.fails(format('select start_code_check(%L, ''v1'')', :'p1'), 'an owner cannot start a run directly', '%permission denied%');
select t.fails(format('select save_code_check(%L, ''done'', null, ''[]'', ''[]'', ''{}'', ''[]'', true)', :'p1'), 'nor save one', '%permission denied%');
select t.fails(format('insert into code_findings (project_id, workspace_id, fingerprint, rule, severity, path, message, found_in) values (%L, %L, ''x'', ''todo'', 3, ''a'', ''m'', ''v1'')', :'p1', :'ws'), 'nor write findings', '%permission denied%');
select t.fails('select * from code_check_files', 'nor read what was checked', '%permission denied%');

set role service_role;
select set_config('request.jwt.claim.sub', '', false) \g /dev/null
create function pg_temp.f(fp text, rule text, path text, line int, sev int default 1) returns jsonb language sql as $$
  select jsonb_build_object('fingerprint', fp, 'rule', rule, 'severity', sev, 'path', path, 'line', line, 'message', 'Problem ' || fp, 'snippet', 'code()') $$;
select start_code_check(:'p1', 'v1') ->> 'run' as r1 \gset
select t.ok(start_code_check(:'p1', 'v1') is null, 'the same code is not checked twice at once');
select t.ok(save_code_check(:'r1', 'done', null, '["a.ts","b.ts","package-lock.json"]', '["a.ts","b.ts"]', '{"a.ts":{"h":"1"},"b.ts":{"h":"1"}}',
  jsonb_build_array(pg_temp.f('1', 'undefined-variable', 'a.ts', 5), pg_temp.f('2', 'todo', 'a.ts', 9, 3), pg_temp.f('3', 'debug-line', 'b.ts', 1, 3), pg_temp.f('4', 'vulnerable-package', 'package-lock.json', 7)), true), 'a run is saved');
reset role;
select t.ok((select count(*) = 4 and bool_and(resolved_at is null and found_in = 'v1') from code_findings where project_id = :'p1'), 'with its findings');
select t.ok((select state = 'done' and files_total = 3 and files_checked = 2 from code_checks where project_id = :'p1'), 'and its counts');

-- ---- Working with a finding
set role authenticated;
select t.act_as('a3');
select id as f1 from code_findings where fingerprint = '1' \gset
select id as f2 from code_findings where fingerprint = '2' \gset
select id as f3 from code_findings where fingerprint = '3' \gset
select t.ok((select count(*) = 4 from code_findings) and (select count(*) = 1 from code_checks), 'project team reads findings and the check');
select finding_to_issue(:'f1') as n1 \gset
select t.ok(finding_to_issue(:'f1') = :n1 and (select count(*) = 1 from issues where project_id = :'p1'), 'one click makes one issue, however often it is clicked');
select t.ok((select priority = 'high' and type = 'bug' and reporter_id = auth.uid() and description like '%a.ts, line 5%' from issues where project_id = :'p1'), 'the issue says where the problem is');
select dismiss_finding(:'f2', true) \g /dev/null
select t.ok((select dismissed_by = auth.uid() and dismissed_at is not null from code_findings where id = :'f2'), 'a finding can be dismissed');
select t.fails('update code_findings set resolved_at = now()', 'nobody marks one resolved by hand', '%permission denied%');
select t.fails('delete from code_findings', 'or deletes one', '%permission denied%');
select add_pasted_error(:'p1', 'TypeError: x is undefined', 'b.ts', 3, 'x.y()', 'v1') = add_pasted_error(:'p1', 'TypeError: x is undefined', 'b.ts', 8, 'x.y()', 'v1') as same \gset
select t.ok(:'same', 'the same pasted error is kept once');

select t.ok((select count(*) = 5 and sum(count) = 5 and bool_or(status = 'issue' and rule = 'undefined-variable') and bool_or(status = 'dismissed' and rule = 'todo') from finding_counts(:'p1')), 'findings are counted by status and kind');

-- ---- A later version
set role service_role;
select set_config('request.jwt.claim.sub', '', false) \g /dev/null
select start_code_check(:'p1', 'v2') as s2 \gset
select t.ok((:'s2'::jsonb -> 'files' -> 'a.ts' ->> 'h') = '1', 'the next run knows what was checked before');
select t.ok(not save_code_check(:'r1', 'done', null, '[]', '[]', '{}', '[]', true), 'an older run finishing late changes nothing');
-- a.ts was read again: 1 is fixed, 2 moved to line 20. b.ts is unchanged and wasn't read. The package check failed.
select t.ok(save_code_check((:'s2'::jsonb ->> 'run')::uuid, 'done', null, '["a.ts","b.ts","package-lock.json"]', '["a.ts"]', '{"a.ts":{"h":"2"},"b.ts":{"h":"1"}}',
  jsonb_build_array(pg_temp.f('2', 'todo', 'a.ts', 20, 3)), false), 'second run saved');
reset role;
select t.ok((select resolved_in = 'v2' and issue_id is not null from code_findings where id = :'f1'), 'a fixed problem is marked resolved in that version, and keeps its issue');
select t.ok((select line = 20 and dismissed_at is not null and resolved_at is null from code_findings where id = :'f2'), 'a dismissed one stays dismissed when its line moves');
select t.ok((select resolved_at is null from code_findings where id = :'f3'), 'a file that was not read again keeps its findings');
select t.ok((select resolved_at is null from code_findings where fingerprint = '4'), 'a failed package check resolves nothing');
set role service_role;
select start_code_check(:'p1', 'v3') ->> 'run' as r3 \gset
select save_code_check(:'r3', 'failed', 'Storage did not answer', '[]', '[]', '{}', '[]', false) \g /dev/null
reset role;
select t.ok((select count(*) = 1 from code_findings where project_id = :'p1' and resolved_at is not null) and (select files -> 'a.ts' is not null from code_check_files where project_id = :'p1'), 'a failed run changes no findings');
set role service_role;
select start_code_check(:'p1', 'v4') ->> 'run' as r4 \gset
select save_code_check(:'r4', 'done', null, '["a.ts"]', '["a.ts"]', '{"a.ts":{"h":"3"}}', jsonb_build_array(pg_temp.f('1', 'undefined-variable', 'a.ts', 5)), true) \g /dev/null
reset role;
select t.ok((select resolved_at is null and resolved_in is null and issue_id is not null from code_findings where id = :'f1'), 'a problem that comes back is open again');
select t.ok((select bool_and(resolved_in = 'v4') from code_findings where path in ('b.ts', 'package-lock.json')), 'findings go when their file or package does');

-- ---- Everyone else
set role authenticated;
select t.act_as('a2');
select t.ok((select count(*) = 5 from code_findings), 'planners read findings');
select t.act_as('a4');
select t.ok((select count(*) = 0 from code_findings) and (select count(*) = 0 from code_checks) and (select count(*) = 0 from finding_counts(:'p1')), 'a developer not on the project sees none');
select t.fails(format('select finding_to_issue(%L)', :'f3'), 'and cannot make an issue from one', '%not found%');
select t.fails(format('select dismiss_finding(%L, true)', :'f3'), 'or dismiss one', '%not found%');
select t.fails(format('select add_pasted_error(%L, ''m'', ''a.ts'', 1, null, ''v1'')', :'p1'), 'or add an error', '%not found%');
select t.act_as('a5');
select t.ok((select count(*) = 0 from code_findings), 'an outsider sees none');
set role anon;
select t.fails('select * from code_findings', 'nor does a signed-out visitor', '%permission denied%');
select t.fails(format('select finding_to_issue(%L)', :'f3'), 'who cannot make issues either', '%permission denied%');

set role authenticated;
select t.act_as('a1');
delete from issues where project_id = :'p1';
select t.ok((select issue_id is null from code_findings where id = :'f1'), 'deleting the issue keeps the finding');
delete from projects where id = :'p1';
reset role;
select t.ok((select count(*) = 0 from code_findings where project_id = :'p1') and (select count(*) = 0 from code_check_files where project_id = :'p1'), 'deleting a project deletes its findings');
\echo ALL CODE CHECK TESTS PASSED
