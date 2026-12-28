import fs from "node:fs";
import path from "node:path";
import JavaScriptObfuscator from "javascript-obfuscator";

const ROOT = path.resolve(".next/static/chunks/app");
const OPTIONS = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  identifierNamesGenerator: "hexadecimal",
  renameGlobals: false,
  renameProperties: false,
  stringArray: true,
  stringArrayEncoding: ["base64"],
  stringArrayThreshold: 0.35,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersType: "function",
  splitStrings: false,
  selfDefending: false,
  debugProtection: false,
  disableConsoleOutput: false,
  sourceMap: false,
  target: "browser",
};

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

if (!fs.existsSync(ROOT)) {
  throw new Error("Next.js App Router client chunk directory not found: " + ROOT);
}

const files = walk(ROOT).filter((file) => file.endsWith(".js"));
if (files.length === 0) {
  throw new Error("No App Router JavaScript chunks found; refusing to report a false success.");
}

let totalBytes = 0;
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  const result = JavaScriptObfuscator.obfuscate(source, OPTIONS).getObfuscatedCode();
  fs.writeFileSync(file, result, "utf8");
  totalBytes += Buffer.byteLength(result);
  console.log(
    "obfuscated:",
    path.relative(process.cwd(), file),
    (Buffer.byteLength(result) / 1024).toFixed(1) + " KB"
  );
}

console.log(
  `MR0C selective obfuscation complete: ${files.length} app chunk(s), ${(totalBytes / 1024).toFixed(1)} KB output.`
);
console.log("Only .next/static/chunks/app is processed; server bundles and Next.js shared runtime chunks are untouched.");
