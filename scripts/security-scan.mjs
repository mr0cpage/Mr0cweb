import fs from "node:fs";
import path from "node:path";
const roots = ["src", ".next/static", "public"].filter((p) => fs.existsSync(p));
const forbidden = [
  { name: "private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\\r?\\n[A-Za-z0-9+/=\\r\\n]{80,}\\r?\\n-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "service-role credential assignment", re: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["\x27][^"\x27]{12,}/i },
  { name: "Vercel token assignment", re: /VERCEL_TOKEN\s*[:=]\s*["\x27][^"\x27]{12,}/i },
  { name: "Gemini API key assignment", re: /GEMINI_API_KEY\s*[:=]\s*["\x27][^"\x27]{12,}/i },
  { name: "Google API key literal", re: /AIza[0-9A-Za-z_-]{30,}/ },
  { name: "OpenAI-style secret literal", re: /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/ }
];
const findings = []; let scanned = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) {
      if (full.endsWith(".map")) findings.push({ file: full, issue: "source map present" });
      if (!/\.(?:js|mjs|cjs|ts|tsx|json|html|txt|css)$/i.test(full)) continue;
      const content = fs.readFileSync(full, "utf8"); scanned++;
      for (const rule of forbidden) if (rule.re.test(content)) findings.push({ file: full, issue: rule.name });
    }
  }
}
for (const root of roots) walk(root);
if (findings.length) {
  console.error("MR0C production security scan: FAILED");
  for (const f of findings) console.error("- " + f.file + ": " + f.issue);
  process.exit(1);
}
console.log("MR0C production security scan: PASS (" + scanned + " public assets checked; no source maps or known private-key patterns found).");
console.log("This heuristic is a guardrail, not a substitute for server-side authorization and secret rotation.");
