import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import PDFDocument from "pdfkit";
import { ENV } from "./_core/env";
import { deriveIntakePrivateApplicationKey } from "./intakePrivateApplicationKey";
import { createIntakePrivateBlobDb, type IntakePrivateBlobDb } from "./intakePrivateBlobDb";
import { tirzepatidePaidPayload, tirzepatideTestPaidPayload, tirzepatidePhase1Summary } from "./tirzepatideLpModel";
import {
  medicalSummary,
  TIRZ_LP_CONSENTS,
  TIRZ_LP_SIGNATURE_CONFIRMATION,
  validateTirzepatideMedical,
  type TirzepatideCompletedInput,
  type TirzepatideDocumentFields,
} from "./tirzepatideLpMedical";

export const TIRZ_DOCUMENT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PDF_BYTES = 2 * 1024 * 1024;
const DOMAIN = "mmd-tirzepatide-lp-document-v1";
const SAFE_ORIGINS = new Set([
  "https://medmethoddirect.com",
  "https://www.medmethoddirect.com",
  "https://medmethod-kywclyds.manus.space",
  "https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer",
]);

/** Exact, known HTTPS origins only. No localhost, reflected host, or tenant-wide wildcard. */
export function tirzepatideDocumentOrigin(value: unknown): string {
  if (typeof value !== "string" || !SAFE_ORIGINS.has(value)) throw new Error("Document origin unavailable.");
  return value;
}

function digest(kind: "capability" | "object", value: string, encoding: "hex" | "base64url") {
  // Reuse the existing application secret derivation, with an LP-only HMAC domain.
  return createHmac("sha256", deriveIntakePrivateApplicationKey(ENV.cookieSecret))
    .update(`${DOMAIN}:${kind}:`, "utf8").update(value, "utf8").digest(encoding);
}
function signature(nonce: string, expiry: number) {
  return digest("capability", `${nonce}.${expiry}`, "base64url");
}
function objectKey(nonce: string) {
  return `mmd/tirz-document/v1/${digest("object", nonce, "hex")}`;
}
function validPdf(bytes: unknown): bytes is Buffer {
  return Buffer.isBuffer(bytes) && bytes.length >= 5 && bytes.length <= MAX_PDF_BYTES && bytes.subarray(0, 5).toString("ascii") === "%PDF-";
}

export function createTirzepatideLpDocuments(deps: { blobs?: IntakePrivateBlobDb; now?: () => number } = {}) {
  const now = deps.now ?? Date.now;
  let store: IntakePrivateBlobDb | undefined;
  const blobs = () => store ??= deps.blobs ?? createIntakePrivateBlobDb({ now });
  function parseToken(token: unknown): { nonce: string; expiresAt: number } | null {
    if (typeof token !== "string" || token.length > 110) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]{43}$/.test(parts[0]) || !/^\d{13}$/.test(parts[1]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[2])) return null;
    const expiresAt = Number(parts[1]);
    if (!Number.isSafeInteger(expiresAt)) return null;
    try {
      const supplied = Buffer.from(parts[2], "ascii");
      const expected = Buffer.from(signature(parts[0], expiresAt), "ascii");
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
      return { nonce: parts[0], expiresAt };
    } catch { return null; }
  }
  async function download(token: string): Promise<Buffer | null> {
    const parsed = parseToken(token);
    if (!parsed) return null;
    const key = objectKey(parsed.nonce);
    if (parsed.expiresAt <= now()) {
      await blobs().delete(key).catch(() => {});
      return null;
    }
    const bytes = await blobs().get(key);
    // Check again after the asynchronous read: never serve at or after the exact deadline.
    if (parsed.expiresAt <= now()) {
      await blobs().delete(key).catch(() => {});
      return null;
    }
    return validPdf(bytes) ? bytes : null;
  }
  return {
    async prepare(bytes: Buffer, origin: string): Promise<{ url: string; expiresAt: number }> {
      const trusted = tirzepatideDocumentOrigin(origin);
      if (!validPdf(bytes)) throw new Error("Document PDF unavailable.");
      const expiresAt = now() + TIRZ_DOCUMENT_TTL_MS;
      if (!Number.isSafeInteger(expiresAt) || !/^\d{13}$/.test(String(expiresAt))) throw new Error("Document PDF unavailable.");
      const nonce = randomBytes(32).toString("base64url");
      const token = `${nonce}.${expiresAt}.${signature(nonce, expiresAt)}`;
      await blobs().put(objectKey(nonce), bytes, expiresAt);
      return { url: `${trusted}/api/tirz/document/${token}`, expiresAt };
    },
    download,
    async cleanup() { return blobs().cleanup(); },
    register(app: Express) {
      app.get("/api/tirz/document/:token", (req, res) => {
        res.set({
          "Cache-Control": "no-store, private, max-age=0",
          Pragma: "no-cache",
          Expires: "0",
          "X-Content-Type-Options": "nosniff",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        });
        void download(req.params.token).then(bytes => {
          if (!bytes) {
            res.status(404).json({ error: "This document link is unavailable or expired." });
            return;
          }
          res.set({ "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="MedMethod-Direct-Tirzepatide-Document.pdf"' });
          res.status(200).send(bytes);
        }, () => {
          res.status(503).json({ error: "This document is temporarily unavailable." });
        });
      });
    },
  };
}
export const tirzepatideLpDocuments = createTirzepatideLpDocuments();
export type TirzepatideLpDocumentService = ReturnType<typeof createTirzepatideLpDocuments>;
export type TirzepatideDocumentsInput = Omit<TirzepatideCompletedInput, "documents">;

type Section = { title: string; lines: string[] };
function renderPdf(title: string, input: TirzepatideDocumentsInput, sections: Section[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const date = new Date(input.submitted_at);
    const doc = new PDFDocument({
      size: "LETTER", margins: { top: 48, right: 48, bottom: 48, left: 48 }, bufferPages: true,
      info: { Title: title, Author: "MedMethod Direct", Subject: "Tirzepatide LP electronically signed medical file", CreationDate: date, ModDate: date },
    });
    const chunks: Buffer[] = [];
    let total = 0;
    doc.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_PDF_BYTES) { doc.destroy(); reject(new Error("Document PDF unavailable.")); return; }
      chunks.push(chunk);
    });
    doc.on("error", () => reject(new Error("Document PDF unavailable.")));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      const width = doc.page.width - 96;
      const paragraph = (value: string, bold = false, size = 10) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#1E293B").text(value, { width, lineGap: 3 });
      };
      paragraph("MedMethod Direct", true, 15);
      doc.moveDown(0.6);
      paragraph(title, true, 20);
      doc.moveDown(0.8);
      for (const section of sections) {
        if (doc.y + 65 > doc.page.height - 48) doc.addPage();
        paragraph(section.title, true, 13);
        doc.moveDown(0.4);
        for (const line of section.lines) { paragraph(line); doc.moveDown(0.35); }
        doc.moveDown(0.5);
      }
      const pages = doc.bufferedPageRange();
      for (let index = pages.start; index < pages.start + pages.count; index++) {
        doc.switchToPage(index);
        const bottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font("Helvetica").fontSize(8).fillColor("#64748B").text(`MedMethod Direct | ${index + 1} / ${pages.count}`, 48, doc.page.height - 30, { width, align: "center", lineBreak: false });
        doc.page.margins.bottom = bottom;
      }
      doc.end();
    } catch { doc.destroy(); reject(new Error("Document PDF unavailable.")); }
  });
}

/** No public uploads: generated bytes are stored only through the private document service. */
export async function generateTirzepatideDocuments(
  input: TirzepatideDocumentsInput,
  docservice: Pick<TirzepatideLpDocumentService, "prepare">,
  origin: string,
): Promise<TirzepatideDocumentFields> {
  tirzepatideDocumentOrigin(origin);
  const medical = validateTirzepatideMedical(input.medical, input.phase1);
  const isAdminTest = input.is_admin_test === true;
  const paid = isAdminTest
    ? tirzepatideTestPaidPayload(input.phase1, input.order_id, input.payment, input.submitted_at)
    : tirzepatidePaidPayload(input.phase1, input.order_id, input.payment, input.submitted_at);
  const validInput = { ...input, medical };
  const p = input.phase1;
  const context: Section = {
    title: "Patient and order reference",
    lines: [
      ...(isAdminTest ? ["ADMIN SAMPLE - NO REAL PAYMENT", "Sandbox/test: synthetic dummy data only; payment verified: false."] : []),
      `Patient name: ${p.first_name} ${p.last_name}`,
      `Date of birth: ${p.date_of_birth}`,
      `Email: ${p.email}`,
      `Mobile number: ${p.phone}`,
      `Order ID: ${input.order_id}`,
      "Intake version: tirzepatide_lp",
      "Route: /tirzepatide-lp.html",
      `Medication interest: ${paid.medication_choice}`,
      `Plan: ${paid.plan} - Tirzepatide (${p.plan === "monthly" ? "1-Month" : "3-Month"} Supply)`,
      `${isAdminTest ? "Sample amount (not paid)" : "Amount paid"}: USD ${paid.amount_paid}; shipping fee: USD ${paid.shipping_fee}`,
      `Payment processor: ${paid.payment_processor}${input.payment.payment_processor === "netvalve" ? " (NetValve gateway)" : ""}; transaction ID: ${input.payment.capture_id}; provider order ID: ${input.payment.order_id}`,
      `Payment status: ${input.payment.capture_status}; environment: ${input.payment.environment}; test: ${input.payment.is_test}`,
      `${isAdminTest ? "Sample payment timestamp (not verified)" : "Paid at (server-verified)"}: ${input.payment.paid_at}`,
      `Submitted at (server): ${input.submitted_at}`,
      `Shipping address: ${p.shipping_address_line1}${p.shipping_address_line2 ? `, ${p.shipping_address_line2}` : ""}, ${p.shipping_city}, ${p.shipping_state} ${p.shipping_zip}`,
      ...(input.payment.shipping ? [
        `Pharmacy route: ${input.payment.shipping.pharmacy_route}`,
        `Shipping service: ${input.payment.shipping.shipping_service}`,
        `Shipments in plan: ${input.payment.shipping.shipments_in_plan}; vials per shipment: ${input.payment.shipping.vials_per_shipment}`,
      ] : []),
      "Status: ready_for_review",
    ],
  };
  const signatureSection: Section = {
    title: "Electronic signature",
    lines: [
      TIRZ_LP_SIGNATURE_CONFIRMATION,
      `Patient name from Phase 1: ${p.first_name} ${p.last_name}`,
      `Typed signature name: ${medical.signature_typed_name}`,
      "Signature method: typed",
      `Signature timestamp (server): ${input.submitted_at}`,
    ],
  };
  const dateSuffix = input.submitted_at.slice(0, 10);
  const specs = [
    { prefix: "consent_telehealth", name: `Tirzepatide LP – Telehealth Consent – ${dateSuffix}`, consent: TIRZ_LP_CONSENTS[0] },
    { prefix: "consent_compounded", name: `Tirzepatide LP – Compounded Medication Acknowledgment – ${dateSuffix}`, consent: TIRZ_LP_CONSENTS[1] },
    { prefix: "consent_terms_privacy", name: `Tirzepatide LP – Terms and Privacy – ${dateSuffix}`, consent: TIRZ_LP_CONSENTS[2] },
  ] as const;
  const fields: Record<string, string> = {};
  for (const spec of specs) {
    const bytes = await renderPdf(spec.name, validInput, [
      context,
      { title: spec.consent.title, lines: [spec.consent.text, spec.consent.requirement, `Agreed: true; consent timestamp (server): ${input.submitted_at}`] },
      signatureSection,
    ]);
    const prepared = await docservice.prepare(bytes, origin);
    fields[`${spec.prefix}_url`] = prepared.url;
    fields[`${spec.prefix}_document_name`] = spec.name;
  }
  const summaryName = `Tirzepatide Intake Summary – ${dateSuffix}`;
  const summary = await renderPdf(summaryName, validInput, [
    context,
    { title: "Phase 1 - Quiz answers", lines: tirzepatidePhase1Summary(p).split("\n") },
    { title: "Phase 2 - Medical file", lines: medicalSummary(medical, p).split("\n") },
    ...TIRZ_LP_CONSENTS.map(consent => ({ title: consent.title, lines: [consent.text, consent.requirement, `Agreed: true; consent timestamp (server): ${input.submitted_at}`] })),
    signatureSection,
  ]);
  fields.intake_summary_url = (await docservice.prepare(summary, origin)).url;
  fields.intake_summary_document_name = summaryName;
  return fields as TirzepatideDocumentFields;
}
