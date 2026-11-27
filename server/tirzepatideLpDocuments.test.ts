import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express, Request, Response } from "express";
import { afterAll, describe, expect, it, vi } from "vitest";

// Synthetic fixture only: no real environment secret, SQL, storage uploads, or HTTP requests.
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "tirzepatide-unit-fixture-secret-only" } }));
import { deriveIntakePrivateApplicationKey } from "./intakePrivateApplicationKey";
import type { IntakePrivateBlobDb } from "./intakePrivateBlobDb";
import { createTirzepatideLpDocuments, generateTirzepatideDocuments, tirzepatideDocumentOrigin, TIRZ_DOCUMENT_TTL_MS, type TirzepatideDocumentsInput } from "./tirzepatideLpDocuments";
import { TIRZ_LP_CONSENTS, validateTirzepatideMedical } from "./tirzepatideLpMedical";
import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";

const origin = "https://medmethoddirect.com";
const START = Date.parse("2026-11-27T17:20:00.000Z");
const pdfFixture = Buffer.from("%PDF-1.4\nunit fixture only\n%%EOF");
const outputDir = mkdtempSync(join(tmpdir(), "tirz-lp-pdf-unit-"));
const pdfTextAvailable = existsSync("/usr/bin/pdftotext");
afterAll(() => rmSync(outputDir, { recursive: true, force: true }));

function memoryBlobs() {
  const entries = new Map<string, { bytes: Buffer; expiresAt: number }>();
  const blobs: IntakePrivateBlobDb = {
    put: vi.fn(async (key, bytes, expiresAt) => { entries.set(key, { bytes, expiresAt }); }),
    get: vi.fn(async key => entries.get(key)?.bytes ?? null),
    delete: vi.fn(async key => { entries.delete(key); }),
    list: vi.fn(async prefix => [...entries.keys()].filter(key => key.startsWith(prefix))),
    cleanup: vi.fn(async () => ({ deleted: 0 })),
    withLock: vi.fn(async (_name, work) => work()),
  };
  return { blobs, entries };
}
function tokenOf(url: string) { return new URL(url).pathname.split("/").at(-1)!; }
function makeService(start = START) {
  let clock = start;
  const mem = memoryBlobs();
  const service = createTirzepatideLpDocuments({ blobs: mem.blobs, now: () => clock });
  return { ...mem, service, setNow(value: number) { clock = value; } };
}
function captureRoute(service: ReturnType<typeof createTirzepatideLpDocuments>) {
  let handler: ((req: Request, res: Response) => void) | undefined;
  const app = { get: vi.fn((path: string, callback: typeof handler) => { expect(path).toBe("/api/tirz/document/:token"); handler = callback; }) };
  service.register(app as unknown as Express);
  return async (token: string) => {
    const headers: Record<string, string> = {};
    let status = 0;
    let body: unknown;
    let done!: () => void;
    const finished = new Promise<void>(resolve => { done = resolve; });
    const res = {
      set(values: Record<string, string>) { Object.assign(headers, values); return this; },
      status(value: number) { status = value; return this; },
      json(value: unknown) { body = value; done(); return this; },
      send(value: unknown) { body = value; done(); return this; },
    };
    handler!({ params: { token } } as unknown as Request, res as unknown as Response);
    await finished;
    return { headers, status, body };
  };
}
const phase1 = validateTirzepatidePhase1({
  first_name: "Test", last_name: "Patient", email: "test+tirz@medmethoddirect.com", phone: "(555) 555-0100",
  date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "No", height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160,
  medical_conditions: ["Pancreatitis"], recent_upcoming_surgery: "Yes", surgery_details: "Procedure scheduled December",
  prior_glp1_use: "Taken in the past", medication_choice: "Not Sure", plan: "quarter",
  shipping_address_line1: "123 Test Street", shipping_address_line2: "Unit 7", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
});
const input: TirzepatideDocumentsInput = {
  phase1,
  medical: validateTirzepatideMedical({
    current_medications: [{ name: "Metformin", dosage: "500 mg" }, { name: "Vitamin D", dosage: "1000 IU" }], medications_none: false,
    allergies_text: "Penicillin — rash; latex, peanuts", allergies_none: false, gastroparesis: "Yes", kidney_disease: "Yes",
    diabetic_retinopathy: "Yes", prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "Gastric sleeve", weight_loss_surgery_when: "2021",
    pregnancy_plans: "No", contraception: "IUD", flagged_details: { conditions: "Managed by physician", surgery: "Surgeon cleared recovery", glp1: "Last dose October" },
    optional_notes: "Patient final note", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true,
    signature_typed_name: "Different Signer",
  }, phase1),
  order_id: "00000000-0000-4000-8000-000000000001",
  payment: { order_id: "PAYPALORDER", capture_id: "PAYPALCAPTURE", amount_cents: 31134, shipping_fee_cents: 1234,
    currency: "USD", environment: "live", paid_at: "2026-11-27T17:00:00.000Z", capture_status: "COMPLETED", is_test: false,
    shipping: { pharmacy_route: "HoustonRx", shipping_service: "UNIT-FIXTURE-SERVICE", shipments_in_plan: 1, vials_per_shipment: 3 } },
  submitted_at: "2026-11-27T17:20:00.000Z",
};
function extract(bytes: Buffer, name: string): string {
  const path = join(outputDir, name);
  writeFileSync(path, bytes);
  return execFileSync("pdftotext", ["-layout", path, "-"], { encoding: "utf8" }).replace(/\s+/g, " ").trim();
}

describe("Tirzepatide private document capabilities", () => {
  it("stores private bytes with an exact 24-hour deadline and creates a nonce.timestamp.HMAC URL", async () => {
    const mem = makeService();
    const prepared = await mem.service.prepare(pdfFixture, origin);
    expect(prepared.expiresAt).toBe(START + 86_400_000);
    expect(TIRZ_DOCUMENT_TTL_MS).toBe(86_400_000);
    expect(prepared.url).toMatch(/^https:\/\/medmethoddirect\.com\/api\/tirz\/document\/[A-Za-z0-9_-]{43}\.\d{13}\.[A-Za-z0-9_-]{43}$/);
    const [[key, entry]] = [...mem.entries];
    expect(key).toMatch(/^mmd\/tirz-document\/v1\/[a-f0-9]{64}$/);
    expect(entry.expiresAt).toBe(prepared.expiresAt);
    expect(key).not.toContain(tokenOf(prepared.url));
    expect(await mem.service.download(tokenOf(prepared.url))).toEqual(pdfFixture);
  });
  it("allows repeated private opens before expiry but denies at the exact deadline and deletes bytes", async () => {
    const mem = makeService();
    const prepared = await mem.service.prepare(pdfFixture, origin);
    mem.setNow(prepared.expiresAt - 1);
    expect(await mem.service.download(tokenOf(prepared.url))).toEqual(pdfFixture);
    expect(await mem.service.download(tokenOf(prepared.url))).toEqual(pdfFixture);
    mem.setNow(prepared.expiresAt);
    expect(await mem.service.download(tokenOf(prepared.url))).toBeNull();
    expect(mem.blobs.delete).toHaveBeenCalledOnce();
    expect(mem.entries.size).toBe(0);
  });
  it("rechecks the deadline after an asynchronous private read", async () => {
    const mem = makeService();
    const prepared = await mem.service.prepare(pdfFixture, origin);
    vi.mocked(mem.blobs.get).mockImplementationOnce(async () => { mem.setNow(prepared.expiresAt); return pdfFixture; });
    expect(await mem.service.download(tokenOf(prepared.url))).toBeNull();
  });
  it("keeps four capabilities independent without patient-identifying URL or blob keys", async () => {
    const mem = makeService();
    const results = await Promise.all(Array.from({ length: 4 }, () => mem.service.prepare(pdfFixture, origin)));
    expect(new Set(results.map(result => result.url)).size).toBe(4);
    expect(mem.entries.size).toBe(4);
    for (const result of results) expect(result.url).not.toMatch(/Patient|PAYPAL|00000000-0000/);
  });
  it("rejects altered nonce, timestamp, signature, malformed tokens and extra components without a blob read", async () => {
    const mem = makeService();
    const prepared = await mem.service.prepare(pdfFixture, origin);
    const parts = tokenOf(prepared.url).split(".");
    const alter = (value: string) => `${value[0] === "A" ? "B" : "A"}${value.slice(1)}`;
    const invalid = ["", "bad", "../escape", `${parts[0]}.${parts[1]}`, `${tokenOf(prepared.url)}.extra`,
      `${alter(parts[0])}.${parts[1]}.${parts[2]}`, `${parts[0]}.${Number(parts[1]) + 1}.${parts[2]}`, `${parts[0]}.${parts[1]}.${alter(parts[2])}`];
    for (const token of invalid) expect(await mem.service.download(token)).toBeNull();
    expect(mem.blobs.get).not.toHaveBeenCalled();
  });
  it("domain-separates capability HMACs from quiz tokens and object lookup HMACs", async () => {
    const mem = makeService();
    const token = tokenOf((await mem.service.prepare(pdfFixture, origin)).url);
    const [nonce, expiry, mac] = token.split(".");
    const appKey = deriveIntakePrivateApplicationKey("tirzepatide-unit-fixture-secret-only");
    expect(mac).toBe(createHmac("sha256", appKey).update(`mmd-tirzepatide-lp-document-v1:capability:${nonce}.${expiry}`).digest("base64url"));
    const quizMac = createHmac("sha256", "tirzepatide-unit-fixture-secret-only").update(`mmd-hormone-quiz-v1:pdf:${nonce}:${expiry}`).digest("base64url");
    const objectMac = createHmac("sha256", appKey).update(`mmd-tirzepatide-lp-document-v1:object:${nonce}`).digest("base64url");
    expect(await mem.service.download(`${nonce}.${expiry}.${quizMac}`)).toBeNull();
    expect(await mem.service.download(`${nonce}.${expiry}.${objectMac}`)).toBeNull();
  });
  it.each([
    "https://medmethoddirect.com", "https://www.medmethoddirect.com", "https://medmethod-kywclyds.manus.space",
    "https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer",
  ])("accepts only known origin %s", async allowed => {
    expect(tirzepatideDocumentOrigin(allowed)).toBe(allowed);
    expect((await makeService().service.prepare(pdfFixture, allowed)).url.startsWith(`${allowed}/api/tirz/document/`)).toBe(true);
  });
  it.each([
    "http://localhost:3000", "https://localhost:3000", "http://127.0.0.1:3000", "http://medmethoddirect.com", "https://attacker.example",
    "https://medmethoddirect.com.attacker.example", "https://attacker.medmethoddirect.com", "https://attacker.manus.space", "https://manus.space",
    "https://medmethoddirect.com/", "https://medmethoddirect.com/path", "https://medmethoddirect.com?x=1", "https://medmethoddirect.com#fragment",
    "https://user:pass@medmethoddirect.com", "https://medmethoddirect.com:443", "https://medmethoddirect.com,attacker.example", " https://medmethoddirect.com",
    "https://3000-i96796e94ozetw9qpb6zg-37388edb.us1.manus.computer",
  ])("rejects untrusted, localhost, stale-preview or noncanonical origin %s", async invalid => {
    const mem = makeService();
    expect(() => tirzepatideDocumentOrigin(invalid)).toThrow("origin unavailable");
    await expect(mem.service.prepare(pdfFixture, invalid)).rejects.toThrow("origin unavailable");
    expect(mem.blobs.put).not.toHaveBeenCalled();
  });
  it("rejects missing bytes, non-PDF bytes, and oversized bytes before private writes", async () => {
    const mem = makeService();
    for (const bytes of [Buffer.alloc(0), Buffer.from("not a PDF"), Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(2 * 1024 * 1024)])])
      await expect(mem.service.prepare(bytes, origin)).rejects.toThrow("PDF unavailable");
    expect(mem.blobs.put).not.toHaveBeenCalled();
  });
  it("denies a valid capability if private bytes are missing or corrupt", async () => {
    const mem = makeService();
    const token = tokenOf((await mem.service.prepare(pdfFixture, origin)).url);
    vi.mocked(mem.blobs.get).mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from("corrupt"));
    expect(await mem.service.download(token)).toBeNull();
    expect(await mem.service.download(token)).toBeNull();
  });
  it("exposes private PDF content only with hardened headers, with the same headers on 404 and 503", async () => {
    const mem = makeService();
    const prepared = await mem.service.prepare(pdfFixture, origin);
    const request = captureRoute(mem.service);
    const successful = await request(tokenOf(prepared.url));
    const missing = await request("forged");
    mem.setNow(prepared.expiresAt);
    const expired = await request(tokenOf(prepared.url));
    mem.setNow(START);
    vi.mocked(mem.blobs.get).mockRejectedValueOnce(new Error("internal private SQL error"));
    const unavailable = await request(tokenOf(prepared.url));
    expect(successful.status).toBe(200);
    expect(successful.body).toEqual(pdfFixture);
    expect(successful.headers["Content-Type"]).toBe("application/pdf");
    expect(successful.headers["Content-Disposition"]).not.toContain("Patient");
    expect(missing.status).toBe(404);
    expect(expired.status).toBe(404);
    expect(unavailable.status).toBe(503);
    expect(JSON.stringify(unavailable.body)).not.toContain("SQL");
    for (const result of [successful, missing, expired, unavailable]) {
      expect(result.headers).toMatchObject({ "Cache-Control": "no-store, private, max-age=0", Pragma: "no-cache", Expires: "0",
        "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; sandbox" });
    }
  });
  it("delegates cleanup only to the injected private store", async () => {
    const mem = makeService();
    expect(await mem.service.cleanup()).toEqual({ deleted: 0 });
    expect(mem.blobs.cleanup).toHaveBeenCalledOnce();
  });
});

describe("Tirzepatide four signed PDFs", () => {
  it("generates four bounded real PDFs with four private URLs and names using and, never ampersands", async () => {
    const mem = makeService();
    const result = await generateTirzepatideDocuments(input, mem.service, origin);
    expect(Object.keys(result)).toHaveLength(8);
    expect(Object.values(result).filter(value => value.startsWith("https://"))).toHaveLength(4);
    expect(Object.keys(result).sort()).toEqual([
      "consent_telehealth_url", "consent_telehealth_document_name", "consent_compounded_url", "consent_compounded_document_name",
      "consent_terms_privacy_url", "consent_terms_privacy_document_name", "intake_summary_url", "intake_summary_document_name",
    ].sort());
    expect(result).toMatchObject({ consent_telehealth_document_name: "Tirzepatide LP – Telehealth Consent – 2026-11-27",
      consent_compounded_document_name: "Tirzepatide LP – Compounded Medication Acknowledgment – 2026-11-27",
      consent_terms_privacy_document_name: "Tirzepatide LP – Terms and Privacy – 2026-11-27",
      intake_summary_document_name: "Tirzepatide Intake Summary – 2026-11-27" });
    expect(mem.blobs.put).toHaveBeenCalledTimes(4);
    for (const [key, entry] of mem.entries) {
      expect(entry.bytes.subarray(0, 5).toString()).toBe("%PDF-");
      expect(entry.bytes.length).toBeGreaterThan(1000);
      expect(entry.bytes.length).toBeLessThan(2 * 1024 * 1024);
      expect(entry.expiresAt).toBe(START + TIRZ_DOCUMENT_TTL_MS);
      expect(key).not.toContain("Patient");
    }
    const names = Object.entries(result).filter(([key]) => key.endsWith("_document_name")).map(([, value]) => value);
    expect(names).toHaveLength(4);
    for (const name of names) expect(name).not.toContain("&");
  });
  it.skipIf(!pdfTextAvailable)("preserves exact consent wording, patient and given signer names, server dates and references in every signed PDF", async () => {
    const mem = makeService();
    const fields = await generateTirzepatideDocuments(input, mem.service, origin);
    const pairs = [
      [fields.consent_telehealth_url, fields.consent_telehealth_document_name],
      [fields.consent_compounded_url, fields.consent_compounded_document_name],
      [fields.consent_terms_privacy_url, fields.consent_terms_privacy_document_name],
    ];
    for (const [index, [url, name]] of pairs.entries()) {
      const text = extract((await mem.service.download(tokenOf(url)))!, name);
      expect(text).toContain(TIRZ_LP_CONSENTS[index].text);
      expect(text).toContain(TIRZ_LP_CONSENTS[index].requirement);
      for (const reference of ["Patient name: Test Patient", "Typed signature name: Different Signer", "Signature method: typed", input.submitted_at,
        "00000000-0000-4000-8000-000000000001", "PAYPALORDER", "PAYPALCAPTURE", "3-Month Supply", "311.34", "12.34", "Unit 7", "30301", "ready_for_review",
        "Pharmacy route: HoustonRx", "UNIT-FIXTURE-SERVICE", "Shipments in plan: 1; vials per shipment: 3"])
        expect(text).toContain(reference);
    }
  });
  it.skipIf(!pdfTextAvailable)("full summary contains all Phase 1 and Phase 2 answers, exact consent statements, order, payment and shipping", async () => {
    const mem = makeService();
    const fields = await generateTirzepatideDocuments(input, mem.service, origin);
    const bytes = (await mem.service.download(tokenOf(fields.intake_summary_url)))!;
    const text = extract(bytes, fields.intake_summary_document_name);
    for (const answer of ["Sustainable Weight Loss", "Female", "5 ft 6 in", "200 lbs", "32.3", "160 lbs", "Pancreatitis", "Procedure scheduled December",
      "Taken in the past", "Georgia", "Test Patient", "1985-01-15", "test+tirz@medmethoddirect.com", "+15555550100", "Not Sure",
      "Metformin", "500 mg", "Vitamin D", "1000 IU", "directions: Not collected", "Penicillin — rash; latex, peanuts", "gastroparesis?: Yes",
      "kidney disease?: Yes", "retinopathy?: Yes", "Gastric sleeve", "2021", "IUD", "Managed by physician", "Surgeon cleared recovery", "Last dose October",
      "Patient final note", "Different Signer", "paypal", "PAYPALCAPTURE", "PAYPALORDER", "311.34", "12.34", "123 Test Street", "Unit 7", "30301",
      input.payment.paid_at, input.submitted_at, "/tirzepatide-lp.html"])
      expect(text).toContain(answer);
    for (const consent of TIRZ_LP_CONSENTS) expect(text).toContain(consent.text);
    expect(execFileSync("pdfinfo", [join(outputDir, fields.intake_summary_document_name)], { encoding: "utf8" })).toMatch(/Pages:\s+[1-9]/);
  });
  it("rejects invalid consent, dates, payment or origin before any private object writes", async () => {
    const mem = makeService();
    await expect(generateTirzepatideDocuments({ ...input, medical: { ...input.medical, consent_telehealth: false } as never }, mem.service, origin)).rejects.toThrow();
    await expect(generateTirzepatideDocuments({ ...input, submitted_at: "invalid" }, mem.service, origin)).rejects.toThrow();
    await expect(generateTirzepatideDocuments({ ...input, payment: { ...input.payment, is_test: true } }, mem.service, origin)).rejects.toThrow();
    await expect(generateTirzepatideDocuments(input, mem.service, "http://localhost:3000")).rejects.toThrow();
    expect(mem.blobs.put).not.toHaveBeenCalled();
  });
  it.skipIf(!pdfTextAvailable)("generates clearly marked admin PDFs only for the exact dummy sandbox identity and TESTONLY references", async () => {
    const mem = makeService();
    const sample = { ...input, phase1: { ...input.phase1, last_name: "Tirzepatide" },
      medical: { ...input.medical, signature_typed_name: "Test Tirzepatide" },
      payment: { ...input.payment, environment: "sandbox" as const, is_test: true, order_id: "TESTONLYORDER", capture_id: "TESTONLYCAPTURE" } };
    await expect(generateTirzepatideDocuments(sample, mem.service, origin)).rejects.toThrow("verified live payment");
    await expect(generateTirzepatideDocuments({ ...sample, is_admin_test: "true" as never }, mem.service, origin)).rejects.toThrow("verified live payment");
    for (const change of [{ first_name: "Real" }, { last_name: "Patient" }, { email: "patient@example.com" }, { phone: "+15555550101" }]) {
      await expect(generateTirzepatideDocuments({ ...sample, is_admin_test: true, phase1: { ...sample.phase1, ...change } }, mem.service, origin))
        .rejects.toThrow("Dummy sample data");
    }
    for (const change of [{ environment: "live" as const }, { is_test: false }, { order_id: "PAYPALORDER" }, { capture_id: "PAYPALCAPTURE" }]) {
      await expect(generateTirzepatideDocuments({ ...sample, is_admin_test: true, payment: { ...sample.payment, ...change } }, mem.service, origin))
        .rejects.toThrow("Dummy sample data");
    }
    expect(mem.blobs.put).not.toHaveBeenCalled();
    const fields = await generateTirzepatideDocuments({ ...sample, is_admin_test: true }, mem.service, origin);
    expect(mem.blobs.put).toHaveBeenCalledTimes(4);
    for (const [key, url] of Object.entries(fields).filter(([key]) => key.endsWith("_url"))) {
      const text = extract((await mem.service.download(tokenOf(url)))!, `admin-${key}.pdf`);
      for (const marker of ["ADMIN SAMPLE - NO REAL PAYMENT", "Sandbox/test", "payment verified: false", "environment: sandbox; test: true",
        "Sample amount (not paid)", "Test Tirzepatide", "TESTONLYORDER", "TESTONLYCAPTURE"])
        expect(text).toContain(marker);
      expect(text).not.toContain("Paid at (server-verified)");
    }
  });
  it("uses only the existing encrypted private blob implementation and no public storage uploads", () => {
    const source = readFileSync(new URL("./tirzepatideLpDocuments.ts", import.meta.url), "utf8");
    expect(source).toContain("createIntakePrivateBlobDb({ now })");
    expect(source).toContain("deriveIntakePrivateApplicationKey(ENV.cookieSecret)");
    expect(source).not.toMatch(/storagePut|storageGet|fetch\(|axios|s3|presign|public.*bucket/);
  });
});
