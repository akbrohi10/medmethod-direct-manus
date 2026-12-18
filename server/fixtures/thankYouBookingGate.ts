import { createHash } from "node:crypto";
import fixture from "./thank-you-booking-gate.json";
import { beforeThankYouBookingNotice } from "./thankYouBookingNotice";

/** Exact approved booking-first delta only; no broad source stripping. */
export function beforeThankYouBookingGate(path: string, source: string): string {
  if (path !== fixture.path) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === fixture.beforeSHA) return source;
  source = beforeThankYouBookingNotice(path, source);
  if (sha(source) !== fixture.afterSHA) throw new Error("Unrecorded thank-you booking gate");
  for (const fragment of [...fixture.fragments].reverse()) {
    if (source.slice(fragment.start, fragment.end) !== fragment.after) {
      throw new Error("Thank-you booking fragment mismatch");
    }
    source = source.slice(0, fragment.start) + fragment.before + source.slice(fragment.end);
  }
  if (sha(source) !== fixture.beforeSHA) throw new Error("Thank-you booking inverse mismatch");
  return source;
}
