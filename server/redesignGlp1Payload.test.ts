import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";
import catalog from "../client/src/redesign/components/glp1-catalog.json";
const root=path.resolve(import.meta.dirname,"../client/src/redesign/components");
async function mockPayloads(){
  const logs:any[]=[];let network=0;let callback=0;
  const selected={drug:"semaglutide",plan:"quarter",size:""};
  const phase={first_name:"Demo",last_name:"Patient",email:"demo.patient@example.com",phone:"+14045550123",date_of_birth:"1985-01-15",state:"Georgia",biological_sex:"Female",primary_goal:"Sustainable Weight Loss",pregnancy_breastfeeding:"No",height_feet:5,height_inches:6,weight_lbs:220,goal_weight_lbs:170,medical_conditions:[],recent_upcoming_surgery:"No",surgery_details:"",prior_glp1_use:"Never Taken",medication_choice:"semaglutide",...selected,source:"redesign",shipping_address_line1:"123 Demo St",shipping_address_line2:"",shipping_city:"Atlanta",shipping_state:"Georgia",shipping_zip:"30301"};
  const window:any={MmdRedesignGlp1Context:{valid:true,demoRequested:true,getSelection:()=>selected,getProducts:()=>Object.values(catalog),validateQuote:(q:any)=>q},crypto:{randomUUID:()=>"11111111-1111-4111-8111-111111111111"},console:{info:(_label:string,p:any)=>logs.push(p)},fetch:()=>{network++;throw Error("NETWORK FORBIDDEN");}};
  vm.runInNewContext(readFileSync(path.join(root,"glp1-intake-api.js"),"utf8"),{window,document:{querySelector(){return null;}},JSON,Object,Array,Number,Date,Set,Error});
  const api=window.MmdRedesignGlp1Api;
  const quote=await api.quote({state:"Georgia",plan:"quarter"});
  await api.init({containers:{},getPhase1:()=>phase,getDisplayedQuote:()=>quote,onBusy(){},onError(){},onVerified(){callback++;}});
  const result=await api.submit(phase);
  expect(result.mocked).toBe(true);expect(result.payment_verified).toBe(false);
  const medical={current_medications:[],medications_none:true,allergies_text:"",allergies_none:true,gastroparesis:"No",kidney_disease:"No",diabetic_retinopathy:"No",prior_weight_loss_surgery:"No",weight_loss_surgery_type:"",weight_loss_surgery_when:"",pregnancy_plans:"No",contraception:"",flagged_details:{},optional_notes:"",consent_telehealth:true,consent_compounded:true,consent_terms_privacy:true,signature_typed_name:"Demo Patient",care_selection:"weight-only",hormone_conditions:[],hrt_acknowledged:false,consent_documents:["glp1","general","telehealth","privacy","medication"],electronic_signature_agreement:true,ackGeneral:true,wConsent:true,generalConsentSigned:true,telehealthConsentSigned:true,privacyPracticesAcknowledged:true,medicationPolicyAcknowledged:true,contact_information_agreement:true,sms_opt_in:false};
  await api.complete(medical);expect(network).toBe(0);expect(callback).toBe(1);
  return logs;
}
describe("Actual browser-only Keragon OFF event payloads",()=>{
  it("logs exactly paid and completed mock objects without a provider or clinical network request",async()=>{
    const payloads=await mockPayloads();expect(payloads.map(p=>p.event)).toEqual(["mmd_lp.order_paid","mmd_lp.medical_file_completed"]);
    for(const p of payloads){expect(p.drug).toBe("semaglutide");expect(p.plan).toBe("3-Month");expect(p.selected_plan).toBe("quarter");expect(p.source).toBe("redesign");expect(p.size).toBe("");expect(p.payment_verified).toBe(false);expect(p.sent).toBe(false);expect(p.clinical_dispatch).toBe("disabled");expect(p.amount_paid).toBe("374.00");expect(p.payment_transaction_id).toBeNull();}
  });
  it("retains every original order-paid field name, with null fulfillment references rather than fabricated values",async()=>{
    const p=(await mockPayloads())[0];
    for(const key of ["event","order_id","intake_version","submitted_at","first_name","last_name","email","phone","date_of_birth","state","biological_sex","shipping_address_line1","shipping_address_line2","shipping_city","shipping_state","shipping_zip","medication_choice","plan","amount_paid","shipping_fee","currency","payment_processor","payment_gateway","payment_transaction_id","paid_at","pharmacy_route","shipping_service","shipments_in_plan","vials_per_shipment","cerbo_task_description","primary_goal","pregnancy_breastfeeding","height_inches","bmi","weight_lbs","goal_weight_lbs","medical_conditions","recent_upcoming_surgery","surgery_details","prior_glp1_use","phase1_summary","status"])expect(p).toHaveProperty(key);
    for(const key of ["pharmacy_route","shipping_service","shipments_in_plan","vials_per_shipment","cerbo_task_description"])expect(p[key]).toBeNull();
  });
  it("retains the existing completed fields and appends all five signed documents plus contact/SMS/hormone context",async()=>{
    const p=(await mockPayloads())[1];
    for(const key of ["current_medications","medications_none","medications_text","allergies","allergies_text","allergies_none","gastroparesis","kidney_disease","diabetic_retinopathy","prior_weight_loss_surgery","weight_loss_surgery_type","weight_loss_surgery_when","pregnancy_plans","contraception","flagged_details","optional_notes","consents","signature_typed_name","signature_method","signature_date","signature_timestamp","phase2_summary","consent_telehealth_url","consent_telehealth_document_name","consent_compounded_url","consent_compounded_document_name","consent_terms_privacy_url","consent_terms_privacy_document_name","intake_summary_url","intake_summary_document_name"])expect(p).toHaveProperty(key);
    expect(p.consents).toHaveLength(8);expect(p.consent_documents).toHaveLength(5);expect(p.hrt_acknowledged).toBe(false);expect(p.sms_opt_in).toBe(false);expect(p.contact_information_agreement).toBe(true);expect(p.electronic_signature_agreement).toBe(true);
  });
});
