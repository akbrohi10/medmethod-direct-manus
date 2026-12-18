import { createHash } from "node:crypto";
import fixture from "./thank-you-booking-history-gate.json";

/** Reverse only the approved visit-scoped gate repair; preserve frozen earlier pages. */
export function beforeThankYouBookingHistoryGate(path: string, source: string): string {
  if (path !== fixture.path) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === fixture.beforeSHA) return source;
  if (sha(source) !== fixture.afterSHA) throw new Error("Unrecorded thank-you booking history gate");
  for (const fragment of [...fixture.fragments].reverse()) {
    if (source.slice(fragment.start, fragment.end) !== fragment.after) {
      throw new Error("Thank-you booking history fragment mismatch");
    }
    source = source.slice(0, fragment.start) + fragment.before + source.slice(fragment.end);
  }
  if (sha(source) !== fixture.beforeSHA) throw new Error("Thank-you booking history inverse mismatch");
  return source;
}
