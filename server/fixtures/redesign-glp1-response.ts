import { readFileSync } from "node:fs";
import path from "node:path";
import { applyRedesignSemaglutideScience } from "../redesignGlp1Science";

/** Restore only exact approved response-time adaptations for historic frozen assertions. */
export function removeApprovedRedesignGlp1PageResponse(file: string, actual: string, originalPrepared: string): string {
  if (file !== "semaglutide.html") return actual;
  if (actual !== applyRedesignSemaglutideScience(originalPrepared)) throw new Error("Unrecorded semaglutide response delta");
  return originalPrepared;
}
export function removeApprovedRedesignGlp1ConfigResponse(file: string, actual: Buffer, original: Buffer): Buffer {
  if (file !== "assets/tirzepatide/config.js") return actual;
  const adapter = readFileSync(path.resolve(import.meta.dirname, "../../client/src/redesign/components/glp1-landing-cta.js"), "utf8");
  const expected = original.toString("utf8").replace('"#assessment"', '"/redesign/intake"') + "\n" + adapter;
  if (actual.toString("utf8") !== expected) throw new Error("Unrecorded compounded-drug CTA config delta");
  return original;
}
