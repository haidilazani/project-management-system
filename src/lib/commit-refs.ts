const REF = "[A-Za-z][A-Za-z0-9]{1,9}-\\d{1,9}";
const CLOSES = new RegExp(`\\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?):?\\s+(${REF}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+)${REF})*)(?![\\w-])`, "gi");

/**
 * Tasks a commit message finishes: "fixes HR-12", "Closes HR-12, HR-13 and WEB-4".
 * A plain #12 is ignored, because it means an issue or pull request on GitHub.
 */
export function closedTasks(message: string): { code: string; number: number }[] {
  const found = new Map<string, { code: string; number: number }>();
  for (const [, refs] of message.matchAll(CLOSES)) {
    for (const ref of refs.match(new RegExp(REF, "g")) ?? []) {
      const [code, number] = ref.toUpperCase().split("-");
      found.set(`${code}-${Number(number)}`, { code, number: Number(number) });
    }
  }
  return [...found.values()].filter((t) => t.number <= 2147483647);
}
