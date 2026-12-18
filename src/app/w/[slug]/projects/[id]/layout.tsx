import { TabLink } from "@/components/nav-link";
import { Badge } from "@/components/ui";
import { formatDate } from "@/lib/labels";
import { requireProject } from "@/lib/project";

export default async function ProjectLayout({ children, params }: LayoutProps<"/w/[slug]/projects/[id]">) {
  const { slug, id } = await params;
  const { project, base } = await requireProject(slug, id);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{project.name}</h1>
          <Badge value={project.phase} />
          <Badge value={project.health} />
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {project.client_name ?? "No client set"}
          {project.target_date && ` · Target ${formatDate(project.target_date)}`}
        </p>
      </div>
      <nav className="mb-6 flex gap-6 border-b border-zinc-200">
        <TabLink href={base} exact>
          Overview
        </TabLink>
        <TabLink href={`${base}/docs`}>Docs</TabLink>
        <TabLink href={`${base}/updates`}>Dev log</TabLink>
        <TabLink href={`${base}/issues`}>Issues</TabLink>
      </nav>
      {children}
    </div>
  );
}
