import { randomBytes } from "node:crypto";
import type {
  TirzepatideLpDeliveryRecord,
  TirzepatideLpOrderRecord,
} from "./tirzepatideLpRecords";
import type {
  TirzepatideLpLockedRecord,
  TirzepatideLpSnapshot,
} from "./tirzepatideLpPayment";
import type { TirzepatideLpStore } from "./tirzepatideLpStore";

export type TirzepatideLpDeliveryStore = Pick<
  TirzepatideLpStore<TirzepatideLpOrderRecord>,
  "withRecord" | "candidates" | "hashCapability"
>;
export type TirzepatideLpDeliveryDependencies = {
  store: TirzepatideLpDeliveryStore;
  now?: () => number;
  fetch?: typeof globalThis.fetch;
  /** Server-only closures. No environment values are read by this module. */
  keragonUrl?: () => string | undefined;
  /** Supply the existing GHL_INTAKE_WEBHOOK_URL, never a new clinical webhook. */
  ghlUrl?: () => string | undefined;
  /** Detached pure mapping. Only the returned paid payload is merged; verified payment is never changed. */
  preparePaidPayload?: (
    record: TirzepatideLpOrderRecord
  ) => Record<string, unknown> | Promise<Record<string, unknown>>;
  /** Parent owns documents. Only this detached record's documents and returned payload are merged. */
  prepareMedicalPayload?: (
    record: TirzepatideLpOrderRecord
  ) => Promise<Record<string, unknown>>;
};
export type TirzepatideLpDelivery = {
  process(checkoutUUID: string): Promise<void>;
  sweep(): Promise<{ processed: number }>;
  /** Admin authorization belongs to the caller. Queue only failed paid/medical events; never replay successes. */
  resendFailed(checkoutUUID: string): Promise<void>;
};

type Kind = "paid" | "medical" | "reminder";
type Locked = TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>;
type Claim = {
  record: TirzepatideLpOrderRecord;
  attempt: number;
  lease: number;
};
const KINDS: readonly Kind[] = ["paid", "medical", "reminder"];
const MAX = Number.MAX_SAFE_INTEGER;
const LEASE_MS = 60_000;
const DEADLINE_MS = 10_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_ATTEMPTS = 4;
const BACKOFF_MS = [60_000, 120_000, 240_000] as const;
const EVENTS = {
  paid: "mmd_lp.order_paid",
  medical: "mmd_lp.medical_file_completed",
  reminder: "mmd_lp.medical_pending",
} as const;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;

function eligible(record: TirzepatideLpOrderRecord): boolean {
  const payment = record.verifiedPayment;
  return (
    record.state === "verified" &&
    record.mode === "live" &&
    record.is_test === false &&
    !record.demo_mode &&
    payment?.status === "COMPLETED" &&
    payment.mode === "live" &&
    payment.is_test === false &&
    payment.internalOrderUUID === record.internalOrderUUID &&
    Number.isSafeInteger(payment.verifiedAt)
  );
}
function medicalComplete(record: TirzepatideLpOrderRecord): boolean {
  return record.completedAt !== undefined && !!record.medical;
}
function reminderAllowed(record: TirzepatideLpOrderRecord): boolean {
  // A completion marker alone suppresses reminders, even if its medical payload is not yet present.
  return record.completedAt === undefined;
}
function pending(
  at: number,
  payload?: Record<string, unknown>
): TirzepatideLpDeliveryRecord {
  return {
    status: "pending",
    attempts: 0,
    nextAttemptAt: at,
    httpStatus: 0,
    ...(payload ? { payload } : {}),
  };
}
function webhook(value: string | undefined): string {
  if (!value) throw new Error("Delivery unavailable");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("Delivery unavailable");
  return url.href;
}
function publicOrigin(record: TirzepatideLpOrderRecord): string {
  if (!record.publicOrigin) throw new Error("Delivery unavailable");
  const url = new URL(record.publicOrigin);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Delivery unavailable");
  return url.origin;
}
function jsonPayload(value: Record<string, unknown>): TirzepatideLpSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Delivery unavailable");
  const copy: unknown = JSON.parse(JSON.stringify(value));
  if (!copy || typeof copy !== "object" || Array.isArray(copy))
    throw new Error("Delivery unavailable");
  return copy as TirzepatideLpSnapshot;
}
function preparedJsonPayload(
  value: Record<string, unknown>
): TirzepatideLpSnapshot {
  const seen = new Set<object>();
  const validate = (item: unknown, depth: number): void => {
    if (depth > 24) throw new Error("Delivery unavailable");
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item))
    )
      return;
    if (!item || typeof item !== "object" || seen.has(item))
      throw new Error("Delivery unavailable");
    if (
      !Array.isArray(item) &&
      Object.getPrototypeOf(item) !== Object.prototype &&
      Object.getPrototypeOf(item) !== null
    )
      throw new Error("Delivery unavailable");
    seen.add(item);
    for (const key of Reflect.ownKeys(item)) {
      if (Array.isArray(item) && key === "length") continue;
      const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
      if (
        typeof key !== "string" ||
        ["__proto__", "constructor", "prototype"].includes(key) ||
        !descriptor.enumerable ||
        !Object.hasOwn(descriptor, "value")
      )
        throw new Error("Delivery unavailable");
      validate(descriptor.value, depth + 1);
    }
    seen.delete(item);
  };
  validate(value, 0);
  return jsonPayload(value);
}
function matches(
  record: TirzepatideLpOrderRecord,
  kind: Kind,
  claim: Claim
): boolean {
  const delivery = record.deliveries?.[kind];
  return (
    delivery?.status === "processing" &&
    delivery.attempts === claim.attempt &&
    delivery.leaseExpiresAt === claim.lease
  );
}

/** Pure construction: no scheduler, route, processor calls, environment reads, or dependency callbacks. */
export function createTirzepatideLpDelivery(
  deps: TirzepatideLpDeliveryDependencies
): TirzepatideLpDelivery {
  const clock = deps.now ?? Date.now;
  const bounded = async <T>(
    work: (signal: AbortSignal) => Promise<T>
  ): Promise<T> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("Delivery unavailable"));
          }, DEADLINE_MS);
        }),
        Promise.resolve().then(() => work(controller.signal)),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
  const terminalLog = (
    record: TirzepatideLpOrderRecord,
    delivery: TirzepatideLpDeliveryRecord
  ) => {
    try {
      console.error({
        status_code: delivery.httpStatus,
        order_id: record.internalOrderUUID,
      });
    } catch {
      /* Logging cannot undo a durable transition. */
    }
  };
  const dueAt = (
    record: TirzepatideLpOrderRecord,
    kind: Kind,
    delivery: TirzepatideLpDeliveryRecord
  ) =>
    Math.max(
      delivery.status === "processing"
        ? (delivery.leaseExpiresAt ?? delivery.nextAttemptAt)
        : delivery.nextAttemptAt,
      kind === "reminder" ? record.verifiedPayment!.verifiedAt + DAY_MS : 0
    );
  const schedule = (record: TirzepatideLpOrderRecord) => {
    record.keragonFailed = [
      record.deliveries?.paid,
      record.deliveries?.medical,
    ].some(d => d?.status === "failed");
    if (!eligible(record)) {
      record.nextSweepAt = MAX;
      return;
    }
    const due: number[] = [];
    for (const kind of KINDS) {
      const delivery = record.deliveries?.[kind];
      if (!delivery || (kind === "reminder" && !reminderAllowed(record)))
        continue;
      if (delivery.status === "pending" || delivery.status === "processing")
        due.push(dueAt(record, kind, delivery));
    }
    if (reminderAllowed(record) && !record.deliveries?.reminder)
      due.push(record.verifiedPayment!.verifiedAt + DAY_MS);
    record.nextSweepAt = due.length ? Math.min(...due) : MAX;
  };
  const save = async (record: TirzepatideLpOrderRecord, locked: Locked) => {
    schedule(record);
    await locked.save(record);
  };
  const claim = async (
    record: TirzepatideLpOrderRecord,
    kind: Kind,
    locked: Locked
  ): Promise<Claim | null> => {
    const delivery = record.deliveries?.[kind];
    if (
      !eligible(record) ||
      !delivery ||
      delivery.status === "sent" ||
      delivery.status === "failed" ||
      (kind === "medical" && !medicalComplete(record)) ||
      (kind === "reminder" && !reminderAllowed(record)) ||
      dueAt(record, kind, delivery) > clock()
    )
      return null;
    if (delivery.attempts >= MAX_ATTEMPTS) {
      delivery.status = "failed";
      delivery.nextAttemptAt = MAX;
      delete delivery.leaseExpiresAt;
      await save(record, locked);
      terminalLog(record, delivery);
      return null;
    }
    delivery.status = "processing";
    delivery.attempts++;
    delivery.httpStatus = 0;
    delivery.leaseExpiresAt = clock() + LEASE_MS;
    delivery.nextAttemptAt = delivery.leaseExpiresAt;
    await save(record, locked); // Independent durable commit BEFORE preparation or external POST.
    return {
      record: structuredClone(record),
      attempt: delivery.attempts,
      lease: delivery.leaseExpiresAt,
    };
  };
  const finish = async (
    record: TirzepatideLpOrderRecord,
    kind: Kind,
    status: number,
    locked: Locked
  ) => {
    const delivery = record.deliveries![kind]!;
    delivery.httpStatus = status;
    delete delivery.leaseExpiresAt;
    if (status >= 200 && status < 300) {
      delivery.status = "sent";
      delivery.nextAttemptAt = MAX;
      // Medical remains encrypted. Paid can be discarded only after success; failed payloads remain resendable.
      if (kind === "paid") {
        delete delivery.payload;
        if (record.outbox) delete record.outbox.payload;
      }
      if (kind === "reminder") delete delivery.payload;
    } else if (delivery.attempts >= MAX_ATTEMPTS) {
      delivery.status = "failed";
      delivery.nextAttemptAt = MAX;
    } else {
      delivery.status = "pending";
      delivery.nextAttemptAt = clock() + BACKOFF_MS[delivery.attempts - 1];
    }
    await save(record, locked);
    if (delivery.status === "failed") terminalLog(record, delivery);
  };
  const post = async (
    record: TirzepatideLpOrderRecord,
    kind: Kind,
    payload: Record<string, unknown>
  ): Promise<number> => {
    const url = webhook(
      kind === "reminder" ? deps.ghlUrl?.() : deps.keragonUrl?.()
    );
    const body = JSON.stringify(payload);
    const response = await bounded(signal =>
      (deps.fetch ?? globalThis.fetch)(url, {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `${record.internalOrderUUID}:${EVENTS[kind]}`,
        },
        body,
      })
    );
    // Never inspect, return or log response bodies, including errors and redirects.
    return Number.isInteger(response.status) &&
      response.status >= 100 &&
      response.status <= 599
      ? response.status
      : 0;
  };

  const deliverUnlocked = async (
    checkoutUUID: string,
    kind: "paid" | "medical"
  ) => {
    const currentClaim = await deps.store.withRecord(
      checkoutUUID,
      async locked => {
        const record = await locked.read();
        return record ? claim(record, kind, locked) : null;
      }
    );
    if (!currentClaim) return;
    // Both document preparation and Keragon transport run WITHOUT the guard. Patient completion,
    // status, and resume handlers can write immediately while a slow webhook is in flight.
    const detached = currentClaim.record;
    let payload = detached.deliveries![kind]!.payload;
    let status = 0;
    try {
      if (!payload) {
        const prepare =
          kind === "paid"
            ? deps.preparePaidPayload
            : deps.prepareMedicalPayload;
        if (!prepare) throw new Error("Delivery unavailable");
        const preparedPayload = preparedJsonPayload(
          await bounded(() => Promise.resolve(prepare(detached)))
        );
        payload = preparedPayload;
        const stillOwned = await deps.store.withRecord(
          checkoutUUID,
          async locked => {
            const latest = await locked.read();
            if (
              !latest ||
              !eligible(latest) ||
              (kind === "medical" && !medicalComplete(latest)) ||
              !matches(latest, kind, currentClaim)
            )
              return false;
            latest.deliveries![kind]!.payload = preparedPayload;
            if (kind === "paid" && latest.outbox) {
              latest.outbox.state = "pending";
              latest.outbox.payload = preparedPayload;
            }
            if (kind === "medical" && detached.documents)
              latest.documents = {
                ...latest.documents,
                ...structuredClone(detached.documents),
              };
            await save(latest, locked); // Merge only payload/documents; NEVER overwrite concurrent medical/payment state.
            return true;
          }
        );
        if (!stillOwned) return;
      }
      if (!payload) throw new Error("Delivery unavailable");
      status = await post(detached, kind, payload);
    } catch {
      /* Provider/configuration/preparation errors, URLs, and bodies never reach logs. */
    }
    await deps.store.withRecord(checkoutUUID, async locked => {
      const latest = await locked.read();
      if (!latest || !matches(latest, kind, currentClaim)) return; // Stale workers cannot overwrite a newer lease/result.
      await finish(latest, kind, status, locked); // Re-read and merge; preserve concurrent completedAt/medical/documents.
    });
  };
  const reminderPayload = (
    record: TirzepatideLpOrderRecord
  ): Record<string, unknown> => {
    const origin = publicOrigin(record);
    if (
      !record.resumeToken ||
      !CAPABILITY.test(record.resumeToken) ||
      record.resumeTokenHash !==
        deps.store.hashCapability(record.resumeToken) ||
      record.resumeConsumedAt !== undefined ||
      !record.resumeExpiresAt ||
      record.resumeExpiresAt <= clock()
    )
      throw new Error("Delivery unavailable");
    const contact = record.snapshot;
    return {
      first_name: contact.first_name,
      last_name: contact.last_name,
      email: contact.email,
      phone: contact.phone,
      state: contact.state,
      tags: "tirz-lp-medical-pending",
      source: "tirzepatide-lp",
      submitted_at: new Date(record.verifiedPayment!.verifiedAt).toISOString(),
      resume_url: `${origin}/resume#${record.resumeToken}`,
    };
  };
  const deliverReminder = async (checkoutUUID: string) => {
    await deps.store.withRecord(checkoutUUID, async locked => {
      const record = await locked.read();
      if (!record || !eligible(record)) return;
      if (!reminderAllowed(record)) {
        const queued = record.deliveries?.reminder;
        if (queued?.status === "pending" || queued?.status === "processing") {
          delete record.deliveries!.reminder;
          await save(record, locked);
        }
        return;
      }
      if (!(await claim(record, "reminder", locked))) return;
      let status = 0;
      try {
        publicOrigin(record);
        if (!record.resumeToken && record.resumeConsumedAt === undefined) {
          record.resumeToken = randomBytes(32).toString("base64url");
          record.resumeTokenHash = deps.store.hashCapability(
            record.resumeToken
          );
          record.resumeExpiresAt = clock() + DAY_MS;
        }
        // Never reuse arbitrary queued data: rebuild ONLY the contact allowlist.
        const payload = reminderPayload(record);
        record.deliveries!.reminder!.payload = payload;
        await save(record, locked); // Hash/expiry durably commit before GHL receives the capability.
        // Only reminder retains a guard across its <=10s POST so completion cannot race the send.
        // Parent completion/resume writers must use withRecord on this same checkout key.
        status = await post(record, "reminder", payload);
      } catch {
        /* Never log contact data, tokens, URLs, payloads or errors. */
      }
      await finish(record, "reminder", status, locked);
    });
  };
  const process = async (checkoutUUID: string): Promise<void> => {
    const allowed = await deps.store.withRecord(checkoutUUID, async locked => {
      const record = await locked.read();
      if (!record) return false;
      if (!eligible(record)) {
        if (record.state === "verified") {
          record.nextSweepAt = MAX;
          await locked.save(record);
        }
        return false; // Sandbox/test skip everything; uncertainty reconciliation is parent-owned.
      }
      record.deliveries ??= {};
      if (!record.deliveries.paid && record.outbox)
        record.deliveries.paid = pending(
          clock(),
          record.outbox.payload ? jsonPayload(record.outbox.payload) : undefined
        );
      if (!record.deliveries.medical && medicalComplete(record))
        record.deliveries.medical = pending(clock());
      if (!reminderAllowed(record)) {
        const queued = record.deliveries.reminder;
        if (queued?.status === "pending" || queued?.status === "processing")
          delete record.deliveries.reminder;
      } else if (
        !record.deliveries.reminder &&
        clock() >= record.verifiedPayment!.verifiedAt + DAY_MS
      ) {
        record.deliveries.reminder = pending(clock());
      }
      await save(record, locked);
      return true;
    });
    if (!allowed) return;
    await deliverUnlocked(checkoutUUID, "paid");
    // Completion may have occurred during paid delivery: seed medical from a fresh guarded read.
    await deps.store.withRecord(checkoutUUID, async locked => {
      const record = await locked.read();
      if (
        record &&
        eligible(record) &&
        medicalComplete(record) &&
        !record.deliveries?.medical
      ) {
        record.deliveries ??= {};
        record.deliveries.medical = pending(clock());
        await save(record, locked);
      }
    });
    await deliverUnlocked(checkoutUUID, "medical");
    await deliverReminder(checkoutUUID);
  };

  return {
    process,
    async sweep() {
      const candidates = await deps.store.candidates(clock(), 5);
      let processed = 0;
      for (const checkoutUUID of candidates) {
        try {
          await process(checkoutUUID);
          processed++;
        } catch {
          /* Durable claims/due state survive; isolate failed records without logging storage details. */
        }
      }
      return { processed };
    },
    async resendFailed(checkoutUUID) {
      await deps.store.withRecord(checkoutUUID, async locked => {
        const record = await locked.read();
        if (!record || !eligible(record)) return;
        let changed = false;
        for (const kind of ["paid", "medical"] as const) {
          const delivery = record.deliveries?.[kind];
          if (delivery?.status !== "failed") continue;
          delivery.status = "pending";
          delivery.attempts = 0;
          delivery.nextAttemptAt = clock();
          delivery.httpStatus = 0;
          delete delivery.leaseExpiresAt;
          changed = true;
        }
        if (changed) await save(record, locked);
      });
    },
  };
}
