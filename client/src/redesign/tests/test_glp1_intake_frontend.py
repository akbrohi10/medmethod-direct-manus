"""Actual standalone inline runtime tests. Run: python3 -m unittest discover -s client/src/redesign/tests -v

No production debug hook is added. The test alone instruments the inline closure;
all API methods are synthetic and every browser request is aborted.
"""
import json
import re
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'standalone/glp1-intake.html').read_text()
CONTEXT = (ROOT / 'components/glp1-intake-context.js').read_text()
CATALOG = json.loads((ROOT / 'components/glp1-catalog.json').read_text())
RUNTIME = re.findall(r'<script>([\s\S]*?)</script>', HTML)[-1]
TRANSPORT_SOURCE = (ROOT / 'components/glp1-intake-transport.ts').read_text()
QUOTE_CHANGED_MESSAGE = re.search(r'TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE\s*=\s*"([^"]+)"', TRANSPORT_SOURCE).group(1)
EMAIL_INVALID = 'That email doesn’t look complete — please check it and try again (for example, you@example.com).'
HOOK = '''
window.__test = {
  go:function(id){cancelPhase1Transition();if(P2.indexOf(id)>-1 && !phase2Added){flow=flow.concat(P2,["v-confirm"]);phase2Added=true;}goTo(flow.indexOf(id));},
  validate:function(id){collect(id);validate(id);return validationIssues(id).map(function(e){return e.message;});},
  advance:function(){cancelPhase1Transition();advance();},
  set:function(values){Object.assign(S,values);},
  state:function(){return {step:flow[idx],S:S,busy:paymentBusy,ready:paymentReady,verified:orderVerified,completed:completed,pending:recoveryPending,blocked:recoveryBlocked,lineage:recoveryLineage};},
  dob:dobError,recover:function(){return recoverPayment(false);},
  safePayment:safePaymentMessage,trustedLocal:trustedLocalMessage,
  details:buildDetails
};
'''
PHASE = dict(first_name='Sample', last_name='Patient', email='sample@example.com', phone='+14045550123',
             date_of_birth='1985-01-15', state='Georgia', biological_sex='Female', primary_goal='Sustainable Weight Loss',
             pregnancy_breastfeeding='No', height_feet=5, height_inches=10, weight_lbs=220, goal_weight_lbs=170,
             medical_conditions=[], recent_upcoming_surgery='No', surgery_details='', prior_glp1_use='Never Taken',
             medication_choice='tirzepatide', drug='tirzepatide', plan='monthly', size='', source='redesign',
             shipping_address_line1='123 Sample St', shipping_address_line2='', shipping_city='Atlanta',
             shipping_state='Georgia', shipping_zip='30301')


class IntakeRuntime(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        self.requests = []
        self.errors = []
        self.page.route('**/*', lambda route: (self.requests.append(route.request.url), route.abort()))
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.assertEqual(self.errors, [], 'The entire actual runtime must initialize without browser errors')
        self.assertEqual(self.requests, [], 'No external/provider/network request is permitted')
        self.page.close()

    def boot(self, recovery=None, demo=False, delayed=False):
        # Some recovery subtests reboot; set_content alone keeps the bundle's immutable globals.
        self.page.goto('about:blank')
        self.page.set_content(re.sub(r'<script\b[^>]*>[\s\S]*?</script>', '', HTML))
        # Load the shipped bundle before the inline runtime; do not initialize its provider transport.
        self.page.add_script_tag(content=(ROOT / 'components/glp1-intake-netvalve.js').read_text())
        self.assertEqual(self.page.evaluate('typeof window.MmdRedesignGlp1EmailValid'), 'function',
                         'Expose isRedesignGlp1EmailValid as MmdRedesignGlp1EmailValid in the transport and rebuild the adapter')
        self.assertEqual(self.requests, [], 'Importing the actual adapter must have no network side effects')
        self.page.evaluate('''({catalog,demo,result,delayed})=>{
          window.MmdRedesignGlp1Catalog=catalog;
          window.__contextWindow={location:{search:demo?'?prefill=demo':'',hash:''},history:{replaceState(){}}};
          window.__counts={recover:0,init:0,submit:0,complete:0};window.__recovery=result;
          window.MmdRedesignGlp1Api={
            demoInfo:async()=>({enabled:true,mode:'sandbox',checkout:'simulated',expires_at:Date.now()+100000}),
            recover:()=>{window.__counts.recover++;return delayed?new Promise(r=>window.__resolveRecovery=r):Promise.resolve(window.__recovery);},
            setSelection:()=>{}, getReceipt:()=>null,
            quote:async(q)=>{let v=catalog[q.drug].variants.find(v=>v.plan===q.plan&&v.size===q.size);return {...q,served:true,medication_cents:v.priceCents,shipping_fee:'25.00',total:((v.priceCents+2500)/100).toFixed(2)};},
            init:async(c)=>{window.__counts.init++;window.__callbacks=c;return {status:'ready'};},
            submit:()=>{window.__counts.submit++;return new Promise((r,j)=>{window.__resolveSubmit=r;window.__rejectSubmit=j;});},
            complete:async()=>{window.__counts.complete++;return {status:'completed'};}
          };
        }''', dict(catalog=CATALOG, demo=demo, result=recovery or {'status': 'none'}, delayed=delayed))
        # Use actual context parser with a synthetic location; its URL scrubbing is covered historically.
        context = CONTEXT.replace('})(window, document);', '})(Object.assign(window.__contextWindow,{MmdRedesignGlp1Catalog:window.MmdRedesignGlp1Catalog}), document);')
        self.page.add_script_tag(content=context)
        self.page.evaluate('window.MmdRedesignGlp1Context=window.__contextWindow.MmdRedesignGlp1Context')
        self.page.add_script_tag(content=RUNTIME.replace('        syncProductCopy();\n        syncDemoControls();', HOOK + '\n        syncProductCopy();\n        syncDemoControls();'))
        if not delayed:
            self.page.wait_for_function('window.__test && !window.__test.state().pending')
        return self.page

    def go(self, screen):
        self.page.evaluate('(id)=>window.__test.go(id)', screen)

    def fill(self, id, value):
        self.page.evaluate('({id,value})=>{let e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}', dict(id=id, value=value))

    def validate(self, screen):
        return self.page.evaluate('(id)=>window.__test.validate(id)', screen)

    def prepare_checkout(self, email=PHASE['email']):
        self.page.evaluate('''({p,email})=>{
          window.__test.set({state:p.state,email:email,dob:p.date_of_birth});
          for(let [id,key] of Object.entries({shipStreet:"shipping_address_line1",shipCity:"shipping_city",shipState:"shipping_state",shipZip:"shipping_zip",fDob:"date_of_birth",fState:"state"}))document.getElementById(id).value=p[key];
          document.getElementById("fEmail").value=email;
        }''', dict(p=PHASE, email=email))
        self.go('v-checkout')
        self.page.wait_for_function('window.__test.state().ready && !document.getElementById("fnContinue").disabled')

    def test_email_shared_schema_rejects_malformed_and_focuses_input(self):
        self.boot()
        self.go('q-email')
        for email in ['john..doe@example.com', '.john@example.com', 'john.@example.com',
                      'john@example..com', 'john@example.c', 'invalid', 'a'*243+'@example.com']:
            with self.subTest(email=email):
                self.assertFalse(self.page.evaluate('(v)=>window.MmdRedesignGlp1EmailValid(v)', email))
                self.fill('fEmail', email)
                self.page.evaluate('window.__test.advance()')
                self.assertEqual(self.page.evaluate('window.__test.state().step'), 'q-email')
                self.assertEqual(self.page.evaluate('document.activeElement.id'), 'fEmail')
                self.assertEqual(self.page.locator('#fEmail').get_attribute('aria-invalid'), 'true')
                self.assertEqual(self.page.locator('[data-screen="q-email"] .fn-inline-error').inner_text(), EMAIL_INVALID)
                self.assertFalse(self.page.locator('#fnError').is_visible())
        for value in [None, 123, {}, []]:
            with self.subTest(non_string=value):
                self.assertFalse(self.page.evaluate('(v)=>window.MmdRedesignGlp1EmailValid(v)', value))
        self.assertTrue(self.page.evaluate('window.MmdRedesignGlp1EmailValid("  john.doe+care@example.com  ")'))

    def test_typo_domain_original_is_valid_and_suggestion_never_blocks(self):
        self.boot()
        self.go('q-email')
        original = 'john.doe@gmial.com'
        self.fill('fEmail', original)
        self.assertTrue(self.page.locator('#emailSuggestion').is_visible())
        self.assertEqual(self.validate('q-email'), [])
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('window.__test.state().step'), 'q-phone')
        self.assertEqual(self.page.evaluate('window.__test.state().S.email'), original)
        self.assertEqual(self.page.locator('#fEmail').input_value(), original)
        self.prepare_checkout(original)
        self.assertEqual(self.validate('v-checkout'), [])
        self.assertEqual(self.page.locator('#checkoutEmail').inner_text(), original)
        self.assertEqual(self.page.evaluate('window.__counts.submit'), 0)

    def test_checkout_prior_malformed_email_inline_edit_returns_to_email(self):
        self.boot()
        self.prepare_checkout('john..doe@example.com')
        # Checkout validates the recorded value sent in phase1(), not an unrelated hidden input.
        self.fill('fEmail', 'valid@example.com')
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('window.__test.state().step'), 'v-checkout')
        self.assertEqual(self.page.evaluate('window.__counts.submit'), 0)
        error = self.page.locator('[data-screen="v-checkout"] .fn-review-email + .fn-inline-error')
        self.assertIn(EMAIL_INVALID, error.inner_text())
        self.assertEqual(error.get_attribute('data-hj-suppress'), '')
        self.assertEqual(error.get_attribute('data-cs-mask'), '')
        self.assertEqual(self.page.locator('#cardNum + .fn-inline-error').count(), 0)
        self.assertFalse(self.page.locator('#fnError').is_visible())
        error.locator('button').click()
        self.assertEqual(self.page.evaluate('window.__test.state().step'), 'q-email')
        self.assertEqual(self.page.evaluate('document.activeElement.id'), 'fEmail')
        self.fill('fEmail', 'john.doe@example.com')
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('window.__test.state().step'), 'v-checkout')
        self.assertEqual(self.page.locator('#checkoutEmail').inner_text(), 'john.doe@example.com')
        self.assertEqual(self.validate('v-checkout'), [])

    def test_checkout_missing_email_with_valid_dob_has_email_edit_error(self):
        self.boot()
        self.prepare_checkout('')
        self.assertEqual(self.validate('v-checkout'), [EMAIL_INVALID])
        self.assertEqual(self.page.locator('[data-screen="v-checkout"] .fn-inline-error button').inner_text(), 'Edit email')
        self.assertEqual(self.page.evaluate('window.__counts.submit'), 0)

    def test_exact_quote_changed_message_survives_both_trusted_allowlists(self):
        self.boot()
        self.prepare_checkout()
        self.assertEqual(QUOTE_CHANGED_MESSAGE, 'Your total changed. Please review the updated order summary and click Complete Order again.')
        for helper in ['safePayment', 'trustedLocal']:
            self.assertEqual(self.page.evaluate('({helper,message})=>window.__test[helper](message)',
                                              dict(helper=helper, message=QUOTE_CHANGED_MESSAGE)), QUOTE_CHANGED_MESSAGE)
            self.assertNotIn('RAW SECRET', self.page.evaluate('({helper,message})=>window.__test[helper](message)',
                                                            dict(helper=helper, message=QUOTE_CHANGED_MESSAGE+' RAW SECRET')))
        self.page.evaluate('(m)=>window.__callbacks.onError(m)', QUOTE_CHANGED_MESSAGE)
        self.assertEqual(self.page.locator('#cardNum + .fn-inline-error').inner_text(), QUOTE_CHANGED_MESSAGE)
        self.assertFalse(self.page.evaluate('window.__test.state().blocked'))
        self.assertEqual(self.page.evaluate('window.__counts.submit'), 0)

    def test_email_suggestions_explicit_fix_and_masks(self):
        self.boot()
        self.go('q-email')
        for domain, correct in [('gmial.com','gmail.com'),('gmal.com','gmail.com'),('gmail.co','gmail.com'),('yaho.com','yahoo.com'),('hotmial.com','hotmail.com'),('outlok.com','outlook.com'),('icloud.co','icloud.com')]:
            with self.subTest(domain=domain):
                self.fill('fEmail', 'sample@'+domain)
                self.assertEqual(self.page.locator('#emailSuggestionText').inner_text(), 'Did you mean sample@'+correct+'?')
                self.assertEqual(self.page.locator('#fEmail').input_value(), 'sample@'+domain)
                self.page.locator('#emailSuggestionFix').click()
                self.assertEqual(self.page.locator('#fEmail').input_value(), 'sample@'+correct)
        self.fill('fEmail','sample@custom.example')
        self.assertFalse(self.page.locator('#emailSuggestion').is_visible())
        for id in ['emailSuggestion','emailSuggestionText','emailSuggestionFix','planEmail','checkoutEmail']:
            self.assertTrue(self.page.locator('#'+id).evaluate('(e)=>e.hasAttribute("data-hj-suppress")&&e.hasAttribute("data-cs-mask")'))

    def test_email_edit_returns_to_each_review_only_after_validation(self):
        self.boot()
        for screen, output in [('v-plan','planEmail'),('v-checkout','checkoutEmail')]:
            with self.subTest(screen=screen):
                self.page.evaluate('window.__test.set({email:"old@example.com"})')
                self.go(screen)
                self.page.locator('[data-edit-email="'+screen+'"]').click()
                self.assertEqual(self.page.evaluate('window.__test.state().step'),'q-email')
                self.fill('fEmail','invalid')
                self.page.evaluate('window.__test.advance()')
                self.assertEqual(self.page.evaluate('window.__test.state().step'),'q-email')
                self.fill('fEmail','new@example.com')
                self.page.evaluate('window.__test.advance()')
                self.assertEqual(self.page.evaluate('window.__test.state().step'),screen)
                self.assertEqual(self.page.locator('#'+output).inner_text(),'new@example.com')

    def test_all_bmi_fields_invalid_simultaneously_and_first_focus(self):
        self.boot()
        self.go('q-bmi')
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.locator('[data-screen="q-bmi"] .fn-inline-error').count(),3)
        self.assertEqual(self.page.evaluate('document.activeElement.id'),'fFt')
        for id in ['fFt','fIn','fWt']:
            el=self.page.locator('#'+id)
            self.assertEqual(el.get_attribute('aria-invalid'),'true')
            error=el.get_attribute('aria-describedby')
            self.assertTrue(self.page.locator('#'+error).is_visible())
            self.assertTrue(el.evaluate('(e)=>e.nextElementSibling.classList.contains("fn-inline-error")'))
        self.fill('fFt','5')
        self.assertIsNone(self.page.locator('#fFt').get_attribute('aria-invalid'))
        self.assertEqual(self.page.locator('[data-screen="q-bmi"] .fn-inline-error').count(),2)
        self.assertEqual(self.page.locator('#fnError').is_visible(),False)

    def test_integer_height_ranges_and_exact_weight_messages(self):
        self.boot()
        self.go('q-bmi')
        for id,value in [('fFt','5.5'),('fIn','1.5'),('fWt','901')]: self.fill(id,value)
        messages=self.validate('q-bmi')
        self.assertIn('Please enter a height between 3 and 8 feet.',messages)
        self.assertIn('Please enter a weight between 50 and 900 lbs.',messages)
        self.fill('fFt','3');self.fill('fIn','0');self.fill('fWt','50')
        self.assertEqual(self.validate('q-bmi'),[])
        self.fill('fIn','')
        self.assertEqual(len(self.validate('q-bmi')),1)
        self.go('q-goalweight');self.fill('fGoalWt','49')
        self.assertEqual(self.validate('q-goalweight'),['Please enter a weight between 50 and 900 lbs.'])

    def test_strict_real_calendar_dates_and_exact_age_gate(self):
        self.boot()
        for dob in ['2025-02-29','1985-02-30','1985-04-31','0000-01-01','2100-01-01','invalid']:
            with self.subTest(dob=dob): self.assertTrue(self.page.evaluate('(v)=>window.__test.dob(v)',dob))
        self.assertEqual(self.page.evaluate('window.__test.dob("2000-02-29")'),'')
        self.assertEqual(self.page.evaluate('window.__test.dob("2015-01-01")'),'You must be 18 or older to use MedMethod Direct.')
        self.assertEqual(self.page.evaluate('window.__test.dob(new Date().toLocaleDateString("en-CA"))'),'You must be 18 or older to use MedMethod Direct.')

    def test_checkout_dob_backstop_and_all_address_errors(self):
        self.boot()
        self.go('v-checkout')
        self.page.evaluate('window.__test.advance()')
        self.assertGreaterEqual(self.page.locator('[data-screen="v-checkout"] .fn-inline-error').count(),5)
        self.assertEqual(self.page.evaluate('document.activeElement.id'),'checkoutDobEdit')
        self.assertEqual(self.page.evaluate('window.__counts.submit'),0)
        self.assertTrue(self.page.locator('#checkoutEligibility').is_visible())

    def test_shipping_mismatch_edit_return_preserves_address(self):
        self.boot()
        self.page.evaluate('(p)=>{window.__test.set({state:p.state,email:p.email,dob:p.date_of_birth});for(let [id,key] of Object.entries({shipStreet:"shipping_address_line1",shipCity:"shipping_city",shipState:"shipping_state",shipZip:"shipping_zip",fDob:"date_of_birth",fState:"state"}))document.getElementById(id).value=p[key];}',PHASE)
        self.go('v-checkout')
        self.fill('shipState','Florida')
        self.validate('v-checkout')
        msg="Your shipping address must be in Georgia, where you'll be treated. If you've moved, go back and update your state."
        error=self.page.locator('.fn-inline-error[data-validation-for="shipState"]')
        self.assertIn(msg,error.inner_text())
        self.assertGreater(error.bounding_box()['width'],300)
        self.assertEqual(self.page.locator('#shipState').get_attribute('aria-describedby'),error.get_attribute('id'))
        self.assertTrue(error.evaluate('(e)=>e.hasAttribute("data-hj-suppress")&&e.hasAttribute("data-cs-mask")'))
        error.locator('button').click()
        self.assertEqual(self.page.evaluate('window.__test.state().step'),'q-state')
        self.page.locator('.fn-state-opts .fn-opt').filter(has_text='Florida').click()
        self.page.wait_for_function('window.__test.state().step==="v-checkout"')
        self.assertEqual(self.page.locator('#shipStreet').input_value(),'123 Sample St')
        self.assertEqual(self.page.locator('#shipCity').input_value(),'Atlanta')
        self.assertEqual(self.page.locator('#shipZip').input_value(),'30301')
        self.assertEqual(self.page.locator('#shipState').input_value(),'Florida')
        self.page.wait_for_function('!document.querySelector(".fn-inline-error[data-validation-for=shipState]")')
        self.assertEqual(error.count(),0)
        self.assertNotIn(msg,self.validate('v-checkout'))

    def test_phase2_med_partial_row_and_optional_dose(self):
        self.boot();self.go('p2-meds')
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.locator('.med-name').first.get_attribute('aria-invalid'),'true')
        self.assertEqual(self.page.evaluate('document.activeElement.className'),'fn-input med-name')
        self.page.locator('.med-name').first.fill('Sample medication')
        self.page.locator('#medAdd').click()
        self.page.locator('.med-dose').nth(1).fill('500 mg')
        self.assertEqual(self.validate('p2-meds'),['Please enter the medication name for this dosage.'])
        self.page.locator('.med-name').nth(1).fill('Another medication')
        self.assertEqual(self.validate('p2-meds'),[])
        self.page.locator('.med-name').nth(1).fill('')
        self.page.locator('#medNone').check()
        self.assertEqual(self.validate('p2-meds'),[])
        self.assertEqual(self.page.locator('[data-screen="p2-meds"] .fn-inline-error').count(),0)

    def test_allergies_surgery_details_and_flagged_boxes(self):
        self.boot();self.go('p2-allergies')
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('document.activeElement.id'),'allergyText')
        self.page.locator('#allergyNone').check()
        self.assertEqual(self.validate('p2-allergies'),[])
        self.page.evaluate('window.__test.set({wlsurgery:"Yes",surgery:"Yes",conditions:["Active cancer"],glp1:"Currently taking"})')
        self.go('p2-wlsurgery')
        self.assertEqual(len(self.validate('p2-wlsurgery')),2)
        self.go('q-surgery')
        self.assertEqual(len(self.validate('q-surgery')),1)
        self.go('p2-details')
        self.assertEqual(len(self.validate('p2-details')),3)
        self.assertEqual(self.page.locator('[data-screen="p2-details"] .fn-inline-error').count(),3)

    def test_missing_choice_groups_all_have_inline_accessibility(self):
        self.boot()
        pairs=[('q-goal','goal'),('q-sex','sex'),('q-preg','preg'),('q-glp1','glp1'),('p2-gastro','gastro'),('p2-kidney','kidney'),('p2-eye','eye'),('p2-wlsurgery','wlsurgery'),('p2-pregplan','pregplan')]
        for screen,field in pairs:
            with self.subTest(screen=screen):
                self.page.evaluate('(f)=>window.__test.set({[f]:""})',field)
                self.go(screen);self.page.evaluate('window.__test.advance()')
                self.assertEqual(self.page.locator('[data-screen="'+screen+'"] .fn-inline-error').count(),1)
                self.assertEqual(self.page.locator('[data-field="'+field+'"] .fn-opt').first.get_attribute('aria-invalid'),'true')
                self.assertEqual(self.page.evaluate('document.activeElement.className'),'fn-opt')
        for screen in ['q-conditions','q-state','q-name','q-email','q-phone','q-dob']:
            self.go(screen);self.assertTrue(self.validate(screen),screen)
        self.assertEqual(len(self.validate('q-name')),2)

    def test_all_required_consents_and_signature_not_optional_sms(self):
        self.boot();self.go('p2-consents')
        self.assertEqual(len(self.validate('p2-consents')),5)
        self.assertFalse(self.page.locator('#pinkSmsOptIn').is_checked())
        self.page.evaluate('window.__test.set({care:"weight-hormone"});document.getElementById("draftHormoneHistory").hidden=false')
        self.assertEqual(len(self.validate('p2-consents')),6)
        self.page.evaluate('document.querySelector("[name=draftHormoneCondition][value=breast]").checked=true;document.getElementById("draftHormoneAck").hidden=false')
        self.assertEqual(len(self.validate('p2-consents')),6)
        self.go('p2-sign')
        self.assertEqual(len(self.validate('p2-sign')),7)
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('window.__test.state().step'),'p2-consents')
        self.assertEqual(self.page.evaluate('document.activeElement.id'),'pinkContactAgreement')
        self.assertEqual(self.page.evaluate('window.__counts.complete'),0)

    def test_recovery_precedes_new_checkout_and_no_debug_hook(self):
        self.boot(delayed=True)
        self.go('v-checkout')
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())
        self.assertTrue(self.page.locator('#draftDrug').is_disabled())
        self.assertEqual(self.page.evaluate('window.__counts.init'),0)
        self.assertEqual(self.page.evaluate('window.__counts.recover'),1)
        self.assertTrue(self.page.evaluate('typeof window.MmdRedesignIntakeReview==="undefined"'))
        self.page.evaluate('window.__resolveRecovery({status:"none"})')
        self.page.wait_for_function('!window.__test.state().pending')
        self.assertFalse(self.page.evaluate('window.__test.state().blocked'))

    def test_recovery_paid_and_completed_restore_real_saved_lineage(self):
        for status,screen in [('paid','p2-intro'),('completed','v-confirm')]:
            with self.subTest(status=status):
                self.boot({'status':status,'phase1':PHASE,'medical':{'current_medications':[{'name':'Sample','dosage':''}],'gastroparesis':'No','signature_typed_name':'Sample Patient'}})
                state=self.page.evaluate('window.__test.state()')
                self.assertEqual(state['step'],screen)
                self.assertTrue(state['verified'])
                self.assertEqual(state['completed'],status=='completed')
                self.assertEqual(state['S']['email'],PHASE['email'])
                self.assertEqual(self.page.locator('#fFt').input_value(),'5')
                self.assertEqual(self.page.locator('#shipStreet').input_value(),PHASE['shipping_address_line1'])
                self.assertEqual(self.page.locator('.med-name').first.input_value(),'Sample')
                self.assertEqual(self.page.evaluate('window.__counts.submit'),0)
                self.assertEqual(self.page.evaluate('window.__counts.complete'),0)
                if status=='completed':self.assertEqual(self.page.locator('[data-screen="v-confirm"]').get_attribute('data-review-completed'),'true')

    def test_recovery_pending_unavailable_block_pay_switches_and_status_only(self):
        for status in ['pending','unavailable']:
            with self.subTest(status=status):
                self.boot({'status':status,'phase1':PHASE,'message':'RAW PROVIDER PRIVATE'})
                self.assertTrue(self.page.locator('#paymentRecovery').is_visible())
                self.assertNotIn('RAW PROVIDER PRIVATE',self.page.locator('#paymentRecovery').inner_text())
                self.assertIn("don't pay again",self.page.locator('#paymentRecovery').inner_text())
                self.assertTrue(self.page.locator('#fnContinue').is_disabled())
                self.assertTrue(self.page.locator('#draftDrug').is_disabled())
                self.page.evaluate('window.__recovery={status:"paid",phase1:'+json.dumps(PHASE)+'}')
                self.page.locator('#checkPaymentStatus').click()
                self.page.wait_for_function('window.__test.state().verified')
                self.assertEqual(self.page.evaluate('window.__counts.recover'),2)
                self.assertEqual(self.page.evaluate('window.__counts.submit'),0)

    def test_declined_allows_same_lineage_retry_and_processing_lock(self):
        self.boot({'status':'declined','phase1':PHASE})
        self.page.wait_for_function('window.__test.state().ready')
        self.assertTrue(self.page.locator('#draftDrug').is_disabled())
        self.assertIn('You were not charged.',self.page.locator('#cardNum + .fn-inline-error').inner_text())
        self.page.wait_for_function('!document.getElementById("fnContinue").disabled')
        self.page.locator('#fnContinue').click()
        self.assertEqual(self.page.locator('#fnContinue').inner_text(),'Processing...')
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.page.evaluate('window.__counts.submit'),1)
        self.page.evaluate('window.__callbacks.onVerified();window.__resolveSubmit({status:"verified"})')
        self.page.wait_for_function('window.__test.state().step==="p2-intro"&&!window.__test.state().busy')
        self.assertEqual(' '.join(self.page.locator('#fnContinue').inner_text().split()),'Review Medical History →')
        self.assertTrue(self.page.evaluate('window.__test.state().verified'))

    def test_timeout_blocks_retry_and_raw_errors_never_rendered(self):
        self.boot({'status':'declined','phase1':PHASE})
        self.page.wait_for_function('!document.getElementById("fnContinue").disabled')
        self.page.locator('#fnContinue').click()
        self.page.evaluate('window.__rejectSubmit(new Error("RAW SECRET paymentToken xyz"))')
        self.page.wait_for_function('window.__test.state().blocked')
        text=self.page.locator('#paymentRecovery').inner_text()
        self.assertIn('confirmation is unavailable',text)
        self.assertIn("don't pay again",text)
        self.assertNotIn('not charged',text)
        self.assertNotIn('RAW SECRET',self.page.locator('#funnel').inner_text())
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())

    def test_callback_trusted_decline_retained_raw_error_replaced(self):
        self.boot({'status':'declined','phase1':PHASE})
        self.page.wait_for_function('window.__test.state().ready')
        self.page.evaluate('window.__callbacks.onError("Your card was declined. You were not charged. Please try another card or call us at (888) 362-7011.")')
        self.assertIn('Your card was declined.',self.page.locator('#cardNum').evaluate('(e)=>e.parentElement.innerText'))
        self.page.evaluate('window.__callbacks.onError("RAW SECRET provider response")')
        self.assertNotIn('RAW SECRET',self.page.locator('#funnel').inner_text())

    def test_ready_recovery_adopts_saved_order_without_new_payment_or_edit(self):
        self.boot({'status':'ready','phase1':PHASE})
        self.page.wait_for_function('!document.getElementById("fnContinue").disabled')
        self.assertEqual(self.page.evaluate('window.__test.state().step'),'v-checkout')
        self.assertTrue(self.page.evaluate('window.__test.state().lineage'))
        self.assertEqual(self.page.locator('#shipStreet').input_value(),PHASE['shipping_address_line1'])
        self.assertTrue(self.page.locator('#shipStreet').is_disabled())
        self.assertTrue(self.page.locator('#draftDrug').is_disabled())
        self.assertTrue(self.page.locator('[data-edit-email="v-checkout"]').is_disabled())
        self.assertEqual(self.page.evaluate('window.__counts.submit'),0)
        self.page.locator('#fnContinue').click()
        self.assertEqual(self.page.evaluate('window.__counts.submit'),1)

    def test_recovery_unavailable_to_none_initializes_checkout_after_status_check(self):
        self.boot({'status':'unavailable'})
        self.go('v-checkout')
        self.assertEqual(self.page.evaluate('window.__counts.init'),0)
        self.page.evaluate('window.__recovery={status:"none"}')
        self.page.locator('#checkPaymentStatus').click()
        self.page.wait_for_function('window.__test.state().ready')
        self.assertEqual(self.page.evaluate('window.__counts.init'),1)
        self.assertFalse(self.page.evaluate('window.__test.state().blocked'))

    def test_name_and_optional_field_lengths_display_inline(self):
        self.boot();self.go('q-name')
        self.fill('fFirst','x'*101);self.fill('fLast','y'*101)
        self.assertEqual(len(self.validate('q-name')),2)
        self.go('p2-more');self.fill('moreText','x'*5001)
        self.assertEqual(len(self.validate('p2-more')),1)
        self.go('p2-pregplan');self.page.evaluate('window.__test.set({pregplan:"No"})')
        self.fill('contraText','x'*1001)
        self.assertEqual(len(self.validate('p2-pregplan')),1)

    def test_storage_callback_safe_copy_is_retained_and_blocks_payment(self):
        self.boot({'status':'ready','phase1':PHASE})
        self.page.wait_for_function('window.__test.state().ready')
        message='Secure checkout recovery is unavailable in this browser. Please enable browser storage or call (888) 362-7011 before paying.'
        self.page.evaluate('(m)=>window.__callbacks.onError(m)',message)
        self.assertEqual(self.page.locator('#paymentRecoveryMessage').inner_text(),message)
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())

    def test_parent_uncertain_callback_blocks_retry(self):
        self.boot({'status':'ready','phase1':PHASE})
        self.page.wait_for_function('window.__test.state().ready')
        self.page.evaluate('window.__callbacks.onError("We could not confirm your payment yet. Do not pay again. Check payment status or call (888) 362-7011.")')
        self.assertTrue(self.page.evaluate('window.__test.state().blocked'))
        self.assertIn("don't pay again",self.page.locator('#paymentRecoveryMessage').inner_text())
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())

    def test_recovery_storage_safe_message_visible(self):
        message='Secure checkout recovery is unavailable in this browser. Please enable browser storage or call (888) 362-7011 before paying.'
        self.boot({'status':'unavailable','message':message})
        self.assertEqual(self.page.locator('#paymentRecoveryMessage').inner_text(),message)
        self.go('v-checkout')
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())

    def test_explicit_demo_ignores_recovery_no_automatic_submission(self):
        self.boot({'status':'completed','phase1':PHASE},demo=True)
        self.assertEqual(self.page.evaluate('window.__counts.recover'),0)
        self.assertEqual(self.page.evaluate('window.__counts.submit'),0)
        self.assertEqual(self.page.evaluate('window.__counts.complete'),0)
        self.assertTrue(self.page.evaluate('typeof window.MmdRedesignIntakeReview!=="undefined"'))
        self.assertFalse(self.page.evaluate('window.__test.state().verified'))
        self.assertFalse(self.page.locator('#pinkSigningAgreement').is_checked())

    def test_recovery_malformed_and_missing_api_fail_closed(self):
        self.boot({'status':'paid'})
        self.assertTrue(self.page.evaluate('window.__test.state().blocked'))
        self.assertFalse(self.page.evaluate('window.__test.state().verified'))
        self.assertTrue(self.page.locator('#paymentRecovery').is_visible())


if __name__ == '__main__':
    unittest.main()
