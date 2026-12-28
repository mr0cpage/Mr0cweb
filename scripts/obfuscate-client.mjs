import fs from "node:fs";
import path from "node:path";
import JavaScriptObfuscator from "javascript-obfuscator";

const NEXT = path.resolve(".next");
const MANIFEST_PATH = path.join(NEXT, "app-build-manifest.json");

const OPTIONS = {
  compact: true,
  // Keep control-flow flattening disabled for the first verified pass.
  // Enable at threshold 0.3 only after runtime smoke tests pass.
  controlFlowFlattening: false,
  controlFlowFlatteningThreshold: 0.3,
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

if (!fs.existsSync(MANIFEST_PATH)) {
  throw new Error("Next.js app-build-manifest.json not found: " + MANIFEST_PATH);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
if (!manifest.pages || typeof manifest.pages !== "object") {
  throw new Error("Invalid app-build-manifest.json: pages map is missing.");
}

const files = new Set();
for (const assets of Object.values(manifest.pages)) {
  if (!Array.isArray(assets)) continue;
  for (const asset of assets) {
    if (
      typeof asset === "string" &&
      asset.startsWith("static/chunks/app/") &&
      asset.endsWith(".js")
    ) {
      files.add(asset);
    }
  }
}

let count = 0;
let totalBytes = 0;
for (const relativePath of files) {
  const absolutePath = path.resolve(NEXT, relativePath);
  if (!absolutePath.startsWith(NEXT + path.sep)) {
    throw new Error("Refusing to process a path outside .next: " + relativePath);
  }
  if (!fs.existsSync(absolutePath)) {
    console.warn("Skipping missing manifest asset:", relativePath);
    continue;
  }

  const source = fs.readFileSync(absolutePath, "utf8");
  const output = JavaScriptObfuscator.obfuscate(source, OPTIONS).getObfuscatedCode();
  fs.writeFileSync(absolutePath, output, "utf8");
  count++;
  totalBytes += Buffer.byteLength(output);
  console.log("obfuscated:", relativePath);
}

if (count === 0) {
  throw new Error("No App Router client chunks were obfuscated; check app-build-manifest.json.");
}

console.log(
  `MR0C obfuscation complete: ${count} manifest-listed app chunk(s), ${(totalBytes / 1024).toFixed(1)} KB output.`
);
console.log("Shared Next.js runtime chunks and server bundles were left untouched.");
