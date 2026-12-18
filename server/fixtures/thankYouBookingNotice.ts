import { createHash } from "node:crypto";
import fixture from "./thank-you-booking-notice.json";
import { beforeThankYouBookingHistoryGate } from "./thankYouBookingHistoryGate";

/** Reverse only the approved static notice; reject all unrecorded source edits. */
export function beforeThankYouBookingNotice(path: string, source: string): string {
  if (path !== fixture.path) return source;
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  if (sha(source) === fixture.beforeSHA) return source;
  source = beforeThankYouBookingHistoryGate(path, source);
  if (sha(source) !== fixture.afterSHA) throw new Error("Unrecorded thank-you booking notice");
  if (source.slice(fixture.start, fixture.end) !== fixture.insertion) {
    throw new Error("Thank-you booking notice fragment mismatch");
  }
  source = source.slice(0, fixture.start) + source.slice(fixture.end);
  if (sha(source) !== fixture.beforeSHA) throw new Error("Thank-you booking notice inverse mismatch");
  return source;
}
