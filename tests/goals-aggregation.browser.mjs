import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
// Reuse the existing real-component bundle/CDP runner; no test routes or identity controls ship.
const prior = (await fs.readFile("tests/goals-check-ins.browser.mjs", "utf8")).replaceAll("\r\n", "\n");
const source = await fs.readFile("tests/goals-aggregation.test.mjs", "utf8");
const fixture = source.slice(source.indexOf("const owner ="), source.indexOf("function body("));
const entry = `
const React=require('react'),{createRoot}=require('react-dom/client');
const {createPrototypePlanStore}=require('./prototype-plans'),{saveAggregation}=require('./prototype-aggregation'),{mutateApproval}=require('./prototype-approvals');
const {AggregationError}=require('./aggregation.types');
const Aggregation=require('./aggregation-configuration').default,Details=require('./goal-details').default,Approvals=require('./goal-approvals').default,MyGoals=require('./my-goals').default;
const {useGoalApprovals}=require('./use-goal-approvals'),ApprovalActions=require('./goal-approval-actions').default;
${fixture}
const scenario=new URLSearchParams(location.search).get('scenario')||'editable';let c=context();
if(scenario==='no-krs'||scenario==='review')c.goals[0].keyResults=[];
if(scenario==='cancelled'){c.goals[0].aggregationConfiguration=structuredClone(blended);c.goals[0].aggregationMode='blended';c.goals[0].status='active';c.goals[0].approval='approved';c.goals[2].status='cancelled';}
if(scenario==='unknown'){c.goals[0].aggregationMode='blended';}
if(scenario==='unavailable')c.goals[1].verifiedProgress=null;
if(['pending','approved'].includes(scenario))c.goals[0].approval=scenario;
if(['closed','archived'].includes(scenario))c.plans[0].status=scenario;
if(scenario==='individual')c.goals[0].scope='individual';
if(scenario==='hidden'){c.actor={...owner,role:'employee'};c.goals[0].aggregationMode='children_only';c.goals[0].aggregationConfiguration=structuredClone(childOnly);c.goals[2].ownerId='private-owner';c.aggregationPolicy.grants=c.aggregationPolicy.grants.filter(g=>!(g.goalId==='b'&&g.employeeId===owner.employee.id));}
if(scenario==='review'){
 const next=saveAggregation(c,'g',{configuration:childOnly,reason:'Explicit team contributions',confirmed:true,expectedVersion:3,expectedApprovalRevision:0,expectedCheckInRevision:0});c.goals=next.goals;
 const submitted=mutateApproval({...c.approvals,goals:c.goals,plans:c.plans,actor:owner,aggregationPolicy:c.aggregationPolicy},'g','submit',{expectedVersion:4,expectedApprovalRevision:1},()=> 'submitted','2027-03-15T08:00:00Z');c.goals=submitted.goals;c.approvals.state=submitted.state;c.actor=reviewer;
}
const store=createPrototypePlanStore(c.plans,{objectives:c.goals,approvalState:c.approvals.state,approvalPolicy:c.approvals.policy,checkInState:c.state,aggregationPolicy:c.aggregationPolicy,businessNow:()=>c.now});store.setContext('fixed-aggregation',c.actor);
const real=store.aggregationAdapterForContext(),detail=store.detailAdapterForContext(),approval=store.approvalAdapterForContext(),mine=store.myGoalsAdapterForContext();
let writes=0,failRead=false,active=true,release;const payloads=[];
const adapter={async get(...args){if(failRead||scenario==='error')throw Error('Retrieval failed');if(scenario==='loading')await new Promise(()=>{});return real.get(...args)},async save(...args){writes++;payloads.push(args[1]);if(scenario==='late')await new Promise(r=>release=r);if(scenario==='stale')throw new AggregationError('STALE_REVISION','Concurrent edit');const receipt=await real.save(...args);if(scenario==='refresh')failRead=true;if(scenario==='uncertain')throw Error('Lost receipt');return receipt}};
const root=createRoot(document.getElementById('root')),current=()=>active;
window.harness={store,adapter,payloads,get writes(){return writes},recover(){failRead=false},async bump(){return real.save('g',{configuration:childOnly,reason:'Concurrent save',confirmed:true,expectedVersion:3,expectedApprovalRevision:0,expectedCheckInRevision:0})},changeIdentity(){active=false;store.setContext('other-user',reviewer);root.render(React.createElement(Aggregation,{identityKey:'another',goalId:'g',adapter:store.aggregationAdapterForContext(),isCurrent:()=>true,onBack(){}}));release?.();}};
function App(){const revision=React.useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot),[view,setView]=React.useState(scenario==='review'?'approvals':'configuration');const approvals=useGoalApprovals(approval,c.actor.employee.id,revision,current);
 if(view==='details')return React.createElement(Details,{goalId:'g',identityKey:'fixed',adapter:detail,refreshKey:revision,isCurrent:current,onBack:()=>setView('mine'),onConfigureAggregation:()=>setView('configuration'),approvalActions:g=>React.createElement(ApprovalActions,{version:g.version,row:approvals.data?.myGoals.find(x=>x.id===g.id),controller:approvals,onReview:()=>setView('approvals')})});
 if(view==='approvals')return React.createElement(Approvals,{adapter:approval,employeeId:c.actor.employee.id,identityKey:'fixed',refreshKey:revision,isCurrent:current,onViewGoal:()=>setView('details'),onMyGoals:()=>setView('mine')});
 if(view==='mine')return React.createElement(MyGoals,{adapter:mine,employeeId:c.actor.employee.id,identityKey:'fixed',refreshKey:revision,onView:()=>setView('details'),detailsReady:true});
 return React.createElement(Aggregation,{goalId:'g',identityKey:'fixed',adapter,refreshKey:revision,isCurrent:current,onBack:()=>setView('details')});}
root.render(React.createElement(App));`;
const checks = `
  await command('Page.navigate',{url:base+'/login'});await waitText('Sign');await authenticate('hr');await command('Page.navigate',{url:base+'/hr/goals/objectives/individual'});await waitText('Goal progress');await click('View Aggregation');await waitText('Configure Aggregation');await waitText('read-only');assert.equal(await evaluate('location.pathname'),'/hr/goals/objectives/individual/aggregation');assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"),'rgb(255, 255, 255)');await click('← Goal Details');await waitText('Goal progress');
  for(const role of ['employee','department_manager','tech_lead']){await authenticate(role);await command('Page.navigate',{url:base+'/employee/goals/objectives/individual/aggregation'});await waitText('Aggregation configuration is unavailable.');assert.equal(await evaluate('location.pathname'),'/employee/goals/objectives/individual/aggregation');}
  await evaluate("sessionStorage.removeItem('performance_platform_token');sessionStorage.removeItem('performance_platform_user');window.dispatchEvent(new Event('performance-auth-change'))");await until(()=>evaluate("location.pathname==='/login'"),'logout');
  async function scenario(name){acceptDialogs=true;await command('Page.navigate',{url:harnessURL+'/?scenario='+name});await waitText(name==='review'?'Goal Approvals':'Configure Aggregation');if(!['loading','error','review'].includes(name))await waitText('Current:');acceptDialogs=false;}
  async function mode(value){await evaluate("document.querySelector('[name=mode][value="+value+"]').click()");}
  async function toggle(name){await evaluate("document.querySelector('[name="+name+"]').click()");}
  async function weights(){await mode('children_only');await toggle('child-a');await toggle('child-b');await fill('weight-a','60');await fill('weight-b','40');}
  async function confirm(){await toggle('confirmed');}
  async function doubleSave(){await evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save draft configuration');b.click();b.click()})()");}
  await scenario('editable');await viewport(1440);await checkLabels();await screenshot('own-desktop');await weights();await waitText('68%');await waitText('52%');await checkLabels();await screenshot('children-desktop');
  assert.equal(await evaluate("Array.from(document.querySelectorAll('input[type=checkbox][name^=child-]')).filter(x=>x.checked).length"),2);
  await fill('weight-a','60.001');await waitText('Invalid');await fill('weight-a','60');await mode('blended');await fill('ownShare','40');await waitText('40.8%');await screenshot('blended-desktop');
  await fill('reason','Use explicit child contribution rules');await confirm();await fill('weight-a','59');assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"),false);await fill('weight-a','60');await confirm();
  for(const width of [1600,1440,768,390,320])await viewport(width);await screenshot('blended-mobile');await viewport(1440);await doubleSave();await waitText('Draft configuration saved');assert.equal(await evaluate('harness.writes'),1);
  assert.deepEqual(await evaluate('Object.keys(harness.payloads[0]).sort()'),['configuration','confirmed','expectedApprovalRevision','expectedCheckInRevision','expectedVersion','reason']);
  assert.deepEqual(await evaluate("harness.store.getObjectives().find(g=>g.id==='g')&&[harness.store.getObjectives().find(g=>g.id==='g').version,harness.store.getObjectives().find(g=>g.id==='g').reportedProgress,harness.store.getObjectives().find(g=>g.id==='g').verifiedProgress]"),[4,0,null]);
  await click('Back to Goal Details');await waitText('Goal progress');await waitText('Blended');await click('Configure Aggregation');await waitText('Current: Blended Aggregation');
  await scenario('no-krs');await weights();await fill('reason','Child outcomes define this Goal');await confirm();await click('Save draft configuration');await waitText('Draft configuration saved');await click('Back to Goal Details');await waitText('No Key Results available');acceptDialogs=true;await click('Submit for approval');await waitText('Pending');acceptDialogs=false;
  await scenario('review');await click('Review submission');await waitText('Submitted contribution rules');await waitText('Backend outcome');await waitText('60%');await waitText('Children only');await waitText('No own Key Results');await screenshot('approval-snapshot');
  await scenario('cancelled');await waitText('Cancelled contributor: zero contribution.');assert.equal(await evaluate("document.querySelector('[name=weight-b]').value"),'40');assert.equal(await evaluate("document.querySelector('[name=weight-b]').disabled"),true);await screenshot('cancelled-desktop');
  for(const name of ['pending','approved','closed','archived','unknown','individual','hidden']){await scenario(name);if(name==='individual')assert.equal(await evaluate("document.querySelector('[name=mode][value=children_only]').disabled"),true);else assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);if(name==='hidden')assert.doesNotMatch(await text(),/Frontend outcome/);}
  await scenario('unavailable');await weights();await waitText('Unavailable');assert.equal(await evaluate("document.querySelector('[aria-label=\\\"Proposed Goal preview: verified\\\"]')===null"),true);
  for(const name of ['refresh','uncertain','stale']){await scenario(name);await weights();await fill('reason','Explicit reviewed draft rules');await confirm();await doubleSave();
    if(name==='refresh'){await waitText('retry the refresh only');await evaluate('harness.recover()');await click('Refresh saved configuration');await waitText('Back to Goal Details');}
    else {await waitText(name==='uncertain'?'Save outcome is uncertain.':'Save rejected.');assert.equal(await evaluate("document.querySelector('[name=reason]').value"),'Explicit reviewed draft rules');await click('Reload and reconcile');await waitText('Current:');assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"),false);}
    assert.equal(await evaluate('harness.writes'),1);
  }
  await scenario('editable');await weights();await fill('reason','Captured form reason');await confirm();await evaluate('harness.bump()');await waitText('contributors or permissions changed');assert.equal(await evaluate("document.querySelector('[name=reason]').value"),'Captured form reason');assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"),true);
  await scenario('late');await weights();await fill('reason','Private unsaved reason');await confirm();await click('Save draft configuration');await evaluate('harness.changeIdentity()');await waitText('Configuration changes are not authorized');assert.doesNotMatch(await text(),/Private unsaved reason|Draft configuration saved/);
  await scenario('error');await waitText('Aggregation configuration is unavailable.');await scenario('loading');await waitText('Loading aggregation configuration');
  assert.deepEqual(errors,[],'No browser exceptions');assert.deepEqual(requests.filter(u=>/\\/api\\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(u)),[],'No live Goal/org API');
  console.log('PASS UI12: actual Next contextual routes/auth/Details navigation; actual React own/children/blended, positive exact weights/shares, preview/unavailable/cancelled states, immutable UI09 children-only snapshot, draft version/progress preservation, duplicate/stale/uncertain writes, refresh-only recovery, identity isolation, labels and responsive 1600/1440/768/390/320; zero live API calls or exceptions.');
`;
let runner = prior.slice(0, prior.indexOf("const fixtureFile =")) + `const entry=${JSON.stringify(entry)};\n` + prior.slice(prior.indexOf('await fs.writeFile(path.join(harnessSource, "entry.js"), entry);'), prior.indexOf("  // Ordinary Next routes")) + checks + prior.slice(prior.indexOf("} catch (error) {\n  try { await screenshot"));
runner = runner.replaceAll("ui10", "ui12").replaceAll("UI10", "UI12").replace('console.error((await text()).slice(0, 6500));', 'console.error((await text()).slice(0, 6500)); console.error(errors);');
const out = path.resolve("build/ui12-browser-runner.mjs"); await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, runner); await import(pathToFileURL(out).href);
