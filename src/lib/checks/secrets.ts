type Kind = { name: string; pattern: RegExp; severity: 1 | 2 };

const KINDS: Kind[] = [
  { name: "private key", pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g, severity: 1 },
  { name: "AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: 1 },
  { name: "GitHub token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_[A-Za-z0-9_]{40,255})\b/g, severity: 1 },
  { name: "Supabase secret key", pattern: /\bsb_secret_[A-Za-z0-9_-]{16,100}/g, severity: 1 },
  { name: "Stripe secret key", pattern: /\b[sr]k_live_[A-Za-z0-9]{16,200}\b/g, severity: 1 },
  { name: "Anthropic key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,200}/g, severity: 1 },
  { name: "OpenAI key", pattern: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,250}/g, severity: 1 },
  { name: "Slack token", pattern: /\bxox[abeprs]-[A-Za-z0-9-]{16,250}/g, severity: 1 },
  { name: "SendGrid key", pattern: /\bSG\.[A-Za-z0-9_-]{16,64}\.[A-Za-z0-9_-]{16,64}/g, severity: 1 },
  { name: "npm token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/g, severity: 1 },
  { name: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}/g, severity: 2 },
];
const JWT = /\beyJ[A-Za-z0-9_-]{10,500}\.(eyJ[A-Za-z0-9_-]{10,2000})\.[A-Za-z0-9_-]{10,500}/g;
const DATABASE = /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)s?:\/\/[^\s:/@"'`]{0,100}:([^\s@"'`]{3,200})@([^\s/:"'`?]{1,200})/g;
const NAMED = /\b[\w-]{0,40}(?:password|passwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?token|access[_-]?token)[\w-]{0,20}["'`]?\s{0,5}[:=]\s{0,5}(["'`])([^"'`\s]{12,200})\1/gi;
const PLACEHOLDER = /example|change.?me|your|placeholder|dummy|sample|xxx|\*\*\*|\.\.\.|<|>|\$\{|\{\{|process\.env|^test/i;

/** Bits per character. Real keys look random; words and identifiers don't. */
function randomness(value: string): number {
  const counts = new Map<string, number>();
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / value.length) * Math.log2(n / value.length);
  return bits;
}

type Hit = { name: string; severity: 1 | 2; value: string; guess?: boolean };

export function secretsIn(line: string): Hit[] {
  const hits: Hit[] = [];
  for (const { name, pattern, severity } of KINDS) {
    for (const [value] of line.matchAll(pattern)) if (!PLACEHOLDER.test(value)) hits.push({ name, severity, value });
  }
  for (const [value, body] of line.matchAll(JWT)) {
    // The public "anon" key is a JWT too, and belongs in browser code.
    if (Buffer.from(body, "base64url").toString("utf8").includes('"service_role"')) hits.push({ name: "Supabase service role key", severity: 1, value });
  }
  for (const [, value, host] of line.matchAll(DATABASE)) {
    if (!PLACEHOLDER.test(value) && !/^(localhost|127\.0\.0\.1|db|postgres|host)$/.test(host)) hits.push({ name: "database password", severity: 1, value });
  }
  if (!hits.length) {
    for (const [, , value] of line.matchAll(NAMED)) {
      if (!PLACEHOLDER.test(value) && /\d/.test(value) && /[a-z]/i.test(value) && randomness(value) > 3.2) {
        hits.push({ name: "password or key", severity: 2, value, guess: true });
      }
    }
  }
  return hits;
}

/** The line with any secret cut down to its first few characters, so findings never spread it further. */
export function mask(line: string): string {
  let out = line;
  for (const { value } of secretsIn(line)) out = out.replaceAll(value, `${value.slice(0, 4)}[hidden]`);
  return out;
}
