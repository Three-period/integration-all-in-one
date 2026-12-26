// Exercise the four enabled-test combinations through UI, on a fresh isolated origin.
import assert from 'node:assert/strict';
import {openPage, loginAs, snapshot} from './browser.mjs';
import {runStep, scenarios} from './scenarios.mjs';
const {page,browser,fresh,settle,errors}=await openPage(process.argv.at(-1));
const stage = name => ({sel:`[data-action=lifecycle-stage][data-stage=${name}]`});
const step=async s=>{
  assert.equal(await page.evaluate(s.login?loginAs:runStep,s.login||s),'ok',JSON.stringify(s));
  await settle();
  if(s.toast) assert.ok((await page.evaluate(snapshot)).toasts.some(t=>t.includes(s.toast)),JSON.stringify(s));
};
const click=sel=>step({sel});
const store=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rd-platform:workflow:v1:'+new URL('.',document.baseURI).pathname)));
const stateFor=async()=>{const s=await store();return {reports:s.records.v54Reports.thermal,anchor:s.versionAnchorStore.thermal,requests:s.approvalRequests.filter(r=>r.projectId==='thermal'&&r.stage==='testing')}};
const sourceScenario=scenarios.find(s=>s.name==='紧急临时下发无需审批，补 ECN 后归档发布').steps;
const handoff=sourceScenario.slice(0,sourceScenario.findIndex(s=>s.login==='qa'));
const kinds=['smoke','single','long'];
try{
  for(const [single,long,origin] of [[false,false,'smoke'],[true,false,'single'],[false,true,'long'],[true,true,'long']]){
    await fresh();
    await step({login:'pjm'});await step({nav:'project-basic'});await click('[data-wf=edit-basic]');
    await step({select:{'[data-v47-field=needsSingleTest]':single?'是':'否','[data-v47-field=needsLongTest]':long?'是':'否'}});
    await click('[data-v47=save-basic]');
    const config=(await store()).projects.thermal;
    assert.equal(config.needsSingleTest,single?'是':'否');assert.equal(config.needsLongTest,long?'是':'否');
    for(const s of handoff) await step(s);
    await step({login:'qa'});await step({nav:'project-lifecycle'});await step(stage('testing'));
    const enabled=kinds.filter(k=>k==='smoke'||k==='single'&&single||k==='long'&&long);
    for(const kind of enabled){
      await click(`[data-testing-section=${kind}]`);await click('[data-v54-report=new]');await click('[data-v54-report=submit]');
    }
    // Use the shared gate from a different tab; origin must remain the actual terminal report.
    await click('[data-testing-section=smoke]');
    await step({sel:'[data-approval-action=submit][data-stage=testing]',toast:'已提交测试审核'});
    const pending=await stateFor();
    const request=pending.requests.at(-1);
    assert.equal(request.deliverable.source.kind,origin);
    const ids=request.deliverable.reportIds;
    const returnedId=request.deliverable.source.reportId;
    assert.equal(ids.length,enabled.length);
    await step({login:'testlead'});await step({nav:'dashboard'});
    await click('.approval-widget [data-approval-action=goto]');
    assert.ok(await page.$(`[data-testing-section=${origin}].active`));
    assert.equal(await page.$eval('#drawerBody [data-approval-report][open]',e=>e.dataset.approvalReport),returnedId);
    await click('#drawerFoot [data-approval-action=decide][data-decision=reject]');
    await step({fill:{'[data-approval-comment]':'补充当前报告验证记录'}});
    await step({sel:'[data-approval-action=confirm]',toast:'测试审核已退回'});
    const rejected=await stateFor();
    assert.equal(rejected.anchor.handoffCommit,pending.anchor.handoffCommit);
    assert.equal(rejected.anchor.testReview.status,'已退回');
    assert.deepEqual(rejected.anchor.testReview.source,request.deliverable.source);
    for(const kind of enabled){
      const report=rejected.reports[kind].rows.find(r=>ids.includes(r.id));
      assert.equal(report.status,kind===origin?'已退回':'待评审',kind);
    }
    await step({login:'qa'});await step({nav:'project-lifecycle'});await step(stage('testing'));
    await click('[data-approval-action=return-to]');
    assert.ok(await page.$(`[data-testing-section=${origin}].active`));
    assert.ok(await page.$('[data-approval-action=submit][data-stage=testing][disabled]'));
    await step(stage('planning'));
    assert.equal((await page.$$('[data-flow-return-to]')).length,3);
    assert.ok(await page.$(`[data-flow-return-to=${origin}].is-returned`));
    for(const kind of kinds) {
      const skipped=await page.$(`[data-flow-return-to=${kind}].is-skipped`);
      assert.equal(Boolean(skipped),!enabled.includes(kind));
    }
    await click(`.fd-node[data-flow-stage=${origin}-report].kind-content`);
    assert.ok(await page.$(`[data-testing-section=${origin}].active`));
    await click(`[data-v54-report=open][data-id="${returnedId}"]`);
    await click('[data-v54-report=submit]');
    await step({sel:'[data-approval-action=submit][data-stage=testing]',toast:'已提交测试审核'});
    await step({login:'testlead'});await step({nav:'dashboard'});
    await click('.approval-widget [data-approval-action=goto]');
    await click('#drawerFoot [data-approval-action=decide][data-decision=approve]');
    await step({sel:'[data-approval-action=confirm]',toast:'测试审核已通过'});
    const accepted=await stateFor();
    assert.equal(accepted.anchor.testReview.status,'审核通过');
    assert.equal(accepted.anchor.testReview.commit,pending.anchor.handoffCommit);
    assert.equal(accepted.anchor.testReview.reports.length,enabled.length);
    assert.equal(accepted.anchor.systemTestReview,null);
    for(const kind of enabled)assert.equal(accepted.reports[kind].rows.find(r=>ids.includes(r.id)).status,'审核通过');
    console.log('PASS', {single,long,origin,reportCount:ids.length});
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
