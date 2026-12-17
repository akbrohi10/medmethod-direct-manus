import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import mysql, { type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { deriveIntakePrivateApplicationKey } from "./intakePrivateApplicationKey";
import type {
  TirzepatideLpLockedRecord,
  TirzepatideLpPaymentRecord,
  TirzepatideLpPaymentStore,
} from "./tirzepatideLpPayment";

export const TIRZEPATIDE_LP_ORDERS_TABLE = "tirzepatide_lp_orders";
const CONTEXT = "mmd-tirzepatide-lp-orders-v1";
const MAX_BYTES = 1024 * 1024;
const MAX_VERSION = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const STATES = new Set(["ready", "create_uncertain", "capture_uncertain", "declined", "blocked", "verified"]);

/** Storage envelope only. The parent owns all clinical, payment, and outbox validation. */
export type TirzepatideLpStorageRecord = Pick<TirzepatideLpPaymentRecord, "clientCheckoutUUID" | "createdAt" | "state"> & {
  internalOrderUUID?: string;
  paymentToken?: string;
  paymentTokenHash?: string;
  resumeToken?: string;
  resumeTokenHash?: string;
  nextSweepAt?: number;
  keragonFailed?: boolean;
};
export type TirzepatideLpQuery = {
  execute(sql: string, values?: unknown[]): Promise<[unknown, unknown]>;
};
export type TirzepatideLpConnection = TirzepatideLpQuery & {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
};
export type TirzepatideLpPool = TirzepatideLpQuery & {
  getConnection(): Promise<TirzepatideLpConnection>;
};
export type TirzepatideLpStoreDependencies = {
  /** Inject the existing JWT_SECRET for tests; production uses JWT_SECRET, never a new secret. */
  secret?: string;
  databaseUrl?: string;
  pool?: TirzepatideLpPool;
  /** Production creates a distinct guard pool; injected pools may share a mock query engine. */
  guardPool?: TirzepatideLpPool;
};
export type TirzepatideLpStore<R extends TirzepatideLpStorageRecord = TirzepatideLpPaymentRecord> = TirzepatideLpPaymentStore<R> & {
  /** Configuration only: no key derivation, pool creation, connectivity probe, or SQL. */
  isConfigured(): boolean;
  hashCapability(token: string): string;
  findByPaymentToken(token: string): Promise<string | null>;
  findByResumeToken(token: string): Promise<string | null>;
  findByOrderUUID(orderUUID: string): Promise<string | null>;
  candidates(now: number, limit: number): Promise<string[]>;
  /** Full decrypted records. Only an authenticated admin caller may expose this operation. */
  list(limit: number): Promise<R[]>;
};
export class TirzepatideLpStoreError extends Error {
  constructor(public readonly code: "storage_unavailable" | "storage_corrupt" | "storage_conflict" = "storage_unavailable") {
    super("Secure payment state is unavailable. Please retry; do not make another payment.");
    this.name = "TirzepatideLpStoreError";
  }
}

/**
 * Dedicated table contract (DDL belongs to the parent):
 * keyHash CHAR(64) PK, rowType VARCHAR(10), encryptedRecord MEDIUMBLOB NULL,
 * version INT, createdAt BIGINT, state VARCHAR(40), nextSweepAt BIGINT,
 * paymentTokenHash CHAR(64) NULL, resumeTokenHash CHAR(64) NULL,
 * internalOrderUUID VARCHAR(36) NULL, keragonFailed BOOLEAN.
 * Index (rowType, paymentTokenHash), (rowType, resumeTokenHash),
 * (rowType, internalOrderUUID), (rowType, nextSweepAt, keyHash),
 * and (rowType, createdAt, keyHash). Use InnoDB for cross-process row locks.
 * Guard rows contain no ciphertext or capabilities and are never deleted here.
 */
export function createTirzepatideLpStore<R extends TirzepatideLpStorageRecord = TirzepatideLpPaymentRecord>(
  deps: TirzepatideLpStoreDependencies = {},
): TirzepatideLpStore<R> {
  let writeInstance: TirzepatideLpPool | undefined;
  let guardInstance: TirzepatideLpPool | undefined;
  let keys: { aes: Buffer; hmac: Buffer } | undefined;
  const keySource = () => {
    const secret = deps.secret ?? process.env.JWT_SECRET;
    return typeof secret === "string" && secret.length >= 16 ? secret : null;
  };
  const key = () => {
    if (keys) return keys;
    const source = keySource();
    if (!source) throw new TirzepatideLpStoreError();
    const applicationKey = deriveIntakePrivateApplicationKey(source);
    const derive = (purpose: string) => createHmac("sha256", applicationKey)
      .update(`${CONTEXT}:${purpose}:application-key-v1`, "utf8").digest();
    return keys = { aes: derive("aes-256-gcm"), hmac: derive("hmac-sha256") };
  };
  const pool = () => {
    key();
    if (writeInstance) return writeInstance;
    if (deps.pool) return writeInstance = deps.pool;
    const uri = deps.databaseUrl ?? process.env.DATABASE_URL;
    if (!uri) throw new TirzepatideLpStoreError();
    return writeInstance = mysql.createPool(uri) as unknown as TirzepatideLpPool;
  };
  const guardPool = () => {
    key();
    if (guardInstance) return guardInstance;
    if (deps.guardPool || deps.pool) return guardInstance = deps.guardPool ?? deps.pool!;
    const uri = deps.databaseUrl ?? process.env.DATABASE_URL;
    if (!uri) throw new TirzepatideLpStoreError();
    // A held guard must never exhaust the connections needed for durable checkpoints.
    return guardInstance = mysql.createPool(uri) as unknown as TirzepatideLpPool;
  };
  const normalizeUUID = (value: unknown): string => {
    if (typeof value !== "string" || !UUID.test(value)) throw new TirzepatideLpStoreError();
    return value.toLowerCase();
  };
  const validHash = (value: unknown): string => {
    if (typeof value !== "string" || !HASH.test(value)) throw new TirzepatideLpStoreError();
    return value;
  };
  const validDate = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  const keyedHash = (kind: string, value: string) => createHmac("sha256", key().hmac)
    .update(`${CONTEXT}:${kind}:${value}`, "utf8").digest("hex");
  const checkoutHash = (uuid: string) => keyedHash("checkout", normalizeUUID(uuid));
  const hashCapability = (token: string) => {
    if (typeof token !== "string" || !CAPABILITY.test(token)) throw new TirzepatideLpStoreError();
    return keyedHash("capability", token);
  };
  const capabilityHash = (record: TirzepatideLpStorageRecord, kind: "payment" | "resume") => {
    const token = kind === "payment" ? record.paymentToken : record.resumeToken;
    const stored = kind === "payment" ? record.paymentTokenHash : record.resumeTokenHash;
    if (stored !== undefined) validHash(stored);
    const derived = token === undefined ? undefined : hashCapability(token);
    if (derived !== undefined && stored !== undefined && derived !== stored) throw new TirzepatideLpStoreError();
    return derived ?? stored ?? null;
  };
  const validateRecord = (value: unknown, hash: string): R => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new TirzepatideLpStoreError();
    const record = value as R;
    if (!validDate(record.createdAt) || (record.nextSweepAt !== undefined && !validDate(record.nextSweepAt))
      || typeof record.state !== "string" || !STATES.has(record.state)
      || checkoutHash(record.clientCheckoutUUID) !== hash) throw new TirzepatideLpStoreError();
    if (record.internalOrderUUID !== undefined) normalizeUUID(record.internalOrderUUID);
    if (record.keragonFailed !== undefined && typeof record.keragonFailed !== "boolean") throw new TirzepatideLpStoreError();
    capabilityHash(record, "payment");
    capabilityHash(record, "resume");
    return record;
  };
  const encrypt = (hash: string, record: R): { encrypted: Buffer; persisted: R } => {
    try {
      validateRecord(record, hash);
      const plain = Buffer.from(JSON.stringify(record), "utf8");
      if (plain.length > MAX_BYTES) throw new TirzepatideLpStoreError();
      // Also validate serialized shape so toJSON/undefined cannot desynchronize indexes.
      const persisted = validateRecord(JSON.parse(plain.toString("utf8")), hash);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key().aes, iv);
      cipher.setAAD(Buffer.from(`${CONTEXT}:${hash}`, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
      return { encrypted: Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]), persisted };
    } catch { throw new TirzepatideLpStoreError(); }
  };
  const decrypt = (hash: unknown, bytes: unknown): R => {
    try {
      const recordHash = validHash(hash);
      if (!Buffer.isBuffer(bytes) || bytes[0] !== 1 || bytes.length < 29 || bytes.length > MAX_BYTES + 29) throw new Error();
      const decipher = createDecipheriv("aes-256-gcm", key().aes, bytes.subarray(1, 13));
      decipher.setAAD(Buffer.from(`${CONTEXT}:${recordHash}`, "utf8"));
      decipher.setAuthTag(bytes.subarray(13, 29));
      const plain = Buffer.concat([decipher.update(bytes.subarray(29)), decipher.final()]);
      return validateRecord(JSON.parse(plain.toString("utf8")), recordHash);
    } catch { throw new TirzepatideLpStoreError("storage_corrupt"); }
  };
  const query = async (sql: string, values?: unknown[]) => {
    try { return (await pool().execute(sql, values))[0]; }
    catch { throw new TirzepatideLpStoreError(); }
  };
  const boundedLimit = (limit: number, maximum: number) => {
    if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1) throw new TirzepatideLpStoreError();
    return Math.min(maximum, Math.floor(limit));
  };
  const findCapability = async (token: string, kind: "payment" | "resume") => {
    const hash = hashCapability(token);
    const column = kind === "payment" ? "paymentTokenHash" : "resumeTokenHash";
    const rows = await query(`SELECT keyHash, encryptedRecord FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE rowType = 'record' AND ${column} = ? LIMIT 1`, [hash]) as RowDataPacket[];
    if (!rows[0]) return null;
    const record = decrypt(rows[0].keyHash, rows[0].encryptedRecord);
    // Metadata is only an index, never proof that the encrypted capability matches.
    if (capabilityHash(record, kind) !== hash) throw new TirzepatideLpStoreError("storage_corrupt");
    return normalizeUUID(record.clientCheckoutUUID);
  };

  return {
    isConfigured() {
      return !!keySource() && !!(deps.pool || (deps.databaseUrl ?? process.env.DATABASE_URL));
    },
    hashCapability,
    findByPaymentToken: token => findCapability(token, "payment"),
    findByResumeToken: token => findCapability(token, "resume"),
    async findByOrderUUID(orderUUID) {
      const uuid = normalizeUUID(orderUUID);
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE rowType = 'record' AND internalOrderUUID = ? LIMIT 1`, [uuid]) as RowDataPacket[];
      if (!rows[0]) return null;
      const record = decrypt(rows[0].keyHash, rows[0].encryptedRecord);
      if (record.internalOrderUUID === undefined || normalizeUUID(record.internalOrderUUID) !== uuid) throw new TirzepatideLpStoreError("storage_corrupt");
      return normalizeUUID(record.clientCheckoutUUID);
    },
    async withRecord<T>(rawCheckoutUUID: string, work: (locked: TirzepatideLpLockedRecord<R>) => Promise<T>): Promise<T> {
      const hash = checkoutHash(rawCheckoutUUID);
      const guardHash = keyedHash("guard", hash);
      await query(`INSERT IGNORE INTO ${TIRZEPATIDE_LP_ORDERS_TABLE} (keyHash, rowType, encryptedRecord, version, createdAt, state, nextSweepAt, keragonFailed) VALUES (?, 'guard', NULL, 0, 0, 'guard', 0, FALSE)`, [guardHash]);
      let connection: TirzepatideLpConnection | undefined;
      let version: number | undefined;
      let active = false;
      let callbackEntered = false;
      try {
        connection = await guardPool().getConnection();
        await connection.execute("SET SESSION innodb_lock_wait_timeout = 5");
        await connection.beginTransaction();
        const [guardRows] = await connection.execute(`SELECT keyHash FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE keyHash = ? AND rowType = 'guard' FOR UPDATE`, [guardHash]);
        const guards = guardRows as RowDataPacket[];
        if (guards.length !== 1 || guards[0].keyHash !== guardHash) throw new TirzepatideLpStoreError("storage_conflict");
        active = true;
        const assertActive = () => { if (!active) throw new TirzepatideLpStoreError("storage_conflict"); };
        const locked: TirzepatideLpLockedRecord<R> = {
          read: async () => {
            assertActive();
            const rows = await query(`SELECT encryptedRecord, version FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE keyHash = ? AND rowType = 'record' LIMIT 1`, [hash]) as RowDataPacket[];
            if (!rows[0]) { version = 0; return null; }
            const currentVersion = Number(rows[0].version);
            if (!Number.isSafeInteger(currentVersion) || currentVersion < 1 || currentVersion > MAX_VERSION) throw new TirzepatideLpStoreError("storage_corrupt");
            const record = decrypt(hash, rows[0].encryptedRecord);
            version = currentVersion;
            return record;
          },
          save: async record => {
            assertActive();
            if (version === undefined || version >= MAX_VERSION) throw new TirzepatideLpStoreError("storage_conflict");
            const { encrypted, persisted } = encrypt(hash, record);
            const values = [encrypted, persisted.createdAt, persisted.state, persisted.nextSweepAt ?? persisted.createdAt,
              capabilityHash(persisted, "payment"), capabilityHash(persisted, "resume"),
              persisted.internalOrderUUID === undefined ? null : normalizeUUID(persisted.internalOrderUUID), persisted.keragonFailed ?? false];
            // Deliberately use the write pool's autocommit execute, NOT the guard connection.
            // Every entire encrypted record (including any payment/outbox) commits before return.
            const result = version === 0
              ? await query(`INSERT INTO ${TIRZEPATIDE_LP_ORDERS_TABLE} (encryptedRecord, createdAt, state, nextSweepAt, paymentTokenHash, resumeTokenHash, internalOrderUUID, keragonFailed, keyHash, rowType, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'record', 1)`, [...values, hash])
              : await query(`UPDATE ${TIRZEPATIDE_LP_ORDERS_TABLE} SET encryptedRecord = ?, createdAt = ?, state = ?, nextSweepAt = ?, paymentTokenHash = ?, resumeTokenHash = ?, internalOrderUUID = ?, keragonFailed = ?, version = version + 1 WHERE keyHash = ? AND rowType = 'record' AND version = ?`, [...values, hash, version]);
            if ((result as ResultSetHeader).affectedRows !== 1) throw new TirzepatideLpStoreError("storage_conflict");
            version++;
          },
        };
        callbackEntered = true;
        const result = await work(locked);
        active = false;
        // Only guard release is transactional; prior saves cannot be rolled back by this.
        try { await connection.commit(); } catch { throw new TirzepatideLpStoreError(); }
        return result;
      } catch (error) {
        active = false;
        try { await connection?.rollback(); } catch { /* Never mask callback errors or reveal SQL. */ }
        if (callbackEntered || error instanceof TirzepatideLpStoreError) throw error;
        throw new TirzepatideLpStoreError();
      } finally {
        active = false;
        try { connection?.release(); } catch { /* Cleanup must not replace a business error. */ }
      }
    },
    async candidates(now, limit) {
      if (!validDate(now)) throw new TirzepatideLpStoreError();
      const bounded = boundedLimit(limit, 5);
      // State/nextSweepAt policy belongs to the parent. No TTL, terminal-state purge, or cleanup.
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE rowType = 'record' AND nextSweepAt <= ? ORDER BY nextSweepAt ASC, keyHash ASC LIMIT ${bounded}`, [now]) as RowDataPacket[];
      return rows.map(row => normalizeUUID(decrypt(row.keyHash, row.encryptedRecord).clientCheckoutUUID));
    },
    async list(limit) {
      const bounded = boundedLimit(limit, 1000);
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${TIRZEPATIDE_LP_ORDERS_TABLE} WHERE rowType = 'record' ORDER BY createdAt DESC, keyHash ASC LIMIT ${bounded}`) as RowDataPacket[];
      return rows.map(row => decrypt(row.keyHash, row.encryptedRecord));
    },
  };
}
