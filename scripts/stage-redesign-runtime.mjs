import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(projectRoot, "client/src/redesign");
const runtime = path.join(projectRoot, "dist/redesign");
const manifest = JSON.parse(readFileSync(path.join(source, "import-manifest.json"), "utf8"));
const compiledChild = path.join(projectRoot, "dist/public/src/redesign/components/hormone-deposit-form.html");
const compiledHtml = readFileSync(compiledChild, "utf8");
const runtimeScripts = compiledHtml.match(/<script\b[^>]*\bid="manus-runtime"[^>]*>[\s\S]*?<\/script\s*>/g) || [];
if (runtimeScripts.length > 1) throw new Error("Duplicate injected deposit runtime");
const child = Buffer.from(runtimeScripts.length ? compiledHtml.replace(runtimeScripts[0], "") : compiledHtml);
if (child.includes(Buffer.from("/@react-refresh")) || child.includes(Buffer.from("/src/redesign/components/HormoneDepositForm.tsx"))) {
  throw new Error("Redesign deposit entry was not compiled");
}
rmSync(runtime, { recursive: true, force: true });
for (const file of manifest.files) {
  if (!/^[a-zA-Z0-9._/-]+$/.test(file.path) || file.path.split("/").some(part => !part || part === "." || part === ".." || part.startsWith("."))) {
    throw new Error("Unsafe redesign manifest path");
  }
  const bytes = readFileSync(path.join(source, "standalone/website", file.path));
  if (bytes.length !== file.bytes || createHash("sha256").update(bytes).digest("hex") !== file.sha256) {
    throw new Error(`Redesign source mismatch: ${file.path}`);
  }
  const target = path.join(runtime, "standalone/website", file.path);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}
const components = path.join(runtime, "components");
mkdirSync(components, { recursive: true });
writeFileSync(path.join(components, "hormone-deposit-bridge.js"), readFileSync(path.join(source, "components/hormone-deposit-bridge.js")));
writeFileSync(path.join(components, "hormone-deposit-form.html"), child);
writeFileSync(path.join(runtime, "standalone/glp1-intake.html"), readFileSync(path.join(source, "standalone/glp1-intake.html")));
await import("./build-redesign-intake.mjs");
for (const file of ["glp1-catalog.json", "glp1-intake-context.js", "glp1-intake-api.js", "glp1-intake-netvalve.js", "glp1-intake-session.js", "glp1-landing-cta.js"]) {
  writeFileSync(path.join(components, file), readFileSync(path.join(source, "components", file)));
}
// Ship an inert, opt-in native runner; building never starts a sweep or schedule.
const { build } = await import("esbuild");
await build({ entryPoints: [path.join(projectRoot, "scripts/sweep-redesign-medical.ts")],
  outfile: path.join(projectRoot, "dist/sweep-redesign-medical.js"), platform: "node",
  packages: "external", bundle: true, format: "esm" });
await build({ entryPoints: [path.join(projectRoot, "scripts/bind-redesign-medical-schedule.ts")],
  outfile: path.join(projectRoot, "dist/bind-redesign-medical-schedule.js"), platform: "node",
  packages: "external", bundle: true, format: "esm" });
// Only the guarded /redesign/_deposit handler serves this document. Its compiled
// JS/CSS chunks remain in /assets for the unchanged existing payment form.
rmSync(compiledChild);
console.log(`Staged ${manifest.files.length} original redesign files and the existing compiled deposit child.`);
