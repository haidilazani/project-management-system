"use client";

import Link from "next/link";
import { useActionState } from "react";
import { pasteErrorLog } from "@/app/actions/checks";
import { Button, ErrorNote, Field, inputClass } from "./ui";

export function ErrorLogForm({ slug, projectId }: { slug: string; projectId: string }) {
  const [result, action, pending] = useActionState(pasteErrorLog, {});
  return (
    <form action={action} className="space-y-3 p-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="project_id" value={projectId} />
      <Field label="Error log" hint="The file and line it points to are added to the list. The rest of the log isn't kept.">
        <textarea
          key={result.log ?? "empty"}
          name="log"
          rows={7}
          required
          maxLength={200_000}
          spellCheck={false}
          defaultValue={result.log}
          placeholder={"TypeError: x is not a function\n    at total (src/cart.ts:42:11)"}
          className={`${inputClass} font-mono sm:!text-xs`}
        />
      </Field>
      <ErrorNote message={result.error} />
      {result.places && (
        <div role="status" className="space-y-1 text-sm">
          {result.places.map((p) => (
            <p key={p.href}>
              <Link href={p.href} className="font-mono text-xs break-all underline decoration-edge underline-offset-4 hover:decoration-ink">
                {p.path}:{p.line}
              </Link>
            </p>
          ))}
        </div>
      )}
      <Button className="w-full" disabled={pending}>
        {pending ? "Looking" : "Find the line"}
      </Button>
    </form>
  );
}
