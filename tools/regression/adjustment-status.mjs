/** Regression: workflow status cannot be assigned in the adjustment forms. */
import assert from 'node:assert/strict';
import { openPage, loginAs, tick, snapshot } from './browser.mjs';
import { runStep, scenarios } from './scenarios.mjs';
const { browser, page, fresh, settle, errors } = await openPage(process.argv[2]);
const step = async (s) => {
  await tick(page);
  assert.equal(await page.evaluate(s.login ? loginAs : runStep, s.login || s), 'ok', JSON.stringify(s));
  await settle();
  if (s.toast) assert.ok((await page.evaluate(snapshot)).toasts.some((t) => t.includes(s.toast)), s.toast);
};
const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname)));
try {
  await fresh();
  await step({login:'pjm'});
  await step({nav:'project-adjustment'});
  for (const [kind,tab,field] of [['change','changes','changeRecords'],['risk','risks','riskRecords'],['bug','defects','bugRecords']]) {
    await step({sel:'[data-action=adjust-tab][data-tab='+tab+']'});
    await step({absent:'[data-'+kind+'-inline]'});
    const original = await page.$$eval('.'+kind+'-table tbody tr', rows => rows.map(row => row.cells[6].innerText));
    assert.ok(original.length);
    await step({sel:'[data-'+kind+'-page-action=filters]'});
    await step({check:'[data-'+kind+'-filter=status]'});
    await step({sel:'[data-'+kind+'-page-action=reset]'});
    await step({sel:'[data-'+kind+'-page-action=create]'});
    await step({absent:'#drawerBody [data-'+kind+'-input=status]'});
    if (kind !== 'bug') await step({check:'#drawerFoot button[disabled]'});
    else await step({absent:'#drawerFoot [data-bug-drawer-action=verify], #drawerFoot [data-bug-drawer-action=close-bug]'});
    await step({fill:{['[data-'+kind+'-input=name]']:'状态冻结验收 '+kind}});
    // Even a stale status field appearing in a form must not be collected.
    await page.evaluate(({kind}) => {
      const input = document.createElement('input');
      input.setAttribute('data-'+kind+'-input','status'); input.value='已完成';
      document.querySelector('#drawerBody').append(input);
    },{kind});
    await step({sel:'[data-'+kind+'-drawer-action=save]'});
    const record=(await store()).records[field].find(r=>r.name==='状态冻结验收 '+kind);
    assert.equal(record.status,'待开始',kind);
    const statuses=await page.$$eval('.'+kind+'-table tbody tr',rows=>rows.map(row=>row.cells[6].innerText));
    assert.deepEqual(statuses.slice(1),original);
    const id=record.id;
    await step({sel:'button[data-'+kind+'-page-action=open][data-'+kind+'-id="'+id+'"]'});
    await step({absent:'#drawerBody [data-'+kind+'-input=status]'});
    await step({sel:'[data-'+kind+'-drawer-action=cancel]'});
    console.log('PASS frozen status '+kind);
  }
  await fresh();
  const flow=scenarios.find(s=>s.name==='测试退回、修复送检、回归失败与同一缺陷关闭');
  const seen=new Set();
  for(const s of flow.steps) {
    await step(s);
    const feedback=(await store())?.records?.bugRecords?.filter(r=>r.testFeedback)||[];
    for(const r of feedback) seen.add(r.status);
    if(s.sel==='[data-testing-page-action=create-defect]') {
      await step({absent:'#drawerBody [data-testing-defect-input=status]'});
      await step({absent:'#drawerFoot [data-testing-drawer-action=submit-defect]'});
    }
  }
  for(const expected of ['待整改','待检视','待回归验证','已关闭']) assert.ok(seen.has(expected),expected);
  const records=(await store()).records.bugRecords.filter(r=>r.testFeedback);
  assert.equal(records.length,1); assert.equal(records[0].status,'已关闭');
  assert.equal(records[0].testFeedback.rounds.length,2);
  await step({sel:'[data-action=close-drawer]'});
  await step({nav:'project-adjustment'});
  await step({sel:'[data-action=adjust-tab][data-tab=defects]'});
  await step({contains:['tr[data-bug-id="'+records[0].id+'"] td:nth-child(7)','已关闭']});
  await step({sel:'button[data-bug-page-action=open][data-bug-id="'+records[0].id+'"]'});
  await step({contains:['#drawerBody','已关闭']});
  assert.deepEqual(errors,[]);
  console.log('PASS two-round defect workflow, matching closed status in adjustment');
} finally { await browser.close(); }
