export type Role = "owner" | "planner" | "developer";
export type Phase = "planning" | "building" | "testing" | "live";
export type Health = "on_track" | "at_risk" | "blocked";
export type Focus = "planning" | "building" | "testing" | "idle";
export type IssueType = "bug" | "fix" | "error" | "task";
export type IssueStatus = "open" | "in_progress" | "in_review" | "closed";
export type MilestoneStatus = "planned" | "in_progress" | "ready_for_review" | "done";
export type LinkKind = "mentions" | "finishes";
export type Priority = "low" | "medium" | "high" | "urgent";

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  timezone: string;
}

export interface Project {
  id: string;
  workspace_id: string;
  name: string;
  code: string;
  client_name: string | null;
  template_type: string;
  phase: Phase;
  health: Health;
  owner_id: string | null;
  start_date: string | null;
  target_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  focus: Focus;
  profiles?: Profile | null;
}

export interface DocumentRow {
  id: string;
  project_id: string;
  title: string;
  section: string | null;
  content: { text?: string };
  position: number;
  updated_at: string;
}

export interface DevUpdate {
  id: string;
  project_id: string;
  author_id: string | null;
  milestone_id: string | null;
  headline: string | null;
  body: string;
  update_date: string;
  created_at: string;
  profiles?: Profile | null;
}

export interface Issue {
  id: string;
  project_id: string;
  milestone_id: string | null;
  number: number;
  title: string;
  description: string | null;
  type: IssueType;
  status: IssueStatus;
  priority: Priority;
  assignee_id: string | null;
  reporter_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Milestone {
  id: string;
  project_id: string;
  title: string;
  owner_id: string | null;
  start_date: string;
  due_date: string;
  original_due_date: string;
  status: MilestoneStatus;
  completed_date: string | null;
  owner: Profile | null;
  issues: { status: IssueStatus }[];
}

export interface ActivityEvent {
  id: string;
  project_id: string;
  kind:
    | "update_posted"
    | "task_closed"
    | "task_reopened"
    | "milestone_created"
    | "milestone_started"
    | "milestone_ready"
    | "milestone_done"
    | "milestone_reopened"
    | "milestone_due_moved"
    | "code_uploaded"
    | "code_pushed";
  project_name: string;
  milestone_title: string | null;
  headline: string | null;
  issue_number: number | null;
  actor_name: string | null;
  projects: { code: string } | null;
  created_at: string;
  profiles: Profile | null;
}

export interface IssueComment {
  id: string;
  issue_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  profiles?: Profile | null;
}
