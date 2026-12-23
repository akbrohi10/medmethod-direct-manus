import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { tirzepatidePhase1Schema } from "./tirzepatideLpModel";
import { tirzepatideMedicalSchema } from "./tirzepatideLpMedical";
import { Glp1ShippingConfigSchema, loadGlp1ShippingConfig, quoteTirzepatideLpShipping, normalizeGlp1ShippingState, Glp1ShippingUnservedError } from "./tirzepatideLpShipping";
import { getRedesignGlp1NetvalvePublicConfig, initializeTirzepatideLpNetvalveFields, type TirzepatideLpNetvalveConfig } from "./redesignGlp1Netvalve";
import { createRedesignGlp1NetvalvePaymentService, redesignGlp1MedicationCents, redesignGlp1IsSyntheticSnapshot } from "./redesignGlp1Netvalve";
import type { TirzepatideLpLockedRecord, TirzepatideLpPaymentRecord, TirzepatideLpPaymentStore, TirzepatideLpSnapshot, TirzepatideLpCaptureInput } from "./tirzepatideLpPayment";
import catalog from "../client/src/redesign/components/glp1-catalog.json";
import localShippingConfig from "../config/glp1-shipping.json";
import { authenticateRedesignMedicalResume, finalizeRedesignMedical, initializeRedesignMedical, medicalSessionFields, medicalUnavailable,
  parseRedesignMedicalDraft, RedesignMedicalError, redesignMedicalScreenSchema, sweepRedesignMedical, validateRedesignMedicalMetadata,
  type RedesignMedicalRecord, type RedesignMedicalStore, type RedesignMedicalEventPayload } from "./redesignGlp1Medical";

/** This module never imports the live runtime, delivery, database settings or any clinical sender.
 * Production requires a separately preprovisioned redesign_glp1_orders table matching the isolated
 * storage contract below. It does not create/migrate tables. Development denies real storage.
 * Provider/DB operations happen only in an explicitly requested action, never at module import. */
const drug = z.enum(["tirzepatide", "tirzepatide-drops", "semaglutide", "semaglutide-drops", "liraglutide"]);
const selection = z.object({drug, plan:z.enum(["monthly","quarter"]), size:z.string().max(20)}).strict();
// A distinct strict schema: retain every original question constraint/refinement,
// but use the selected compounded-product slug for medication_choice.
export const redesignGlp1Phase1Schema = z.preprocess(raw => {
  if (!raw || typeof raw!=="object" || Array.isArray(raw)) return raw;
  const input=raw as {[key:string]:unknown};
  if (!drug.safeParse(input.medication_choice).success || input.medication_choice!==input.drug) return raw;
  const {drug:selectedDrug,size,source,care_selection,...legacy}=input;
  return {legacy:{...legacy,medication_choice:"Yes",
    state:typeof legacy.state === "string" ? normalizeGlp1ShippingState(legacy.state) ?? legacy.state : legacy.state,
    shipping_state:typeof legacy.shipping_state === "string" ? normalizeGlp1ShippingState(legacy.shipping_state) ?? legacy.shipping_state : legacy.shipping_state,
  },drug:selectedDrug,size,source,care_selection};
},z.object({legacy:tirzepatidePhase1Schema,drug,size:z.string().max(20),source:z.literal("redesign"),
  care_selection:z.enum(["weight-only","weight-hormone","hormone","both"]).optional()}).strict()).transform(v =>
  ({...v.legacy,drug:v.drug,size:v.size,source:v.source,medication_choice:v.drug,...v.care_selection?{care_selection:v.care_selection}:{}}))
  .superRefine((p,ctx) => {
    // UTC calendar comparison, not elapsed milliseconds or a rounded 365-day year.
    // The shared schema already rejects impossible/future dates; retain that check.
    const [year,month,day]=p.date_of_birth.split("-").map(Number), today=new Date();
    const age=today.getUTCFullYear()-year-((today.getUTCMonth()+1<month || (today.getUTCMonth()+1===month && today.getUTCDate()<day)) ? 1 : 0);
    if(age<18) ctx.addIssue({code:"custom",path:["date_of_birth"],message:"You must be 18 or older to use MedMethod Direct."});
    if(p.shipping_state!==p.state) ctx.addIssue({code:"custom",path:["shipping_state"],message:"Shipping state must match your treatment state."});
  });
const consentDocuments=z.array(z.enum(["glp1","general","telehealth","privacy","medication"])).length(5)
  .refine(ids=>new Set(ids).size===5,"All five consent documents must be signed.");
export const redesignGlp1MedicalSchema=tirzepatideMedicalSchema.safeExtend({
  consent_documents:consentDocuments,electronic_signature_agreement:z.literal(true),
  ackGeneral:z.literal(true),ackNPP:z.literal(true).optional(),ackMedicationPolicy:z.literal(true).optional(),
  wConsent:z.literal(true),generalConsentSigned:z.literal(true),telehealthConsentSigned:z.literal(true),
  privacyPracticesAcknowledged:z.literal(true),medicationPolicyAcknowledged:z.literal(true),
  contact_information_agreement:z.literal(true),sms_opt_in:z.boolean(),
  care_selection:z.enum(["weight-only","weight-hormone"]),hormone_conditions:z.array(z.enum(["none","bleeding","breast","endometrial","bp","chol","heart","stroke","clot","genetic","brca","diabetes-inj","diabetes","migraine","liver","lupus","lichen","endo","other"])).max(19),
  hrt_acknowledged:z.boolean(),
}).superRefine((m,ctx)=> {
  if(m.ackNPP!==true && m.privacyPracticesAcknowledged!==true) ctx.addIssue({code:"custom",path:["ackNPP"],message:"Privacy practices acknowledgement is required."});
  if(m.ackMedicationPolicy!==true && m.medicationPolicyAcknowledged!==true) ctx.addIssue({code:"custom",path:["ackMedicationPolicy"],message:"Medication policy acknowledgement is required."});
  const hormone=m.care_selection==="weight-hormone";
  const personal=m.hormone_conditions.includes("breast");
  if(new Set(m.hormone_conditions).size!==m.hormone_conditions.length || (m.hormone_conditions.includes("none") && m.hormone_conditions.length!==1) || (hormone ? m.hormone_conditions.length===0 : m.hormone_conditions.length!==0)) ctx.addIssue({code:"custom",path:["hormone_conditions"],message:"Select only applicable hormone-history options."});
  if(hormone && personal && m.hrt_acknowledged!==true) ctx.addIssue({code:"custom",path:["hrt_acknowledged"],message:"The personal breast-cancer history acknowledgement is required for explicitly selected hormone care."});
  if(!(hormone && personal) && m.hrt_acknowledged===true) ctx.addIssue({code:"custom",path:["hrt_acknowledged"],message:"Hormone acknowledgement is not applicable."});
});
const auth = z.object({clientCheckoutUUID:z.string().uuid(),paymentToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/),paypalOrderId:z.string().regex(/^NV[A-F0-9]{32}$/)}).strict();
const capture = auth.extend({netvalvePaymentToken:z.string().uuid().optional()}).strict();
const createRequest = z.object({checkout_uuid:z.string().uuid(),phase1:z.unknown(),demo_mode:z.literal(false),
  recovery_token:z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional()}).strict();
const recoveryRequest = z.object({checkout_uuid:z.string().uuid(),recovery_token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict();
const recoveryHash = (token:string) => createHash("sha256").update(token,"utf8").digest("hex");
type Snapshot = z.infer<typeof redesignGlp1Phase1Schema>;
type Record = TirzepatideLpPaymentRecord<Snapshot> & RedesignMedicalRecord & {recoveryTokenHash?:string;retryCheckoutUUID?:string};
export type RedesignGlp1RecoveryResult = {
  status:"ready"|"paid"|"completed"|"pending"|"declined"|"unavailable"|"none";
  phase1?:Snapshot;medical?:TirzepatideLpSnapshot;
  auth?:z.infer<typeof auth>;receipt?:import("./tirzepatideLpPayment").TirzepatideLpReceipt;
  order?:import("./tirzepatideLpPayment").TirzepatideLpCreateResult;
  resume_token?:string|null;resume_expires_at?:number|null;
  medical_draft?:import("./redesignGlp1Medical").RedesignMedicalDraft;
  medical_screen?:z.infer<typeof redesignMedicalScreenSchema>;draft_version?:number;
};
export type RedesignGlp1Dependencies = {
  store?:TirzepatideLpPaymentStore<TirzepatideLpPaymentRecord<Snapshot>>;
  fetch?:typeof globalThis.fetch;
  config?:(savedOrderMode?:TirzepatideLpNetvalveConfig["mode"])=>TirzepatideLpNetvalveConfig|Promise<TirzepatideLpNetvalveConfig>;
  shippingConfig?:ReturnType<typeof loadGlp1ShippingConfig>;
  now?:()=>number;
  findByResumeToken?:(token:string)=>Promise<string|null>;
  /** Detached mock observer only; never called for ordinary production records. */
  medicalReporter?:(payload:RedesignMedicalEventPayload)=>void;
  /** Only dependency-injected tests may bypass the development storage gate. */
  allowMockRuntime?:boolean;
};
const dollars = (c:number) => `${Math.floor(c/100)}.${String(c%100).padStart(2,"0")}`;
function validateSnapshot(raw:unknown):Snapshot {
  const p = redesignGlp1Phase1Schema.parse(raw);
  redesignGlp1MedicationCents(p.drug,p.plan,p.size);
  return p;
}
/** Route boundary helper: never return Zod input, unknown property names, or dynamic messages. */
export function redesignGlp1SafeFieldErrors(error:unknown):{field:string;message:string}[] {
  if(!(error instanceof z.ZodError)) return [];
  const fields=new Set(["first_name","last_name","email","phone","date_of_birth","state","biological_sex","primary_goal",
    "pregnancy_breastfeeding","height_feet","height_inches","weight_lbs","goal_weight_lbs","medical_conditions",
    "recent_upcoming_surgery","surgery_details","prior_glp1_use","medication_choice","plan","shipping_address_line1",
    "shipping_address_line2","shipping_city","shipping_state","shipping_zip","drug","size","source","care_selection"]);
  const seen=new Set<string>(),result:{field:string;message:string}[]=[];
  for(const issue of error.issues) {
    const field=issue.path.find(part=>typeof part==="string" && fields.has(part));
    if(typeof field!=="string" || seen.has(field)) continue;
    seen.add(field);
    result.push({field,message:field==="date_of_birth" ? issue.code==="custom" && issue.message==="You must be 18 or older to use MedMethod Direct."
      ? "You must be 18 or older to use MedMethod Direct." : "Enter a valid date of birth."
      : field==="shipping_state" ? "Shipping state must match your treatment state." : "Check this answer before continuing."});
  }
  return result;
}
function shipping(input:{state:string;plan:"monthly"|"quarter";drug:string;size:string}, supplied?:ReturnType<typeof loadGlp1ShippingConfig>) {
  redesignGlp1MedicationCents(input.drug,input.plan,input.size);
  // Reuse route/fee mechanics, not the live medication quote or mutable admin config.
  // Oral bottle and selected liraglutide vial are one unit per month; quarter ships once.
  const config = Glp1ShippingConfigSchema.parse(supplied ?? localShippingConfig);
  return quoteTirzepatideLpShipping({state:input.state,plan:input.plan,config});
}
/** Direct encrypted-record binding check. No provider reads or Sale, including
 * when used with an anonymous resume capability or scheduled sweep. */
function validateRedesignMedicalPaid(r:RedesignMedicalRecord) {
  const p=validateSnapshot(r.snapshot), v=r.verifiedPayment;
  if(r.state!=="verified" || r.provider!=="netvalve" || (r.mode!=="sandbox" && r.mode!=="live") || r.is_test!==(r.mode==="sandbox") || r.demo_mode!==false
    || (r.mode==="live" && redesignGlp1IsSyntheticSnapshot(p))
    || !z.string().uuid().safeParse(r.internalOrderUUID).success || !z.string().uuid().safeParse(r.clientCheckoutUUID).success
    || !/^[A-Za-z0-9_-]{43}$/.test(r.paymentToken) || r.paypalOrderId!==`NV${r.internalOrderUUID.replace(/-/g,"").toUpperCase()}`
    || p.plan!==r.plan || !Number.isSafeInteger(r.shippingCents) || r.shippingCents<0
    || r.medicationCents!==redesignGlp1MedicationCents(p.drug,p.plan,p.size) || r.totalCents!==r.medicationCents+r.shippingCents
    || !Number.isSafeInteger(r.totalCents) || r.totalCents>999_999_999 || r.captureAttempts!==1
    || !r.netvalve || !/^[A-Za-z0-9_-]{1,100}$/.test(r.netvalve.siteId) || !/^[a-f0-9]{64}$/.test(r.netvalve.clientIdHash)
    || !v || v.provider!=="netvalve" || v.status!=="COMPLETED" || v.mode!==r.mode || v.is_test!==r.is_test || v.currency!=="USD"
    || v.internalOrderUUID!==r.internalOrderUUID || v.paypalOrderId!==r.paypalOrderId || v.amount!==dollars(r.totalCents)
    || v.shipping_fee!==dollars(r.shippingCents) || v.captureId!==r.netvalveTransactionId || !/^[1-9][0-9]{0,18}$/.test(v.captureId)
    || BigInt(v.captureId)>BigInt("9223372036854775807") || !Number.isSafeInteger(v.verifiedAt) || v.verifiedAt<0) return medicalUnavailable();
  if(r.completedAt!==undefined && (!Number.isSafeInteger(r.completedAt) || r.completedAt<v.verifiedAt || !redesignGlp1MedicalSchema.safeParse(r.medical).success)) medicalUnavailable();
  if(r.completedAt===undefined && r.medical!==undefined) medicalUnavailable();
  if(r.completedAt!==undefined) {
    const m=redesignGlp1MedicalSchema.parse(r.medical);
    if(p.biological_sex!=="Male" && !m.pregnancy_plans) medicalUnavailable();
    for(const key of ["conditions","surgery","glp1"] as const) {
      const required=key==="conditions" ? p.medical_conditions.length>0 : key==="surgery" ? p.recent_upcoming_surgery==="Yes" : p.prior_glp1_use!=="Never Taken";
      if(required && !m.flagged_details[key]) medicalUnavailable();
    }
  }
}
function medicalEnvelope(r:Record, now:number) {
  const order={internalOrderUUID:r.internalOrderUUID,paypalOrderId:r.paypalOrderId!,paymentToken:r.paymentToken,
    amount:dollars(r.totalCents),shipping_fee:dollars(r.shippingCents),mode:r.mode,is_test:r.is_test};
  return {status:r.completedAt===undefined ? "paid" as const : "completed" as const,phase1:r.snapshot,
    auth:auth.parse({clientCheckoutUUID:r.clientCheckoutUUID,paymentToken:r.paymentToken,paypalOrderId:r.paypalOrderId}),order,
    receipt:{provider:"netvalve" as const,internalOrderUUID:r.internalOrderUUID,paypalOrderId:r.paypalOrderId!,
      amount:dollars(r.totalCents),shipping_fee:dollars(r.shippingCents),mode:r.mode,is_test:r.is_test,
      status:"COMPLETED" as const,captureId:r.verifiedPayment!.captureId},
    ...(r.medical ? {medical:r.medical}:{}),...medicalSessionFields(r,now)};
}
export async function runRedesignMedicalReminderSweep(options:{
  store?:RedesignMedicalStore;now?:number;limit?:number;allowMockRuntime?:boolean;
  reporter?:(payload:RedesignMedicalEventPayload)=>void;
}={}) {
  if(process.env.NODE_ENV!=="production" && !(options.allowMockRuntime && options.store)) medicalUnavailable();
  return sweepRedesignMedical({store:options.store ?? createRedesignGlp1Store(),now:options.now ?? Date.now(),limit:options.limit,
    validatePaid:validateRedesignMedicalPaid,...(options.allowMockRuntime && options.store && options.reporter ? {reporter:options.reporter}:{})});
}
export function createRedesignGlp1Api(deps:RedesignGlp1Dependencies = {}) {
  const store = deps.store ?? createRedesignGlp1Store<Record>();
  const medicalStore=store as RedesignMedicalStore, clock=deps.now ?? Date.now;
  const report=(payload:RedesignMedicalEventPayload|null)=>{ if(payload && deps.allowMockRuntime && deps.store) {
    try { deps.medicalReporter?.(structuredClone(payload)); } catch { /* Detached observer only. */ }
  }};
  const permitted = () => {
    if (process.env.NODE_ENV !== "production" && !(deps.allowMockRuntime && deps.store && deps.fetch && deps.config))
      throw new Error("Provider-backed redesign payments are disabled in development. Use the explicit MOCKED walkthrough.");
  };
  const payment = createRedesignGlp1NetvalvePaymentService<Snapshot>({
    store,
    validate:async raw => {
      const input=createRequest.parse(raw);
      const snapshot=validateSnapshot(input.phase1);
      // Classification is server-owned, never a browser flag; saved mode derives the final is_test bit.
      return {clientCheckoutUUID:input.checkout_uuid,plan:snapshot.plan,snapshot,is_test:redesignGlp1IsSyntheticSnapshot(snapshot),demo_mode:false,
        ...(input.recovery_token ? {recoveryTokenHash:recoveryHash(input.recovery_token)} : {})};
    },
    quoteShipping:async ctx => {
      const q=shipping({state:ctx.snapshot.shipping_state,plan:ctx.plan,drug:ctx.snapshot.drug,size:ctx.snapshot.size},deps.shippingConfig);
      const {shippingCents,...reference}=q;
      return {shippingCents,shipping:reference};
    },
    ...(deps.fetch ? {fetch:deps.fetch}:{}), ...(deps.config ? {config:deps.config}:{}),
    now:clock,
    // No onVerified, clinical outbox hooks, delivery worker, or raw-health logging.
  });
  function medicalAuthorized(r:Record|null,value:z.infer<typeof auth>):asserts r is Record {
    if(!r || r.clientCheckoutUUID!==value.clientCheckoutUUID.toLowerCase() || typeof r.paymentToken!=="string"
      || !/^[A-Za-z0-9_-]{43}$/.test(r.paymentToken) || !timingSafeEqual(Buffer.from(r.paymentToken),Buffer.from(value.paymentToken))
      || r.paypalOrderId!==value.paypalOrderId) return medicalUnavailable();
    validateRedesignMedicalPaid(r);validateRedesignMedicalMetadata(r,medicalStore);
  }
  async function bootMedical(value:z.infer<typeof auth>) {
    return store.withRecord(value.clientCheckoutUUID.toLowerCase(),async locked=>{
      const r=await locked.read() as Record|null;medicalAuthorized(r,value);
      const now=clock();if(initializeRedesignMedical(r,medicalStore,now)) await locked.save(r);
      return medicalEnvelope(r,now);
    });
  }
  async function initializeAfterPayment(value:z.infer<typeof auth>,receipt:import("./tirzepatideLpPayment").TirzepatideLpReceipt) {
    if(receipt.status==="COMPLETED") await bootMedical(value);
    return receipt;
  }
  async function readAuthorized(value:TirzepatideLpCaptureInput) {
    return store.withRecord(value.clientCheckoutUUID.toLowerCase(),async locked => {
      const r=await locked.read() as Record|null;
      if (!r || !/^[A-Za-z0-9_-]{43}$/.test(r.paymentToken) ||
          !timingSafeEqual(Buffer.from(r.paymentToken),Buffer.from(value.paymentToken)) ||
          r.paypalOrderId!==value.paypalOrderId || r.snapshot.source!=="redesign") throw new Error("Saved redesign order unavailable.");
      return r;
    });
  }
  /** Authenticated reconciliation only; this helper never calls capture/Sale. */
  async function savedStatus(value:z.infer<typeof auth>):Promise<RedesignGlp1RecoveryResult> {
    let receipt:import("./tirzepatideLpPayment").TirzepatideLpReceipt|undefined,declined=false;
    try { receipt=await payment.status(value); }
    catch(e) {
      if(e && typeof e==="object" && "code" in e && e.code==="declined") declined=true;
      else throw e;
    }
    const r=await readAuthorized(value);
    if(r.completedAt!==undefined && (!Number.isSafeInteger(r.completedAt) || r.completedAt<0 || !r.verifiedPayment || !redesignGlp1MedicalSchema.safeParse(r.medical).success))
      throw new Error("Saved redesign order unavailable.");
    if(!redesignGlp1Phase1Schema.safeParse(r.snapshot).success) throw new Error("Saved redesign order unavailable.");
    if(r.verifiedPayment) return bootMedical(value);
    // The shared receipt has only verified COMPLETED/unverified PENDING, not DECLINED.
    // The top-level recovery status is authoritative for decline; never synthesize paid.
    receipt ??= {provider:"netvalve",internalOrderUUID:r.internalOrderUUID,paypalOrderId:r.paypalOrderId!,
      captureId:null,amount:dollars(r.totalCents),shipping_fee:dollars(r.shippingCents),
      mode:r.mode,is_test:r.is_test,status:r.verifiedPayment ? "COMPLETED" : "PENDING"};
    return {status:declined ? "declined" : r.verifiedPayment ? r.completedAt!==undefined ? "completed" : "paid"
        : r.state==="ready" && r.captureAttempts===0 && r.firstCaptureAttemptAt===undefined ? "ready" : "pending",
      phase1:r.snapshot,...(r.medical ? {medical:r.medical} : {}),auth:value,...(receipt ? {receipt} : {}),
      order:{internalOrderUUID:r.internalOrderUUID,paypalOrderId:r.paypalOrderId!,paymentToken:r.paymentToken,
        amount:dollars(r.totalCents),shipping_fee:dollars(r.shippingCents),mode:r.mode,is_test:r.is_test}};
  }
  return async (action:string,body:unknown):Promise<unknown> => {
    if (action === "quote") {
      const input=selection.extend({state:z.string().trim().min(1).max(50)}).strict().parse(body);
      const medication_cents=redesignGlp1MedicationCents(input.drug,input.plan,input.size);
      try {
        const q=shipping(input,deps.shippingConfig);
        return {served:true,state:normalizeGlp1ShippingState(input.state),plan:input.plan,drug:input.drug,size:input.size,
          medication_cents,shipping_fee:dollars(q.shippingCents),total:dollars(medication_cents+q.shippingCents)};
      } catch(e) {
        if (!(e instanceof Glp1ShippingUnservedError)) throw e;
        return {served:false,state:normalizeGlp1ShippingState(input.state) ?? "your state",plan:input.plan,drug:input.drug,size:input.size,
          medication_cents,shipping_fee:"0.00",total:"0.00",message:e.patientMessage};
      }
    }
    permitted(); // BEFORE config, hosted-field initialization, real storage or provider calls.
    switch(action) {
      case "config": {
        z.object({demo_mode:z.literal(false)}).strict().parse(body);
        return getRedesignGlp1NetvalvePublicConfig({...deps.config?{config:deps.config}:{}});
      }
      case "fields":
      case "netvalveFields":
        z.object({}).strict().parse(body);
        return initializeTirzepatideLpNetvalveFields({...deps.config?{config:deps.config}:{},...deps.fetch?{fetch:deps.fetch}:{}});
      case "create":
      case "createOrder": {
        // Surface scoped Zod issues BEFORE the service's intentionally opaque input boundary.
        // Route owners must allowlist issue paths and use constant safe messages, never raw input.
        const input=createRequest.parse(body);validateSnapshot(input.phase1);
        return payment.create(body);
      }
      case "capture": {
        const input=capture.parse(body);return initializeAfterPayment(auth.parse({clientCheckoutUUID:input.clientCheckoutUUID,paymentToken:input.paymentToken,paypalOrderId:input.paypalOrderId}),await payment.capture(input));
      }
      case "status": {
        const input=auth.parse(body);return initializeAfterPayment(input,await payment.status(input)); // Retain adapter receipt contract.
      }
      case "medicalSession": return bootMedical(z.object({auth}).strict().parse(body).auth);
      case "medicalSave": {
        const input=z.object({auth,draft:z.unknown(),screen:redesignMedicalScreenSchema,base_version:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1)}).strict().parse(body);
        const draft=parseRedesignMedicalDraft(input.draft);
        return store.withRecord(input.auth.clientCheckoutUUID.toLowerCase(),async locked=>{
          const r=await locked.read() as Record|null;medicalAuthorized(r,input.auth);
          if(r.completedAt!==undefined) medicalUnavailable();
          if((r.draftVersion ?? 0)!==input.base_version) throw new RedesignMedicalError("draft_conflict");
          const now=clock();initializeRedesignMedical(r,medicalStore,now);
          r.medicalDraft=draft;r.medicalScreen=input.screen;r.draftVersion=input.base_version+1;r.medicalUpdatedAt=now;
          await locked.save(r);return {status:"saved",draft_version:r.draftVersion,updated_at:now};
        });
      }
      case "medicalResume": {
        const input=z.object({resume_token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().parse(body);
        try {
          const lookup=deps.findByResumeToken ?? medicalStore.findByResumeToken?.bind(medicalStore);
          if(!lookup) return medicalUnavailable();
          const key=await lookup(input.resume_token);
          if(typeof key!=="string" || !z.string().uuid().safeParse(key).success) return medicalUnavailable();
          return await store.withRecord(key,async locked=>{
            const r=await locked.read() as Record|null;
            if(!r || r.clientCheckoutUUID!==key) return medicalUnavailable();
            validateRedesignMedicalPaid(r);
            const now=clock();authenticateRedesignMedicalResume(r,input.resume_token,now,medicalStore);
            return medicalEnvelope(r,now);
          });
        } catch { return {status:"unavailable"}; }
      }
      case "recover": {
        const input=recoveryRequest.parse(body);
        try {
          const recovered=await store.withRecord(input.checkout_uuid.toLowerCase(),async locked => {
            const r=await locked.read() as Record|null;
            if(!r) return {status:"none" as const}; // Only a genuine successful missing read.
            if(typeof r.recoveryTokenHash!=="string" || !/^[a-f0-9]{64}$/.test(r.recoveryTokenHash)
              || !timingSafeEqual(Buffer.from(r.recoveryTokenHash,"hex"),Buffer.from(recoveryHash(input.recovery_token),"hex"))
              || r.clientCheckoutUUID!==input.checkout_uuid.toLowerCase() || r.snapshot?.source!=="redesign") return {status:"unavailable" as const};
            const parsed=auth.safeParse({clientCheckoutUUID:r.clientCheckoutUUID,paymentToken:r.paymentToken,paypalOrderId:r.paypalOrderId});
            return parsed.success ? {auth:parsed.data} : {status:"unavailable" as const};
          });
          // Release the authorization lock before status acquires the same isolated record lock.
          if("status" in recovered) return recovered;
          return await savedStatus(recovered.auth);
        } catch { return {status:"unavailable"}; } // Corrupt/auth/storage errors are NEVER missing.
      }
      case "retryDeclined": {
        const input=auth.parse(body);
        let definitive=false;
        try { const result=await payment.status(input); if(result.status==="COMPLETED") throw new Error("Already paid."); }
        catch(e) { if(e && typeof e==="object" && "code" in e && e.code==="declined") definitive=true; else throw e; }
        if(!definitive) throw new Error("The previous payment is not confirmed declined. Do not pay again.");
        await readAuthorized(input);
        return store.withRecord(input.clientCheckoutUUID.toLowerCase(),async locked => {
          const r=await locked.read() as Record|null;
          if(!r || r.state!=="declined" || r.verifiedPayment || r.paymentToken!==input.paymentToken || r.paypalOrderId!==input.paypalOrderId) throw new Error("Retry unavailable.");
          r.retryCheckoutUUID ??= randomUUID(); await locked.save(r);
          return {checkout_uuid:r.retryCheckoutUUID};
        });
      }
      case "complete": {
        const input=z.object({auth,medical:z.unknown()}).strict().parse(body);
        const receipt=await payment.status(input.auth);
        if(receipt.status!=="COMPLETED" || (receipt.mode!=="sandbox" && receipt.mode!=="live") || receipt.is_test!==(receipt.mode==="sandbox")) throw new Error("Payment is not verified.");
        await readAuthorized(input.auth);
        const m=redesignGlp1MedicalSchema.parse(input.medical);
        return store.withRecord(input.auth.clientCheckoutUUID.toLowerCase(),async locked => {
          const r=await locked.read() as Record|null;
          if(!r || !r.verifiedPayment || r.snapshot.source!=="redesign" || r.paymentToken!==input.auth.paymentToken || r.paypalOrderId!==input.auth.paypalOrderId) throw new Error("Review file unavailable.");
          medicalAuthorized(r,input.auth);
          if(r.snapshot.biological_sex!=="Male" && !m.pregnancy_plans) throw new Error("Incomplete review file.");
          for(const key of ["conditions","surgery","glp1"] as const) {
            const required=key==="conditions" ? r.snapshot.medical_conditions.length>0 : key==="surgery" ? r.snapshot.recent_upcoming_surgery==="Yes" : r.snapshot.prior_glp1_use!=="Never Taken";
            if(required && !m.flagged_details[key]) throw new Error("Incomplete review file.");
          }
          if(r.completedAt===undefined) {const event=finalizeRedesignMedical(r,m,clock());await locked.save(r);report(event);}
          return {status:"completed",clinical_dispatch:"disabled",message:r.mode==="sandbox"
            ? "Sandbox review saved; no clinical submission or patient messages."
            : "Review saved; no clinical submission or patient messages."};
        });
      }
      default: throw new Error("Unknown redesign action.");
    }
  };
}
const singleton = createRedesignGlp1Api();
export const handleRedesignGlp1Api = (action:string,body:unknown) => singleton(action,body);
export const REDESIGN_GLP1_CATALOG = catalog;

// Isolated encrypted storage implementation follows. No initialization SQL or auto-migration.

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import mysql, { type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { deriveIntakePrivateApplicationKey } from "./intakePrivateApplicationKey";

export const REDESIGN_GLP1_ORDERS_TABLE = "redesign_glp1_orders";
const CONTEXT = "mmd-redesign-glp1-orders-v1";
const MAX_BYTES = 1024 * 1024;
const MAX_VERSION = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const STATES = new Set(["ready", "create_uncertain", "capture_uncertain", "declined", "blocked", "verified"]);

/** Storage envelope only. The parent owns all clinical, payment, and outbox validation. */
export type RedesignGlp1StorageRecord = Pick<TirzepatideLpPaymentRecord, "clientCheckoutUUID" | "createdAt" | "state"> & {
  internalOrderUUID?: string;
  paymentToken?: string;
  paymentTokenHash?: string;
  /** SHA-256 of the browser capability, retained only inside the encrypted record. No index/DDL. */
  recoveryTokenHash?: string;
  resumeToken?: string;
  resumeTokenHash?: string;
  nextSweepAt?: number;
  keragonFailed?: boolean;
};
export type RedesignGlp1Query = {
  execute(sql: string, values?: unknown[]): Promise<[unknown, unknown]>;
};
export type RedesignGlp1Connection = RedesignGlp1Query & {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
};
export type RedesignGlp1Pool = RedesignGlp1Query & {
  getConnection(): Promise<RedesignGlp1Connection>;
};
export type RedesignGlp1StoreDependencies = {
  /** Inject the existing JWT_SECRET for tests; production uses JWT_SECRET, never a new secret. */
  secret?: string;
  databaseUrl?: string;
  pool?: RedesignGlp1Pool;
  /** Production creates a distinct guard pool; injected pools may share a mock query engine. */
  guardPool?: RedesignGlp1Pool;
};
export type RedesignGlp1Store<R extends RedesignGlp1StorageRecord = TirzepatideLpPaymentRecord> = TirzepatideLpPaymentStore<R> & {
  /** Configuration only: no key derivation, pool creation, connectivity probe, or SQL. */
  isConfigured(): boolean;
  hashCapability(token: string): string;
  findByPaymentToken(token: string): Promise<string | null>;
  findByResumeToken(token: string): Promise<string | null>;
  findByOrderUUID(orderUUID: string): Promise<string | null>;
  candidates(now: number, limit: number): Promise<string[]>;
  /** Verified-only medical candidates prevent starvation by legacy ready rows. */
  medicalCandidates(now:number,limit:number):Promise<string[]>;
  /** Full decrypted records. Only an authenticated admin caller may expose this operation. */
  list(limit: number): Promise<R[]>;
};
export class RedesignGlp1StoreError extends Error {
  constructor(public readonly code: "storage_unavailable" | "storage_corrupt" | "storage_conflict" = "storage_unavailable") {
    super("Secure payment state is unavailable. Please retry; do not make another payment.");
    this.name = "RedesignGlp1StoreError";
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
export function createRedesignGlp1Store<R extends RedesignGlp1StorageRecord = TirzepatideLpPaymentRecord>(
  deps: RedesignGlp1StoreDependencies = {},
): RedesignGlp1Store<R> {
  let writeInstance: RedesignGlp1Pool | undefined;
  let guardInstance: RedesignGlp1Pool | undefined;
  let keys: { aes: Buffer; hmac: Buffer } | undefined;
  const keySource = () => {
    const secret = deps.secret ?? process.env.JWT_SECRET;
    return typeof secret === "string" && secret.length >= 16 ? secret : null;
  };
  const key = () => {
    if (keys) return keys;
    const source = keySource();
    if (!source) throw new RedesignGlp1StoreError();
    const applicationKey = deriveIntakePrivateApplicationKey(source);
    const derive = (purpose: string) => createHmac("sha256", applicationKey)
      .update(`${CONTEXT}:${purpose}:application-key-v1`, "utf8").digest();
    return keys = { aes: derive("aes-256-gcm"), hmac: derive("hmac-sha256") };
  };
  const pool = () => {
    key();
    if (writeInstance) return writeInstance;
    if (deps.pool) return writeInstance = deps.pool;
    if (process.env.NODE_ENV !== "production" && !deps.pool && !deps.guardPool) throw new RedesignGlp1StoreError();
    const uri = deps.databaseUrl ?? process.env.DATABASE_URL;
    if (!uri) throw new RedesignGlp1StoreError();
    return writeInstance = mysql.createPool(uri) as unknown as RedesignGlp1Pool;
  };
  const guardPool = () => {
    key();
    if (guardInstance) return guardInstance;
    if (deps.guardPool || deps.pool) return guardInstance = deps.guardPool ?? deps.pool!;
    if (process.env.NODE_ENV !== "production" && !deps.pool && !deps.guardPool) throw new RedesignGlp1StoreError();
    const uri = deps.databaseUrl ?? process.env.DATABASE_URL;
    if (!uri) throw new RedesignGlp1StoreError();
    // A held guard must never exhaust the connections needed for durable checkpoints.
    return guardInstance = mysql.createPool(uri) as unknown as RedesignGlp1Pool;
  };
  const normalizeUUID = (value: unknown): string => {
    if (typeof value !== "string" || !UUID.test(value)) throw new RedesignGlp1StoreError();
    return value.toLowerCase();
  };
  const validHash = (value: unknown): string => {
    if (typeof value !== "string" || !HASH.test(value)) throw new RedesignGlp1StoreError();
    return value;
  };
  const validDate = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  const keyedHash = (kind: string, value: string) => createHmac("sha256", key().hmac)
    .update(`${CONTEXT}:${kind}:${value}`, "utf8").digest("hex");
  const checkoutHash = (uuid: string) => keyedHash("checkout", normalizeUUID(uuid));
  const hashCapability = (token: string) => {
    if (typeof token !== "string" || !CAPABILITY.test(token)) throw new RedesignGlp1StoreError();
    return keyedHash("capability", token);
  };
  const capabilityHash = (record: RedesignGlp1StorageRecord, kind: "payment" | "resume") => {
    const token = kind === "payment" ? record.paymentToken : record.resumeToken;
    const stored = kind === "payment" ? record.paymentTokenHash : record.resumeTokenHash;
    if (stored !== undefined) validHash(stored);
    const derived = token === undefined ? undefined : hashCapability(token);
    if (derived !== undefined && stored !== undefined && derived !== stored) throw new RedesignGlp1StoreError();
    return derived ?? stored ?? null;
  };
  const validateRecord = (value: unknown, hash: string): R => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new RedesignGlp1StoreError();
    const record = value as R;
    if (!validDate(record.createdAt) || (record.nextSweepAt !== undefined && !validDate(record.nextSweepAt))
      || typeof record.state !== "string" || !STATES.has(record.state)
      || checkoutHash(record.clientCheckoutUUID) !== hash) throw new RedesignGlp1StoreError();
    if (record.internalOrderUUID !== undefined) normalizeUUID(record.internalOrderUUID);
    if (record.keragonFailed !== undefined && typeof record.keragonFailed !== "boolean") throw new RedesignGlp1StoreError();
    if (record.recoveryTokenHash !== undefined) validHash(record.recoveryTokenHash);
    capabilityHash(record, "payment");
    capabilityHash(record, "resume");
    return record;
  };
  const encrypt = (hash: string, record: R): { encrypted: Buffer; persisted: R } => {
    try {
      validateRecord(record, hash);
      const plain = Buffer.from(JSON.stringify(record), "utf8");
      if (plain.length > MAX_BYTES) throw new RedesignGlp1StoreError();
      // Also validate serialized shape so toJSON/undefined cannot desynchronize indexes.
      const persisted = validateRecord(JSON.parse(plain.toString("utf8")), hash);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key().aes, iv);
      cipher.setAAD(Buffer.from(`${CONTEXT}:${hash}`, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
      return { encrypted: Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]), persisted };
    } catch { throw new RedesignGlp1StoreError(); }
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
    } catch { throw new RedesignGlp1StoreError("storage_corrupt"); }
  };
  const query = async (sql: string, values?: unknown[]) => {
    try { return (await pool().execute(sql, values))[0]; }
    catch { throw new RedesignGlp1StoreError(); }
  };
  const boundedLimit = (limit: number, maximum: number) => {
    if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1) throw new RedesignGlp1StoreError();
    return Math.min(maximum, Math.floor(limit));
  };
  const findCapability = async (token: string, kind: "payment" | "resume") => {
    const hash = hashCapability(token);
    const column = kind === "payment" ? "paymentTokenHash" : "resumeTokenHash";
    const rows = await query(`SELECT keyHash, encryptedRecord FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE rowType = 'record' AND ${column} = ? LIMIT 1`, [hash]) as RowDataPacket[];
    if (!rows[0]) return null;
    const record = decrypt(rows[0].keyHash, rows[0].encryptedRecord);
    // Metadata is only an index, never proof that the encrypted capability matches.
    if (capabilityHash(record, kind) !== hash) throw new RedesignGlp1StoreError("storage_corrupt");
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
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE rowType = 'record' AND internalOrderUUID = ? LIMIT 1`, [uuid]) as RowDataPacket[];
      if (!rows[0]) return null;
      const record = decrypt(rows[0].keyHash, rows[0].encryptedRecord);
      if (record.internalOrderUUID === undefined || normalizeUUID(record.internalOrderUUID) !== uuid) throw new RedesignGlp1StoreError("storage_corrupt");
      return normalizeUUID(record.clientCheckoutUUID);
    },
    async withRecord<T>(rawCheckoutUUID: string, work: (locked: TirzepatideLpLockedRecord<R>) => Promise<T>): Promise<T> {
      const hash = checkoutHash(rawCheckoutUUID);
      const guardHash = keyedHash("guard", hash);
      await query(`INSERT IGNORE INTO ${REDESIGN_GLP1_ORDERS_TABLE} (keyHash, rowType, encryptedRecord, version, createdAt, state, nextSweepAt, keragonFailed) VALUES (?, 'guard', NULL, 0, 0, 'guard', 0, FALSE)`, [guardHash]);
      let connection: RedesignGlp1Connection | undefined;
      let version: number | undefined;
      let active = false;
      let callbackEntered = false;
      try {
        connection = await guardPool().getConnection();
        await connection.execute("SET SESSION innodb_lock_wait_timeout = 5");
        await connection.beginTransaction();
        const [guardRows] = await connection.execute(`SELECT keyHash FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE keyHash = ? AND rowType = 'guard' FOR UPDATE`, [guardHash]);
        const guards = guardRows as RowDataPacket[];
        if (guards.length !== 1 || guards[0].keyHash !== guardHash) throw new RedesignGlp1StoreError("storage_conflict");
        active = true;
        const assertActive = () => { if (!active) throw new RedesignGlp1StoreError("storage_conflict"); };
        const locked: TirzepatideLpLockedRecord<R> = {
          read: async () => {
            assertActive();
            const rows = await query(`SELECT encryptedRecord, version FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE keyHash = ? AND rowType = 'record' LIMIT 1`, [hash]) as RowDataPacket[];
            if (!rows[0]) { version = 0; return null; }
            const currentVersion = Number(rows[0].version);
            if (!Number.isSafeInteger(currentVersion) || currentVersion < 1 || currentVersion > MAX_VERSION) throw new RedesignGlp1StoreError("storage_corrupt");
            const record = decrypt(hash, rows[0].encryptedRecord);
            version = currentVersion;
            return record;
          },
          save: async record => {
            assertActive();
            if (version === undefined || version >= MAX_VERSION) throw new RedesignGlp1StoreError("storage_conflict");
            const { encrypted, persisted } = encrypt(hash, record);
            const values = [encrypted, persisted.createdAt, persisted.state, persisted.nextSweepAt ?? persisted.createdAt,
              capabilityHash(persisted, "payment"), capabilityHash(persisted, "resume"),
              persisted.internalOrderUUID === undefined ? null : normalizeUUID(persisted.internalOrderUUID), persisted.keragonFailed ?? false];
            // Deliberately use the write pool's autocommit execute, NOT the guard connection.
            // Every entire encrypted record (including any payment/outbox) commits before return.
            const result = version === 0
              ? await query(`INSERT INTO ${REDESIGN_GLP1_ORDERS_TABLE} (encryptedRecord, createdAt, state, nextSweepAt, paymentTokenHash, resumeTokenHash, internalOrderUUID, keragonFailed, keyHash, rowType, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'record', 1)`, [...values, hash])
              : await query(`UPDATE ${REDESIGN_GLP1_ORDERS_TABLE} SET encryptedRecord = ?, createdAt = ?, state = ?, nextSweepAt = ?, paymentTokenHash = ?, resumeTokenHash = ?, internalOrderUUID = ?, keragonFailed = ?, version = version + 1 WHERE keyHash = ? AND rowType = 'record' AND version = ?`, [...values, hash, version]);
            if ((result as ResultSetHeader).affectedRows !== 1) throw new RedesignGlp1StoreError("storage_conflict");
            version++;
          },
        };
        callbackEntered = true;
        const result = await work(locked);
        active = false;
        // Only guard release is transactional; prior saves cannot be rolled back by this.
        try { await connection.commit(); } catch { throw new RedesignGlp1StoreError(); }
        return result;
      } catch (error) {
        active = false;
        try { await connection?.rollback(); } catch { /* Never mask callback errors or reveal SQL. */ }
        if (callbackEntered || error instanceof RedesignGlp1StoreError) throw error;
        throw new RedesignGlp1StoreError();
      } finally {
        active = false;
        try { connection?.release(); } catch { /* Cleanup must not replace a business error. */ }
      }
    },
    async candidates(now, limit) {
      if (!validDate(now)) throw new RedesignGlp1StoreError();
      const bounded = boundedLimit(limit, 5);
      // State/nextSweepAt policy belongs to the parent. No TTL, terminal-state purge, or cleanup.
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE rowType = 'record' AND nextSweepAt <= ? ORDER BY nextSweepAt ASC, keyHash ASC LIMIT ${bounded}`, [now]) as RowDataPacket[];
      return rows.map(row => normalizeUUID(decrypt(row.keyHash, row.encryptedRecord).clientCheckoutUUID));
    },
    async medicalCandidates(now,limit) {
      if(!validDate(now)) throw new RedesignGlp1StoreError();
      const bounded=boundedLimit(limit,5);
      const rows=await query(`SELECT keyHash, encryptedRecord FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE rowType = 'record' AND state = 'verified' AND nextSweepAt <= ? ORDER BY nextSweepAt ASC, keyHash ASC LIMIT ${bounded}`,[now]) as RowDataPacket[];
      return rows.map(row=>{
        const r=decrypt(row.keyHash,row.encryptedRecord);
        if(r.state!=="verified") throw new RedesignGlp1StoreError("storage_corrupt");
        return normalizeUUID(r.clientCheckoutUUID);
      });
    },
    async list(limit) {
      const bounded = boundedLimit(limit, 100);
      const rows = await query(`SELECT keyHash, encryptedRecord FROM ${REDESIGN_GLP1_ORDERS_TABLE} WHERE rowType = 'record' ORDER BY createdAt DESC, keyHash ASC LIMIT ${bounded}`) as RowDataPacket[];
      return rows.map(row => decrypt(row.keyHash, row.encryptedRecord));
    },
  };
}
