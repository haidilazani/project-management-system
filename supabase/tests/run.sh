#!/usr/bin/env bash
# Runs the database tests on a throwaway local Postgres 15+. Never touches a real database.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=$(mktemp -d /tmp/pms-test.XXXXXX)
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
run() { PGOPTIONS='-c client_min_messages=notice' psql -h "$dir" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
run -f tests/local_stub.sql
run -f migrations/20261218000000_init.sql
run -f tests/seed_before_milestones.sql
for m in migrations/*.sql; do [[ $m == *_init.sql ]] || run -f "$m"; done
echo "== milestones"
run -At -f tests/milestones_test.sql 2>&1 | sed 's/^psql:.*NOTICE:  //' | grep -v '^$'
echo "== code versions"
run -At -f tests/code_test.sql 2>&1 | sed 's/^psql:.*NOTICE:  //' | grep -v '^$'
echo "== github"
run -At -f tests/github_test.sql 2>&1 | sed 's/^psql:.*NOTICE:  //' | grep -v '^$'
echo "== code checks"
run -At -f tests/checks_test.sql 2>&1 | sed 's/^psql:.*NOTICE:  //' | grep -v '^$'
echo "== version 1 smoke test (lines marked 'expect error' should fail)"
run -At -f tests/rls_test.sql 2>&1
