import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Express, Request, Response } from "express";

const ENDPOINT = "/api/menopause-webinar/register";
const MAX_BODY_BYTES = 8192;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;
const MAX_ENTRIES = 2000;
const IDEMPOTENCY_TTL_MS = 15 * 60_000;
const PROVIDER_TIMEOUT_MS = 15_000;
const SMS_CONSENT_TEXT =
  "I agree to receive texts from MedMethod Direct about this webinar and follow-up. Reply STOP to opt out, HELP for help. Msg & data rates may apply; frequency varies. Consent is not required to watch.";
const UNAVAILABLE =
  "Webinar registration is temporarily unavailable because its secure connection is not configured. Please contact MedMethod Direct for help.";
const UNCONFIRMED =
  "We could not confirm your registration. Your details may already have been saved. Please contact MedMethod Direct before submitting again.";
const INVALID =
  "Please provide a valid name, email, phone number, SMS checkbox choice and submission ID from the /menopause-webinar page.";

type ResultStatus = 200 | 502 | 503;
type Registration = {
  name: string;
  email: string;
  phone: string;
  sms: boolean;
  source: "/menopause-webinar";
  submissionId: string;
};
type RateLimit = { started: number; count: number };
type Deduplication = {
  hash: string;
  expiresAt: number;
  pending?: Promise<ResultStatus>;
};

export interface MenopauseWebinarRegistrationOptions {
  fetchImpl?: typeof fetch;
  /** Dedicated server-only URL, including optional query secret. No shared-env fallback. */
  webhookUrl?: string | (() => string | undefined);
  now?: () => number;
  /** Offline-test seam. Production rejects names resolving to any non-public address. */
  resolveHostname?: (hostname: string) => Promise<readonly string[]>;
}

function header(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === "string" ? value : undefined;
}

function json(res: Response, status: number, error?: string): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(status).json(error ? { ok: false, error } : { ok: true });
}

function isSameOriginRequest(req: Request): boolean {
  const site = header(req, "sec-fetch-site");
  if (
    req.headers["sec-fetch-site"] !== undefined &&
    (!site || !["same-origin", "none"].includes(site))
  )
    return false;
  // Non-browser clients may omit both headers; this is not an authentication boundary.
  if (req.headers.origin === undefined) return true;
  const origin = header(req, "origin");
  const host = header(req, "host");
  if (!origin || !host || /[\s/@\\?#]/.test(host)) return false;
  // Gateway TLS termination: accept only a single protocol, never Forwarded-Host.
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
  if (protocol !== "http" && protocol !== "https") return false;
  try {
    const supplied = new URL(origin);
    return (
      supplied.origin === origin &&
      supplied.origin === new URL(`${protocol}://${host}`).origin
    );
  } catch {
    return false;
  }
}

function cleanRegistration(data: unknown): Registration | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const input = data as Record<string, unknown>;
  // Registration contact data only: reject, rather than forward, health/CRM/order fields.
  const allowed = ["name", "email", "phone", "sms", "source", "submissionId"];
  if (
    Object.keys(input).some(key => !allowed.includes(key)) ||
    typeof input.name !== "string" ||
    typeof input.email !== "string" ||
    typeof input.phone !== "string" ||
    typeof input.sms !== "boolean" ||
    typeof input.source !== "string" ||
    typeof input.submissionId !== "string"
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
    /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(input.name + input.email) ||
    // Escaped lone surrogates are valid JSON but not valid Unicode contact text.
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
      name + email
    ) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^\+?[0-9 ().-]+$/.test(rawPhone) ||
    digits.length < 10 ||
    digits.length > 15 ||
    source !== "/menopause-webinar" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.submissionId
    )
  )
    return null;
  let phone: string;
  if (rawPhone.startsWith("+")) phone = "+" + digits;
  else if (digits.length === 10) phone = "+1" + digits;
  else if (digits.length === 11 && digits.startsWith("1")) phone = "+" + digits;
  else return null; // International numbers outside NANP need an explicit + prefix.
  if (!/^\+[1-9]\d{9,14}$/.test(phone)) return null;
  return {
    name: name.replace(/\s+/g, " "),
    email,
    phone,
    sms: input.sms,
    source,
    submissionId: input.submissionId.toLowerCase(),
  };
}

class BodyError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/** Must run before any global body parser: count actual bytes, not JS characters. */
async function readJson(req: Request): Promise<unknown> {
  if (req.body !== undefined)
    throw new BodyError(
      503,
      "Webinar registration is temporarily unavailable. Please contact MedMethod Direct for help."
    );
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
      req.once("error", () => {}); // A late ECONNRESET must not become an unhandled error.
      req.resume(); // Drain without buffering or destroying the response socket.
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

/** Public routable addresses only, including normalized alternate IPv4 spellings. */
function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 &&
        (b === 168 ||
          (b === 0 && (c === 0 || c === 2)) ||
          (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) === 6) {
    // Only global unicast; reject mapped IPv4, link-local, ULA, multicast and tunnels.
    const canonical = new URL(`https://[${address}]/`).hostname
      .slice(1, -1)
      .toLowerCase();
    return (
      /^[23][0-9a-f]{3}:/.test(canonical) &&
      !canonical.startsWith("2001:db8:") &&
      !canonical.startsWith("2001:0:") &&
      !canonical.startsWith("2001::") &&
      !canonical.startsWith("2002:")
    );
  }
  return false;
}

function secureWebhookUrl(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname
      .replace(/^\[|\]$/g, "")
      .replace(/\.$/, "")
      .toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      // A query may carry a webhook secret; it is deliberately allowed and never logged.
      /[\u0000-\u0020\u007f\\]/.test(value.trim()) ||
      !hostname ||
      (!isIP(hostname) &&
        (!hostname.includes(".") ||
          !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
            hostname
          ) ||
          /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid)$/.test(
            hostname
          ))) ||
      (isIP(hostname) && !isPublicAddress(hostname))
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * Independent registration-only webhook adapter. No CRM token, location, tags, notes,
 * health answers, database access or automatic messaging. A 2xx (even empty/HTML)
 * means only that the configured webhook acknowledged delivery; bodies are not read.
 *
 * Deduplication is IN-PROCESS ONLY, not durable or cross-replica/exactly-once delivery.
 * It stores hashes + status promises, not contact fields; successes expire in 15 min.
 * Failures are not cached: an explicit resubmission can duplicate a prior partial write.
 * DNS is checked before sending; operators must use a trusted, stable webhook hostname
 * (fetch resolves again, so this is not a DNS-rebinding-resistant egress firewall).
 */
export function createMenopauseWebinarRegistrationHandler(
  options: MenopauseWebinarRegistrationOptions = {}
) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const resolveHostname =
    options.resolveHostname ??
    (async (hostname: string) =>
      (await lookup(hostname, { all: true, verbatim: true })).map(
        answer => answer.address
      ));
  const configuredUrl = options.webhookUrl;
  const getWebhookUrl =
    typeof configuredUrl === "function"
      ? configuredUrl
      : configuredUrl !== undefined
        ? () => configuredUrl
        : () => process.env.MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL;
  const rateLimits = new Map<string, RateLimit>();
  const submissions = new Map<string, Deduplication>();

  async function deliver(
    url: URL,
    input: Registration,
    receivedAt: number
  ): Promise<ResultStatus> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Webhook delivery deadline exceeded"));
      }, PROVIDER_TIMEOUT_MS);
    });
    const send = async (): Promise<ResultStatus> => {
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      let addresses: readonly string[];
      try {
        addresses = isIP(hostname)
          ? [hostname]
          : await resolveHostname(hostname);
      } catch {
        return 503;
      }
      if (
        !addresses.length ||
        addresses.some(address => !isPublicAddress(address))
      )
        return 503;
      // A timed-out DNS lookup must never later send the contact.
      if (controller.signal.aborted) return 502;
      const [firstName, ...rest] = input.name.split(" ");
      const response = await fetchImpl(url.href, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          event: "mmd_webinar.registered",
          first_name: firstName,
          last_name: rest.join(" "),
          email: input.email,
          phone: input.phone,
          source: "menopause-webinar",
          submitted_at: new Date(receivedAt).toISOString(),
          submission_id: input.submissionId,
          sms_consent: input.sms,
          sms_consent_text: SMS_CONSENT_TEXT,
        }),
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      // Never parse, echo or log provider bodies (including potentially unbounded HTML).
      try {
        void response.body?.cancel().catch(() => {});
      } catch {
        /* no logging */
      }
      return response.status >= 200 && response.status < 300 ? 200 : 502;
    };
    try {
      return await Promise.race([send(), deadline]);
    } catch {
      return 502; // No retry: a network error/timeout may follow a successful provider write.
    } finally {
      clearTimeout(timer);
    }
  }

  return async function menopauseWebinarRegistrationHandler(
    req: Request,
    res: Response
  ): Promise<void> {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return json(res, 405, "Please submit the registration form using POST.");
    }
    const receivedAt = now();
    rateLimits.forEach((entry, key) => {
      if (receivedAt - entry.started >= WINDOW_MS) rateLimits.delete(key);
    });
    // Raw socket only: req.ip / Forwarded / X-Forwarded-For cannot bypass this bound.
    const address = req.socket.remoteAddress ?? "unknown";
    let limit = rateLimits.get(address);
    if (!limit && rateLimits.size < MAX_ENTRIES) {
      limit = { started: receivedAt, count: 0 };
      rateLimits.set(address, limit);
    }
    if (!limit || ++limit.count > MAX_REQUESTS) {
      res.setHeader(
        "Retry-After",
        String(
          limit
            ? Math.max(
                1,
                Math.ceil((WINDOW_MS - (receivedAt - limit.started)) / 1000)
              )
            : 60
        )
      );
      return json(
        res,
        429,
        "Too many registration requests. Please wait one minute."
      );
    }
    if (
      header(req, "content-type")?.split(";")[0].trim().toLowerCase() !==
        "application/json" ||
      (req.headers["content-encoding"] !== undefined &&
        header(req, "content-encoding") !== "identity")
    )
      return json(
        res,
        415,
        "This registration requires an uncompressed JSON request. Please reload the page and try again."
      );
    if (!isSameOriginRequest(req))
      return json(
        res,
        403,
        "Please register directly on this website, not from another site."
      );
    const length = header(req, "content-length");
    if (
      req.headers["content-length"] !== undefined &&
      (!length ||
        !/^\d+$/.test(length) ||
        req.headers["transfer-encoding"] !== undefined)
    )
      return json(
        res,
        400,
        "The registration request has invalid length information."
      );
    if (length && Number(length) > MAX_BODY_BYTES) {
      req.resume();
      return json(
        res,
        413,
        "The registration request is too large. Please shorten your details."
      );
    }
    let input: Registration | null;
    try {
      input = cleanRegistration(await readJson(req));
    } catch (error) {
      return json(
        res,
        error instanceof BodyError ? error.status : 400,
        error instanceof BodyError ? error.message : INVALID
      );
    }
    if (!input) return json(res, 400, INVALID);
    let url: URL | null;
    try {
      url = secureWebhookUrl(getWebhookUrl());
    } catch {
      url = null;
    }
    if (!url) return json(res, 503, UNAVAILABLE);

    submissions.forEach((entry, key) => {
      if (!entry.pending && entry.expiresAt <= receivedAt)
        submissions.delete(key);
    });
    const key = createHash("sha256").update(input.submissionId).digest("hex");
    const hash = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    let entry = submissions.get(key);
    if (entry && entry.hash !== hash)
      return json(
        res,
        409,
        "This submission ID was already used with different details. Please reload the registration form."
      );
    if (!entry) {
      if (submissions.size >= MAX_ENTRIES)
        return json(
          res,
          503,
          "Webinar registration is temporarily busy. Please wait before trying again."
        );
      entry = { hash, expiresAt: receivedAt + IDEMPOTENCY_TTL_MS };
      const current = entry;
      current.pending = deliver(url, input, receivedAt).then(status => {
        if (status === 200) {
          current.pending = undefined;
          current.expiresAt = now() + IDEMPOTENCY_TTL_MS;
        } else submissions.delete(key);
        return status;
      });
      submissions.set(key, current);
    }
    const status = entry.pending ? await entry.pending : 200;
    return json(
      res,
      status,
      status === 200 ? undefined : status === 503 ? UNAVAILABLE : UNCONFIRMED
    );
  };
}

/** MUST mount before global express.json()/urlencoded() and static/SPA fallthrough. */
export function registerMenopauseWebinarRegistration(
  app: Express,
  options: MenopauseWebinarRegistrationOptions = {}
): void {
  app.all(ENDPOINT, createMenopauseWebinarRegistrationHandler(options));
}
