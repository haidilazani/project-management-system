# Project Management System (working name)

A multi-tenant project management app for software houses and agencies. Each company gets a workspace with its projects, documentation, dev log, issues, and a dashboard showing who is planning or building what.

Built with **Next.js 16** (App Router, server actions), **TypeScript**, **Tailwind CSS 4** and **Supabase** (Postgres, Auth, Storage, Realtime). Data separation between companies is enforced by Postgres row-level security.

## What's in version 1

- Email and password sign-up, sign-in, and a workspace setup step
- Roles: owner, planner, developer
- Projects created from templates (HR, website, POS, booking, mobile app, e-commerce, CRM, inventory, LMS, custom API, blank), each seeding starter documents
- Project phase (planning, building, testing, live) and health (on track, at risk, blocked)
- Project team, with each member's focus (planning, building, testing, idle)
- Documents (Markdown), dev log with links to issues, issues with comments, filters and per-project numbers
- Dashboard: phase counts, project cards with who's planning, building and testing, and a "who's doing what" list
- Team page: add members by email, change roles

Not yet: AI assistant, billing, client view, email invites, file upload UI (the table and storage bucket exist), live updates in the UI (Realtime is enabled on the tables).

## Getting started

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the migration.** Open the SQL editor and run `supabase/migrations/20261218000000_init.sql`. If you use the Supabase CLI, run `supabase link` and then `supabase db push`.
3. **Set the environment.** Copy `.env.example` to `.env.local` and fill in the project URL and publishable (anon) key from Settings > API.
4. **Auth settings.** In Authentication > URL Configuration, add `http://localhost:3000/auth/callback` as a redirect URL. For quick local testing you can turn off "Confirm email".
5. **Run it:**
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000, create an account, then create your workspace.

To add teammates, have them sign up first, then add them by email on the Team page.

## Project structure

```
src/
  app/
    actions/          server actions (auth, workspace, project, issue)
    login/            sign in and sign up
    onboarding/       create a workspace
    w/[slug]/         workspace: dashboard, team, projects
      projects/[id]/  overview, docs, dev log (updates), issues
  components/         UI pieces
  lib/                Supabase clients, auth helpers, templates, labels, types
  proxy.ts            refreshes the session and redirects signed-out users
supabase/
  migrations/         schema, triggers, RPCs, row-level security
  tests/              RLS smoke test for plain Postgres
```

## Data model

11 tables: `workspaces`, `profiles`, `workspace_members`, `projects`, `project_members`, `documents`, `dev_updates`, `issues`, `issue_comments`, `update_issue_links`, `attachments`. Every child table carries `workspace_id`, filled in automatically by a trigger from its parent. Issue numbers count up per project. See the system design doc for the ERD.

## Testing the security rules

With a local Postgres 15+:

```bash
psql -f supabase/tests/local_stub.sql
psql -f supabase/migrations/20261218000000_init.sql
psql -f supabase/tests/rls_test.sql
```

The test checks that an owner sees every project, a developer sees only their own projects, and an outsider sees nothing and can't write anything.

## Roadmap

1. Market research and MVP spec (done)
2. System design (done)
3. Core app (this codebase)
4. AI layer (Claude API: draft outlines, suggest next steps, summarise status), then billing, client view and launch
