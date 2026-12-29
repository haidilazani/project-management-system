import { LiveRefresh } from "@/components/live-refresh";
import { TabLink } from "@/components/nav-link";
import { ScrollRow } from "@/components/scroll-row";
import { Badge, PageTitle, PhaseTrack } from "@/components/ui";
import { formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";

export default async function ProjectLayout({ children, params }: LayoutProps<"/w/[slug]/projects/[id]">) {
  const { slug, id } = await params;
  const { project, workspace, base } = await requireProject(slug, id);

  return (
    <div>
      <LiveRefresh workspaceId={workspace.id} projectId={project.id} />
      <div className="mb-6">
        <PageTitle>{project.name}</PageTitle>
        <p className="mt-2 text-sm text-muted">
          {project.client_name ?? "No client set"}
          {project.target_date && `, due ${formatDate(project.target_date)}`}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <PhaseTrack phase={project.phase} />
          <Badge value={project.health} />
        </div>
      </div>
      <ScrollRow aria-label="Project" className="mb-4 gap-1 py-1 sm:mb-6 sm:-ml-4 sm:gap-4">
        <TabLink href={base} exact>
          Overview
        </TabLink>
        <TabLink href={`${base}/timeline`}>Timeline</TabLink>
        <TabLink href={`${base}/docs`}>Docs</TabLink>
        <TabLink href={`${base}/updates`}>Dev log</TabLink>
        <TabLink href={`${base}/code`}>Code</TabLink>
        <TabLink href={`${base}/issues`}>Issues</TabLink>
      </ScrollRow>
      {children}
    </div>
  );
}
