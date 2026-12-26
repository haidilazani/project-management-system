"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (v: string) => (v === "" ? null : v);

function fields(formData: FormData) {
  return {
    title: s(formData, "title"),
    owner_id: orNull(s(formData, "owner_id")),
    start_date: s(formData, "start_date"),
    due_date: s(formData, "due_date"),
  };
}

function problem(f: ReturnType<typeof fields>) {
  if (!f.title) return "Title is required.";
  if (!f.start_date || !f.due_date) return "Set a start date and a due date.";
  if (f.start_date > f.due_date) return "The due date must be on or after the start date.";
  return null;
}

const timeline = (formData: FormData) => `/w/${s(formData, "slug")}/projects/${s(formData, "project_id")}/timeline`;

function finish(formData: FormData, error?: string | null): never {
  if (error) redirect(`${timeline(formData)}?error=${encodeURIComponent(error)}`);
  revalidatePath(`/w/${s(formData, "slug")}`, "layout");
  redirect(timeline(formData));
}

export async function createMilestone(formData: FormData) {
  const { supabase } = await requireWorkspace(s(formData, "slug"));
  const f = fields(formData);
  const invalid = problem(f);
  if (invalid) finish(formData, invalid);
  const { error } = await supabase
    .from("milestones")
    .insert({ ...f, project_id: s(formData, "project_id"), original_due_date: f.due_date });
  finish(formData, error?.message);
}

/** Row-level security skips rows the caller can't change without an error, so check that one came back. */
const missed = "Only owners and planners can change milestones.";

export async function updateMilestone(formData: FormData) {
  const { supabase } = await requireWorkspace(s(formData, "slug"));
  const f = fields(formData);
  const invalid = problem(f);
  if (invalid) finish(formData, invalid);
  const { data, error } = await supabase.from("milestones").update(f).eq("id", s(formData, "milestone_id")).select("id");
  finish(formData, error?.message ?? (data?.length ? null : missed));
}

/** Confirms a milestone as done, or reopens it. Every other status follows from its tasks. */
export async function setMilestoneDone(formData: FormData) {
  const { supabase } = await requireWorkspace(s(formData, "slug"));
  const status = s(formData, "done") === "1" ? "done" : "in_progress";
  const { data, error } = await supabase
    .from("milestones")
    .update({ status })
    .eq("id", s(formData, "milestone_id"))
    .select("id");
  finish(formData, error?.message ?? (data?.length ? null : missed));
}

export async function deleteMilestone(formData: FormData) {
  const { supabase } = await requireWorkspace(s(formData, "slug"));
  const { data, error } = await supabase.from("milestones").delete().eq("id", s(formData, "milestone_id")).select("id");
  finish(formData, error?.message ?? (data?.length ? null : missed));
}
