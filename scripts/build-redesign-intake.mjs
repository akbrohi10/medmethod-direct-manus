import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeFileSync } from "node:fs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
  entryPoints: [path.join(root, "client/src/redesign/components/glp1-intake-transport.ts")],
  outfile: path.join(root, "client/src/redesign/components/glp1-intake-netvalve.js"),
  bundle: true, platform: "browser", format: "iife", minify: true, target: "es2020",
  legalComments: "none", write: false
});
for (const file of result.outputFiles) writeFileSync(file.path, file.text.replace(/^[\t ]+$/gm, ""));
console.log("Built the isolated redesign adapter; shared live adapters were not modified.");
