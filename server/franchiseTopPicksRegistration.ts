import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";

const GHL_BASE_URL = "https://services.leadconnectorhq.com";
const LOCATION_ID = "hVvYB9XL0LAVA6EJHyx5";
const SMS_DISCLOSURE =
  "(Optional) I agree to receive texts from Franchise Top Picks about this master class and follow-up. Reply STOP to opt out, HELP for help. Msg & data rates may apply; frequency varies.";
const REGISTRATION_TAG = "Master Class 9 To 5";
const ENDPOINT = "/api/franchise-top-picks/register";
const MAX_BODY_BYTES = 8192;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;
const MAX_RATE_LIMIT_ENTRIES = 2000;
const UNAVAILABLE =
  "Registration is temporarily unavailable because its secure connection is not configured. Please contact Franchise Top Picks for help.";
const UNCONFIRMED =
  "We could not confirm your registration. Your details may already have been saved. Please contact Franchise Top Picks before submitting again.";

export interface FranchiseTopPicksRegistrationOptions {
  fetchImpl?: typeof fetch;
  /** Only this dedicated token is used; no existing destination GHL settings. */
  token?: string | (() => string | undefined);
  now?: () => number;
}

type Registration = {
  name: string;
  email: string;
  phone: string;
  sms: boolean;
  source: string;
  submissionId: string;
};
type RateLimit = { started: number; count: number };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cleanRegistration(data: unknown): Registration | null {
  const input = record(data);
  if (
    !input ||
    typeof input.name !== "string" ||
    typeof input.email !== "string" ||
    typeof input.phone !== "string" ||
    typeof input.sms !== "boolean" ||
    typeof input.source !== "string"
  )
    return null;

  const name = input.name.trim();
  const email = input.email.trim();
  const rawPhone = input.phone.trim();
  const digits = rawPhone.replace(/\D/g, "");
  const source = input.source.replace(/\/+$/, "");
  if (
    name.length < 2 ||
    name.length > 120 ||
    email.length > 254 ||
    /[\u0000-\u001f\u007f]/.test(name + email) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^\+?[0-9 ().-]+$/.test(rawPhone) ||
    digits.length < 10 ||
    digits.length > 15 ||
    source !== "/replace-9to5"
  )
    return null;

  let phone: string;
  if (rawPhone.startsWith("+")) phone = "+" + digits;
  else if (digits.length === 10) phone = "+1" + digits;
  else if (digits.length === 11 && digits.startsWith("1")) phone = "+" + digits;
  else return null; // Other international numbers require an explicit + prefix.
  if (!/^\+[1-9]\d{9,14}$/.test(phone)) return null;

  const submissionId =
    typeof input.submissionId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.submissionId
    )
      ? input.submissionId
      : randomUUID();
  return { name, email, phone, sms: input.sms, source, submissionId };
}

function json(
  res: Response,
  status: number,
  data: { ok: boolean; error?: string }
): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(status).json(data);
}

// Reject ambiguous/duplicate headers rather than coercing arrays to strings.
function header(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === "string" ? value : undefined;
}

function isSameOriginRequest(req: Request): boolean {
  const site = header(req, "sec-fetch-site");
  if (
    req.headers["sec-fetch-site"] !== undefined &&
    (!site || !["same-origin", "same-site", "none"].includes(site))
  )
    return false;

  if (req.headers.origin === undefined) return true; // Non-browser/source clients may omit it.
  const origin = header(req, "origin");
  const host = header(req, "host");
  if (!origin || !host || /[\s/@\\?#]/.test(host)) return false;

  // The hosting gateway terminates TLS. Use only its single protocol value,
  // never X-Forwarded-Host (which must not override the actual request Host).
  const forwardedProtocol = header(req, "x-forwarded-proto");
  if (
    req.headers["x-forwarded-proto"] !== undefined &&
    !["http", "https"].includes(forwardedProtocol ?? "")
  )
    return false;
  const encrypted = Boolean(
    (req.socket as typeof req.socket & { encrypted?: boolean }).encrypted
  );
  const protocol = encrypted ? "https" : (forwardedProtocol ?? req.protocol);
  if (protocol !== "https" && protocol !== "http") return false;
  try {
    const supplied = new URL(origin);
    const expected = new URL(`${protocol}://${host}`);
    return supplied.origin === origin && supplied.origin === expected.origin;
  } catch {
    return false;
  }
}

class BodyError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/** Read bytes ourselves, before any global body parser, to enforce the wire limit. */
async function readJson(req: Request): Promise<unknown> {
  if (req.body !== undefined) {
    throw new BodyError(
      503,
      "Registration is temporarily unavailable. Please contact Franchise Top Picks for help."
    );
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    const cleanup = () => {
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      req.off("aborted", onError);
    };
    const fail = (error: BodyError) => {
      cleanup();
      req.once("error", () => {}); // An aborted HTTP stream may emit a late ECONNRESET.
      // Drain without buffering or destroying the socket, so the JSON error can be delivered.
      req.resume();
      reject(error);
    };
    const onError = () =>
      fail(
        new BodyError(
          400,
          "The registration request was incomplete. Please reload the page."
        )
      );
    const onData = (chunk: Buffer | string) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > MAX_BODY_BYTES) {
        fail(
          new BodyError(
            413,
            "The registration request is too large. Please shorten your details."
          )
        );
        return;
      }
      chunks.push(bytes);
    };
    const onEnd = () => {
      cleanup();
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(
          Buffer.concat(chunks)
        );
        resolve(JSON.parse(text));
      } catch {
        reject(
          new BodyError(
            400,
            "The registration request is invalid. Please reload the page and try again."
          )
        );
      }
    };
    if (req.readableEnded || req.destroyed) {
      reject(
        new BodyError(
          400,
          "The registration request is empty or incomplete. Please reload the page."
        )
      );
      return;
    }
    req.on("data", onData);
    req.once("end", onEnd);
    req.once("error", onError);
    req.once("aborted", onError);
  });
}

async function postGhl(
  fetchImpl: typeof fetch,
  token: string,
  route: string,
  payload: unknown
) {
  const response = await fetchImpl(`${GHL_BASE_URL}${route}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Version: "v3",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
    redirect: "error", // Do not forward a private token to a redirected destination.
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  return {
    ok: response.ok && response.status >= 200 && response.status < 300,
    result: record(result),
  };
}

function confirmedId(
  result: Record<string, unknown> | null,
  key: string
): string | null {
  if (result?.success === false || result?.ok === false) return null;
  const id = record(result?.[key])?.id;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

/** Creates independent, in-memory limits; no database, CRM retries or consent/DND mutations. */
export function createFranchiseTopPicksRegistrationHandler(
  options: FranchiseTopPicksRegistrationOptions = {}
) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  // Read only this dedicated server-side secret, lazily; no shared GHL/env imports.
  const getToken =
    typeof options.token === "function"
      ? options.token
      : options.token !== undefined
        ? () => options.token as string
        : () => process.env.FTP_GHL_PRIVATE_INTEGRATION_TOKEN;
  const rateLimits = new Map<string, RateLimit>();

  return async function franchiseTopPicksRegistrationHandler(
    req: Request,
    res: Response
  ): Promise<void> {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return json(res, 405, {
        ok: false,
        error: "Please submit the registration form using POST.",
      });
    }
    if (
      header(req, "content-type")?.split(";")[0].trim().toLowerCase() !==
        "application/json" ||
      (req.headers["content-encoding"] !== undefined &&
        header(req, "content-encoding") !== "identity")
    ) {
      return json(res, 415, {
        ok: false,
        error:
          "This registration requires JavaScript and an uncompressed JSON request. Please enable JavaScript and try again.",
      });
    }
    if (!isSameOriginRequest(req)) {
      return json(res, 403, {
        ok: false,
        error:
          "Please register directly on this website, not from another site.",
      });
    }

    const receivedAt = now();
    rateLimits.forEach((entry, address) => {
      if (receivedAt - entry.started >= WINDOW_MS) rateLimits.delete(address);
    });
    // Never trust client-supplied X-Forwarded-For/IP values to evade the limit.
    const address = req.socket.remoteAddress ?? "unknown";
    let limit = rateLimits.get(address);
    if (!limit) {
      if (rateLimits.size >= MAX_RATE_LIMIT_ENTRIES) {
        res.setHeader("Retry-After", "60");
        return json(res, 429, {
          ok: false,
          error: "Too many registration requests. Please wait one minute.",
        });
      }
      limit = { started: receivedAt, count: 0 };
      rateLimits.set(address, limit);
    }
    if (++limit.count > MAX_REQUESTS) {
      res.setHeader(
        "Retry-After",
        String(
          Math.max(
            1,
            Math.ceil((WINDOW_MS - (receivedAt - limit.started)) / 1000)
          )
        )
      );
      return json(res, 429, {
        ok: false,
        error: "Too many registration requests. Please wait one minute.",
      });
    }

    const length = header(req, "content-length");
    if (
      req.headers["content-length"] !== undefined &&
      (!length ||
        !/^\d+$/.test(length) ||
        req.headers["transfer-encoding"] !== undefined)
    ) {
      return json(res, 400, {
        ok: false,
        error: "The registration request has invalid length information.",
      });
    }
    if (length && Number(length) > MAX_BODY_BYTES) {
      req.resume();
      return json(res, 413, {
        ok: false,
        error:
          "The registration request is too large. Please shorten your details.",
      });
    }
    let input: Registration | null;
    try {
      input = cleanRegistration(await readJson(req));
    } catch (error) {
      return json(res, error instanceof BodyError ? error.status : 400, {
        ok: false,
        error:
          error instanceof BodyError
            ? error.message
            : "The registration request is invalid. Please reload the page.",
      });
    }
    if (!input)
      return json(res, 400, {
        ok: false,
        error:
          "Please provide a valid name, email, phone number and SMS checkbox choice from the /replace-9to5 page.",
      });

    const token = getToken()?.trim();
    if (!token) return json(res, 503, { ok: false, error: UNAVAILABLE });
    try {
      // Upsert respects this location's duplicate settings. Never send tags or DND here.
      const contact = await postGhl(fetchImpl, token, "/contacts/upsert", {
        locationId: LOCATION_ID,
        name: input.name,
        email: input.email,
        phone: input.phone,
        source: `Franchise Top Picks master class (${input.source}); SMS checkbox ${input.sms ? "checked" : "unchecked"}`,
        createNewIfDuplicateAllowed: false,
      });
      const contactId = confirmedId(contact.result, "contact");
      if (!contact.ok || !contactId)
        return json(res, 502, { ok: false, error: UNCONFIRMED });

      const noteBody = [
        "Master class registration",
        `Submission ID: ${input.submissionId}`,
        `Received (UTC): ${new Date(receivedAt).toISOString()}`,
        `Page: ${input.source}`,
        `Phone submitted: ${input.phone}`,
        `SMS checkbox: ${input.sms ? "checked" : "unchecked"}`,
        "An unchecked box is not an SMS opt-in and does not change previous consent or opt-out status.",
        `Displayed wording: ${SMS_DISCLOSURE}`,
      ].join("\n");
      const note = await postGhl(
        fetchImpl,
        token,
        `/contacts/${encodeURIComponent(contactId)}/notes`,
        { body: noteBody }
      );
      if (!note.ok || !confirmedId(note.result, "note"))
        return json(res, 502, { ok: false, error: UNCONFIRMED });

      // Add exactly one tag using the additive endpoint, never replace existing tags.
      const tagged = await postGhl(
        fetchImpl,
        token,
        `/contacts/${encodeURIComponent(contactId)}/tags`,
        { tags: [REGISTRATION_TAG] }
      );
      const hasTag =
        tagged.result?.success !== false &&
        tagged.result?.ok !== false &&
        Array.isArray(tagged.result?.tags) &&
        tagged.result.tags.some(
          tag =>
            typeof tag === "string" &&
            tag.trim().toLowerCase() === REGISTRATION_TAG.toLowerCase()
        );
      if (!tagged.ok || !hasTag)
        return json(res, 502, { ok: false, error: UNCONFIRMED });
      return json(res, 200, { ok: true });
    } catch {
      // Provider errors/timeouts can mean a partial write. No retries or PII/provider-body logs.
      return json(res, 502, { ok: false, error: UNCONFIRMED });
    }
  };
}

/** MUST be mounted before global express.json()/urlencoded() and static/SPA fallthrough. */
export function registerFranchiseTopPicksRegistration(
  app: Express,
  options: FranchiseTopPicksRegistrationOptions = {}
): void {
  app.all(ENDPOINT, createFranchiseTopPicksRegistrationHandler(options));
}
