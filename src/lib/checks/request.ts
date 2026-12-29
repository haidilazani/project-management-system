import type { CheckResult } from "./run";

/** Asks the server to check a project's current code. A large project takes several rounds. */
export async function requestCheck(slug: string, projectId: string): Promise<{ state?: CheckResult; error?: string }> {
  try {
    for (let round = 0; round < 10; round++) {
      const res = await fetch("/api/checks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, project_id: projectId }),
        keepalive: true, // carries on if this page is closed
      });
      const answer = (await res.json()) as { state?: CheckResult; error?: string };
      if (answer.state !== "partial") return answer;
    }
    return { state: "partial" };
  } catch {
    return { error: "The check couldn't start. Try again." };
  }
}
