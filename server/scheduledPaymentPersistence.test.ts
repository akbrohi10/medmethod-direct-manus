import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { Payment } from "../drizzle/schema";

const mocks = vi.hoisted(() => ({ where: vi.fn(), set: vi.fn(), update: vi.fn(), drizzle: vi.fn() }));
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: mocks.drizzle }));
import { compareAndSetPaymentState, updatePayment } from "./db";

const dialect = new MySqlDialect();
const expected = {
  id: 42, status: "deposit_paid", remainingAmount: 9900,
  scheduledChargePaymentCronTaskUid: null,
  scheduledChargePaymentIntentId: "pi_balance", appointmentDate: 1893456000000,
} as Payment;

beforeEach(() => {
  vi.clearAllMocks();
  // getDb can only construct this mocked adapter. No SQL driver/socket/provider
  // is imported or called. An inert URL makes its lazy-construction branch run.
  vi.stubEnv("DATABASE_URL", "mock://never-connect.invalid");
  mocks.drizzle.mockReturnValue({ update: mocks.update });
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockResolvedValue([{ affectedRows: 1 }]);
});

describe("durable SQL guards (mock adapter only)", () => {
  it("CAS matches id, status, exact balance, nullable marker, scheduled PI and appointment", async () => {
    await expect(compareAndSetPaymentState(expected, { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-pending-123" })).resolves.toBe(true);
    const compiled = dialect.sqlToQuery(mocks.where.mock.calls[0][0]);
    for (const field of ["id", "status", "remainingAmount", "scheduledChargePaymentCronTaskUid", "scheduledChargePaymentIntentId", "appointmentDate"]) expect(compiled.sql).toContain(field);
    expect(compiled.sql).toContain("is null");
    expect(compiled.params).toEqual([42, "deposit_paid", 9900, "pi_balance", 1893456000000]);
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-pending-123", updatedAt: expect.any(Date) }));
  });
  it("a lost CAS reports false; it never claims a successful durable write", async () => {
    mocks.where.mockResolvedValueOnce([{ affectedRows: 0 }]);
    await expect(compareAndSetPaymentState(expected, { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" })).resolves.toBe(false);
  });
  it("CAS checks the exact existing cancellation marker before clearing it", async () => {
    await compareAndSetPaymentState({ ...expected, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" }, { scheduledChargePaymentCronTaskUid: "balance-sweep-42" });
    const compiled = dialect.sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(compiled.params).toContain("cancelled-by-admin-123");
  });
  it.each([
    { scheduledChargePaymentCronTaskUid: "late-public-cron" },
    { scheduledChargePaymentIntentId: "pi_late_callback" },
    { status: "deposit_paid" as const },
    { appointmentDate: 1893456000000 },
  ])("legacy updatePayment cannot overwrite cancelled or claimed state: %j", async (data) => {
    await updatePayment(42, data);
    const compiled = dialect.sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(compiled.params).toContain("cancelled-by-admin-%");
    expect(compiled.params).toContain("collecting-balance-%");
    expect(compiled.params).toContain("scheduling-balance-%");
    expect(compiled.sql).toContain("not like");
  });
});
