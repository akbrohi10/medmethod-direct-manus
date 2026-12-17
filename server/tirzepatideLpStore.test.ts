import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveIntakePrivateApplicationKey } from "./intakePrivateApplicationKey";
import { TirzepatideLpPaymentError, type TirzepatideLpPaymentRecord, type TirzepatideLpPaymentStore, type TirzepatideLpSnapshot } from "./tirzepatideLpPayment";
import {
  createTirzepatideLpStore, TIRZEPATIDE_LP_ORDERS_TABLE,
  type TirzepatideLpConnection, type TirzepatideLpPool, type TirzepatideLpStorageRecord,
} from "./tirzepatideLpStore";

// Never create a real pool or load payment configuration/DB dependencies in this suite.
vi.mock("mysql2/promise", () => ({ default: { createPool: vi.fn(() => { throw new Error("Real SQL pools are forbidden in store tests"); }) } }));
vi.mock("./intakeTextPaymentService", () => ({ getIntakeTextPaymentConfig: vi.fn() }));
const secret = "test-application-key-only";
const token = "P".repeat(43);
const resume = "R".repeat(43);
const checkout = "a5a5a5a5-5555-4555-8555-555555555555";
const checkout2 = "b5b5b5b5-5555-4555-8555-555555555555";
const order = "c5c5c5c5-5555-4555-8555-555555555555";
const context = "mmd-tirzepatide-lp-orders-v1";
type RecordType = TirzepatideLpPaymentRecord & {
  resumeToken?: string; resumeTokenHash?: string; nextSweepAt?: number; keragonFailed?: boolean;
};
type Row = {
  keyHash: string; rowType: "guard" | "record"; version: number;
  encryptedRecord?: Buffer; createdAt?: number; state?: string; nextSweepAt?: number;
  paymentTokenHash?: string | null; resumeTokenHash?: string | null; internalOrderUUID?: string | null; keragonFailed?: boolean;
};
type Query = { text: string; values: unknown[]; source: "write" | "guard" };

class MockSql implements TirzepatideLpPool {
  rows = new Map<string, Row>();
  sql: Query[] = [];
  locks = new Map<string, Promise<void>>();
  failWrites = false;
  failReads = false;
  forceConflict = false;
  failGuardSetup = false;
  missingGuard = false;
  failCommit = false;
  failRollback = false;
  failRelease = false;
  writeConnections = 0;
  guardConnections = 0;
  commits = 0;
  rollbacks = 0;
  releases = 0;
  guardPool: TirzepatideLpPool = {
    execute: async () => { throw new Error("Guard pool must not write checkpoints"); },
    getConnection: () => this.connection(),
  };
  async execute(text: string, values: unknown[] = []): Promise<[unknown, unknown]> {
    this.sql.push({ text, values, source: "write" });
    if (this.failWrites && /^(INSERT|UPDATE)/.test(text)) throw new Error("SQL PRIVATE CREDENTIAL DETAILS");
    if (this.failReads && /^SELECT/.test(text)) throw new Error("SQL PRIVATE READ ERROR");
    if (text.startsWith("INSERT IGNORE")) {
      const keyHash = String(values[0]);
      if (!this.rows.has(keyHash)) this.rows.set(keyHash, { keyHash, rowType: "guard", version: 0 });
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith("SELECT encryptedRecord")) {
      const row = this.rows.get(String(values[0]));
      return [[row].filter(r => r?.rowType === "record"), []];
    }
    if (text.startsWith("SELECT keyHash, encryptedRecord")) {
      let rows = Array.from(this.rows.values()).filter(r => r.rowType === "record");
      const limit = Number(text.match(/LIMIT (\d+)/)?.[1]);
      if (text.includes("paymentTokenHash =")) rows = rows.filter(r => r.paymentTokenHash === values[0]);
      else if (text.includes("resumeTokenHash =")) rows = rows.filter(r => r.resumeTokenHash === values[0]);
      else if (text.includes("internalOrderUUID =")) rows = rows.filter(r => r.internalOrderUUID === values[0]);
      else if (text.includes("nextSweepAt <=")) rows = rows.filter(r => r.nextSweepAt! <= Number(values[0]))
        .sort((a, b) => a.nextSweepAt! - b.nextSweepAt! || a.keyHash.localeCompare(b.keyHash));
      else rows.sort((a, b) => b.createdAt! - a.createdAt! || a.keyHash.localeCompare(b.keyHash));
      return [rows.slice(0, limit).map(r => ({ keyHash: r.keyHash, encryptedRecord: r.encryptedRecord })), []];
    }
    if (text.startsWith("INSERT INTO") || text.startsWith(`UPDATE ${TIRZEPATIDE_LP_ORDERS_TABLE}`)) {
      const [encryptedRecord, createdAt, state, nextSweepAt, paymentTokenHash, resumeTokenHash, internalOrderUUID, keragonFailed, key, expected] = values;
      const keyHash = String(key);
      const old = this.rows.get(keyHash);
      if (this.forceConflict || (text.startsWith("UPDATE") && old?.version !== expected)) return [{ affectedRows: 0 }, []];
      if (text.startsWith("INSERT") && old) throw new Error("duplicate key");
      this.rows.set(keyHash, {
        keyHash, rowType: "record", encryptedRecord: Buffer.from(encryptedRecord as Buffer),
        version: old ? old.version + 1 : 1, createdAt: Number(createdAt), state: String(state), nextSweepAt: Number(nextSweepAt),
        paymentTokenHash: paymentTokenHash as string | null, resumeTokenHash: resumeTokenHash as string | null,
        internalOrderUUID: internalOrderUUID as string | null, keragonFailed: keragonFailed as boolean,
      });
      return [{ affectedRows: 1 }, []];
    }
    throw new Error(`Unexpected mock SQL: ${text}`);
  }
  async getConnection(): Promise<TirzepatideLpConnection> {
    this.writeConnections++;
    throw new Error("Write pool connections must not be used for guards");
  }
  private async connection(): Promise<TirzepatideLpConnection> {
    this.guardConnections++;
    if (this.failGuardSetup) throw new Error("SQL PRIVATE GUARD ERROR");
    let unlock: (() => void) | undefined;
    const releaseLock = () => { unlock?.(); unlock = undefined; };
    return {
      execute: async (text, values = []) => {
        this.sql.push({ text, values, source: "guard" });
        if (text.startsWith("SET SESSION")) return [{ affectedRows: 0 }, []];
        if (text.includes("FOR UPDATE")) {
          const keyHash = String(values[0]);
          const prior = this.locks.get(keyHash) ?? Promise.resolve();
          const held = new Promise<void>(resolve => { unlock = resolve; });
          this.locks.set(keyHash, prior.then(() => held));
          await prior;
          return [this.missingGuard ? [] : [{ keyHash }], []];
        }
        throw new Error("Unexpected guard SQL");
      },
      beginTransaction: async () => {},
      commit: async () => { this.commits++; if (this.failCommit) throw new Error("SQL PRIVATE COMMIT ERROR"); releaseLock(); },
      rollback: async () => { this.rollbacks++; releaseLock(); if (this.failRollback) throw new Error("SQL PRIVATE ROLLBACK ERROR"); },
      release: () => { this.releases++; releaseLock(); if (this.failRelease) throw new Error("SQL PRIVATE RELEASE ERROR"); },
    };
  }
}
function setup() {
  const pool = new MockSql();
  const store = createTirzepatideLpStore<RecordType>({ secret, pool, guardPool: pool.guardPool });
  const record: RecordType = {
    internalOrderUUID: order, clientCheckoutUUID: checkout, fingerprint: "opaque-fingerprint",
    paymentToken: token, snapshot: { first_name: "PRIVATE NAME", email: "PRIVATE EMAIL", medical: "PRIVATE HEALTH", signature: "PRIVATE SIGNATURE" },
    plan: "monthly", medicationCents: 14900, shippingCents: 1234, totalCents: 16134,
    mode: "live", is_test: false, demo_mode: false, createdAt: 1000,
    createRequestId: "PRIVATE-CREATE-ID", captureRequestId: "PRIVATE-CAPTURE-ID",
    state: "create_uncertain", createAttempts: 1, captureAttempts: 0, firstCreateAttemptAt: 1000,
  };
  const save = () => store.withRecord(checkout, async l => { await l.read(); await l.save(record); });
  const row = () => Array.from(pool.rows.values()).find(r => r.rowType === "record")!;
  return { pool, store, record, save, row };
}
function forgedCipher(hash: string, value: unknown) {
  const key = createHmac("sha256", deriveIntakePrivateApplicationKey(secret))
    .update(`${context}:aes-256-gcm:application-key-v1`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`${context}:${hash}`));
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body]);
}
afterEach(() => { vi.unstubAllEnvs(); vi.mocked(mysql.createPool).mockReset(); });

describe("tirzepatide LP isolated encrypted durable store", () => {
  it("uses existing >=16 JWT policy and checks configuration without crypto, pool creation, or SQL", async () => {
    const pool = new MockSql();
    const store = createTirzepatideLpStore({ secret: "1234567890123456", pool, guardPool: pool.guardPool });
    expect(store.isConfigured()).toBe(true);
    expect(pool.sql).toEqual([]);
    expect(mysql.createPool).not.toHaveBeenCalled();
    expect(store.hashCapability(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(createTirzepatideLpStore({ secret: "short", pool }).isConfigured()).toBe(false);
    expect(createTirzepatideLpStore({ secret: "", pool }).isConfigured()).toBe(false);
    vi.stubEnv("JWT_SECRET", "1234567890123456");
    vi.stubEnv("DATABASE_URL", "");
    expect(createTirzepatideLpStore().isConfigured()).toBe(false);
    expect(createTirzepatideLpStore({ pool }).isConfigured()).toBe(true);
    expect(createTirzepatideLpStore({ pool, secret: "weak" }).isConfigured()).toBe(false);
    const invalid = createTirzepatideLpStore({ secret: "weak", pool });
    await expect(invalid.withRecord(checkout, l => l.read())).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(pool.sql).toEqual([]);
  });
  it("creates independent production guard/write pools lazily using only mocked SQL", async () => {
    const pool = new MockSql();
    vi.mocked(mysql.createPool).mockReturnValueOnce(pool as never).mockReturnValueOnce(pool.guardPool as never);
    const store = createTirzepatideLpStore({ secret, databaseUrl: "mock://not-a-database" });
    expect(store.isConfigured()).toBe(true);
    expect(mysql.createPool).not.toHaveBeenCalled();
    await store.withRecord(checkout, l => l.read());
    await store.withRecord(checkout, l => l.read());
    expect(mysql.createPool).toHaveBeenCalledTimes(2);
    expect(pool.writeConnections).toBe(0);
  });
  it("encrypts the full order and capabilities; plaintext metadata contains only opaque IDs, hashes, state and dates", async () => {
    const s = setup();
    s.record.resumeToken = resume;
    s.record.resumeTokenHash = s.store.hashCapability(resume);
    s.record.keragonFailed = true;
    expect(s.pool.sql).toEqual([]);
    await s.save();
    const row = s.row();
    expect(row.encryptedRecord![0]).toBe(1);
    expect(row.encryptedRecord!.toString("utf8")).not.toMatch(/PRIVATE|opaque-fingerprint/);
    expect(row.keyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.keyHash).not.toBe(checkout);
    expect(row.paymentTokenHash).toBe(s.store.hashCapability(token));
    expect(row.resumeTokenHash).toBe(s.store.hashCapability(resume));
    expect(row.internalOrderUUID).toBe(order);
    expect(row.nextSweepAt).toBe(1000);
    expect(row.keragonFailed).toBe(true);
    const { encryptedRecord: _, ...metadata } = row;
    expect(Object.keys(metadata).sort()).toEqual(["keyHash", "rowType", "version", "createdAt", "state", "nextSweepAt", "paymentTokenHash", "resumeTokenHash", "internalOrderUUID", "keragonFailed"].sort());
    expect(JSON.stringify(metadata)).not.toMatch(/PRIVATE|opaque-fingerprint/);
    expect(JSON.stringify(s.pool.sql)).not.toContain(checkout);
    expect(JSON.stringify(s.pool.sql)).not.toContain(token);
    expect(JSON.stringify(s.pool.sql)).not.toContain(resume);
    expect(s.pool.rows.size).toBe(2);
    const guard = Array.from(s.pool.rows.values()).find(r => r.rowType === "guard")!;
    expect(guard).toEqual({ keyHash: guard.keyHash, rowType: "guard", version: 0 });
    expect(guard.keyHash).not.toBe(row.keyHash);
    expect(await s.store.withRecord(checkout.toUpperCase(), l => l.read())).toEqual(s.record);
  });
  it("uses random GCM nonces on each save and a domain-separated keyed capability hash", async () => {
    const s = setup(); await s.save();
    const before = Buffer.from(s.row().encryptedRecord!);
    await s.save();
    const after = s.row().encryptedRecord!;
    expect(after.subarray(1, 13)).not.toEqual(before.subarray(1, 13));
    expect(after).not.toEqual(before);
    expect(s.row().version).toBe(2);
    const other = createTirzepatideLpStore({ secret: "different-test-application-key", pool: s.pool });
    expect(other.hashCapability(token)).not.toBe(s.store.hashCapability(token));
    const expectedKey = createHmac("sha256", deriveIntakePrivateApplicationKey(secret))
      .update(`${context}:hmac-sha256:application-key-v1`).digest();
    expect(s.store.hashCapability(token)).toBe(createHmac("sha256", expectedKey).update(`${context}:capability:${token}`).digest("hex"));
  });
  it("fresh instances recover decrypted UUIDs through indexed capability/order hashes", async () => {
    const s = setup(); s.record.resumeTokenHash = s.store.hashCapability(resume); await s.save();
    const other = createTirzepatideLpStore<RecordType>({ secret, pool: s.pool, guardPool: s.pool.guardPool });
    expect(await other.findByPaymentToken(token)).toBe(checkout);
    expect(await other.findByResumeToken(resume)).toBe(checkout);
    expect(await other.findByOrderUUID(order.toUpperCase())).toBe(checkout);
    expect(await other.findByPaymentToken("X".repeat(43))).toBeNull();
    expect(await other.findByResumeToken("Y".repeat(43))).toBeNull();
    expect(await other.findByOrderUUID(checkout2)).toBeNull();
    expect(await other.withRecord(checkout, l => l.read())).toEqual(s.record);
    const lookups = s.pool.sql.filter(q => /TokenHash =/.test(q.text));
    expect(lookups.every(q => q.text.includes("SELECT keyHash, encryptedRecord") && q.text.includes("rowType = 'record'"))).toBe(true);
    expect(lookups.every(q => /^[a-f0-9]{64}$/.test(String(q.values[0])))).toBe(true);
  });
  it("durable payment/outbox checkpoint survives service and arbitrary business callback errors", async () => {
    const s = setup();
    const serviceError = new TirzepatideLpPaymentError("declined");
    await expect(s.store.withRecord(checkout, async l => {
      expect(await l.read()).toBeNull();
      await l.save(s.record);
      expect(s.row().version).toBe(1); // visible before any external work/callback completion
      throw serviceError;
    })).rejects.toBe(serviceError);
    expect(s.pool.rollbacks).toBe(1);
    const businessError = new Error("Parent business failure");
    s.pool.failRollback = true; s.pool.failRelease = true;
    const payment: NonNullable<RecordType["verifiedPayment"]> = { provider: "paypal", status: "COMPLETED", internalOrderUUID: order,
      paypalOrderId: "PAYPAL123", captureId: "CAPTURE123", currency: "USD", amount: "161.34", shipping_fee: "12.34", mode: "live", is_test: false, verifiedAt: 2000 };
    await expect(s.store.withRecord(checkout, async l => {
      const r = (await l.read())!;
      r.state = "verified"; r.verifiedPayment = payment;
      r.outbox = { eventId: order, state: "pending", createdAt: 2000, payload: { medical: "PRIVATE OUTBOX" } };
      await l.save(r);
      throw businessError;
    })).rejects.toBe(businessError);
    s.pool.failRollback = false; s.pool.failRelease = false;
    const durable = await s.store.withRecord(checkout, l => l.read());
    expect(durable?.verifiedPayment).toEqual(payment);
    expect(durable?.outbox?.payload).toEqual({ medical: "PRIVATE OUTBOX" });
    expect(s.row().version).toBe(2);
    expect(s.pool.writeConnections).toBe(0);
    expect(s.pool.sql.filter(q => /^(INSERT|UPDATE)/.test(q.text)).every(q => q.source === "write")).toBe(true);
    expect(s.pool.sql.filter(q => q.text.includes("FOR UPDATE")).every(q => q.source === "guard")).toBe(true);
  });
  it("preserves even non-Error callback throws and releases the guard", async () => {
    const s = setup(); const business = { code: "parent_decision" };
    await expect(s.store.withRecord(checkout, async () => { throw business; })).rejects.toBe(business);
    expect(s.pool.releases).toBe(1);
    expect(await s.store.withRecord(checkout, l => l.read())).toBeNull();
  });
  it("serializes two instances for lowercase/uppercase UUID keys without losing updates", async () => {
    const s = setup(); await s.save();
    const other = createTirzepatideLpStore<RecordType>({ secret, pool: s.pool, guardPool: s.pool.guardPool });
    let release!: () => void; let entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const firstEntered = new Promise<void>(resolve => { entered = resolve; });
    let secondEntered = false;
    const first = s.store.withRecord(checkout, async l => {
      const r = (await l.read())!; entered(); await gate; r.createAttempts++; await l.save(r);
    });
    await firstEntered;
    const second = other.withRecord(checkout.toUpperCase(), async l => {
      secondEntered = true; const r = (await l.read())!; expect(r.createAttempts).toBe(2); r.createAttempts++; await l.save(r);
    });
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(secondEntered).toBe(false); release(); await Promise.all([first, second]);
    expect((await s.store.withRecord(checkout, l => l.read()))?.createAttempts).toBe(3);
    expect(s.row().version).toBe(3);
  });
  it("requires read before save, version CAS, and invalidates escaped locked handles", async () => {
    const s = setup();
    await expect(s.store.withRecord(checkout, l => l.save(s.record))).rejects.toMatchObject({ code: "storage_conflict" });
    await s.save();
    await expect(s.store.withRecord(checkout, async l => {
      await l.read(); s.row().version++; await l.save(s.record);
    })).rejects.toMatchObject({ code: "storage_conflict" });
    expect(s.pool.sql.some(q => q.text.includes("AND version = ?") && q.values.at(-1) === 1)).toBe(true);
    s.pool.forceConflict = true;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_conflict" });
    s.pool.forceConflict = false;
    const escaped = await s.store.withRecord(checkout, async l => l);
    await expect(escaped.read()).rejects.toMatchObject({ code: "storage_conflict" });
    await expect(escaped.save(s.record)).rejects.toMatchObject({ code: "storage_conflict" });
    s.row().version = 2_147_483_647;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_conflict" });
  });
  it("fails closed on opaque setup/write/read/guard-release failures without undoing saves", async () => {
    const s = setup(); s.pool.failGuardSetup = true;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_unavailable" });
    s.pool.failGuardSetup = false; s.pool.missingGuard = true;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_conflict" });
    s.pool.missingGuard = false; s.pool.failWrites = true;
    await expect(s.save()).rejects.toThrow("Secure payment state");
    s.pool.failWrites = false; s.pool.failReads = true;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_unavailable" });
    s.pool.failReads = false; s.pool.failCommit = true;
    await expect(s.save()).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(s.row().version).toBe(1);
    s.pool.failCommit = false;
    expect(await s.store.withRecord(checkout, l => l.read())).toEqual(s.record);
  });
  it("rejects wrong-key decrypt, ciphertext changes and cross-row AAD substitution", async () => {
    const s = setup(); await s.save();
    const wrong = createTirzepatideLpStore({ secret: "different-test-application-key", pool: s.pool });
    await expect(wrong.findByOrderUUID(order)).rejects.toMatchObject({ code: "storage_corrupt" });
    const original = Buffer.from(s.row().encryptedRecord!);
    await s.store.withRecord(checkout2, async l => { await l.read(); await l.save({ ...s.record, clientCheckoutUUID: checkout2, internalOrderUUID: checkout }); });
    const copied = Array.from(s.pool.rows.values()).find(r => r.rowType === "record" && r.internalOrderUUID === checkout)!;
    copied.encryptedRecord = original;
    await expect(s.store.withRecord(checkout2, l => l.read())).rejects.toMatchObject({ code: "storage_corrupt" });
    s.row().encryptedRecord![32] ^= 1;
    await expect(s.store.withRecord(checkout, l => l.read())).rejects.toMatchObject({ code: "storage_corrupt" });
    s.row().encryptedRecord = Buffer.from([1, 2, 3]);
    await expect(s.store.findByPaymentToken(token)).rejects.toMatchObject({ code: "storage_corrupt" });
    s.row().encryptedRecord = Buffer.from(original); s.row().encryptedRecord![0] = 2;
    await expect(s.store.list(10)).rejects.toMatchObject({ code: "storage_corrupt" });
  });
  it("decrypts indexed lookups and detects forged metadata rather than trusting hashes alone", async () => {
    const s = setup(); await s.save();
    s.row().paymentTokenHash = s.store.hashCapability("X".repeat(43));
    await expect(s.store.findByPaymentToken("X".repeat(43))).rejects.toMatchObject({ code: "storage_corrupt" });
    s.row().resumeTokenHash = s.store.hashCapability(resume);
    await expect(s.store.findByResumeToken(resume)).rejects.toMatchObject({ code: "storage_corrupt" });
    s.row().internalOrderUUID = checkout2;
    await expect(s.store.findByOrderUUID(checkout2)).rejects.toMatchObject({ code: "storage_corrupt" });
  });
  it.each([
    { createdAt: 1.2 }, { createdAt: -1 }, { createdAt: Number.MAX_SAFE_INTEGER + 1 },
    { nextSweepAt: NaN }, { nextSweepAt: "1000" }, { state: "paid" }, { state: "unknown" },
    { clientCheckoutUUID: checkout2 }, { internalOrderUUID: "not-uuid" }, { keragonFailed: "yes" },
    { paymentToken: "bad" }, { paymentTokenHash: "bad" }, { resumeTokenHash: "bad" },
    { paymentTokenHash: "f".repeat(64) }, { resumeToken: resume, resumeTokenHash: "f".repeat(64) },
  ])("rejects malformed storage envelopes on save: %j", async patch => {
    const s = setup();
    await expect(s.store.withRecord(checkout, async l => {
      await l.read(); await l.save({ ...s.record, ...patch } as RecordType);
    })).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(Array.from(s.pool.rows.values()).filter(r => r.rowType === "record")).toHaveLength(0);
  });
  it.each([null, [], {}, { createdAt: 1.5 }, { createdAt: -1 }, { nextSweepAt: 1.5 }, { state: "paid" }, { clientCheckoutUUID: checkout2 }])("validates the minimum parsed shape after authenticated decryption: %j", async patch => {
    const s = setup(); await s.save();
    const value = patch === null || Array.isArray(patch) || Object.keys(patch).length === 0 ? patch : { ...s.record, ...patch };
    s.row().encryptedRecord = forgedCipher(s.row().keyHash, value);
    await expect(s.store.withRecord(checkout, l => l.read())).rejects.toMatchObject({ code: "storage_corrupt" });
  });
  it.each([0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects invalid database versions: %s", async version => {
    const s = setup(); await s.save(); s.row().version = version;
    await expect(s.store.withRecord(checkout, l => l.read())).rejects.toMatchObject({ code: "storage_corrupt" });
  });
  it("rejects invalid UUIDs/capabilities/query bounds before SQL, including injection strings", async () => {
    const s = setup();
    for (const id of ["bad", "a".repeat(64), `${checkout}' OR 1=1`, "a5a5a5a5-5555-0555-7555-555555555555"]) {
      await expect(s.store.withRecord(id, l => l.read())).rejects.toThrow();
      await expect(s.store.findByOrderUUID(id)).rejects.toThrow();
    }
    for (const value of ["bad", "X".repeat(44), "=".repeat(43)]) {
      expect(() => s.store.hashCapability(value)).toThrow();
      await expect(s.store.findByPaymentToken(value)).rejects.toThrow();
      await expect(s.store.findByResumeToken(value)).rejects.toThrow();
    }
    for (const value of [NaN, Infinity, 0, -1]) {
      await expect(s.store.candidates(1000, value)).rejects.toThrow();
      await expect(s.store.list(value)).rejects.toThrow();
    }
    await expect(s.store.candidates(1.5, 1)).rejects.toThrow();
    expect(s.pool.sql).toEqual([]);
  });
  it("bounds JSON size and handles serialization failure without storing any full plaintext", async () => {
    const s = setup();
    await expect(s.store.withRecord(checkout, async l => {
      await l.read(); await l.save({ ...s.record, snapshot: { medical: "PRIVATE".repeat(200_000) } });
    })).rejects.toMatchObject({ code: "storage_unavailable" });
    const circular = { ...s.record } as RecordType & { loop?: unknown }; circular.loop = circular;
    await expect(s.store.withRecord(checkout, async l => { await l.read(); await l.save(circular); })).rejects.toThrow("Secure payment state");
    const badJson = { ...s.record, toJSON: () => ({ createdAt: 1000 }) };
    await expect(s.store.withRecord(checkout, async l => { await l.read(); await l.save(badJson); })).rejects.toThrow();
    expect(s.pool.rows.size).toBe(1);
  });
  it("is structurally compatible with typed payment models and a minimal parent envelope", async () => {
    type Snapshot = TirzepatideLpSnapshot & { readonly patient: string };
    const typed = createTirzepatideLpStore<TirzepatideLpPaymentRecord<Snapshot>>({ secret, pool: new MockSql() });
    const paymentStore: TirzepatideLpPaymentStore<TirzepatideLpPaymentRecord<Snapshot>> = typed;
    expect(paymentStore.withRecord).toBeTypeOf("function");
    const pool = new MockSql();
    const store = createTirzepatideLpStore<TirzepatideLpStorageRecord>({ secret, pool, guardPool: pool.guardPool });
    const minimal = { clientCheckoutUUID: checkout, createdAt: 123, state: "ready" as const };
    await store.withRecord(checkout, async l => { await l.read(); await l.save(minimal); });
    expect(await store.withRecord(checkout, l => l.read())).toEqual(minimal);
    const row = Array.from(pool.rows.values()).find(r => r.rowType === "record")!;
    expect(row.nextSweepAt).toBe(123); expect(row.paymentTokenHash).toBeNull(); expect(row.internalOrderUUID).toBeNull();
  });
  it("lists decrypted admin records and stable sweep UUIDs without TTL/state deletions or unrelated tables", async () => {
    const s = setup(); s.record.nextSweepAt = 500; await s.save();
    await s.store.withRecord(checkout2, async l => {
      await l.read(); await l.save({ ...s.record, clientCheckoutUUID: checkout2, internalOrderUUID: checkout, createdAt: 2000, state: "verified" });
    });
    const expected = Array.from(s.pool.rows.values()).filter(r => r.rowType === "record").sort((a, b) => a.keyHash.localeCompare(b.keyHash))
      .map(r => r.internalOrderUUID === order ? checkout : checkout2);
    expect(await s.store.candidates(500, 1000)).toEqual(expected);
    expect(await s.store.candidates(499, 5)).toEqual([]);
    const listed = await s.store.list(1000);
    expect(listed.map(r => r.clientCheckoutUUID)).toEqual([checkout2, checkout]);
    expect(listed[1].snapshot).toEqual(s.record.snapshot);
    await s.store.withRecord(checkout, async l => { const r = (await l.read())!; r.nextSweepAt = 9000; await l.save(r); });
    expect(await s.store.candidates(500, 5)).toEqual([checkout2]);
    const sweep = s.pool.sql.find(q => q.text.includes("nextSweepAt <="))!;
    expect(sweep.text).toContain("ORDER BY nextSweepAt ASC, keyHash ASC LIMIT 5");
    expect(sweep.values).toEqual([500]);
    expect(s.pool.sql.find(q => q.text.includes("ORDER BY createdAt"))!.text).toContain("LIMIT 1000");
    expect("cleanup" in s.store).toBe(false);
    expect(s.pool.sql.every(q => q.text.startsWith("SET SESSION") || q.text.includes(TIRZEPATIDE_LP_ORDERS_TABLE))).toBe(true);
    expect(s.pool.sql.some(q => /DELETE|intake_text_payments|intake_submissions/.test(q.text))).toBe(false);
    expect(s.pool.rows.size).toBe(4);
  });
  it("retrieves older encrypted records beyond 100 while clamping large requests to 1000", async () => {
    const s = setup(); await s.save();
    for (let i = 0; i < 110; i++) {
      const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
      await s.store.withRecord(id, async l => { await l.read(); await l.save({ ...s.record, clientCheckoutUUID: id, internalOrderUUID: id, createdAt: 2000 + i }); });
    }
    const listed = await s.store.list(5000);
    expect(listed).toHaveLength(111); expect(listed.at(-1)?.clientCheckoutUUID).toBe(checkout);
    expect(s.pool.sql.filter(q => q.text.includes("ORDER BY createdAt")).at(-1)?.text).toMatch(/LIMIT 1000$/);
    expect(await s.store.list(20)).toHaveLength(20);
    expect(s.pool.sql.some(q => /DELETE/.test(q.text))).toBe(false);
  });
});
