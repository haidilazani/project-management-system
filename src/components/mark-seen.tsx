"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Records the visit once the feed is on screen. Runs in the browser so a prefetch never counts as a visit. */
export function MarkSeen({ workspaceId, latest }: { workspaceId: string; latest?: string }) {
  useEffect(() => {
    const mark = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", mark);
      createClient()
        .rpc("mark_activity_seen", { ws: workspaceId })
        .then(({ error }) => error && console.error("Could not record the visit:", error.message));
    };
    document.addEventListener("visibilitychange", mark);
    mark();
    return () => document.removeEventListener("visibilitychange", mark);
  }, [workspaceId, latest]);

  return null;
}
