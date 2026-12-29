// The code checker, against code with known mistakes. Run with: npm test
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

// The app's imports leave out ".ts".
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (e) {
      if (!specifier.startsWith(".")) throw e;
      return next(`${specifier}.ts`, context);
    }
  },
});

const asked = [];
const advisories = {
  "GHSA-high": { id: "GHSA-high", summary: "Bad thing", database_specific: { severity: "HIGH" }, affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] },
  "GHSA-low": { id: "GHSA-low", database_specific: { severity: "LOW" }, affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.19" }, { introduced: "5.0.0" }, { fixed: "5.0.1" }] }] }] },
  "GHSA-gone": { id: "GHSA-gone", withdrawn: "2025-01-01T00:00:00Z" },
};
const server = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  asked.push({ url: req.url, body, agent: req.headers["user-agent"] });
  const reply = req.url === "/v1/querybatch"
    ? { results: JSON.parse(body).queries.map((q) => (q.package.name === "lodash" ? { vulns: [{ id: "GHSA-low" }, { id: "GHSA-high" }] } : q.package.name === "old" ? { vulns: [{ id: "GHSA-gone" }] } : {})) }
    : advisories[req.url.split("/").pop()];
  res.end(JSON.stringify(reply));
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
process.env.OSV_API_URL = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

const { scanFile, settle } = await import("../src/lib/checks/scan.ts");
const { secretsIn, mask } = await import("../src/lib/checks/secrets.ts");
const { installed, vulnerablePackages } = await import("../src/lib/checks/packages.ts");
const { readErrorLog } = await import("../src/lib/checks/error-log.ts");

const scan = (path, text, provided = []) => settle(scanFile(path, text), new Set(provided)).map((f) => `${f.rule}:${f.line}`).sort();
// Built from pieces so this file doesn't look like it holds a key.
const KEY = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");

test("finds each kind of mistake, on its line", () => {
  assert.deepEqual(scan("a.ts", "export const x = ;\n"), ["parse-error:1"]);
  assert.deepEqual(scan("a.js", "function a() {\n"), ["parse-error:2"]);
  assert.ok(scan("a.ts", "let a;\n<<<<<<< HEAD\na = 1;\n=======\na = 2;\n>>>>>>> other\n").includes("merge-marker:2"));
  assert.deepEqual(scan("a.ts", "export function f() {\n  try { f(); } catch {}\n  f().catch(() => {});\n}\n"), ["ignored-error:2", "ignored-error:3"]);
  assert.deepEqual(scan("a.ts", 'import { a, b } from "x";\nexport const c = a;\nconst d = 1;\n'), ["unused-variable:1", "unused-variable:3"]);
  assert.deepEqual(scan("a.tsx", "export const A = () => <Missing a={gone} />;\n"), ["undefined-variable:1", "undefined-variable:1"]);
  assert.deepEqual(scan("a.ts", "export const a = 1;\nconsole.log(a);\ndebugger;\n"), ["debug-line:2", "debug-line:3"]);
  assert.deepEqual(scan("a.ts", "// TODO: finish\n/*\n * FIXME later\n */\nexport {};\n"), ["todo:1", "todo:3"]);
  assert.deepEqual(scan("a.css", "/* TODO: tidy */\n"), ["todo:1"]);
  assert.deepEqual(scan("a.ts", "// @ts-ignore\nexport const a = 1;\n"), ["ignored-error:1"]);
});

test("stays quiet about code that is fine", () => {
  const fine = {
    "a.ts": 'import type { T } from "x";\nexport const a = (_unused: number, b: T) => { try { return b; } catch { /* not important */ } };\nif (typeof maybe !== "undefined") window.scrollTo(0, 0);\n',
    "b.tsx": 'import React from "react";\nimport { Card } from "./card";\nexport default function B({ skip, ...rest }: { skip: string }) { return <Card {...rest} />; }\n',
    "c.ts": "export function f(a: string): void;\nexport function f(a: unknown) { console.error(a); }\nexport enum E { X }\ndeclare const g: number;\nexport const h = g;\n",
    "d.js": 'const fs = require("fs");\nmodule.exports = { read: () => fs.readFileSync(__filename) };\n',
    "plain.js": "function onClick() { counter = 1; }\n",
    "scripts/x.ts": 'console.log("done");\nexport {};\n',
    "a.test.ts": 'describe("x", () => { it("y", () => { expect(1).toBe(1); console.log(1); }); });\nexport {};\n',
    "e.ts": "// eslint-disable-next-line no-console\nconsole.log(1);\nexport {};\n",
    "a.min.js": "var a=;",
    "README.md": "TODO: write this\n",
  };
  for (const [path, text] of Object.entries(fine)) assert.deepEqual(scan(path, text), [], path);
});

test("names from another file count as defined", () => {
  assert.deepEqual(scanFile("g.d.ts", "declare global { var shared: number; }\nexport {};\n").provides, ["shared"]);
  assert.deepEqual(scan("a.ts", "export const a = shared;\n"), ["undefined-variable:1"]);
  assert.deepEqual(scan("a.ts", "export const a = shared;\n", ["shared"]), []);
});

test("a finding keeps its identity when its line moves, and twins stay apart", () => {
  const ids = (text) => scanFile("a.ts", text).findings.map((f) => f.fingerprint);
  const one = "export {};\nconsole.log(1);\n";
  assert.deepEqual(ids(`\n\n\n${one}`), ids(one));
  assert.equal(new Set(ids(`${one}console.log(1);\n`)).size, 2);
});

test("finds secrets and never repeats them", () => {
  const [found] = scanFile("a.ts", `export const t = "${KEY}";\n`).findings;
  assert.equal(found.rule, "secret");
  assert.ok(!JSON.stringify(found).includes(KEY));
  assert.ok(!mask(`x ${KEY}`).includes(KEY.slice(6)));
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ iss: "supabase", role })).toString("base64url")}.c2lnbmF0dXJlMTIz`;
  assert.equal(secretsIn(jwt("service_role")).length, 1);
  assert.equal(secretsIn(jwt("anon")).length, 0);
  assert.equal(secretsIn("postgres://app:Zk39xQ!pw@db.host.io/x").length, 1);
  for (const safe of ["postgres://user:pass@localhost/x", 'apiKey: "your-api-key-here-123"', "password = process.env.PASSWORD", 'secretLabel: "enter-the-secret-name"']) {
    assert.equal(secretsIn(safe).length, 0, safe);
  }
  const env = scanFile(".env.local", "# keys\nPASSWORD=hunter2hunter2\n").findings;
  assert.deepEqual(env.map((f) => [f.rule, f.line, f.snippet]), [["secret", 2, null]]);
  assert.equal(scanFile(".env.example", "PASSWORD=\n").findings.length, 0);
});

test("hostile input finishes quickly", () => {
  const start = Date.now();
  // Short lines around the long ones, so the file isn't skipped as generated.
  const pad = "\n//".repeat(20_000);
  const hostile = ["eyJ", "password", "password = '", "redis://", "redis://:", "sk-", "SG.", "a@", "<<<<<<< ", "// TODO ", "(", "[", "{", "`${", "a?", "<a>"];
  for (const h of hostile) {
    const line = h.repeat(Math.floor(4900 / h.length));
    scanFile("a.tsx", `${`${line}\n`.repeat(20)}${pad}`);
    scanFile("a.css", `${`${line}\n`.repeat(20)}${pad}`);
    readErrorLog(`${line}.ts:1\n`.repeat(20), ["a.ts"]);
    installed("yarn.lock", `${line}\n`.repeat(20));
    installed("pnpm-lock.yaml", `packages:\n${`  ${line}\n`.repeat(20)}`);
  }
  assert.ok(Date.now() - start < 5000, `took ${Date.now() - start} ms`);
});

const LOCK = JSON.stringify({ lockfileVersion: 3, packages: {
  "": { name: "secret-client-project", version: "1.0.0" },
  "node_modules/lodash": { version: "4.17.15", resolved: "https://registry.npmjs.org/lodash/-/lodash-4.17.15.tgz" },
  "node_modules/a/node_modules/@s/b": { version: "1.0.0", dev: true },
  "node_modules/old": { version: "1.0.0" },
  "node_modules/@client/private": { version: "2.0.0", resolved: "https://npm.client.com/private.tgz" },
  "node_modules/local": { resolved: "packages/local", link: true },
} }, null, 2);

test("reads npm, yarn and pnpm lockfiles", () => {
  const names = (path, text) => installed(path, text).map((p) => `${p.name}@${p.version}:${p.line}`);
  assert.deepEqual(names("package-lock.json", LOCK), ["lodash@4.17.15:8", "@s/b@1.0.0:12", "old@1.0.0:16"]);
  assert.deepEqual(names("yarn.lock", '# yarn lockfile v1\n\n"@s/b@^1.0.0":\n  version "1.0.1"\n  resolved "https://registry.yarnpkg.com/@s/b.tgz"\n\nlodash@^4.0.0, lodash@^4.1.0:\n  version "4.17.15"\n\npriv@^1.0.0:\n  version "1.0.0"\n  resolved "https://npm.client.com/priv.tgz"\n'), ["@s/b@1.0.1:3", "lodash@4.17.15:7"]);
  assert.deepEqual(names("yarn.lock", '__metadata:\n  version: 8\n\n"lodash@npm:^4.0.0":\n  version: 4.17.15\n  resolution: "lodash@npm:4.17.15"\n\n"app@workspace:.":\n  version: 0.0.0-use.local\n'), ["lodash@4.17.15:4"]);
  assert.deepEqual(names("pnpm-lock.yaml", "lockfileVersion: '9.0'\npackages:\n\n  '@s/b@1.0.0':\n    resolution: {integrity: x}\n\n  lodash@4.17.15:\n    resolution: {integrity: x}\n\nsnapshots:\n\n  zod@1.0.0: {}\n"), ["@s/b@1.0.0:4", "lodash@4.17.15:7"]);
  assert.deepEqual(names("package-lock.json", "{ broken"), []);
});

test("reports vulnerable packages, sending only names and versions", async () => {
  const found = await vulnerablePackages(installed("package-lock.json", LOCK));
  assert.equal(found.length, 1);
  assert.equal(found[0].message, "lodash 4.17.15 has 2 known security problems, the worst rated high. Fixed in 4.17.21.");
  assert.equal(found[0].severity, 1);
  const sent = JSON.stringify(asked);
  assert.ok(!/secret-client-project|@client|private|package-lock/.test(sent), sent);
});

test("maps pasted errors to a file and line", () => {
  const paths = ["src/app/page.tsx", "src/lib/cart.ts", "src/app/shop/page.tsx", "api/main.py", "src/lib/index.ts", "src/ui/index.ts"];
  const at = (log) => readErrorLog(log, paths).map((e) => `${e.path}:${e.line} ${e.message}`);
  assert.deepEqual(at("TypeError: Cannot read properties of undefined (reading 'total')\n    at sum (/Users/x/shop/node_modules/lib/index.js:1:2)\n    at total (/Users/x/shop/src/lib/cart.ts:42:11)\n    at Page (/Users/x/shop/src/app/page.tsx:7:3)"), ["src/lib/cart.ts:42 TypeError: Cannot read properties of undefined (reading 'total')"]);
  assert.deepEqual(at("Uncaught ReferenceError: x is not defined\n    at http://localhost:3000/src/lib/cart.ts?t=123:9:1"), ["src/lib/cart.ts:9 Uncaught ReferenceError: x is not defined"]);
  assert.deepEqual(at("src/lib/cart.ts(3,5): error TS2322: Type 'a' is not 'b'.\nsrc/app/page.tsx(8,1): error TS1005: ';' expected."), ["src/lib/cart.ts:3 error TS2322: Type 'a' is not 'b'.", "src/app/page.tsx:8 error TS1005: ';' expected."]);
  assert.deepEqual(at('Traceback (most recent call last):\n  File "/srv/api/main.py", line 3, in <module>\n    run()\n  File "/srv/api/main.py", line 12, in run\n    x()\nValueError: bad value'), ["api/main.py:12 ValueError: bad value"]);
  assert.deepEqual(at("Error: boom\n    at x (C:\\work\\shop\\src\\lib\\cart.ts:5:1)"), ["src/lib/cart.ts:5 Error: boom"]);
  assert.deepEqual(at("Error: which one\n    at x (index.ts:5:1)"), [], "an ambiguous name is not guessed");
  assert.deepEqual(at("Error: elsewhere\n    at x (/other/thing.ts:5:1)"), []);
  assert.ok(!at(`Error: bad token ${KEY}\n    at x (src/lib/cart.ts:5:1)`)[0].includes(KEY));
});
