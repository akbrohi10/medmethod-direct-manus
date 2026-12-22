"""Persistent mocked browser tests for the actual intake scripts; no provider/network writes.

A test-only HTTPS origin is fulfilled locally. Every other request is aborted.
The actual session utility and actual inline runtime execute unmodified except for
closure instrumentation; API operations are synthetic in-memory promises.
"""
import copy
import json
import re
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'standalone/glp1-intake.html').read_text()
RUNTIME = re.findall(r'<script>([\s\S]*?)</script>', HTML)[-1]
CATALOG = json.loads((ROOT / 'components/glp1-catalog.json').read_text())
SESSION = (ROOT / 'components/glp1-intake-session.js').read_text()
CONTEXT = (ROOT / 'components/glp1-intake-context.js').read_text()
ADAPTER = (ROOT / 'components/glp1-intake-netvalve.js').read_text()
ORIGIN = 'https://intake.test/redesign/intake'
KEY = 'mmd:redesign:glp1:answers:v1'
P2 = ['p2-intro','p2-meds','p2-allergies','p2-gastro','p2-kidney','p2-eye','p2-wlsurgery',
      'p2-pregplan','p2-details','p2-more','p2-consents','p2-sign']
PHASE = dict(first_name='Sample', last_name='Patient', email='sample@example.com', phone='+14045550123',
             date_of_birth='1985-01-15', state='Georgia', biological_sex='Female', primary_goal='Sustainable Weight Loss',
             pregnancy_breastfeeding='No', height_feet=5, height_inches=10, weight_lbs=220, goal_weight_lbs=170,
             medical_conditions=[], recent_upcoming_surgery='No', surgery_details='', prior_glp1_use='Never Taken',
             medication_choice='tirzepatide', drug='tirzepatide', plan='monthly', size='', source='redesign',
             shipping_address_line1='123 Sample St', shipping_address_line2='', shipping_city='Atlanta',
             shipping_state='Georgia', shipping_zip='30301')
ORDER = '123e4567-e89b-42d3-a456-426614174000'
OTHER = '123e4567-e89b-42d3-a456-426614174001'
HOOK = '''
window.__test = {
 go:function(id){cancelPhase1Transition();goTo(flow.indexOf(id));},
 set:function(values){Object.assign(S,values);},
 state:function(){return {step:flow[idx],S:S,busy:paymentBusy,verified:orderVerified,completed:completed,pending:recoveryPending,dirty:saveDirty,version:serverDraftVersion,conflict:!!medicalConflict};},
 advance:function(){cancelPhase1Transition();advance();},back:function(){cancelPhase1Transition();goBack();},
 medical:medical,recover:function(){return recoverPayment(false);},paid:paidScreen,mark:markDraft,flush:flushMedicalDraft
};
'''
MOCK = '''
window.__calls={recover:0,get:0,save:[],complete:0,cleared:0,flush:0};
window.__events=[];window.__delays=[];window.__failSave=false;window.__delaySave=false;window.__delayGet=false;
window.MmdRedesignGlp1Api={
 demoInfo:async()=>({enabled:true,mode:"sandbox",checkout:"simulated",expires_at:Date.now()+86400000}),
 recover:async()=>{window.__calls.recover++;return structuredClone(window.__server);},
 getMedicalSession:()=>{window.__calls.get++;return window.__delayGet?new Promise(r=>window.__resolveGet=r):Promise.resolve(structuredClone(window.__server));},
 saveMedicalDraft:input=>{
   let data=structuredClone(input);window.__calls.save.push(data);window.__events.push('save-start');
   if(window.__failSave)return Promise.reject(new Error('RAW PRIVATE PROVIDER SECRET'));
   let done=()=>{window.__server.medical_draft=data.draft;window.__server.medical_screen=data.screen;window.__server.draft_version++;window.__events.push('save-end');return {status:'saved',draft_version:window.__server.draft_version,updated_at:Date.now()};};
   return window.__delaySave?new Promise(r=>window.__delays.push(()=>r(done()))):Promise.resolve(done());
 },
 flushMedicalDraft:async()=>{window.__calls.flush++;window.__events.push('flush');},
 clearMedicalResumeSession:()=>{window.__calls.cleared++;sessionStorage.removeItem('opaque-resume-test');},
 complete:async medical=>{window.__calls.complete++;window.__events.push('complete');window.__server.status='completed';window.__completeMedical=structuredClone(medical);return {status:'completed'};},
 setSelection:()=>{},getReceipt:()=>null,
 quote:async q=>{let v=window.MmdRedesignGlp1Catalog[q.drug].variants.find(v=>v.plan===q.plan&&v.size===q.size);return {...q,served:true,medication_cents:v.priceCents,shipping_fee:'25.00',total:((v.priceCents+2500)/100).toFixed(2)};},
 init:async c=>{window.__callbacks=c;return {status:'ready'};},submit:async()=>({status:'verified'})
};
'''


def envelope(status='paid', screen='p2-intro', draft=None, version=0, order=ORDER):
    return dict(status=status, phase1=copy.deepcopy(PHASE), order={'internalOrderUUID': order},
                medical_draft=draft or {}, medical_screen=screen, draft_version=version,
                resume_token='R'*43, resume_expires_at=0)


def record(mode='medical', screen='p2-more', draft=None, version=0, order=ORDER, unsaved=True):
    return dict(version=1,demo=False,mode=mode,order_id=order if mode=='medical' else '',draft_version=version,
                screen=screen,phase1=copy.deepcopy(PHASE),medical=draft or {},unsaved=unsaved)


class PersistentIntake(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw=sync_playwright().start()
        cls.browser=cls.pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop()

    def setUp(self):
        self.ctx=self.browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
        self.page=self.ctx.new_page();self.errors=[];self.unexpected=[]
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        body=re.sub(r'<script\b[^>]*>[\s\S]*?</script>','',HTML)
        body=re.sub(r'<link\b[^>]*>','',body)
        body=re.sub(r'\bsrc="(?!data:)[^"]*"','',body)
        def route(r):
            if r.request.url==ORIGIN or r.request.url.startswith(ORIGIN+'?'):
                r.fulfill(status=200,content_type='text/html',body=body)
            else:
                self.unexpected.append(r.request.url);r.abort()
        self.ctx.route('**/*',route)
        self.page.goto(ORIGIN)

    def tearDown(self):
        self.assertEqual(self.errors,[])
        self.assertEqual(self.unexpected,[], 'All requests must be locally mocked; no network/provider request permitted')
        self.ctx.close()

    def boot(self,result=None,seed=None,refresh=False,fail_save=False,delay_save=False,delay_get=False,url=None):
        if refresh:self.page.reload()
        if url:self.page.goto(url)
        self.page.evaluate('catalog=>window.MmdRedesignGlp1Catalog=catalog',CATALOG)
        self.page.add_script_tag(content=ADAPTER)
        self.page.add_script_tag(content=CONTEXT)
        self.page.add_script_tag(content=SESSION)
        if seed is not None:self.page.evaluate('(r)=>sessionStorage.setItem("'+KEY+'",JSON.stringify(r))',seed)
        self.page.evaluate('s=>{window.__server=s;if(s.resume_expires_at===0)s.resume_expires_at=Date.now()+7*86400000;}',result or {'status':'none'})
        self.page.add_script_tag(content=MOCK)
        self.page.evaluate('opts=>{window.__failSave=opts.fail;window.__delaySave=opts.delay;window.__delayGet=opts.get;}',dict(fail=fail_save,delay=delay_save,get=delay_get))
        self.page.add_script_tag(content=RUNTIME.replace('        syncProductCopy();\n        syncDemoControls();',HOOK+'\n        syncProductCopy();\n        syncDemoControls();'))
        if not delay_get:self.page.wait_for_function('window.__test && !window.__test.state().pending')
        return self.page

    def go(self,screen):self.page.evaluate('(s)=>window.__test.go(s)',screen)
    def state(self):return self.page.evaluate('window.__test.state()')
    def saved(self):return self.page.evaluate('window.MmdRedesignGlp1Session.read()')
    def settle(self):self.page.wait_for_function('!window.__test.state().dirty')

    def test_server_draft_screen_and_three_stage_masks(self):
        self.boot(envelope(screen='p2-more',draft={'optional_notes':'Saved by server','gastroparesis':'No'}))
        self.settle()
        self.assertEqual(self.state()['step'],'p2-more')
        self.assertEqual(self.page.locator('#moreText').input_value(),'Saved by server')
        self.assertTrue(self.state()['verified']);self.assertFalse(self.state()['completed'])
        self.assertFalse(self.page.locator('#pinkSigningAgreement').is_checked())
        for screen in P2:
            # Allow skip() semantics: details and pregnancy conditional screens remain original.
            self.go(screen)
            self.assertTrue(self.page.locator('#fnMedicalStep').is_visible())
            self.assertEqual(self.page.locator('#fnMedicalStep').inner_text(),'Step 2 of 3: Complete your medical file (about 5 minutes)')
            self.assertEqual(self.page.locator('#fnStages [aria-current=step]').inner_text(),'Step 2: Medical file')
        for id in ['fnStages','fnMedicalStep','medicalSave','medicalSaveText','medicalResumeLink']:
            self.assertTrue(self.page.locator('#'+id).evaluate('(e)=>e.hasAttribute("data-hj-suppress")&&e.hasAttribute("data-cs-mask")'))
        self.assertEqual(self.page.evaluate('window.__calls.get'),1)
        self.assertNotIn('Saved by server',self.page.url)

    def test_invalid_server_screen_never_claims_completed_or_agrees_consents(self):
        self.boot(envelope(screen='v-confirm',draft={'signature_typed_name':'Sample Patient','consent_documents':['glp1','general','telehealth','privacy','medication']}))
        self.assertEqual(self.state()['step'],'p2-intro')
        self.assertFalse(self.state()['completed'])
        self.assertFalse(self.page.locator('#pinkSigningAgreement').is_checked())
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)

    def test_same_order_same_version_unsaved_overlay_and_refresh(self):
        self.boot(envelope(screen='p2-allergies',draft={'optional_notes':'Server','allergies_text':'Server allergy'},version=4),
                  seed=record(draft={'optional_notes':'Unsaved current tab'},version=4))
        self.assertEqual(self.state()['step'],'p2-more')
        self.assertEqual(self.page.locator('#moreText').input_value(),'Unsaved current tab')
        self.assertEqual(self.page.locator('#allergyText').input_value(),'Server allergy')
        self.settle()
        self.page.evaluate('window.__failSave=true')
        self.page.locator('#moreText').fill('Typing before refresh')
        self.assertEqual(self.saved()['medical']['optional_notes'],'Typing before refresh')
        server=self.page.evaluate('structuredClone(window.__server)')
        self.boot(server,refresh=True)
        self.assertEqual(self.state()['step'],'p2-more')
        self.assertEqual(self.page.locator('#moreText').input_value(),'Typing before refresh')
        self.settle()

    def test_other_order_or_clean_stale_record_never_accepts_local_answers(self):
        for version,order,unsaved in [(4,OTHER,True),(3,ORDER,False)]:
            with self.subTest(version=version,order=order):
                self.boot(envelope(screen='p2-more',draft={'optional_notes':'Authoritative'},version=4),
                          seed=record(draft={'optional_notes':'Cross order or stale PHI'},version=version,order=order,unsaved=unsaved),refresh=True)
                self.assertEqual(self.page.locator('#moreText').input_value(),'Authoritative')
                self.assertNotIn('Cross order or stale PHI',self.page.locator('#funnel').inner_text())
                self.settle()

    def test_dirty_version_conflict_survives_refresh_blocks_save_complete_then_tab_choice(self):
        draft=dict(optional_notes='Unsaved tab answers',signature_typed_name='Sample Patient',
                   contact_information_agreement=True,electronic_signature_agreement=True,
                   consent_telehealth=True,consent_compounded=True,consent_terms_privacy=True)
        local=record(screen='p2-sign',draft=draft,version=3)
        server=envelope(screen='p2-allergies',draft={'optional_notes':'New saved answers','allergies_text':'Saved allergy'},version=4)
        self.boot(server,seed=local)
        self.assertTrue(self.state()['conflict']);self.assertTrue(self.state()['dirty'])
        self.assertEqual(self.saved(),local)
        self.assertEqual(self.page.locator('#medicalConflictText').inner_text(),
                         'Your saved medical file changed in another session. Choose which answers to keep.')
        for id in ['medicalConflict','medicalConflictText','useTabMedicalAnswers','useSavedMedicalAnswers']:
            self.assertTrue(self.page.locator('#'+id).evaluate('(e)=>e.hasAttribute("data-hj-suppress")&&e.hasAttribute("data-cs-mask")'))
        self.go('p2-sign')
        self.assertTrue(self.page.locator('#fnContinue').is_disabled())
        self.page.evaluate('window.__test.advance();window.__test.mark();window.__test.flush(false);window.dispatchEvent(new Event("pagehide"))')
        self.page.wait_for_timeout(500)
        self.assertEqual(self.page.evaluate('window.__calls.save.length'),0)
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)
        self.assertEqual(self.saved(),local)
        self.boot(server,refresh=True,delay_save=True)
        self.assertTrue(self.state()['conflict']);self.assertEqual(self.saved(),local)
        self.assertEqual(self.state()['version'],4)
        self.page.get_by_role('button',name='Use this tab’s answers',exact=True).click()
        self.page.wait_for_function('window.__delays.length===1')
        self.assertFalse(self.state()['conflict']);self.assertEqual(self.state()['step'],'p2-sign')
        self.assertEqual(self.page.locator('#moreText').input_value(),'Unsaved tab answers')
        self.assertEqual(self.page.locator('#allergyText').input_value(),'Saved allergy')
        self.assertEqual(self.saved()['draft_version'],4)
        self.assertEqual(self.page.evaluate('window.__calls.save[0].screen'),'p2-sign')
        self.assertEqual(self.page.evaluate('window.__calls.save[0].draft.optional_notes'),'Unsaved tab answers')
        self.page.evaluate('window.__delaySave=false;window.__delays.shift()()');self.settle()
        self.page.locator('#fnContinue').click()
        self.page.wait_for_function('window.__test.state().completed')
        self.assertFalse(self.state()['conflict']);self.assertIsNone(self.saved())

    def test_dirty_version_conflict_saved_choice_discards_tab_draft_and_close_clears_conflict(self):
        local=record(screen='p2-more',draft={'optional_notes':'Private tab draft'},version=3)
        server=envelope(screen='p2-allergies',draft={'optional_notes':'Saved answers','allergies_text':'Saved allergy'},version=4)
        self.boot(server,seed=local)
        self.go('p2-sign');self.page.locator('#sigName').fill('Sample Patient')
        self.page.evaluate('window.__test.advance();window.__test.flush(true)')
        self.page.wait_for_timeout(500)
        self.assertTrue(self.state()['conflict']);self.assertEqual(self.saved(),local)
        self.assertEqual(self.page.evaluate('window.__calls.save.length'),0)
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)
        self.page.get_by_role('button',name='Use saved answers',exact=True).click()
        self.assertFalse(self.state()['conflict']);self.assertFalse(self.state()['dirty'])
        self.assertEqual(self.state()['step'],'p2-allergies')
        self.assertEqual(self.page.locator('#moreText').input_value(),'Saved answers')
        self.assertEqual(self.page.locator('#sigName').input_value(),'')
        self.assertEqual(self.saved()['draft_version'],4);self.assertFalse(self.saved()['unsaved'])
        self.assertNotIn('Private tab draft',json.dumps(self.saved()))
        self.assertEqual(self.page.evaluate('window.__calls.save.length'),0)
        self.boot(server,refresh=True)
        self.assertFalse(self.state()['conflict']);self.settle()
        self.assertEqual(self.page.evaluate('localStorage.length'),0)
        self.assertEqual(self.page.url,ORIGIN)
        self.boot(server,seed=local,refresh=True)
        self.assertTrue(self.state()['conflict'])
        self.page.locator('#fnClose').click()
        self.assertFalse(self.state()['conflict']);self.assertIsNone(self.saved())
        self.assertTrue(self.page.locator('#medicalConflict').is_hidden())
        self.assertEqual(self.page.locator('#moreText').input_value(),'')

    def test_precharge_phase1_answers_current_screen_restore_but_paid_overrides(self):
        self.boot({'status':'none'})
        self.go('q-name');self.page.locator('#fFirst').fill('Current');self.page.locator('#fLast').fill('Browser')
        self.assertEqual(self.saved()['phase1']['first_name'],'Current')
        self.boot({'status':'none'},refresh=True)
        self.assertEqual(self.state()['step'],'q-name')
        self.assertEqual(self.page.locator('#fFirst').input_value(),'Current')
        self.boot(envelope(screen='p2-more'),refresh=True)
        self.assertEqual(self.state()['step'],'p2-more')
        self.assertEqual(self.page.locator('#fFirst').input_value(),'Sample')
        self.assertTrue(self.page.locator('#fFirst').is_disabled())

    def test_typing_debounce_navigation_and_hidden_page_keepalive(self):
        self.boot(envelope(screen='p2-more'));self.settle()
        self.page.evaluate('window.__calls.save=[]')
        self.page.locator('#moreText').fill('First')
        self.page.wait_for_timeout(100)
        self.page.locator('#moreText').fill('Final typing')
        self.page.wait_for_timeout(100)
        self.assertEqual(self.page.evaluate('window.__calls.save.length'),0)
        self.page.wait_for_timeout(450);self.settle()
        self.assertEqual(self.page.evaluate('window.__calls.save.length'),1)
        self.assertEqual(self.page.evaluate('window.__calls.save[0].draft.optional_notes'),'Final typing')
        self.page.evaluate('window.__test.advance()');self.settle()
        self.assertEqual(self.state()['step'],'p2-consents')
        self.assertEqual(self.page.evaluate('window.__calls.save.at(-1).screen'),'p2-consents')
        self.page.evaluate('window.__test.back()');self.settle()
        self.assertEqual(self.page.evaluate('window.__calls.save.at(-1).screen'),'p2-more')
        self.page.locator('#moreText').fill('App switch')
        self.page.evaluate('window.dispatchEvent(new Event("pagehide"))');self.settle()
        self.assertTrue(self.page.evaluate('window.__calls.save.at(-1).keepalive'))
        self.assertIsNotNone(self.saved())

    def test_yes_no_none_and_partial_medication_answers_save(self):
        self.boot(envelope(screen='p2-meds'));self.settle()
        self.page.locator('.med-dose').first.fill('Partial dosage')
        self.page.wait_for_timeout(450);self.settle()
        self.assertEqual(self.page.evaluate('window.__calls.save.at(-1).draft.current_medications'),[{'name':'','dosage':'Partial dosage','directions':''}])
        self.page.locator('#medNone').check();self.page.wait_for_timeout(450);self.settle()
        self.assertTrue(self.page.evaluate('window.__calls.save.at(-1).draft.medications_none'))
        self.go('p2-gastro');self.settle()
        self.page.locator('[data-field=gastro] [data-value=No]').click()
        self.page.wait_for_timeout(450);self.settle()
        self.assertEqual(self.page.evaluate('window.__calls.save.at(-1).draft.gastroparesis'),'No')

    def test_save_failure_visible_retry_and_navigation_not_blocked(self):
        self.boot(envelope(screen='p2-more'));self.settle()
        self.page.evaluate('window.__failSave=true')
        self.page.locator('#moreText').fill('Retain after failure')
        self.page.wait_for_timeout(500)
        self.assertIn('Unable to save',self.page.locator('#medicalSaveText').inner_text())
        self.assertTrue(self.page.locator('#retryMedicalSave').is_visible())
        self.assertNotIn('RAW PRIVATE PROVIDER SECRET',self.page.locator('#funnel').inner_text())
        self.page.evaluate('window.__test.advance()')
        self.assertEqual(self.state()['step'],'p2-consents')
        self.assertEqual(self.saved()['medical']['optional_notes'],'Retain after failure')
        self.page.evaluate('window.__failSave=false')
        self.page.locator('#retryMedicalSave').click();self.settle()
        self.assertEqual(self.page.locator('#medicalSaveText').inner_text(),'Saved')

    def sign_ready(self):
        self.go('p2-sign');self.settle()
        for id in ['pinkContactAgreement','pinkSigningAgreement','consentTele','consentComp','consentTerms']:
            self.page.evaluate('(id)=>document.getElementById(id).checked=true',id)
        self.page.locator('#sigName').fill('Sample Patient')

    def test_completion_drains_saves_then_clears_browser_phi_and_resume(self):
        self.boot(envelope(screen='p2-more'));self.settle();self.sign_ready()
        self.page.evaluate('window.__delaySave=true;window.__events=[];localStorage.setItem("opaque-payment-test","DO NOT ERASE");sessionStorage.setItem("opaque-resume-test","OPAQUE")')
        self.page.locator('#fnContinue').click()
        self.page.wait_for_function('window.__delays.length>0')
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)
        self.assertEqual(self.page.evaluate('window.__events'),['save-start'])
        self.page.evaluate('window.__delays.shift()()')
        self.page.wait_for_function('window.__test.state().completed')
        self.assertEqual(self.page.evaluate('window.__events'),['save-start','save-end','flush','complete'])
        self.assertIsNone(self.saved())
        self.assertEqual(self.state()['S']['email'],'')
        self.assertEqual(self.page.locator('#fEmail').input_value(),'')
        self.assertEqual(self.page.locator('#sigName').input_value(),'')
        self.assertEqual(self.page.evaluate('sessionStorage.getItem("opaque-resume-test")'),None)
        self.assertEqual(self.page.evaluate('localStorage.getItem("opaque-payment-test")'),'DO NOT ERASE')
        self.assertEqual(self.page.locator('#fnStages [aria-current=step]').inner_text(),'Step 3: Done')
        self.page.evaluate('window.dispatchEvent(new Event("pagehide"))');self.assertIsNone(self.saved())

    def test_failed_save_prevents_complete_until_explicit_retry(self):
        self.boot(envelope(screen='p2-more'));self.settle();self.sign_ready()
        self.page.evaluate('window.__failSave=true')
        self.page.locator('#fnContinue').click()
        self.page.wait_for_function('!window.__test.state().busy')
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)
        self.assertEqual(self.state()['step'],'p2-sign')
        self.assertIsNotNone(self.saved())
        self.assertIn('Unable to save',self.page.locator('#medicalSaveText').inner_text())
        self.page.evaluate('window.__failSave=false')
        self.page.locator('#retryMedicalSave').click();self.settle()
        self.page.locator('#fnContinue').click()
        self.page.wait_for_function('window.__test.state().completed')

    def test_explicit_close_late_save_and_reopen_cannot_repopulate_phi(self):
        self.boot(envelope(screen='p2-more'));self.settle()
        self.page.evaluate('window.__delaySave=true;localStorage.setItem("opaque-payment-test","KEEP");sessionStorage.setItem("opaque-resume-test","R")')
        self.page.locator('#moreText').fill('Private unsaved answer')
        self.page.wait_for_function('window.__delays.length>0')
        self.page.locator('#fnClose').click()
        self.assertIsNone(self.saved())
        self.assertTrue(self.page.locator('#intakeClosed').is_visible())
        self.assertEqual(self.page.locator('#fEmail').input_value(),'')
        self.assertEqual(self.page.locator('#moreText').input_value(),'')
        self.assertEqual(self.state()['S']['email'],'')
        self.assertEqual(self.page.evaluate('localStorage.getItem("opaque-payment-test")'),'KEEP')
        self.assertIsNone(self.page.evaluate('sessionStorage.getItem("opaque-resume-test")'))
        self.page.evaluate('window.__delays.shift()()');self.page.wait_for_timeout(100)
        self.assertIsNone(self.saved())
        before=self.page.evaluate('window.__calls.get')
        self.page.locator('#intakeReopen').click()
        self.assertEqual(self.page.locator('#fEmail').input_value(),'')
        self.assertEqual(self.page.locator('#moreText').input_value(),'')
        self.assertEqual(self.page.evaluate('window.__calls.get'),before)
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)

    def test_on_verified_gets_authoritative_server_medical_session(self):
        self.boot({'status':'none'})
        self.page.evaluate('s=>window.__server=s',envelope(screen='p2-allergies',draft={'allergies_text':'Authoritative allergy'}))
        self.page.evaluate('window.__test.paid()')
        self.page.wait_for_function('window.__test.state().step==="p2-allergies"&&!window.__test.state().pending')
        self.assertEqual(self.page.locator('#allergyText').input_value(),'Authoritative allergy')
        self.assertEqual(self.page.evaluate('window.__calls.get'),1)

    def test_resume_url_is_token_only_scrubbed_and_invalid_token_hidden(self):
        self.boot(envelope(screen='p2-more'),url=ORIGIN+'?resume='+'R'*43)
        self.assertEqual(self.page.url,ORIGIN)
        self.assertEqual(self.page.locator('#medicalResumeLink').get_attribute('href'),'/redesign/intake?resume='+'R'*43)
        self.assertNotIn('sample',self.page.locator('#medicalResumeLink').get_attribute('href'))
        self.boot({**envelope(), 'resume_token':'not-a-token'},refresh=True)
        self.assertTrue(self.page.locator('#medicalResume').is_hidden())

    def test_refund_copy_is_exact_and_has_unresolved_processing_disclaimer(self):
        self.boot(envelope())
        drafts=self.page.locator('.fn-refund-draft')
        self.assertEqual(drafts.count(),3)
        for i in range(3):
            self.assertEqual(drafts.nth(i).locator('p').inner_text(),"If your provider decides treatment isn't right for you, you'll get a full refund automatically within [REFUND TIMING]. No need to contact us.")
            self.assertEqual(drafts.nth(i).locator('small').inner_text(),'Draft refund terms — timing and automatic refund processing require confirmation before publication.')

    def test_session_utility_strict_bounds_and_no_localstorage(self):
        self.page.add_script_tag(content=SESSION)
        value=record(draft={'optional_notes':'Safe','unexpected_secret':'drop','consent_telehealth':'true','current_medications':[{'name':'N','dosage':'D','paymentToken':'drop'}]})
        value.update(auth={'secret':'drop'},cardNum='drop')
        self.assertTrue(self.page.evaluate('v=>window.MmdRedesignGlp1Session.write(v)',value))
        raw=self.page.evaluate('sessionStorage.getItem("'+KEY+'")')
        self.assertNotIn('secret',raw);self.assertNotIn('paymentToken',raw);self.assertNotIn('cardNum',raw)
        self.assertNotIn('consent_telehealth',raw)
        self.assertEqual(self.page.evaluate('localStorage.length'),0)
        for patch in [{'demo':'false'},{'screen':'v-confirm'},{'draft_version':-1},{'mode':'completed'},{'order_id':'a/b'},{'unsaved':'yes'},{'version':2}]:
            self.assertFalse(self.page.evaluate('v=>window.MmdRedesignGlp1Session.write(v)',{**record(),**patch}))
        for raw in ['{','x'*60001,json.dumps({**record(),'screen':'not-a-screen'})]:
            self.page.evaluate('r=>sessionStorage.setItem("'+KEY+'",r)',raw)
            self.assertIsNone(self.page.evaluate('window.MmdRedesignGlp1Session.read()'))
            self.assertIsNone(self.page.evaluate('sessionStorage.getItem("'+KEY+'")'))

    def test_storage_disabled_is_non_throwing_and_api_autosave_remains_working(self):
        self.page.evaluate('Object.defineProperty(window,"sessionStorage",{get(){throw new Error("denied")}})')
        self.boot(envelope(screen='p2-more'));self.settle()
        self.page.locator('#moreText').fill('Server still saves')
        self.page.wait_for_timeout(450);self.settle()
        self.assertEqual(self.page.evaluate('window.__server.medical_draft.optional_notes'),'Server still saves')
        self.assertIsNone(self.page.evaluate('window.MmdRedesignGlp1Session.read()'))
        self.assertFalse(self.page.evaluate('window.MmdRedesignGlp1Session.clear()'))


    def test_demo_and_normal_session_records_never_mix(self):
        normal=record(mode='phase1',screen='q-name');normal['phase1']['first_name']='PRIVATE NORMAL'
        self.boot({'status':'none'},seed=normal,url=ORIGIN+'?prefill=demo')
        self.assertEqual(self.page.locator('#fFirst').input_value(),'Demo')
        self.assertNotIn('PRIVATE NORMAL',self.page.locator('#funnel').inner_text())
        demo=record(mode='phase1',screen='q-name');demo['demo']=True;demo['phase1']['first_name']='MOCK ONLY'
        self.boot({'status':'none'},seed=demo,refresh=True)
        self.assertEqual(self.page.locator('#fFirst').input_value(),'')
        self.assertEqual(self.state()['step'],'q-goal')

    def test_server_resume_expiry_not_authorized_by_device_clock(self):
        self.boot({**envelope(),'resume_expires_at':1})
        self.assertTrue(self.page.locator('#medicalResume').is_visible())
        self.boot({**envelope(),'resume_expires_at':9999999999999},refresh=True)
        self.assertTrue(self.page.locator('#medicalResume').is_visible())

    def test_completed_server_state_clears_session_and_health_fields(self):
        self.boot(envelope(status='completed',draft={'optional_notes':'Completed PHI','signature_typed_name':'Sample Patient'}),
                  seed=record(draft={'optional_notes':'Local PHI'}))
        self.assertTrue(self.state()['completed']);self.assertEqual(self.state()['step'],'v-confirm')
        self.assertIsNone(self.saved());self.assertEqual(self.page.locator('#moreText').input_value(),'')
        self.assertEqual(self.page.locator('#fEmail').input_value(),'')
        self.assertEqual(self.page.evaluate('window.__calls.complete'),0)
        self.assertTrue(self.page.locator('#medicalResume').is_hidden())
        self.assertTrue(self.page.locator('#draftDrug').is_hidden())
        self.assertTrue(self.page.locator('[data-screen="v-confirm"] .fn-seclabel').is_hidden())
        self.assertTrue(self.page.locator('[data-screen="v-confirm"] .fn-summary').is_hidden())

    def test_close_during_authoritative_recovery_ignores_late_response(self):
        self.boot(envelope(screen='p2-more',draft={'optional_notes':'Server PHI'}),delay_get=True)
        self.page.wait_for_function('window.__calls.get===1')
        self.page.locator('#fnClose').click()
        self.page.evaluate('window.__resolveGet(structuredClone(window.__server))')
        self.page.wait_for_timeout(100)
        self.assertTrue(self.page.locator('#intakeClosed').is_visible())
        self.assertEqual(self.page.locator('#moreText').input_value(),'');self.assertIsNone(self.saved())
        self.assertFalse(self.state()['verified'])

    def test_unanswered_phase1_conditions_refresh_is_not_inferred_none(self):
        self.boot({'status':'none'});self.go('q-conditions')
        self.assertFalse(self.page.locator('#condNone').is_checked())
        self.assertFalse(self.saved()['phase1']['conditions_answered'])
        self.boot({'status':'none'},refresh=True)
        self.assertEqual(self.state()['step'],'q-conditions')
        self.assertFalse(self.page.locator('#condNone').is_checked())
        self.page.locator('#condNone').check()
        self.boot({'status':'none'},refresh=True)
        self.assertTrue(self.page.locator('#condNone').is_checked())

if __name__=='__main__':unittest.main()
