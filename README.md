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

## Milestones and live timeline

- Milestones with a start date, due date and the original due date. Progress is closed tasks out of all tasks.
- Status follows the work: planned, in progress (first update), ready for review (all tasks closed), done (an owner or planner confirms).
- Dev updates have a headline the whole workspace sees, and can mention or finish tasks. Everything else stays with the project team, planners and owners.
- Timeline tab, "Right now" box on the project overview, and a "What's new" feed on the dashboard. Open pages refresh by themselves through Supabase Realtime.
- Each workspace has a timezone (Team page, Malaysia by default) that decides what "today" and "late" mean.

## Code uploads

- Attach files, a folder or a zip to a dev update, and say whether it's a few files or the whole project. Only the whole project can mark files as removed.
- `node_modules`, `.git`, build folders and `.env` files are skipped in the browser. Only new or changed contents are uploaded, straight to the private `code` bucket. Uploaded code is never run.
- Each upload makes a numbered version that can't be edited. Owners and planners can delete one. The Code tab has the latest files, each file's history and line-by-line changes.
- Limits: 10 MB a file, 200 MB an upload, 5000 files a project.

## GitHub

- Link one repo and its main branch to a project. While it's linked, the Code tab shows GitHub's files and uploads are off.
- Every push is recorded: who pushed, the commit messages, the files and their diffs.
- `fixes HR-12` in a commit on the main branch closes task 12 of the project with short code HR. `closes` and `resolves` work too, and so do lists: `fixes HR-12, HR-13`. A plain `#12` is ignored.
- Short codes are in the project settings. People set their GitHub username on the Team page, so their pushes carry their name here.

### Connecting GitHub

1. On GitHub, go to Settings > Developer settings > GitHub Apps > New GitHub App (or the same page of your organization).
2. Fill in, with your site's address in place of `https://your-site`:
   - Callback URL: `https://your-site/api/github/callback`
   - "Request user authorization (OAuth) during installation": off
   - Setup URL: `https://your-site/api/github/installed`, with "Redirect on update" on
   - Webhook: active, URL `https://your-site/api/github/webhook`, and a long random secret
   - Repository permissions: Contents, read-only. Nothing else.
   - Subscribe to events: Push
   - Where it can be installed: "Any account" if your repos are in more than one account or organization
3. Create the app, then make a client secret and a private key on its page.
4. Fill in the GitHub part of `.env.example` in your environment, and set `NEXT_PUBLIC_SITE_URL` to your site's address.
5. In a project, open Code > Link a GitHub repo.

GitHub has to reach the webhook URL, so pushes aren't recorded on `localhost` unless you use a tunnel.

## Possible bugs

- Every upload, and every push to the main branch, is checked on the server. Code is read as text and never run.
- JavaScript and TypeScript: files that can't be read, ignored errors, unused and undefined names, debug lines. All text files: exposed secrets, merge conflicts, TODO and FIXME.
- npm, yarn and pnpm lockfiles are looked up in the public [OSV database](https://osv.dev). Only package names and versions are sent. Packages with a private registry address in the lockfile are left out.
- Code > Possible bugs lists what was found. One click makes an issue or dismisses it. A finding is marked resolved when newer code no longer has it.
- Paste an error log there to find the file and line it points to.
- Only the project team, planners and owners see any of this. Secrets are cut down to their first four characters before they are saved.
- Needs `SUPABASE_SECRET_KEY`, also without GitHub.

Not yet: AI assistant, billing, client view, email invites, attachments on issues and documents (the table and storage bucket exist).

## Getting started

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the migrations.** Open the SQL editor and run the files in `supabase/migrations/` in order. If you use the Supabase CLI, run `supabase link` and then `supabase db push`.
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

24 tables: `workspaces`, `profiles`, `workspace_members`, `projects`, `project_members`, `documents`, `dev_updates`, `issues`, `issue_comments`, `update_issue_links`, `attachments`, `milestones`, `activity_events` (written only by triggers), `activity_reads`, `code_versions`, `code_files`, `project_repos`, `code_pushes`, `code_commits`, `code_push_files`, `commit_issue_links`, `code_checks`, `code_check_files` (server only), `code_findings`. Every child table carries `workspace_id`, filled in automatically by a trigger from its parent. Issue numbers count up per project. See the system design doc for the ERD.

## Testing the security rules

With a local Postgres 15+ installed:

```bash
supabase/tests/run.sh
```

It starts a throwaway database, applies the migrations over version 1 data, and removes it afterwards. The test checks that an owner sees every project, a developer sees only their own projects, and an outsider sees nothing and can't write anything.

## Roadmap

1. Market research and MVP spec (done)
2. System design (done)
3. Core app (this codebase)
4. AI layer (Claude API: draft outlines, suggest next steps, summarise status), then billing, client view and launch
