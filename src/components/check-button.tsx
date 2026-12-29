"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestCheck } from "@/lib/checks/request";
import { Button } from "./ui";

export function CheckButton({ slug, projectId, running, children }: { slug: string; projectId: string; running: boolean; children: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error && (
        <p role="alert" className="text-xs text-signal">
          {error}
        </p>
      )}
      <Button
        tone="secondary"
        disabled={busy || running}
        onClick={async () => {
          setBusy(true);
          setError((await requestCheck(slug, projectId)).error);
          setBusy(false);
          router.refresh();
        }}
      >
        {busy || running ? "Checking" : children}
      </Button>
    </div>
  );
}
