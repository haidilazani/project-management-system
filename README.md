<div align="center">

# Project Management System

**One workspace for a software agency: projects, milestones, documents, dev log, code, issues, and who is working on what. On desktop and phone.**

<p>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js%2016-000000?style=flat-square&logo=nextdotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS%204-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-1F9D6B?style=flat-square&logo=supabase&logoColor=white">
</p>

<img src="docs/screenshots/dashboard.jpg" alt="Dashboard with project and issue counts, and a feed of recent activity" width="900">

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
| **Milestones** | Plan on a timeline, with progress worked out from closed tasks and late work marked |
| **Code** | Attach files to an update or link a GitHub repo, then browse files, history and diffs |
| **Possible bugs** | Every upload and push to the main branch is checked for errors, exposed secrets and vulnerable packages |
| **Dashboard** | See what's new, issues opened and closed, and who is planning, building or testing each project |
| **Live pages** | Open pages refresh by themselves when the team changes something |
| **Phones** | Every page fits small screens, with large tap targets and shortcuts to forms |

<div align="center">
<img src="docs/screenshots/issues.jpg" alt="Issue list for one project, with priority, status and assignee" width="820">

<img src="docs/screenshots/timeline.jpg" alt="Milestones as bars on a timeline, with one running late" width="820">
</div>

### On a phone

<div align="center">
<img src="docs/screenshots/phone-dashboard.jpg" alt="Dashboard on a phone" width="260">
<img src="docs/screenshots/phone-issues.jpg" alt="Issue list on a phone" width="260">
<img src="docs/screenshots/phone-timeline.jpg" alt="Milestone timeline on a phone" width="260">
</div>

## How it works

<details>
<summary><b>Milestones and live timeline</b></summary>

- Milestones with a start date, due date and the original due date. Progress is closed tasks out of all tasks.
- Status follows the work: planned, in progress (first update), ready for review (all tasks closed), done (an owner or planner confirms).
- Dev updates have a headline the whole workspace sees, and can mention or finish tasks. Everything else stays with the project team, planners and owners.
- Timeline tab, "Right now" box on the project overview, and a "What's new" feed on the dashboard. Open pages refresh by themselves through Supabase Realtime.
- Each workspace has a timezone (Team page, Malaysia by default) that decides what "today" and "late" mean.

</details>

<details>
<summary><b>Code uploads</b></summary>

- Attach files, a folder or a zip to a dev update, and say whether it's a few files or the whole project. Only the whole project can mark files as removed.
- `node_modules`, `.git`, build folders and `.env` files are skipped in the browser. Only new or changed contents are uploaded, straight to the private `code` bucket. Uploaded code is never run.
- Each upload makes a numbered version that can't be edited. Owners and planners can delete one. The Code tab has the latest files, each file's history and line-by-line changes.
- Limits: 10 MB a file, 200 MB an upload, 5000 files a project.

</details>

<details>
<summary><b>GitHub</b></summary>

- Link one repo and its main branch to a project. While it's linked, the Code tab shows GitHub's files and uploads are off.
- Every push is recorded: who pushed, the commit messages, the files and their diffs.
- `fixes HR-12` in a commit on the main branch closes task 12 of the project with short code HR. `closes` and `resolves` work too, and so do lists: `fixes HR-12, HR-13`. A plain `#12` is ignored.
- Short codes are in the project settings. People set their GitHub username on the Team page, so their pushes carry their name here.

</details>

<details>
<summary><b>Possible bugs</b></summary>

- Every upload, and every push to the main branch, is checked on the server. Code is read as text and never run.
- JavaScript and TypeScript: files that can't be read, ignored errors, unused and undefined names, debug lines. All text files: exposed secrets, merge conflicts, TODO and FIXME.
- npm, yarn and pnpm lockfiles are looked up in the public [OSV database](https://osv.dev). Only package names and versions are sent. Packages with a private registry address in the lockfile are left out.
- Code > Possible bugs lists what was found. One click makes an issue or dismisses it. A finding is marked resolved when newer code no longer has it.
- Paste an error log there to find the file and line it points to.
- Only the project team, planners and owners see any of this. Secrets are cut down to their first four characters before they are saved.
- Needs `SUPABASE_SECRET_KEY`, also without GitHub.

</details>

## Getting started

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the migrations.** Run the files in `supabase/migrations/` in order in the SQL editor, or use `supabase link` and `supabase db push`.
3. **Add your settings.** Copy `.env.example` to `.env.local` and fill in the project URL and publishable key from Settings > API. Checking code for possible bugs also needs `SUPABASE_SECRET_KEY`. Keep that one on the server.
4. **Allow the redirect.** In Authentication > URL Configuration, add `http://localhost:3000/auth/callback`. For quick local testing you can turn off "Confirm email".
5. **Run it:**
   ```bash
   npm install
   npm run dev
   ```

Open http://localhost:3000, create an account, then create your workspace. Teammates need to sign up before you can add them on the Team page.

### Connecting GitHub (optional)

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

<details>
<summary><b>Project structure</b></summary>

```
src/
  app/
    actions/          server actions
    api/              GitHub webhook and connection, code checks
    login/            sign in and sign up
    onboarding/       create a workspace
    w/[slug]/         workspace: dashboard, team, projects
      projects/[id]/  overview, timeline, docs, dev log, code, issues
  components/         UI pieces
  lib/                Supabase clients, auth helpers, code checks, templates, types
  proxy.ts            refreshes the session and redirects signed-out users
supabase/
  migrations/         schema, triggers, RPCs, row-level security
  tests/              database tests for plain Postgres
tests/                code checker tests
```

</details>

<details>
<summary><b>Data model</b></summary>

24 tables: `workspaces`, `profiles`, `workspace_members`, `projects`, `project_members`, `documents`, `dev_updates`, `issues`, `issue_comments`, `update_issue_links`, `attachments`, `milestones`, `activity_events` (written only by triggers), `activity_reads`, `code_versions`, `code_files`, `project_repos`, `code_pushes`, `code_commits`, `code_push_files`, `commit_issue_links`, `code_checks`, `code_check_files` (server only), `code_findings`. Every child table carries `workspace_id`, filled in automatically by a trigger from its parent. Issue numbers count up per project.

</details>

## Testing

```bash
npm test                # code checker
supabase/tests/run.sh   # database, needs Postgres 15+ installed
```

The database run starts a throwaway Postgres, applies every migration and removes it afterwards. It checks, among other things, that an owner sees every project, a developer sees only their own projects, and an outsider sees nothing and can't write anything.

## Status

The core app works. Not built yet: AI assistant, billing, client view, email invites, and attachments on issues and documents (the table and storage bucket exist).

---

<div align="center">

Built by **Aidil Azani** in Kuala Lumpur · [Portfolio](https://aidilazani.netlify.app) · [LinkedIn](https://linkedin.com/in/azuhaidilazani) · [More projects](https://github.com/haidilazani)

</div>
