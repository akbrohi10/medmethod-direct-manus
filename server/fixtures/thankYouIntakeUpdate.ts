import { createHash } from "node:crypto";
import fixture from "./thank-you-intake-update.json";
import { beforeThankYouBookingGate } from "./thankYouBookingGate";

/** Exact approved content/CTA delta only; rejects any unrecorded source change. */
export function beforeThankYouIntakeUpdate(path: string, source: string): string {
  if (path !== fixture.path) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === fixture.beforeSHA) return source;
  source = beforeThankYouBookingGate(path, source);
  if (sha(source) !== fixture.afterSHA) throw new Error("Unrecorded thank-you intake update");
  for (const fragment of [...fixture.fragments].reverse()) {
    if (source.slice(fragment.start, fragment.end) !== fragment.after) {
      throw new Error("Thank-you intake fragment mismatch");
    }
    source = source.slice(0, fragment.start) + fragment.before + source.slice(fragment.end);
  }
  if (sha(source) !== fixture.beforeSHA) throw new Error("Thank-you intake inverse mismatch");
  return source;
}
