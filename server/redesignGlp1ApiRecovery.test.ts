import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
const script = readFileSync(new URL("../client/src/redesign/components/glp1-intake-api.js", import.meta.url), "utf8");
const KEY = "mmd:redesign:glp1:checkout:v1";
const uuid = "4b331538-626c-4d64-98f0-d191cdf8756e";
const internal = "ee6fc51f-b2cc-4d13-a459-0b1f05b018a0";
const phase1 = { drug: "tirzepatide", medication_choice: "tirzepatide", plan: "monthly", size: "", source: "redesign", first_name: "Synthetic", email: "synthetic@example.invalid" };
const order = { internalOrderUUID: internal, paypalOrderId: "NV" + internal.replace(/-/g, "").toUpperCase(), paymentToken: "a".repeat(43), amount: "174.00", shipping_fee: "25.00", mode: "sandbox", is_test: true };
const auth = { clientCheckoutUUID: uuid, paypalOrderId: order.paypalOrderId, paymentToken: order.paymentToken };
function setup(options: { saved?: string; storageDenied?: boolean; demo?: boolean; result?: any; failCreate?: boolean; changeBeforeCapture?: boolean; hangRecovery?: "headers" | "body" } = {}) {
  const storage = new Map<string, string>(); if (options.saved !== undefined) storage.set(KEY, options.saved);
  let factory: any, selection = { drug: "tirzepatide", plan: "monthly", size: "" };
  const adopt = vi.fn(); const onError = vi.fn(); const calls: { action: string; body: any; pointer: string | undefined; url: string }[] = [];
  const window: any = {
    AbortController, setTimeout, clearTimeout,
    crypto: { randomUUID: () => uuid, getRandomValues: (b: Uint8Array) => webcrypto.getRandomValues(b) },
    btoa: (s: string) => Buffer.from(s, "binary").toString("base64"), console: { info: vi.fn() },
    localStorage: { getItem: (key: string) => { if (options.storageDenied) throw Error("denied"); return storage.get(key) ?? null; },
      setItem: (key: string, value: string) => { if (options.storageDenied) throw Error("denied"); storage.set(key, value); }, removeItem: (key: string) => storage.delete(key) },
    MmdRedesignGlp1Context: { valid: true, demoRequested: options.demo ?? false, getSelection: () => selection, setSelection: (s: any) => { selection = s; } },
    fetch: vi.fn(async (url: string, init: any) => {
      const action = url.split("/").at(-1)!, body = JSON.parse(init.body);
      calls.push({ action, body, pointer: storage.get(KEY), url });
      if (action === "create" && options.failCreate) throw Error("SYNTHETIC CONNECTION DROP");
      if (action === "recover" && options.hangRecovery === "headers") return await new Promise(() => {});
      const data = action === "recover" ? options.result ?? { status: "none" } : action === "create" ? order : { ...order, status: "COMPLETED", captureId: "100001" };
      return { ok: true, json: async () => action === "recover" && options.hangRecovery === "body" ? await new Promise(() => {}) : data };
    }),
    MmdRedesignNetvalveTransport: (dependencies: any) => {
      factory = dependencies;
      return { init: async () => ({ status: "ready" }), adoptRecovery: adopt, getReceipt: () => null,
        submit: async () => {
          const id = dependencies.getCheckoutUUID();
          await dependencies.rpc.createOrder.mutate({ checkout_uuid: id, phase1, demo_mode: false });
          if (options.changeBeforeCapture) storage.set(KEY, JSON.stringify({ version: 1, checkout_uuid: internal, recovery_token: "z".repeat(43) }));
          await dependencies.rpc.capture.mutate({ ...auth, clientCheckoutUUID: id, netvalvePaymentToken: "SDK-ONLY-TOKEN" });
          return { status: "verified" };
        } };
    },
  };
  vm.runInNewContext(script, { window, document: { querySelector: () => null }, Uint8Array, Set, Promise });
  const api = window.MmdRedesignGlp1Api;
  return { api, window, storage, calls, adopt, onError, getFactory: () => factory, init: () => api.init({ getPhase1: () => phase1, onError, onVerified: vi.fn() }) };
}
describe("Actual redesign wrapper persistence and recovery", () => {
  it("saves only an opaque UUID/capability before create and uses that same order for capture", async () => {
    const h = setup(); await h.init(); expect(await h.api.submit(phase1)).toEqual({ status: "verified" });
    const pointer = JSON.parse(h.storage.get(KEY)!);
    expect(Object.keys(pointer).sort()).toEqual(["checkout_uuid", "recovery_token", "version"]);
    expect(pointer.checkout_uuid).toBe(uuid); expect(pointer.recovery_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(h.calls.map(c => c.action)).toEqual(["create", "capture"]);
    expect(JSON.parse(h.calls[0].pointer!)).toEqual(pointer);
    expect(h.calls[0].body.recovery_token).toBe(pointer.recovery_token);
    expect(h.calls[1].body.clientCheckoutUUID).toBe(uuid);
    expect(h.storage.get(KEY)).not.toContain("Synthetic"); expect(h.storage.get(KEY)).not.toContain("email");
    expect(h.calls.every(c => !c.url.includes("?") && !c.url.includes("@"))).toBe(true);
  });
  it("lost create response retains the original identity and capability for reload", async () => {
    const h = setup({ failCreate: true }); await h.init(); await h.api.submit(phase1);
    const before = h.storage.get(KEY); expect(before).toBeTruthy();
    const reload = setup({ saved: before }); expect((await reload.api.recover()).status).toBe("none");
    expect(reload.storage.get(KEY)).toBe(before);
    expect(reload.calls[0].body).toEqual({ checkout_uuid: uuid, recovery_token: JSON.parse(before!).recovery_token });
    expect(reload.calls[0].action).toBe("recover");
  });
  it.each(["paid", "completed", "pending", "ready", "declined"])("%s recovery adopts the existing order without create/capture", async status => {
    const saved = JSON.stringify({ version: 1, checkout_uuid: uuid, recovery_token: "z".repeat(43) });
    const result = { status, phase1, auth, order, ...(status === "paid" || status === "completed" ? { receipt: { ...order, status: "COMPLETED", captureId: "100001" } } : {}) };
    const h = setup({ saved, result }); expect((await h.api.recover()).status).toBe(status);
    expect(h.adopt).toHaveBeenCalledTimes(1); expect(h.calls.map(c => c.action)).toEqual(["recover"]);
  });
  it("recovery single-flights", async () => {
    const h = setup({ saved: JSON.stringify({ version: 1, checkout_uuid: uuid, recovery_token: "z".repeat(43) }) });
    await Promise.all([h.api.recover(), h.api.recover()]); expect(h.calls).toHaveLength(1);
  });
  it.each(["headers", "body"] as const)("bounds hung recovery %s without discarding the identity or attempting payment", async hangRecovery => {
    vi.useFakeTimers();
    try {
      const saved = JSON.stringify({ version: 1, checkout_uuid: uuid, recovery_token: "z".repeat(43) });
      const h = setup({ saved, hangRecovery });
      const pending = h.api.recover();
      await vi.advanceTimersByTimeAsync(60000);
      expect((await pending).status).toBe("unavailable");
      expect(h.storage.get(KEY)).toBe(saved);
      expect(h.calls.map(c => c.action)).toEqual(["recover"]);
      expect(h.adopt).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it("storage denied stops before create or capture with a patient next step", async () => {
    const h = setup({ storageDenied: true }); await h.init(); const result = await h.api.submit(phase1);
    expect(result.message).toContain("enable browser storage"); expect(h.calls).toHaveLength(0); expect(h.onError).toHaveBeenCalled();
    expect((await h.api.recover()).status).toBe("unavailable");
  });
  it("corrupt pointers fail closed without any server call", async () => {
    const h = setup({ saved: "not-json" }); expect((await h.api.recover()).status).toBe("unavailable"); expect(h.calls).toHaveLength(0);
  });
  it("another tab replacing the pointer prevents the original tab from charging", async () => {
    const h = setup({ changeBeforeCapture: true }); await h.init(); const result = await h.api.submit(phase1);
    expect(result.status).toBe("blocked"); expect(h.calls.map(c => c.action)).toEqual(["create"]);
  });
  it("a recovered identity mismatch cannot be adopted or charged", async () => {
    const h = setup({ saved: JSON.stringify({ version: 1, checkout_uuid: uuid, recovery_token: "z".repeat(43) }), result: { status: "paid", phase1, order, auth: { ...auth, clientCheckoutUUID: internal } } });
    expect((await h.api.recover()).status).toBe("unavailable"); expect(h.adopt).not.toHaveBeenCalled();
  });
  it("explicit demo never reads normal recovery or calls a server", async () => {
    const h = setup({ demo: true, storageDenied: true }); expect((await h.api.recover()).status).toBe("none"); expect(h.calls).toHaveLength(0);
  });
});
