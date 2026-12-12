// Reuse UI10's installed-Chromium/CDP and actual-component bundling utilities.
// The generated runner is temporary, ignored, and never registered in Next.
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
const prior = (await fs.readFile("tests/goals-check-ins.browser.mjs", "utf8")).replaceAll("\r\n", "\n");
const fixtureFile = await fs.readFile("tests/goals-check-ins.test.mjs", "utf8");
const fixture = fixtureFile.slice(fixtureFile.indexOf("const owner ="), fixtureFile.indexOf("const input ="));
const entry = `
const React=require('react'),{createRoot}=require('react-dom/client');
const {createPrototypePlanStore}=require('./prototype-plans'),{mutateApproval}=require('./prototype-approvals'),{appendCheckIn}=require('./prototype-check-ins');
const {verificationWorkspace,decideVerification}=require('./prototype-verification'),{makeInput}=require('./verification-validation'),{VerificationError}=require('./verification.types');
const Verification=require('./achievement-verification').default;
${fixture}
const scenario=new URLSearchParams(location.search).get('scenario')||'accept';
let c=scenario==='decrease'?context({}, {...goal,keyResults:[{...definition,type:'decrease',baseline:20,target:5,unit:'defects'},milestone]}):context();
const verificationPolicy={assignments:['k','m'].map(krId=>({goalId:'g',krId,employeeId:reviewer.employee.id,userId:reviewer.id,name:'Independent reviewer'})),historyGrants:[owner,reviewer,delegate].map(a=>({goalId:'g',employeeId:a.employee.id})),ownProgressOnlyGoalIds:['g']};
c={...c,verificationPolicy};
function seed(actual,krId='k',patch={}){c={...c,...appendCheckIn({...c,actor:owner},'g',krId,{actual,comment:'Original submitted evidence comment',evidenceLinks:krId==='m'?[]:['https://example.com/report'],expectedVersion:1,expectedApprovalRevision:3,expectedCheckInRevision:c.goals[0].checkInRevision,...patch},()=> 'record-'+(++serial)),actor:reviewer};}
if(scenario==='milestone')seed(1,'m');
else if(scenario==='baseline')seed(8);
else{seed(scenario==='decrease'?11:6);const r=verificationWorkspace(c).requests[0];c={...c,...decideVerification(c,'g','k',r.id,makeInput(r,'accepted','Evidence reviewed'))};seed(8,'k',{correctsId:c.state.records[0].id,comment:'Correction: eight APIs passed integration testing.'});}
if(scenario==='unsafe')c.state.records.at(-1).evidenceLinks=['javascript:alert(1)'];
if(scenario==='owner'||scenario==='delegate'){c.actor=scenario==='owner'?owner:delegate;verificationPolicy.assignments=verificationPolicy.assignments.map(a=>({...a,employeeId:c.actor.employee.id,userId:c.actor.id}));if(scenario==='delegate'){c.state.records.at(-1).actorEmployeeId=delegate.employee.id;c.state.records.at(-1).actorUserId=delegate.id;}}
if(scenario==='locked')c.plans=[{...plan,status:'closed'}];
if(scenario==='unknown')delete c.state.records.at(-1).submission;
const store=createPrototypePlanStore(c.plans,{objectives:c.goals,approvalState:c.approvals.state,approvalPolicy,checkInPolicy:c.policy,checkInState:c.state,verificationPolicy,businessNow:()=>c.now});store.setContext('fixed-reviewer',c.actor);
const real=store.verificationAdapterForContext();let writes=0,failRead=false,release;const payloads=[];
const adapter={async list(signal){if(failRead)throw Error('Read failed');if(scenario==='error')throw Error('Unavailable');if(scenario==='loading')await new Promise(()=>{});const w=await real.list(signal);if(scenario==='empty')w.requests=[];return w},async decide(...args){writes++;payloads.push(args[3]);if(scenario==='late')await new Promise(resolve=>release=resolve);if(scenario==='stale')throw new VerificationError('STALE_REVISION','Concurrent update');const result=await real.decide(...args);if(scenario==='refresh')failRead=true;if(scenario==='uncertain')throw Error('Lost receipt');return result}};
const root=createRoot(document.getElementById('root'));let active=true;
window.harness={store,adapter,payloads,get writes(){return writes},recover(){failRead=false},async bump(){const r=(await real.list(new AbortController().signal)).requests.find(r=>r.status==='pending');return real.decide('g',r.krId,r.id,makeInput(r,'rejected','Concurrent reviewer'))},changeIdentity(){active=false;store.setContext('another',owner);root.render(React.createElement(Verification,{identityKey:'another',employeeId:owner.employee.id,adapter:store.verificationAdapterForContext(),isCurrent:()=>true}));release?.();}};
const current=()=>active;
function App(){const revision=React.useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);return React.createElement(Verification,{identityKey:'fixed',employeeId:c.actor.employee.id,adapter,refreshKey:revision,isCurrent:current});}
root.render(React.createElement(App));`;
const setupEnd = prior.indexOf("  // Ordinary Next routes");
const checks = `
  await command("Page.navigate",{url:base+'/login'});await waitText('Sign');
  for(const role of ['employee','department_manager','tech_lead','hr']){
    await authenticate(role);await command('Page.navigate',{url:base+'/employee/goals/verification'});await waitText('Verification is unavailable for your account.');
    if(role!=='employee')assert.equal(await evaluate("document.querySelectorAll('a[href=\\\"/employee/goals/verification\\\"]').length"),1);
    else {await click('My Goals');await waitText('No personally owned Goals yet.');await click('Verification');await waitText('Verification is unavailable for your account.');}
    if(role==='hr')assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"),'rgb(255, 255, 255)');
    await checkLabels();
  }
  await evaluate("sessionStorage.removeItem('performance_platform_token');sessionStorage.removeItem('performance_platform_user');window.dispatchEvent(new Event('performance-auth-change'))");await until(()=>evaluate("location.pathname==='/login'"),'logout guard');
  async function scenario(name){await command('Page.navigate',{url:harnessURL+'/?scenario='+name});await waitText('Achievement Verification');if(!['loading','error'].includes(name))await waitText(name==='empty'?'No authorized verification submissions.':'Submitted actual');}
  async function confirm(){await evaluate("document.querySelector('[name=confirmed]').click()");}
  async function doubleSubmit(){await evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Record decision');b.click();b.click()})()");}
  await scenario('accept');await viewport(1440);await checkLabels();await screenshot('inbox-desktop');
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[aria-label=\\\"Verification summary\\\"] strong')).map(e=>e.textContent)"),['1','1','0']);
  await fill('verificationSearch','no such Goal');await waitText('No matching submissions.');assert.equal(await evaluate("document.querySelector('[aria-label=\\\"Verification summary\\\"] strong').textContent"),'1');
  await fill('verificationSearch','Employee A');await choose('verificationPlan','p');await click('Review submission');await waitText('EXACT SUBMITTED MEASUREMENT');await checkLabels();
  assert.match(await text(),/Correction of record record-1/);assert.equal(await evaluate("document.querySelector('a[target=\\\"_blank\\\"]').rel"),'noopener noreferrer');
  await click('Record decision');await waitText('Confirm review of this exact submission');assert.equal(await evaluate('harness.writes'),0);await confirm();await screenshot('review-desktop');
  for(const width of [1600,1440,768,390,320])await viewport(width);await screenshot('review-mobile');await viewport(1440);
  await doubleSubmit();await waitText('Decision saved: accepted.');await waitText('View decision');assert.equal(await evaluate('harness.writes'),1);
  assert.deepEqual(await evaluate('Object.keys(harness.payloads[0]).sort()'),['confirmed','decision','expectedApprovalRevision','expectedCheckInRevision','expectedSequence','expectedVersion','reason']);
  assert.deepEqual(await evaluate("harness.adapter.list(new AbortController().signal).then(w=>w.requests.map(r=>[r.sequence,r.actual,r.status,r.verifiedProgress]))"),[[1,6,'accepted',40],[2,8,'accepted',40]]);
  await click('View decision');await waitText('Independent reviewer');await screenshot('history-desktop');await click('Close review');
  await scenario('reject');await click('Review submission');await choose('decision','rejected');await confirm();await click('Record decision');await waitText('A rejection reason is required');
  await fill('reason','Evidence does not establish all eight APIs.');assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"),false);await confirm();await screenshot('reject-desktop');await doubleSubmit();await waitText('Decision saved: rejected.');
  assert.deepEqual(await evaluate("harness.adapter.list(new AbortController().signal).then(w=>w.requests.map(r=>[r.actual,r.status,r.reportedProgress,r.verifiedProgress]))"),[[6,'accepted',30,30],[8,'rejected',30,30]]);
  await scenario('baseline');await click('Review submission');await choose('decision','rejected');await fill('reason','Missing adequate evidence');await confirm();await click('Record decision');await waitText('Unverified');
  await scenario('unsafe');await click('Review submission');await waitText('Unsafe historical link');assert.equal(await evaluate("document.querySelectorAll('a[href^=\\\"javascript:\\\"]').length"),0);await confirm();await click('Record decision');await waitText('Acceptance requires');
  await choose('decision','rejected');await fill('reason','Unsafe evidence');await confirm();await click('Record decision');await waitText('Decision saved: rejected.');
  for(const name of ['owner','delegate','locked','unknown']){await scenario(name);await click('Review submission');assert.equal(await evaluate("!!document.querySelector('[name=decision]')"),false);}
  await scenario('milestone');await click('Review submission');await waitText('Measurement: milestone');await confirm();await click('Record decision');await waitText('Decision saved: accepted.');
  await scenario('decrease');await click('Review submission');await waitText('Measurement: decrease');await confirm();await click('Record decision');await waitText('Decision saved: accepted.');
  for(const name of ['refresh','uncertain','stale']){
    await scenario(name);await click('Review submission');await confirm();await doubleSubmit();
    if(name==='refresh'){await waitText('Refresh failed; retry the refresh only');await evaluate('harness.recover()');await click('Refresh saved decision');await waitText('View decision');}
    else {await waitText(name==='uncertain'?'Decision outcome is uncertain.':'Decision was rejected.');assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"),false);acceptDialogs=true;await click('Reload history');acceptDialogs=false;await waitText('View decision');}
    assert.equal(await evaluate('harness.writes'),1);
  }
  await scenario('accept');await click('Review submission');await confirm();await evaluate('harness.bump()');await waitText('fresh confirmation is required.');assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Record decision').disabled"),true);
  await scenario('late');await click('Review submission');await confirm();await click('Record decision');await evaluate('harness.changeIdentity()');await waitText('No matching submissions.');assert.doesNotMatch(await text(),/Decision saved:|Original submitted evidence|eight APIs passed/);
  await scenario('empty');await waitText('No authorized verification submissions.');await scenario('error');await waitText('Unable to load authorized verification records.');await scenario('loading');await waitText('Loading authorized verification records');
  assert.deepEqual(errors,[],'No browser exceptions');assert.deepEqual(requests.filter(u=>/\\/api\\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(u)),[],'No live Goal/org requests');
  console.log('PASS UI11: actual Next route/four-role shells/auth; actual React inbox/counts/search/Plan/review/accept/reject/history/evidence/correction/Unverified; four guards, duplicate locks, stale/uncertain writes, refresh-only recovery, identity isolation, null/empty/error/loading, milestone/decrease, labels and responsive 1600/1440/768/390/320; no live API calls or exceptions.');
`;
let runner = prior.slice(0, prior.indexOf("const fixtureFile =")) + `const entry=${JSON.stringify(entry)};\n` + prior.slice(prior.indexOf('await fs.writeFile(path.join(harnessSource, "entry.js"), entry);'), setupEnd) + checks + prior.slice(prior.indexOf("} catch (error) {\n  try { await screenshot"));
runner = runner.replaceAll("ui10", "ui11").replaceAll("UI10", "UI11");
runner = runner.replace('console.error((await text()).slice(0, 6500));', 'console.error((await text()).slice(0, 6500)); console.error(errors);');
const out = path.resolve("build/ui11-browser-runner.mjs"); await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, runner);
await import(pathToFileURL(out).href);
