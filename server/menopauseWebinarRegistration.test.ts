import { Readable } from "node:stream";
import type { Express, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMenopauseWebinarRegistrationHandler,
  registerMenopauseWebinarRegistration,
  type MenopauseWebinarRegistrationOptions,
} from "./menopauseWebinarRegistration";

const PATH = "/api/menopause-webinar/register";
const WEBHOOK =
  "https://hooks.example.com/incoming/webinar?secret=offline-test-not-a-credential";
const TIME = Date.parse("2026-12-01T22:00:00.000Z");
const DISCLOSURE =
  "I agree to receive texts from MedMethod Direct about this webinar and follow-up. Reply STOP to opt out, HELP for help. Msg & data rates may apply; frequency varies. Consent is not required to watch.";
const valid = {
  name: "  Taylor Example  ",
  email: "  taylor@example.test  ",
  phone: "(202) 555-0123",
  sms: false,
  source: "/menopause-webinar",
  submissionId: "12345678-1234-4123-8123-123456789abc",
};

type RequestOptions = {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  chunks?: Buffer[];
  address?: string;
  parsedBody?: unknown;
  protocol?: string;
  encrypted?: boolean;
};
function request(body: unknown = valid, options: RequestOptions = {}): Request {
  return Object.assign(
    Readable.from(
      options.chunks ?? [
        Buffer.from(typeof body === "string" ? body : JSON.stringify(body)),
      ]
    ),
    {
      method: options.method ?? "POST",
      headers: {
        host: "medmethoddirect.com",
        "content-type": "application/json",
        origin: "https://medmethoddirect.com",
        "sec-fetch-site": "same-origin",
        ...options.headers,
      },
      protocol: options.protocol ?? "https",
      socket: {
        remoteAddress: options.address ?? "192.0.2.10",
        encrypted: options.encrypted,
      },
      ...(options.parsedBody !== undefined ? { body: options.parsedBody } : {}),
    }
  ) as unknown as Request;
}
function response() {
  const state = {
    status: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
  };
  const res = {
    setHeader(name: string, value: string) {
      state.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      state.status = code;
      return res;
    },
    json(body: unknown) {
      state.body = body;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}
function provider(status = 204, body: string | null = null) {
  return new globalThis.Response(body, { status });
}
function setup(options: MenopauseWebinarRegistrationOptions = {}) {
  // Every test injects BOTH network boundaries. No request can reach live DNS/provider.
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(provider());
  const resolveHostname = vi
    .fn<NonNullable<MenopauseWebinarRegistrationOptions["resolveHostname"]>>()
    .mockResolvedValue(["8.8.8.8"]);
  const handler = createMenopauseWebinarRegistrationHandler({
    fetchImpl,
    resolveHostname,
    webhookUrl: WEBHOOK,
    now: () => TIME,
    ...options,
  });
  return { fetchImpl, resolveHostname, handler };
}
async function invoke(
  handler: ReturnType<typeof createMenopauseWebinarRegistrationHandler>,
  body: unknown = valid,
  options: RequestOptions = {}
) {
  const { res, state } = response();
  await handler(request(body, options), res);
  return state;
}
function expectFailure(
  state: Awaited<ReturnType<typeof invoke>>,
  status: number
) {
  expect(state.status).toBe(status);
  expect(state.body).toEqual({ ok: false, error: expect.any(String) });
  expect(state.headers["cache-control"]).toBe("no-store");
  expect(state.headers["x-content-type-options"]).toBe("nosniff");
  const text = JSON.stringify(state.body);
  for (const privateValue of [
    "taylor@example.test",
    "+12025550123",
    "Taylor Example",
    WEBHOOK,
    "offline-test-not-a-credential",
  ])
    expect(text).not.toContain(privateValue);
}
function payload(fetchImpl: ReturnType<typeof setup>["fetchImpl"], index = 0) {
  return JSON.parse(fetchImpl.mock.calls[index][1]!.body as string);
}
function uniqueId(index: number) {
  return `12345678-1234-4123-8123-${String(index).padStart(12, "0")}`;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("isolated MedMethod Direct menopause webinar registration", () => {
  it("mounts only its endpoint and makes no provider call during registration", () => {
    const all = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>();
    registerMenopauseWebinarRegistration({ all } as unknown as Express, {
      fetchImpl,
      webhookUrl: "",
    });
    expect(all).toHaveBeenCalledTimes(1);
    expect(all).toHaveBeenCalledWith(PATH, expect.any(Function));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   "])(
    "fails closed without dedicated configuration: %s",
    async value => {
      const { handler, fetchImpl, resolveHostname } = setup({
        webhookUrl: () => value,
      });
      expectFailure(await invoke(handler), 503);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(resolveHostname).not.toHaveBeenCalled();
    }
  );

  it("reads only the new dedicated env lazily, with no fallback to any shared integration", async () => {
    vi.stubEnv("MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL", "");
    vi.stubEnv("FTP_GHL_PRIVATE_INTEGRATION_TOKEN", "offline-unused");
    vi.stubEnv("GHL_PRIVATE_INTEGRATION_TOKEN", "offline-unused");
    vi.stubEnv("GHL_WEBHOOK_URL", WEBHOOK);
    vi.stubEnv("MMD_WEBINAR_WEBHOOK_URL", WEBHOOK);
    const { handler, fetchImpl, resolveHostname } = setup({
      webhookUrl: undefined,
    });
    expectFailure(await invoke(handler), 503);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(resolveHostname).not.toHaveBeenCalled();
    vi.stubEnv("MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL", WEBHOOK);
    expect((await invoke(handler)).body).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(WEBHOOK, expect.any(Object));
  });

  it("catches configuration lookup errors without access or disclosure", async () => {
    const { handler, fetchImpl } = setup({
      webhookUrl: () => {
        throw new Error(WEBHOOK);
      },
    });
    expectFailure(await invoke(handler), 503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "sends exactly the flat registration contract with SMS consent %s",
    async sms => {
      const { handler, fetchImpl, resolveHostname } = setup();
      const state = await invoke(handler, {
        ...valid,
        sms,
        source: "/menopause-webinar///",
      });
      expect(state.status).toBe(200);
      expect(state.body).toEqual({ ok: true });
      expect(state.headers["cache-control"]).toBe("no-store");
      expect(resolveHostname).toHaveBeenCalledTimes(1);
      expect(resolveHostname).toHaveBeenCalledWith("hooks.example.com");
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(fetchImpl.mock.calls[0][0]).toBe(WEBHOOK);
      expect(fetchImpl.mock.calls[0][1]).toMatchObject({
        method: "POST",
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      });
      expect(Object.keys(fetchImpl.mock.calls[0][1]!.headers!)).toEqual([
        "Accept",
        "Content-Type",
      ]);
      expect(fetchImpl.mock.calls[0][1]!.signal).toBeInstanceOf(AbortSignal);
      expect(payload(fetchImpl)).toEqual({
        event: "mmd_webinar.registered",
        first_name: "Taylor",
        last_name: "Example",
        email: "taylor@example.test",
        phone: "+12025550123",
        source: "menopause-webinar",
        submitted_at: "2026-12-01T22:00:00.000Z",
        submission_id: valid.submissionId,
        sms_consent: sms,
        sms_consent_text: DISCLOSURE,
      });
      // An unchecked checkbox is false, not an opt-in/DND mutation or messaging action.
      expect(JSON.stringify(payload(fetchImpl))).not.toMatch(
        /locationId|tags|dnd|treatment|answers|order|sendMessage/
      );
    }
  );

  it.each([
    ["Cher", "Cher", ""],
    ["  María   del  Río  ", "María", "del Río"],
    ["Zoë 李 😀", "Zoë", "李 😀"],
  ])(
    "handles Unicode and multi-part/single names: %s",
    async (name, first, last) => {
      const { handler, fetchImpl } = setup();
      expect((await invoke(handler, { ...valid, name })).status).toBe(200);
      expect(payload(fetchImpl)).toMatchObject({
        first_name: first,
        last_name: last,
      });
    }
  );

  it.each([
    ["2025550123", "+12025550123"],
    ["1-202-555-0123", "+12025550123"],
    ["+44 20 7946 0958", "+442079460958"],
  ])("normalizes phone %s to E164", async (phone, expected) => {
    const { handler, fetchImpl } = setup();
    expect((await invoke(handler, { ...valid, phone })).status).toBe(200);
    expect(payload(fetchImpl).phone).toBe(expected);
  });

  it.each([200, 201, 202, 204, 206, 299])(
    "accepts HTTP %i acknowledgment without reading provider body",
    async status => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          provider(status, status === 204 ? null : "<html>acknowledged</html>")
        );
      const { handler } = setup({ fetchImpl });
      expect((await invoke(handler)).body).toEqual({ ok: true });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  );

  it("2xx is only webhook acknowledgment, even when the provider returns JSON-looking content", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(provider(200, '{"ok":false,"contact":null}'));
    const { handler } = setup({ fetchImpl });
    expect((await invoke(handler)).body).toEqual({ ok: true });
  });

  it("waits for acknowledgment, coalesces concurrent retries, and caches only success", async () => {
    let acknowledge!: (value: globalThis.Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(
      () =>
        new Promise(resolve => {
          acknowledge = resolve;
        })
    );
    const { handler } = setup({ fetchImpl });
    const first = response();
    const second = response();
    const one = handler(request(), first.res);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    const two = handler(
      request({ ...valid, source: "/menopause-webinar/" }),
      second.res
    );
    await new Promise(resolve => setImmediate(resolve));
    expect(first.state.status).toBe(0);
    expect(second.state.status).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    acknowledge(provider());
    await Promise.all([one, two]);
    expect(first.state.body).toEqual({ ok: true });
    expect(second.state.body).toEqual({ ok: true });
    expect((await invoke(handler)).body).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects UUID reuse with different payload while pending and after success", async () => {
    let acknowledge!: (value: globalThis.Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(
      () =>
        new Promise(resolve => {
          acknowledge = resolve;
        })
    );
    const { handler } = setup({ fetchImpl });
    const pending = invoke(handler);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expectFailure(await invoke(handler, { ...valid, sms: true }), 409);
    acknowledge(provider());
    await pending;
    expectFailure(
      await invoke(handler, { ...valid, email: "someone@example.test" }),
      409
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("normalizes UUID casing but keeps distinct submission IDs distinct", async () => {
    const { handler, fetchImpl } = setup();
    expect(
      (
        await invoke(handler, {
          ...valid,
          submissionId: valid.submissionId.toUpperCase(),
        })
      ).status
    ).toBe(200);
    expect((await invoke(handler)).status).toBe(200);
    expect(
      (await invoke(handler, { ...valid, submissionId: uniqueId(2) })).status
    ).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(payload(fetchImpl).submission_id).toBe(valid.submissionId);
  });

  it("expires successful idempotency after 15 minutes and documents process-local scope", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({ now: () => time });
    await invoke(handler);
    time += 15 * 60_000 - 1;
    await invoke(handler);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    time++;
    await invoke(handler);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // A separate process/handler cannot share this memory cache.
    const other = setup();
    await invoke(other.handler);
    expect(other.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([301, 302, 307, 308, 400, 401, 403, 429, 500, 503])(
    "fails closed on HTTP %i with no body parsing or automatic retry",
    async status => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          provider(status, `private ${WEBHOOK} taylor@example.test`)
        );
      const { handler } = setup({ fetchImpl });
      expectFailure(await invoke(handler), 502);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    new Error(`private provider error ${WEBHOOK}`),
    new DOMException("offline timeout", "TimeoutError"),
    new TypeError("redirect disallowed"),
  ])(
    "does not log or expose network/timeout/redirect errors",
    async failure => {
      const logs = ["log", "info", "warn", "error", "debug"].map(method =>
        vi.spyOn(console, method as "log").mockImplementation(() => {})
      );
      const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(failure);
      const { handler } = setup({ fetchImpl });
      expectFailure(await invoke(handler), 502);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    }
  );

  it("does not forward inbound credentials, cookies, referer or authorization to webhook redirects", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError("redirect"));
    const { handler } = setup({ fetchImpl });
    expectFailure(
      await invoke(handler, valid, {
        headers: {
          authorization: "Bearer private-inbound-token",
          cookie: "session=private",
          referer: "https://medmethoddirect.com/private",
        },
      }),
      502
    );
    const init = fetchImpl.mock.calls[0][1]!;
    expect(init.redirect).toBe("error");
    expect(JSON.stringify(init)).not.toContain("private-inbound-token");
    expect(JSON.stringify(init)).not.toContain("session=");
    expect(Object.keys(init.headers!)).toEqual(["Accept", "Content-Type"]);
  });

  it("caps an uncooperative provider at exactly 15 seconds and aborts without retry", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>(() => new Promise(() => {}));
    const { handler } = setup({ fetchImpl });
    const { res, state } = response();
    const pending = handler(request(), res);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(state.status).toBe(0);
    const signal = fetchImpl.mock.calls[0][1]!.signal!;
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(15_000);
    await pending;
    expectFailure(state, 502);
    expect(signal.aborted).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("bounds DNS latency too, and never sends after a timed-out DNS check resolves", async () => {
    vi.useFakeTimers();
    let resolveDns!: (value: readonly string[]) => void;
    const resolveHostname = vi.fn<
      NonNullable<MenopauseWebinarRegistrationOptions["resolveHostname"]>
    >(
      () =>
        new Promise(resolve => {
          resolveDns = resolve;
        })
    );
    const { handler, fetchImpl } = setup({ resolveHostname });
    const pending = invoke(handler);
    await vi.waitFor(() => expect(resolveHostname).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(15_000);
    expectFailure(await pending, 502);
    resolveDns(["8.8.8.8"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not cache failure or automatically retry; an explicit later retry can succeed", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(provider());
    const { handler } = setup({ fetchImpl });
    expectFailure(await invoke(handler), 502);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await invoke(handler)).body).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  const invalidBodies = [
    null,
    [],
    true,
    7,
    {},
    ...Object.keys(valid).map(key => ({ ...valid, [key]: undefined })),
    ...[
      { name: "A" },
      { name: "x".repeat(121) },
      { name: "A\nB" },
      { name: "A\u0000B" },
      { name: "A\u0085B" },
      { name: "A\u2028B" },
      { name: "A\ud800B" },
      { name: 42 },
      { email: "no-email" },
      { email: "a@b" },
      { email: "a b@x.test" },
      { email: `${"a".repeat(250)}@x.test` },
      { email: "a\n@x.test" },
      { email: 1 },
      { phone: "555" },
      { phone: "+02025550123" },
      { phone: "442079460958" },
      { phone: "2025550123 ext 1" },
      { phone: "+1234567890123456" },
      { phone: 2025550123 },
      { sms: "false" },
      { sms: 0 },
      { sms: null },
      { submissionId: "bad-uuid" },
      { submissionId: "12345678-1234-0123-8123-123456789abc" },
      { submissionId: "12345678-1234-4123-0123-123456789abc" },
      { submissionId: 123 },
      { answers: { health: "not allowed" } },
      { score: 10 },
      { treatment: "not allowed" },
      { tags: ["injected"] },
      { locationId: "injected" },
      { orders: [] },
      { sms_consent: true },
    ].map(change => ({ ...valid, ...change })),
  ];
  it.each(invalidBodies.map((body, index) => ({ body, index })))(
    "rejects invalid or unexpected fields case $index before access",
    async ({ body }) => {
      const { handler, fetchImpl, resolveHostname } = setup();
      expectFailure(await invoke(handler, body), 400);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(resolveHostname).not.toHaveBeenCalled();
    }
  );

  it.each([
    "/",
    "/replace-9to5",
    "/menopause-webinar/index.html",
    "/menopause-webinar?x=1",
    "/MENOPAUSE-WEBINAR",
    " /menopause-webinar",
    "/menopause-webinar/../",
    "https://medmethoddirect.com/menopause-webinar",
    "/menopause%2dwebinar",
  ])("rejects non-exact/untruthful source %s", async source => {
    const { handler, fetchImpl } = setup();
    expectFailure(await invoke(handler, { ...valid, source }), 400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    "GET",
    "HEAD",
    "OPTIONS",
    "PUT",
    "PATCH",
    "DELETE",
    "TRACE",
    "CONNECT",
    "post",
  ])("returns 405 and Allow POST for method %s", async method => {
    const { handler, fetchImpl } = setup();
    const state = await invoke(handler, valid, { method });
    expectFailure(state, 405);
    expect(state.headers.allow).toBe("POST");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    "text/plain",
    "application/x-www-form-urlencoded",
    "application/jsonp",
    ["application/json"],
  ])("rejects unsupported content type %s", async contentType => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, {
        headers: { "content-type": contentType },
      }),
      415
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("accepts JSON case/charset and identity encoding", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          headers: {
            "content-type": "Application/JSON; charset=UTF-8",
            "content-encoding": "identity",
          },
        })
      ).status
    ).toBe(200);
  });
  it.each(["gzip", "br", ["identity"]])(
    "rejects compressed or ambiguous content encoding %s",
    async encoding => {
      const { handler, fetchImpl } = setup();
      expectFailure(
        await invoke(handler, valid, {
          headers: { "content-encoding": encoding },
        }),
        415
      );
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  const forbiddenHeaders = [
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "invalid" },
    { "sec-fetch-site": ["same-origin"] },
    { origin: "https://evil.example" },
    { origin: "null" },
    { origin: "https://medmethoddirect.com.evil.example" },
    { origin: "http://medmethoddirect.com" },
    { origin: "https://medmethoddirect.com/" },
    { origin: "https://user:pass@medmethoddirect.com" },
    { origin: "https://medmethoddirect.com/path" },
    { origin: ["https://medmethoddirect.com"] },
    { origin: "" },
    { origin: "https://medmethoddirect.com:8443" },
    { origin: "not a URL" },
    { host: undefined },
    { host: "medmethoddirect.com@evil.example" },
    { "x-forwarded-proto": "https,http" },
    { "x-forwarded-proto": ["https"] },
    { origin: "https://evil.example", "x-forwarded-host": "evil.example" },
  ];
  it.each(forbiddenHeaders.map((headers, index) => ({ headers, index })))(
    "blocks cross-origin/ambiguous metadata case $index",
    async ({ headers }) => {
      const { handler, fetchImpl } = setup();
      expectFailure(await invoke(handler, valid, { headers }), 403);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );
  it("accepts the hosting gateway's single protocol without trusting forwarded host", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          protocol: "http",
          headers: {
            "x-forwarded-proto": "https",
            "x-forwarded-host": "ignored.example",
          },
        })
      ).status
    ).toBe(200);
  });
  it("supports direct development with exact origin port and encrypted sockets", async () => {
    const first = setup();
    expect(
      (
        await invoke(first.handler, valid, {
          protocol: "http",
          headers: { host: "localhost:3000", origin: "http://localhost:3000" },
        })
      ).status
    ).toBe(200);
    const second = setup();
    expect(
      (
        await invoke(second.handler, valid, {
          protocol: "http",
          encrypted: true,
        })
      ).status
    ).toBe(200);
  });
  it("allows non-browser clients with absent origin/fetch metadata", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          headers: { origin: undefined, "sec-fetch-site": undefined },
        })
      ).status
    ).toBe(200);
  });

  it.each(["", "{bad JSON", "null", "[]", '"hello"', "{} {}"])(
    "rejects malformed or non-object JSON %s",
    async body => {
      const { handler, fetchImpl } = setup();
      expectFailure(await invoke(handler, body), 400);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );
  it("rejects invalid UTF-8", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, { chunks: [Buffer.from([0xff])] }),
      400
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("fails closed if mounted after a global body parser", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(await invoke(handler, valid, { parsedBody: valid }), 503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it.each(["not-a-length", "-1", ["10"], ""])(
    "rejects ambiguous length %s",
    async length => {
      const { handler, fetchImpl } = setup();
      expectFailure(
        await invoke(handler, valid, { headers: { "content-length": length } }),
        400
      );
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );
  it("rejects simultaneous length and transfer encoding", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, {
        headers: { "content-length": "100", "transfer-encoding": "chunked" },
      }),
      400
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("rejects declared oversize before reading", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, { headers: { "content-length": "8193" } }),
      413
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("accepts exactly 8192 bytes split across chunks without permitting extra fields", async () => {
    const { handler } = setup();
    const text = JSON.stringify(valid);
    const body = Buffer.from(text + " ".repeat(8192 - Buffer.byteLength(text)));
    expect(body.length).toBe(8192);
    expect(
      (
        await invoke(handler, valid, {
          chunks: [body.subarray(0, 80), body.subarray(80)],
        })
      ).status
    ).toBe(200);
  });
  it("accepts Unicode split in the middle of a multibyte character", async () => {
    const { handler, fetchImpl } = setup();
    const body = Buffer.from(
      JSON.stringify({ ...valid, name: "José Example" })
    );
    const split = body.indexOf(Buffer.from("é")) + 1;
    expect(
      (
        await invoke(handler, valid, {
          chunks: [body.subarray(0, split), body.subarray(split)],
        })
      ).status
    ).toBe(200);
    expect(payload(fetchImpl).first_name).toBe("José");
  });
  it.each([false, true])(
    "rejects actual Unicode >8192-byte body regardless of declared short length %s",
    async declared => {
      const { handler, fetchImpl } = setup();
      const body = Buffer.from(
        JSON.stringify({ ...valid, name: "é".repeat(4500) })
      );
      expect(body.length).toBeGreaterThan(8192);
      expectFailure(
        await invoke(handler, valid, {
          chunks: [body.subarray(0, 100), body.subarray(100)],
          headers: declared ? { "content-length": "1" } : {},
        }),
        413
      );
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );
  it.each(["aborted", "error"])(
    "handles %s streams without provider access or leaked error",
    async event => {
      const { handler, fetchImpl } = setup();
      const req = Object.assign(new Readable({ read() {} }), {
        method: "POST",
        headers: {
          host: "medmethoddirect.com",
          "content-type": "application/json",
        },
        socket: { remoteAddress: "192.0.2.10" },
        protocol: "https",
      }) as unknown as Request;
      const { res, state } = response();
      const pending = handler(req, res);
      req.emit(event, new Error("private stream detail"));
      await pending;
      expectFailure(state, 400);
      expect(fetchImpl).not.toHaveBeenCalled();
      req.destroy();
    }
  );

  const unsafeUrls = [
    "not a URL",
    "http://hooks.example.com/x",
    "ftp://hooks.example.com/x",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://user:pass@hooks.example.com/x",
    "https://hooks.example.com/x#private",
    "https://localhost/hook",
    "https://sub.localhost/hook",
    "https://service.local/hook",
    "https://metadata.google.internal/",
    "https://intranet/hook",
    "https://127.0.0.1/",
    "https://127.1/",
    "https://2130706433/",
    "https://0x7f000001/",
    "https://0.0.0.0/",
    "https://10.1.2.3/",
    "https://172.16.0.1/",
    "https://192.168.1.1/",
    "https://169.254.169.254/",
    "https://100.64.0.1/",
    "https://224.0.0.1/",
    "https://192.0.2.10/",
    "https://198.51.100.1/",
    "https://203.0.113.1/",
    "https://[::1]/",
    "https://[::]/",
    "https://[::ffff:127.0.0.1]/",
    "https://[fc00::1]/",
    "https://[fe80::1]/",
    "https://[2001:db8::1]/",
  ];
  it.each(unsafeUrls)(
    "rejects unsafe webhook config %s without DNS or provider access",
    async webhookUrl => {
      const { handler, fetchImpl, resolveHostname } = setup({ webhookUrl });
      expectFailure(await invoke(handler), 503);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(resolveHostname).not.toHaveBeenCalled();
    }
  );
  it.each(
    [
      [],
      ["127.0.0.1"],
      ["8.8.8.8", "10.0.0.1"],
      ["::ffff:127.0.0.1"],
      ["fc00::1"],
      ["not-an-IP"],
    ].map(addresses => ({ addresses }))
  )(
    "rejects hosts resolving to non-public/empty/mixed addresses $addresses",
    async ({ addresses }) => {
      const resolveHostname = vi
        .fn<
          NonNullable<MenopauseWebinarRegistrationOptions["resolveHostname"]>
        >()
        .mockResolvedValue(addresses);
      const { handler, fetchImpl } = setup({ resolveHostname });
      expectFailure(await invoke(handler), 503);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );
  it("fails closed on DNS errors without exposing configuration", async () => {
    const { handler, fetchImpl } = setup({
      resolveHostname: async () => {
        throw new Error(WEBHOOK);
      },
    });
    expectFailure(await invoke(handler), 503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it.each([
    "https://hooks.example.com:8443/deep/path?key=abc&version=1",
    "https://hooks.zapier.com/hooks/catch/123/a/",
    "https://8.8.8.8/webhook",
    "https://[2606:4700:4700::1111]/webhook",
  ])(
    "does not overrestrict legitimate secure webhook config %s",
    async webhookUrl => {
      const { handler, fetchImpl } = setup({ webhookUrl });
      expect((await invoke(handler)).body).toEqual({ ok: true });
      expect(fetchImpl.mock.calls[0][0]).toBe(webhookUrl);
    }
  );

  it("rate limits 120 attempts per raw socket IP/minute despite spoofed forwarded headers", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({ webhookUrl: "", now: () => time });
    for (let index = 0; index < 120; index++) {
      expect(
        (
          await invoke(handler, valid, {
            headers: {
              "x-forwarded-for": `192.0.2.${index}`,
              forwarded: `for=198.51.100.${index}`,
            },
          })
        ).status
      ).toBe(503);
    }
    const limited = await invoke(handler);
    expectFailure(limited, 429);
    expect(limited.headers["retry-after"]).toBe("60");
    expect(
      (await invoke(handler, valid, { address: "192.0.2.11" })).status
    ).toBe(503);
    time += 59_000;
    expect((await invoke(handler)).headers["retry-after"]).toBe("1");
    time += 1000;
    expect((await invoke(handler)).status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("bounds rate-limit memory without evicting live buckets", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({ webhookUrl: "", now: () => time });
    for (let index = 0; index < 2000; index++)
      expect(
        (await invoke(handler, valid, { address: `offline-${index}` })).status
      ).toBe(503);
    expectFailure(
      await invoke(handler, valid, { address: "offline-new" }),
      429
    );
    time += 60_000;
    expect(
      (await invoke(handler, valid, { address: "offline-new" })).status
    ).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("bounds successful idempotency memory and reclaims only expired entries", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({ now: () => time });
    for (let index = 0; index < 2000; index++)
      expect(
        (
          await invoke(
            handler,
            { ...valid, submissionId: uniqueId(index) },
            { address: `offline-${index}` }
          )
        ).status
      ).toBe(200);
    expectFailure(
      await invoke(
        handler,
        { ...valid, submissionId: uniqueId(2001) },
        { address: "offline-0" }
      ),
      503
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2000);
    expect(
      (
        await invoke(
          handler,
          { ...valid, submissionId: uniqueId(0) },
          { address: "offline-0" }
        )
      ).status
    ).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2000);
    time += 15 * 60_000;
    expect(
      (
        await invoke(
          handler,
          { ...valid, submissionId: uniqueId(2001) },
          { address: "offline-0" }
        )
      ).status
    ).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2001);
  });
});
