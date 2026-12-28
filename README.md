<div align="center">

# Project Management System

**One workspace for a software agency: projects, documents, dev log, issues, and who is working on what.**

<p>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js%2016-000000?style=flat-square&logo=nextdotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS%204-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-1F9D6B?style=flat-square&logo=supabase&logoColor=white">
</p>

<img src="docs/screenshots/dashboard.jpg" alt="Dashboard with project counts by phase, open issues, and a card for each project" width="900">

</div>

> The screenshots use made-up sample data.

## Why it is interesting

- **Companies are kept apart by the database.** Every table is covered by Postgres row-level security, so a missed check in the app code does not expose another company's data.
- **Clients cannot spoof ownership.** Each child row takes its `workspace_id` from its parent through a trigger, never from the request.
- **Security rules have a test.** It signs in as an owner, a developer and an outsider, and checks what each one can see and write.

## Features

| Area | What you can do |
|---|---|
| **Workspaces** | Sign up, create a company workspace, add teammates by email, set roles (owner, planner, developer) |
| **Projects** | Start from one of 11 templates such as HR, POS, booking or CRM, each with starter documents |
| **Status** | Track phase (planning, building, testing, live) and health (on track, at risk, blocked) |
| **Issues** | Numbered per project, with type, priority, status, assignee, comments and filters |
| **Docs and dev log** | Write Markdown documents and daily updates, and link updates to issues |
| **Dashboard** | See counts by phase, open issues, and who is planning, building or testing each project |

<div align="center">
<img src="docs/screenshots/issues.jpg" alt="Issue list for one project, with priority, status and assignee" width="820">
</div>

## Getting started

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the migration.** Paste `supabase/migrations/20261218000000_init.sql` into the SQL editor, or use `supabase link` and `supabase db push`.
3. **Add your settings.** Create `.env.local` with the values from Settings > API:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```
4. **Allow the redirect.** In Authentication > URL Configuration, add `http://localhost:3000/auth/callback`. For quick local testing you can turn off "Confirm email".
5. **Run it:**
   ```bash
   npm install
   npm run dev
   ```

Open http://localhost:3000, create an account, then create your workspace. Teammates need to sign up before you can add them on the Team page.

<details>
<summary><b>Project structure</b></summary>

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

</details>

<details>
<summary><b>Data model</b></summary>

11 tables: `workspaces`, `profiles`, `workspace_members`, `projects`, `project_members`, `documents`, `dev_updates`, `issues`, `issue_comments`, `update_issue_links`, `attachments`. Every child table carries `workspace_id`, filled in automatically by a trigger from its parent. Issue numbers count up per project.

</details>

## Testing the security rules

With a local Postgres 15+:

```bash
psql -f supabase/tests/local_stub.sql
psql -f supabase/migrations/20261218000000_init.sql
psql -f supabase/tests/rls_test.sql
```

The test checks that an owner sees every project, a developer sees only their own projects, and an outsider sees nothing and can't write anything.

## Status

The core app works. Not built yet: AI assistant, billing, client view, email invites, file upload screen (the table and storage bucket exist) and live updates in the UI (Realtime is enabled on the tables).

---

<div align="center">

Built by **Aidil Azani** in Kuala Lumpur · [Portfolio](https://aidilazani.netlify.app) · [LinkedIn](https://linkedin.com/in/azuhaidilazani) · [More projects](https://github.com/haidilazani)

</div>
