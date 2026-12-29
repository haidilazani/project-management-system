import { createHash } from "node:crypto";
import { parseForESLint } from "@typescript-eslint/parser";
import globals from "globals";
import { mask, secretsIn } from "./secrets";

/** Reads one file and lists possible bugs. The code is parsed as text and never run. */

export type Rule =
  | "parse-error"
  | "merge-marker"
  | "ignored-error"
  | "unused-variable"
  | "undefined-variable"
  | "debug-line"
  | "secret"
  | "todo"
  | "vulnerable-package";
export type Finding = {
  rule: Rule;
  severity: 1 | 2 | 3;
  path: string;
  line: number | null;
  message: string;
  snippet: string | null;
  fingerprint: string;
};
export type Scan = {
  findings: Finding[];
  /** Names used but not defined in this file. They are findings unless another file provides them. */
  unresolved: { name: string; finding: Finding }[];
  /** Names this file adds for every other file, such as `declare global` or a plain browser script's functions. */
  provides: string[];
};

export const isCode = (path: string) => /\.[cm]?[jt]sx?$/.test(path);
const MAX_PER_FILE = 40;

const known = new Set(
  [globals.builtin, globals.browser, globals.node, globals.worker, globals.serviceworker, globals.jest, globals.mocha, globals.vitest, globals.commonjs]
    .flatMap((g) => Object.keys(g ?? {}))
    .concat("arguments", "React", "JSX", "NodeJS", "$", "jQuery", "Deno", "Bun", "EdgeRuntime"),
);

type Node = { type: string; range: [number, number]; loc: { start: { line: number } } } & Record<string, unknown>;
type Comment = { value: string; range: [number, number]; loc: { start: { line: number }; end: { line: number } } };

const isTest = (path: string) => /(^|\/)(tests?|__tests__|__mocks__|fixtures?|e2e|cypress)\/|\.(test|spec|stories)\.[^/]+$/i.test(path);
/** Places where printing to the console is the point. */
const isTool = (path: string) => /(^|\/)(scripts?|bin|tools?|cli)\/|(^|\/)[^/]*\.config\.[^/]+$|(^|\/)(gulp|grunt)file\./i.test(path);

export function scanFile(path: string, text: string): Scan {
  const lines = text.split(/\r?\n/);
  const scan: Scan = { findings: [], unresolved: [], provides: [] };
  // One very long line means the file was generated, and nobody fixes bugs in it by hand.
  if (/\.min\.[^/]+$/.test(path) || text.length / lines.length > 400) return scan;

  const seen = new Map<string, number>();
  const make = (rule: Rule, severity: 1 | 2 | 3, line: number, message: string, key?: string): Finding => {
    const snippet = mask((lines[line - 1] ?? "").trim()).slice(0, 200);
    const id = `${rule}|${path}|${key ?? snippet}`;
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    return {
      rule,
      severity,
      path,
      line,
      message: mask(message),
      snippet: snippet || null,
      fingerprint: createHash("sha256").update(`${id}|${nth}`).digest("hex"),
    };
  };
  const add = (...args: Parameters<typeof make>) => scan.findings.push(make(...args));

  const conflict = lines.findIndex((l) => /^<{7}( |$)/.test(l));
  if (conflict >= 0 && lines.slice(conflict).some((l) => /^>{7}( |$)/.test(l))) {
    add("merge-marker", 1, conflict + 1, "A merge conflict was left in this file.", "conflict");
  }
  if (/(^|\/)\.env(\.[^/]+)?$/.test(path) && !/\.(example|sample|template|dist)$/.test(path)) {
    const at = lines.findIndex((l) => /^\s*(export\s+)?\w+\s*=\s*\S/.test(l));
    // The line itself would show the value.
    if (at >= 0) scan.findings.push({ ...make("secret", 1, at + 1, "A .env file is stored with the code. Remove it and replace the keys in it.", "env-file"), snippet: null });
    return scan;
  }
  lines.forEach((l, i) => {
    if (l.length > 5000) return;
    for (const { name, severity, guess } of secretsIn(l)) {
      if (guess && isTest(path)) continue;
      add("secret", severity, i + 1, `This looks like a ${name}. Replace it, and keep the new one out of the code.`);
    }
  });

  if (isCode(path)) scanCode(path, text, scan, make);
  else if (!/\.(md|mdx|txt|json|ya?ml|lock|svg|html?)$/i.test(path)) {
    lines.forEach((l, i) => {
      const note = /(?:\/\/|#|\/\*|<!--|--|^\s*\*)\s*((?:TODO|FIXME)\b.{0,300})/.exec(l.slice(0, 2000));
      if (note) add("todo", 3, i + 1, tidy(note[1]));
    });
  }

  scan.findings.sort((a, b) => a.severity - b.severity || (a.line ?? 0) - (b.line ?? 0));
  scan.findings.length = Math.min(scan.findings.length, MAX_PER_FILE);
  scan.unresolved.length = Math.min(scan.unresolved.length, MAX_PER_FILE);
  return scan;
}

const tidy = (comment: string) => comment.replace(/\s*(\*\/|-->)\s*$/, "").trim().slice(0, 300);

function scanCode(path: string, text: string, scan: Scan, make: (...args: [Rule, 1 | 2 | 3, number, string, string?]) => Finding) {
  const add = (...args: Parameters<typeof make>) => scan.findings.push(make(...args));
  const isModule = /\.m[jt]s$/.test(path) || /^\s*(import\b\s*[\w{*"']|export\b)/m.test(text);
  const isCommonJs = !isModule && (/\.c[jt]s$/.test(path) || /\brequire\s*\(|\bmodule\.exports\b|\bexports\.\w/.test(text));
  /** A plain browser script shares its top-level names with every other script on the page. */
  const isPlainScript = !isModule && !isCommonJs;
  const isDeclaration = /\.d\.[cm]?ts$/.test(path);

  let parsed: ReturnType<typeof parseForESLint>;
  try {
    parsed = parseForESLint(text, {
      filePath: path.replace(/^.*\//, ""),
      range: true,
      loc: true,
      comment: true,
      sourceType: isModule ? "module" : "script",
      ecmaFeatures: { jsx: !/\.[cm]?ts$/.test(path), globalReturn: isCommonJs },
    });
  } catch (e) {
    const at = (e as { location?: { start?: { line?: number } } }).location?.start?.line;
    // Anything without a position is the parser giving up, not a mistake in the file.
    if (at) add("parse-error", 1, Math.min(at, text.split("\n").length), `This file can't be read as code: ${(e as Error).message}`, "parse");
    return;
  }

  const ast = parsed.ast as unknown as Node & { comments: Comment[] };
  const { visitorKeys, scopeManager } = parsed;
  const comments = ast.comments ?? [];

  // ---- Comments: notes, hidden errors, and what the author has already told ESLint to accept
  const accepted = new Set<number>();
  let acceptAll = false;
  const declared = new Set<string>();
  for (const c of comments) {
    const line = c.loc.start.line;
    if (/^\s*eslint-disable-next-line\b/.test(c.value)) accepted.add(c.loc.end.line + 1);
    else if (/^\s*eslint-disable-line\b/.test(c.value)) accepted.add(line);
    else if (/^\s*eslint-disable\b/.test(c.value)) acceptAll = true;
    const list = /^\s*globals?\s+([\w$:,\s]{1,2000})/.exec(c.value);
    if (list) for (const name of list[1].split(",")) declared.add(name.split(":")[0].trim());
    if (/^[\s*/]*@ts-(ignore|nocheck)\b/.test(c.value)) add("ignored-error", 3, line, "TypeScript errors are hidden here.");
    c.value.split("\n").forEach((l, i) => {
      const note = /^[\s*/]*((?:TODO|FIXME)\b.*)/.exec(l);
      if (note) add("todo", 3, line + i, tidy(note[1]));
    });
  }
  const ok = (line: number) => acceptAll || accepted.has(line);
  if (isDeclaration) {
    scan.provides = declarations(ast, isModule);
    return;
  }

  // ---- Structure
  const exported = new Set<unknown>();
  const skipUnused = new Set<unknown>();
  const inTypeof = new Set<unknown>();
  const ambient: [number, number][] = [];
  const windowNames: string[] = [];
  let hasJsx = false;
  const isEmpty = (block: Node | undefined) =>
    block?.type === "BlockStatement" &&
    (block.body as Node[]).length === 0 &&
    !comments.some((c) => c.range[0] >= block.range[0] && c.range[1] <= block.range[1]);

  const stack: Node[] = [ast];
  while (stack.length) {
    const node = stack.pop()!;
    const line = node.loc.start.line;
    switch (node.type) {
      case "CatchClause":
        if (isEmpty(node.body as Node)) add("ignored-error", 2, line, "An error is caught here and ignored.");
        break;
      case "DebuggerStatement":
        if (!ok(line)) add("debug-line", 2, line, "A debugger line was left in.");
        break;
      case "CallExpression": {
        const callee = node.callee as Node;
        const name = callee.type === "MemberExpression" && !callee.computed ? (callee.property as Node).name : null;
        const object = callee.type === "MemberExpression" ? (callee.object as Node) : null;
        const [first] = node.arguments as Node[];
        if (name === "catch" && /Function/.test(first?.type ?? "") && isEmpty(first.body as Node)) {
          add("ignored-error", 2, (callee.property as Node).loc.start.line, "An error is caught here and ignored.");
        }
        if (object?.name === "console" && /^(log|debug|trace|dir|table)$/.test(String(name)) && !isTool(path) && !isTest(path) && !ok(line)) {
          add("debug-line", 3, line, `A console.${name} line was left in.`);
        }
        break;
      }
      case "UnaryExpression":
        if (node.operator === "typeof") inTypeof.add(node.argument);
        break;
      case "AssignmentExpression": {
        const left = node.left as Node;
        if (left.type === "MemberExpression" && /^(window|globalThis|global|self)$/.test(String((left.object as Node).name)) && !left.computed) {
          windowNames.push(String((left.property as Node).name));
        }
        break;
      }
      case "ObjectPattern": {
        // `const { password, ...rest } = user` leaves something out on purpose.
        const parts = node.properties as Node[];
        if (parts.some((p) => p.type === "RestElement")) for (const p of parts) skipUnused.add(p.value);
        break;
      }
      case "ExportNamedDeclaration":
      case "ExportDefaultDeclaration": {
        const d = node.declaration as (Node & { declarations?: Node[] }) | null;
        exported.add(d);
        d?.declarations?.forEach((x) => exported.add(x));
        break;
      }
      case "JSXElement":
      case "JSXFragment":
        hasJsx = true;
        break;
    }
    if (node.declare) ambient.push(node.range);
    for (const key of visitorKeys[node.type] ?? []) {
      const child = node[key] as Node | (Node | null)[] | null | undefined;
      if (Array.isArray(child)) stack.push(...child.filter((c) => c !== null));
      else if (child?.type) stack.push(child);
    }
  }
  const inAmbient = (n: Node) => ambient.some(([a, b]) => n.range[0] >= a && n.range[1] <= b);

  // ---- Names
  const globalScope = scopeManager.globalScope!;
  for (const scope of scopeManager.scopes) {
    if (scope.type === "class" || scope.type === "function-expression-name" || (isPlainScript && scope === globalScope)) continue;
    for (const v of scope.variables) {
      const def = v.defs[0] as unknown as { type: string; node: Node; name: Node; parent?: Node } | undefined;
      if (!def || !/^(ImportBinding|Variable|FunctionName|ClassName)$/.test(def.type)) continue;
      if (v.name.startsWith("_") || (v.name === "React" && hasJsx) || skipUnused.has(def.name)) continue;
      if (v.defs.some((d) => exported.has(d.node)) || v.references.some((r) => r.isRead())) continue;
      const line = def.name.loc.start.line;
      if (ok(line) || inAmbient(def.name)) continue;
      add("unused-variable", 3, line, `${v.name} is ${def.type === "ImportBinding" ? "imported" : "defined"} but never used.`, v.name);
    }
  }

  const reported = new Set<string>();
  for (const ref of globalScope.through) {
    const { name } = ref.identifier as { name: string };
    const line = ref.identifier.loc.start.line;
    if (!ref.isValueReference || known.has(name) || declared.has(name) || reported.has(name)) continue;
    // In a plain script, assigning to a new name creates it.
    if (inTypeof.has(ref.identifier) || (isPlainScript && !ref.isRead())) continue;
    if (ok(line) || inAmbient(ref.identifier as unknown as Node)) continue;
    reported.add(name);
    scan.unresolved.push({ name, finding: make("undefined-variable", 1, line, `${name} is used but never defined or imported.`, name) });
  }

  scan.provides = [
    ...declarations(ast, isModule),
    ...windowNames,
    ...(isPlainScript
      ? [...globalScope.variables.filter((v) => v.defs.length).map((v) => v.name), ...globalScope.through.filter((r) => !r.isRead()).map((r) => String(r.identifier.name))]
      : []),
  ];
}

/** Names from `declare global { ... }`, or from top-level `declare` lines in a file that isn't a module. */
function declarations(ast: Node, isModule: boolean): string[] {
  const names: string[] = [];
  const read = (body: Node[]) => {
    for (const entry of body) {
      const n = (entry.type === "ExportNamedDeclaration" ? entry.declaration : entry) as (Node & { id?: Node; declarations?: { id: Node }[] }) | null;
      if (n?.declarations) for (const d of n.declarations) names.push(String(d.id.name));
      else if (n?.id?.name) names.push(String(n.id.name));
    }
  };
  for (const n of ast.body as Node[]) {
    if (n.type === "TSModuleDeclaration" && (n.kind === "global" || (n.id as Node)?.name === "global")) read(((n.body as Node)?.body as Node[]) ?? []);
    else if (!isModule && n.declare) read([n]);
  }
  return names;
}

/** Adds the unresolved names no other file provides. */
export function settle(scan: Scan, provided: Set<string>): Finding[] {
  return [...scan.findings, ...scan.unresolved.filter((u) => !provided.has(u.name)).map((u) => u.finding)];
}
