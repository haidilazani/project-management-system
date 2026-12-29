"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

type Watch = { event: "*" | "INSERT" | "UPDATE"; table: string; filter: string };

/**
 * Re-renders the page's server components when watched rows change. Row-level security decides which
 * changes reach this browser; the payload is only a signal, the data comes from the normal queries.
 */
export function LiveRefresh({ workspaceId, projectId }: { workspaceId: string; projectId?: string }) {
  const router = useRouter();

  useEffect(() => {
    const scope = projectId ? `project_id=eq.${projectId}` : `workspace_id=eq.${workspaceId}`;
    const watches: Watch[] = [
      { event: "INSERT", table: "activity_events", filter: scope },
      { event: "*", table: "issues", filter: scope },
      { event: "UPDATE", table: "projects", filter: projectId ? `id=eq.${projectId}` : scope },
      ...(projectId ? ["milestones", "code_checks"].map((table) => ({ event: "*" as const, table, filter: scope })) : []),
    ];

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hiddenAt = 0;
    let stopped = false;
    // One update can change several rows, so wait for them to settle.
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300);
    };
    // Browsers can pause a background tab's connection without closing it.
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) refresh();
    };

    const channel = supabase.channel(`live:${projectId ?? workspaceId}:${crypto.randomUUID()}`);
    for (const { event, table, filter } of watches) {
      // The overloads want a literal event, which a list can't give.
      channel.on("postgres_changes", { event: event as "*", schema: "public", table, filter }, refresh);
    }
    // The session token must be set before joining, or the channel joins signed out and gets nothing.
    supabase.realtime.setAuth().then(() => {
      if (stopped) return;
      // Runs on the first connection and every reconnection: pick up whatever happened in between.
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      supabase.removeChannel(channel);
    };
  }, [router, workspaceId, projectId]);

  return null;
}
