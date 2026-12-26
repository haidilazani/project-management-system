-- Code versions and their RLS. Runs after milestones_test.sql (uses its t.* helpers and people a1 to a5).
\set ON_ERROR_STOP 1
\set A '\'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\''
\set B '\'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\''
\set C '\'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc\''
reset role;
create function t.f(variadic kv text[]) returns jsonb language sql as $$ -- path, hash letter, ...
  select jsonb_agg(jsonb_build_object('path', kv[i], 'sha256', repeat(kv[i + 1], 64))) from generate_series(1, array_length(kv, 1), 2) i $$;
create function t.up(pid uuid, scope text, files jsonb) returns int language sql as $$
  select post_update_with_code(pid, null, 'h', 'b', '2026-12-10', '{}', '{}', scope, files) $$;

set role authenticated;
select t.act_as('a1');
select create_workspace('Code', 'code-ws') as ws \gset
select add_workspace_member(:'ws', 'm2@x.com', 'planner'), add_workspace_member(:'ws', 'm3@x.com', 'developer'), add_workspace_member(:'ws', 'm4@x.com', 'developer') \g /dev/null
insert into projects (workspace_id, name) values (:'ws', 'C1') returning id as p1 \gset
insert into projects (workspace_id, name) values (:'ws', 'C2') returning id as p2 \gset
insert into project_members (project_id, user_id) values (:'p1', '00000000-0000-0000-0000-0000000000a3');

-- ---- Team developer uploads
select t.act_as('a3');
insert into storage.objects (bucket_id, name, metadata) select 'code', :'p1' || '/' || h, '{"size": 7}' from unnest(array[:A, :B]) h;
select t.fails(format('insert into storage.objects (bucket_id, name) values (''code'', %L)', :'p2' || '/' || :A), 'cannot upload into a project they are not on', '%row-level security%');
select t.fails(format('insert into storage.objects (bucket_id, name) values (''code'', %L)', :'p1' || '/evil.html'), 'only hash-named files are stored', '%row-level security%');
select t.ok(t.rows('update storage.objects set metadata = ''{}'' where bucket_id = ''code''') = 0, 'stored files cannot be overwritten');
select t.ok(missing_code_blobs(:'p1', array[:A, :C]) = array[:C], 'only new contents need uploading');

select t.fails(format('select t.up(%L, ''whole'', t.f(''a.ts'', ''c''))', :'p1'), 'a version needs every file in storage', '%did not finish%');
select t.fails(format('select t.up(%L, null, t.f(''a.ts'', ''a''))', :'p1'), 'scope is required', '%few files or the whole%');
select t.fails(format('select t.up(%L, ''whole'', ''[]'')', :'p1'), 'an empty upload is refused', '%no files%');
select t.fails(format('select t.up(%L, ''few'', t.f(%L, ''a''))', :'p1', p), 'refuses ' || p, '%can''t be uploaded%')
  from unnest(array['../a', '/etc/passwd', 'a//b', 'a/./b', 'a\b', 'dir/', '.env', 'app/.env.local', 'node_modules/x.js', 'app/node_modules/x.js', '.git/config']) p;
select t.ok((select count(*) = 0 from dev_updates where project_id = :'p1'), 'a failed upload posts no update');

select t.ok(t.up(:'p1', 'whole', t.f('src/a.ts', 'a', 'src/b.ts', 'b', '.gitignore', 'a')) = 1, 'first upload is version 1');
select t.ok((select added = 3 and file_count = 3 and author_id = auth.uid() and workspace_id = :'ws' and dev_update_id is not null from code_versions where number = 1), 'version records its counts, author and update');
select t.ok((select bool_and(size_bytes = 7) from code_files), 'sizes come from storage');
insert into storage.objects (bucket_id, name) values ('code', :'p1' || '/' || :C);
select t.ok(t.up(:'p1', 'few', t.f('src/a.ts', 'c')) = 2, 'second upload is version 2');
select t.ok((select added = 0 and modified = 1 and removed = 0 and file_count = 3 from code_versions where number = 2), 'a few files change only themselves and remove nothing');
select t.ok(t.up(:'p1', 'few', t.f('src/a.ts', 'c')) is null and (select count(*) = 2 from code_versions), 'nothing changed: no new version');
select t.ok(t.up(:'p1', 'whole', t.f('src/a.ts', 'c', 'new.ts', 'b')) = 3, 'numbers have no gap after an unchanged upload');
select t.ok((select added = 1 and modified = 0 and removed = 2 and file_count = 2 from code_versions where number = 3), 'the whole project marks missing files as removed');
select t.ok(code_manifest(:'p1') ? 'new.ts' and not code_manifest(:'p1') ? 'src/b.ts' and code_manifest(:'p1', 1) ? 'src/b.ts', 'latest and older files are both readable');
select t.ok((select string_agg(c ->> 'change', ',') = 'removed,added,removed' from jsonb_array_elements(code_changes(:'p1', 3)) c), 'changes list what a version did');
select t.ok((select string_agg((h ->> 'number') || (h ->> 'change'), ',') = '3removed,1added' from jsonb_array_elements(code_file_history(:'p1', 'src/b.ts')) h), 'file history lists only versions that touched it');
select t.ok((select count(*) = 3 and bool_and(audience = 'team') from activity_events where kind = 'code_uploaded'), 'uploads are team-only events');
update dev_updates set headline = 'changed' where project_id = :'p1';
select t.ok((select bool_and(audience = 'team' and headline like 'Version %') from activity_events where kind = 'code_uploaded'), 'editing the update does not make its code public');

select t.fails('update code_versions set number = 9', 'versions cannot be edited', '%permission denied%');
select t.fails('update code_files set path = ''x''', 'version files cannot be edited', '%permission denied%');
select t.fails('delete from code_files', 'version files cannot be deleted one by one', '%permission denied%');
select t.fails(format('insert into code_versions (workspace_id, project_id, number, scope) values (%L, %L, 9, ''few'')', :'ws', :'p1'), 'versions cannot be written directly', '%permission denied%');
select t.ok(t.rows('delete from code_versions') = 0, 'developer cannot delete versions');
select t.ok(t.rows('delete from storage.objects where bucket_id = ''code''') = 0, 'developer cannot delete stored files');

-- ---- Planner
select t.act_as('a2');
select id as devs_update from dev_updates where project_id = :'p1' limit 1 \gset
select t.fails(format('select create_code_version(%L, %L, ''few'', t.f(''x.ts'', ''a''))', :'p1', :'devs_update'), 'code goes only on your own update', '%your own update%');
delete from code_versions where project_id = :'p1' and number = 2;
select t.ok((select added = 1 and modified = 1 and removed = 2 from code_versions where number = 3), 'deleting a version recounts the next one');
select t.ok(code_manifest(:'p1') ? 'src/a.ts', 'deleting an older version keeps the latest files');
select t.ok(t.rows('delete from storage.objects where bucket_id = ''code''') = 0, 'files used by any version cannot be deleted');
delete from code_versions where project_id = :'p1' and number = 3;
select t.ok(t.rows('delete from storage.objects where bucket_id = ''code''') = 1, 'files no version uses can be deleted');
select t.ok(t.up(:'p1', 'few', t.f('later.ts', 'b')) = 4, 'a deleted number is never reused');

-- ---- Everyone else
select t.act_as('a4');
select t.ok((select count(*) = 0 from code_versions) and (select count(*) = 0 from code_files) and (select count(*) = 0 from storage.objects where bucket_id = 'code'), 'developer not on the project sees no code');
select t.ok(code_manifest(:'p1') = '{}' and code_changes(:'p1', 1) = '[]' and code_file_history(:'p1', 'src/a.ts') = '[]', 'nor through the functions');
select t.ok((select count(*) = 0 from activity_events where kind = 'code_uploaded'), 'nor that code was uploaded');
select t.fails(format('select missing_code_blobs(%L, array[%L])', :'p1', :A), 'nor whether a file exists', '%not found%');
select t.fails(format('select t.up(%L, ''few'', t.f(''a.ts'', ''a''))', :'p1'), 'nor upload to it', '%row-level security%');
select t.act_as('a5');
select t.ok((select count(*) = 0 from code_versions) and (select count(*) = 0 from storage.objects where bucket_id = 'code'), 'outsider sees no code');
set role anon;
select t.fails('select * from code_files', 'signed-out visitor cannot read code', '%permission denied%');
select t.fails(format('select code_manifest(%L)', :'p1'), 'signed-out visitor cannot call code functions', '%permission denied%');

set role authenticated;
select t.act_as('a1');
delete from workspace_members where workspace_id = :'ws' and user_id = '00000000-0000-0000-0000-0000000000a3';
select t.act_as('a3');
select t.ok((select count(*) = 0 from code_files) and (select count(*) = 0 from storage.objects where bucket_id = 'code'), 'someone removed from the workspace loses the code');
select t.act_as('a1');
delete from dev_updates where project_id = :'p1';
select t.ok((select count(*) = 2 and bool_and(dev_update_id is null) from code_versions), 'deleting an update keeps its version');
delete from projects where id = :'p1';
select t.ok((select count(*) = 0 from code_versions) and (select count(*) = 0 from code_files), 'deleting a project deletes its versions');
\echo ALL CODE CHECKS PASSED
