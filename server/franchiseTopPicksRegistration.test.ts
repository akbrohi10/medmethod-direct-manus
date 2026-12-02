import { Readable } from "node:stream";
import type { Express, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFranchiseTopPicksRegistrationHandler,
  registerFranchiseTopPicksRegistration,
  type FranchiseTopPicksRegistrationOptions,
} from "./franchiseTopPicksRegistration";

const PATH = "/api/franchise-top-picks/register";
const TEST_TOKEN = "offline-test-token-not-a-credential";
const TIME = Date.parse("2026-12-01T19:15:00.000Z");
const DISCLOSURE =
  "(Optional) I agree to receive texts from Franchise Top Picks about this master class and follow-up. Reply STOP to opt out, HELP for help. Msg & data rates may apply; frequency varies.";
const valid = {
  name: "  Taylor Example  ",
  email: "  taylor@example.test  ",
  phone: "(202) 555-0123",
  sms: false,
  source: "/replace-9to5",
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
  const chunks = options.chunks ?? [
    Buffer.from(typeof body === "string" ? body : JSON.stringify(body)),
  ];
  return Object.assign(Readable.from(chunks), {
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
  }) as unknown as Request;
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

function provider(body: unknown, status = 200): globalThis.Response {
  return new globalThis.Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function successfulFetch() {
  return vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(provider({ contact: { id: "contact/with space" } }))
    .mockResolvedValueOnce(provider({ note: { id: "note-1" } }))
    .mockResolvedValueOnce(
      provider({ tags: ["Existing tag", "Master Class 9 To 5"] })
    );
}

function setup(options: FranchiseTopPicksRegistrationOptions = {}) {
  const fetchImpl = successfulFetch();
  const handler = createFranchiseTopPicksRegistrationHandler({
    fetchImpl,
    token: TEST_TOKEN,
    now: () => TIME,
    ...options,
  });
  return { fetchImpl, handler };
}

async function invoke(
  handler: ReturnType<typeof createFranchiseTopPicksRegistrationHandler>,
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
  expect((state.body as { error: string }).error.length).toBeGreaterThan(20);
  expect(state.headers["cache-control"]).toBe("no-store");
  expect(state.headers["x-content-type-options"]).toBe("nosniff");
}

function payload(fetchImpl: ReturnType<typeof successfulFetch>, index: number) {
  return JSON.parse(fetchImpl.mock.calls[index][1]!.body as string);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isolated Franchise Top Picks registration", () => {
  it("mounts only the new endpoint with all methods handled locally", () => {
    const all = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>();
    registerFranchiseTopPicksRegistration({ all } as unknown as Express, {
      fetchImpl,
      token: "",
    });
    expect(all).toHaveBeenCalledOnce();
    expect(all).toHaveBeenCalledWith(PATH, expect.any(Function));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   "])(
    "missing dedicated configuration (%s) returns an honest 503 with zero provider calls",
    async token => {
      const { handler, fetchImpl } = setup({ token: () => token });
      const state = await invoke(handler);
      expectFailure(state, 503);
      expect((state.body as { error: string }).error).toContain(
        "not configured"
      );
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])(
    "confirms all three steps and stores exact evidence with SMS %s, without changing DND or other tags",
    async sms => {
      const timeout = vi.spyOn(AbortSignal, "timeout");
      const { handler, fetchImpl } = setup();
      const state = await invoke(handler, {
        ...valid,
        sms,
        source: "/replace-9to5/",
        dnd: false,
        tags: ["INJECTED"],
        locationId: "wrong",
      });
      expect(state.status).toBe(200);
      expect(state.body).toEqual({ ok: true });
      expect(state.headers["cache-control"]).toBe("no-store");
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(fetchImpl.mock.calls.map(call => call[0])).toEqual([
        "https://services.leadconnectorhq.com/contacts/upsert",
        "https://services.leadconnectorhq.com/contacts/contact%2Fwith%20space/notes",
        "https://services.leadconnectorhq.com/contacts/contact%2Fwith%20space/tags",
      ]);
      for (const [, init] of fetchImpl.mock.calls) {
        expect(init).toMatchObject({
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: `Bearer ${TEST_TOKEN}`,
            Version: "v3",
            Accept: "application/json",
            "Content-Type": "application/json",
          },
        });
        expect(init!.signal).toBeInstanceOf(AbortSignal);
        expect(JSON.stringify(init!.body).toLowerCase()).not.toContain("dnd");
      }
      expect(timeout).toHaveBeenCalledTimes(3);
      expect(timeout.mock.calls).toEqual([[15000], [15000], [15000]]);
      expect(payload(fetchImpl, 0)).toEqual({
        locationId: "hVvYB9XL0LAVA6EJHyx5",
        name: "Taylor Example",
        email: "taylor@example.test",
        phone: "+12025550123",
        source: `Franchise Top Picks master class (/replace-9to5); SMS checkbox ${sms ? "checked" : "unchecked"}`,
        createNewIfDuplicateAllowed: false,
      });
      expect(payload(fetchImpl, 1)).toEqual({
        body: [
          "Master class registration",
          `Submission ID: ${valid.submissionId}`,
          "Received (UTC): 2026-12-01T19:15:00.000Z",
          "Page: /replace-9to5",
          "Phone submitted: +12025550123",
          `SMS checkbox: ${sms ? "checked" : "unchecked"}`,
          "An unchecked box is not an SMS opt-in and does not change previous consent or opt-out status.",
          `Displayed wording: ${DISCLOSURE}`,
        ].join("\n"),
      });
      expect(payload(fetchImpl, 2)).toEqual({ tags: ["Master Class 9 To 5"] });
      expect(JSON.stringify(state.body)).not.toContain("contact");
    }
  );

  it("does not respond or start the next step until each preceding step confirms", async () => {
    const resolvers: Array<(value: globalThis.Response) => void> = [];
    const fetchImpl = vi.fn<typeof fetch>(
      () => new Promise(resolve => resolvers.push(resolve))
    );
    const { handler } = setup({ fetchImpl });
    const { res, state } = response();
    const pending = handler(request(), res);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(state.status).toBe(0);
    resolvers[0](provider({ contact: { id: "c1" } }));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    expect(state.status).toBe(0);
    resolvers[1](provider({ note: { id: "n1" } }));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(3));
    expect(state.status).toBe(0);
    resolvers[2](provider({ tags: ["Master Class 9 To 5"] }));
    await pending;
    expect(state.body).toEqual({ ok: true });
  });

  const failureCases = [
    {
      label: "HTTP failure even with valid-looking body",
      body: "valid",
      status: 500,
    },
    { label: "authentication failure", body: {}, status: 401 },
    { label: "provider throttling", body: {}, status: 429 },
    { label: "null body", body: null },
    { label: "array body", body: [] },
    { label: "empty object", body: {} },
    {
      label: "blank ID or missing tag",
      body: { contact: { id: "  " }, note: { id: "  " }, tags: ["wrong tag"] },
    },
    {
      label: "numeric ID or non-string tag",
      body: {
        contact: { id: 42 },
        note: { id: 42 },
        tags: [{ name: "Master Class 9 To 5" }],
      },
    },
    { label: "explicit failure", body: "explicit-failure" },
    { label: "invalid JSON", body: "invalid-json" },
    { label: "network failure", body: "network-failure" },
    { label: "timeout", body: "timeout" },
  ];
  describe.each([0, 1, 2])("provider failure at step %i", step => {
    it.each(failureCases)(
      "fails closed for $label with no retries or later steps",
      async failure => {
        const bodies = [
          { contact: { id: "c1" } },
          { note: { id: "n1" } },
          { tags: ["Master Class 9 To 5"] },
        ];
        const fetchImpl = vi.fn<typeof fetch>();
        for (let i = 0; i < step; i++)
          fetchImpl.mockResolvedValueOnce(provider(bodies[i]));
        if (failure.body === "network-failure")
          fetchImpl.mockRejectedValueOnce(
            new Error("private provider detail taylor@example.test")
          );
        else if (failure.body === "timeout")
          fetchImpl.mockRejectedValueOnce(
            new DOMException("Timed out", "TimeoutError")
          );
        else if (failure.body === "invalid-json")
          fetchImpl.mockResolvedValueOnce(
            new globalThis.Response("not JSON", { status: 200 })
          );
        else
          fetchImpl.mockResolvedValueOnce(
            provider(
              failure.body === "valid"
                ? bodies[step]
                : failure.body === "explicit-failure"
                  ? { ...bodies[step], success: false }
                  : failure.body,
              failure.status ?? 200
            )
          );
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        const info = vi.spyOn(console, "info").mockImplementation(() => {});
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const { handler } = setup({ fetchImpl });
        const state = await invoke(handler);
        expectFailure(state, 502);
        expect((state.body as { error: string }).error).toContain(
          "may already have been saved"
        );
        expect(fetchImpl).toHaveBeenCalledTimes(step + 1);
        expect(JSON.stringify(state.body)).not.toContain("taylor@example.test");
        expect(log).not.toHaveBeenCalled();
        expect(info).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
      }
    );
  });

  it("accepts the source's case-insensitive trimmed confirmation tag", async () => {
    const fetchImpl = successfulFetch();
    fetchImpl
      .mockReset()
      .mockResolvedValueOnce(provider({ contact: { id: "c1" } }))
      .mockResolvedValueOnce(provider({ note: { id: "n1" } }))
      .mockResolvedValueOnce(provider({ tags: ["  master class 9 to 5  "] }));
    const { handler } = setup({ fetchImpl });
    expect((await invoke(handler)).body).toEqual({ ok: true });
  });

  it.each([
    ["2025550123", "+12025550123"],
    ["1-202-555-0123", "+12025550123"],
    ["+44 20 7946 0958", "+442079460958"],
  ])("normalizes valid phone %s", async (phone, expected) => {
    const { handler, fetchImpl } = setup();
    expect((await invoke(handler, { ...valid, phone })).status).toBe(200);
    expect(payload(fetchImpl, 0).phone).toBe(expected);
  });

  it.each([undefined, "bad-uuid", "12345678-1234-0123-8123-123456789abc"])(
    "generates a safe evidence ID when submissionId is %s",
    async submissionId => {
      const { handler, fetchImpl } = setup();
      expect((await invoke(handler, { ...valid, submissionId })).status).toBe(
        200
      );
      expect(payload(fetchImpl, 1).body).toMatch(
        /Submission ID: [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\n/
      );
    }
  );

  const invalidBodies = [
    null,
    [],
    true,
    7,
    {},
    ...["name", "email", "phone", "sms", "source"].map(key => ({
      ...valid,
      [key]: undefined,
    })),
    ...[
      { name: "A" },
      { name: "n".repeat(121) },
      { name: "A\nB" },
      { name: 42 },
      { email: "no-email" },
      { email: "a@b" },
      { email: "a b@example.test" },
      { email: `${"a".repeat(250)}@x.test` },
      { phone: "555" },
      { phone: "+02025550123" },
      { phone: "442079460958" },
      { phone: "2025550123 ext 1" },
      { phone: "+1234567890123456" },
      { phone: 2025550123 },
      { sms: "false" },
      { sms: 0 },
    ].map(change => ({ ...valid, ...change })),
  ];
  it.each(invalidBodies.map((body, index) => ({ body, index })))(
    "rejects invalid fields case $index before any fetch",
    async ({ body }) => {
      const { handler, fetchImpl } = setup();
      expectFailure(await invoke(handler, body), 400);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  it.each([
    "/",
    "/replace9to5",
    "/replace9to5/index.html",
    "/index.html",
    "/replace-9to5/index.html",
    "https://example.test/replace-9to5",
    "/replace-9to5?x=1",
    "/REPLACE-9TO5",
    " /replace-9to5",
    "/replace-9to5/../",
    "/replace%2d9to5",
  ])("rejects untruthful or non-exact source %s", async source => {
    const { handler, fetchImpl } = setup();
    expectFailure(await invoke(handler, { ...valid, source }), 400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each(["GET", "HEAD", "OPTIONS", "PUT", "DELETE"])(
    "rejects %s without provider calls",
    async method => {
      const { handler, fetchImpl } = setup();
      const state = await invoke(handler, valid, { method });
      expectFailure(state, 405);
      expect(state.headers.allow).toBe("POST");
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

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

  it("accepts JSON content type case and charset parameters", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          headers: { "content-type": "Application/JSON; charset=UTF-8" },
        })
      ).status
    ).toBe(200);
  });

  it("rejects compressed bodies", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, { headers: { "content-encoding": "gzip" } }),
      415
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  const forbiddenHeaders = [
    { "sec-fetch-site": "cross-site" },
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
    {
      "sec-fetch-site": "same-site",
      origin: "https://sub.medmethoddirect.com",
    },
  ];
  it.each(forbiddenHeaders.map((headers, index) => ({ headers, index })))(
    "blocks cross-origin/ambiguous header case $index",
    async ({ headers }) => {
      const { handler, fetchImpl } = setup();
      expectFailure(await invoke(handler, valid, { headers }), 403);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  it("accepts the gateway's single https protocol with the actual Host", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          protocol: "http",
          headers: { "x-forwarded-proto": "https" },
        })
      ).status
    ).toBe(200);
  });

  it("compares explicit non-default ports and supports direct HTTP development", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          protocol: "http",
          headers: { host: "localhost:3000", origin: "http://localhost:3000" },
        })
      ).status
    ).toBe(200);
  });

  it("permits source-style non-browser requests without Origin or Fetch Metadata", async () => {
    const { handler } = setup();
    expect(
      (
        await invoke(handler, valid, {
          headers: { origin: undefined, "sec-fetch-site": undefined },
        })
      ).status
    ).toBe(200);
  });

  it.each(["", "{bad JSON", "null", "[]", '"hello"'])(
    "rejects malformed or non-object JSON %s",
    async body => {
      const { handler, fetchImpl } = setup();
      expectFailure(await invoke(handler, body), 400);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  );

  it("rejects invalid UTF-8 without provider calls", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, { chunks: [Buffer.from([0xff])] }),
      400
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails closed if accidentally mounted after a body parser", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(await invoke(handler, valid, { parsedBody: valid }), 503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each(["not-a-length", "-1", ["10"], ""])(
    "rejects ambiguous content length %s",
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

  it("rejects declared oversized payload before reading or fetching", async () => {
    const { handler, fetchImpl } = setup();
    expectFailure(
      await invoke(handler, valid, { headers: { "content-length": "8193" } }),
      413
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("accepts exactly 8192 bytes, including when split across chunks", async () => {
    const { handler } = setup();
    const base = JSON.stringify({ ...valid, padding: "" });
    const body = Buffer.from(
      JSON.stringify({
        ...valid,
        padding: "x".repeat(8192 - Buffer.byteLength(base)),
      })
    );
    expect(body.length).toBe(8192);
    const state = await invoke(handler, valid, {
      chunks: [body.subarray(0, 80), body.subarray(80)],
    });
    expect(state.status).toBe(200);
  });

  it.each([false, true])(
    "rejects actual >8192 byte payload even with misleading short content length %s",
    async declared => {
      const { handler, fetchImpl } = setup();
      const body = Buffer.from(
        JSON.stringify({ ...valid, padding: "é".repeat(4500) })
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

  it("rate limits after 120 attempts, ignores spoofed forwarded IPs, and resets after 60 seconds", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({
      token: () => undefined,
      now: () => time,
    });
    for (let i = 0; i < 120; i++) {
      expect(
        (
          await invoke(handler, valid, {
            headers: { "x-forwarded-for": `192.0.2.${i}` },
          })
        ).status
      ).toBe(503);
    }
    const state = await invoke(handler);
    expectFailure(state, 429);
    expect(state.headers["retry-after"]).toBe("60");
    expect(
      (await invoke(handler, valid, { address: "192.0.2.11" })).status
    ).toBe(503);
    time += 59_000;
    expect((await invoke(handler)).headers["retry-after"]).toBe("1");
    time += 1000;
    expect((await invoke(handler)).status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("bounds its address map and reclaims expired entries without evicting active limits", async () => {
    let time = TIME;
    const { handler, fetchImpl } = setup({
      token: () => undefined,
      now: () => time,
    });
    for (let i = 0; i < 2000; i++) {
      expect(
        (await invoke(handler, valid, { address: `offline-${i}` })).status
      ).toBe(503);
    }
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
});
