import { updateProject } from "@/app/actions/project";
import type { Project } from "@/lib/types";
import { Button } from "./ui";

/** Suggests marking the project at risk when a milestone is late. Health only changes if a manager agrees. */
export function AtRiskHint({ slug, project, late, canManage }: { slug: string; project: Project; late: number; canManage: boolean }) {
  if (!canManage || !late || project.health !== "on_track") return null;
  return (
    <form action={updateProject} className="flex flex-wrap items-center gap-3 rounded-control border border-signal/50 bg-well px-4 py-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="project_id" value={project.id} />
      <input type="hidden" name="health" value="at_risk" />
      <p className="flex-1 text-sm">
        {late === 1 ? "A milestone is" : `${late} milestones are`} late, but this project is still marked on track.
      </p>
      <Button tone="secondary">Mark project at risk</Button>
    </form>
  );
}
