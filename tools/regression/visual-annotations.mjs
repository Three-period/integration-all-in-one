// 五条方案 A 验收批注：实际渲染、功能筛选、权限入口与不同屏宽检查。
import assert from 'node:assert/strict';
import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';
const { page, browser, errors, settle, fresh } = await openPage(process.argv.at(-1));
const step = async s => {
  assert.equal(await page.evaluate(s.login ? loginAs : runStep, s.login || s), 'ok', JSON.stringify(s));
  await settle();
};
const click = sel => step({sel});
const status = 'select[aria-label="项目状态"]';
const week = '[data-wf=portfolio-period][data-key=week]';
const month = '[data-wf=portfolio-period][data-key=month]';
const selected = sel => page.$eval(sel,e=>e.getAttribute('aria-pressed'));
const names = () => page.$$eval('[data-list=portfolio] tbody tr td[data-action=open-project]',els=>els.map(e=>e.innerText));
try {
  await fresh();
  await page.setViewport({width:1774,height:941});
  // Fix the application clock to the gateway project's planned deadline week.
  await page.evaluate(()=>{window.__regressionTick=(Date.parse('2026-07-27T12:00:00Z')-1767225600000)/60000;});
  await step({login:'director'});
  await step({nav:'portfolio'});
  assert.deepEqual(await page.$$eval(status+' option', els=>els.map(e=>e.textContent)), ['全部','待开始','未完成','进行中','即将逾期','已逾期']);
  assert.deepEqual(await page.$eval('.wf-portfolio .toolbar',e=>[...e.children].slice(0,4).map(x=>x.getAttribute('aria-label')||x.textContent.trim())),['项目名称或编号','本周','本月','项目状态']);
  const all=await names();
  assert.ok(all.length>=2, JSON.stringify(all));
  await click(week);
  assert.equal(await selected(week),'true');
  const weekly=await names();
  assert.ok(weekly.length===1 && weekly[0].includes('边缘计算网关'), JSON.stringify(weekly));
  await page.select(status,'已逾期'); await settle();
  assert.equal(await selected(week),'true');
  assert.deepEqual(await names(),weekly);
  await click(month);
  assert.equal(await selected(week),'false');
  assert.equal(await selected(month),'true');
  assert.deepEqual(await names(),weekly);
  await click('[data-action=toggle-project-view]');
  assert.equal((await page.$$('.project-card')).length,1);
  await click('[data-wf=clear-projects]');
  assert.equal(await selected(month),'false');
  assert.equal(await page.$eval(status,e=>e.value),'全部');
  await click('[data-action=toggle-project-view]');
  assert.deepEqual(await names(),all);
  await page.select(status,'待开始');await settle();
  assert.equal((await names()).length,0);
  await click('[data-wf=clear-projects]');
  await page.type('.wf-portfolio .search-input','网关');
  await page.click(week);await settle();
  assert.equal(await selected(week),'true','输入搜索后首次点击周期筛选');
  assert.deepEqual(await names(),weekly);
  await click('[data-wf=clear-projects]');
  await step({nav:'project-lifecycle'});
  assert.deepEqual(await page.$eval('.fd-section',e=>[getComputedStyle(e).fill,getComputedStyle(e).stroke]),['rgb(255, 255, 255)','rgb(220, 227, 236)']);
  assert.equal(await page.$eval('.fd-node.kind-content.is-done .fd-circle',e=>getComputedStyle(e).fill),'rgb(1, 52, 146)');
  assert.equal(await page.$eval('.fd-node.kind-approval.is-done .fd-circle',e=>getComputedStyle(e).fill),'rgb(180, 35, 24)');
  await step({login:'director'});
  await page.evaluate(()=>{const group=document.querySelector('[data-nav-group=ops]');if(group && group.getAttribute('aria-expanded')==='false')group.click();});await settle();
  for(const width of [1774,1421,1024,390]){
    await page.setViewport({width,height:941});
    await step({nav:'ops-resources'});
    assert.equal(await page.$('.ops2-tabs'),null);
    const geometry = await page.$eval('.resource-board',e=>{
      const a=e.querySelector('.resource-filters'),b=e.querySelector('.resource-grid');
      const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
      return [Math.abs(x.left-y.left),Math.abs(x.right-y.right),a.scrollWidth-a.clientWidth,getComputedStyle(a).paddingLeft,document.querySelector('#appView').scrollWidth-document.querySelector('#appView').clientWidth];
    });
    assert.ok(geometry[0]<=1 && geometry[1]<=1 && geometry[2]<=1 && geometry[3]==='16px' && geometry[4]<=1,JSON.stringify([width,geometry]));
    assert.equal((await page.$$('#sidebar [data-nav^="ops-"]')).length,3);
    await step({nav:'ops-projects'}); assert.equal(await page.$('.ops2-tabs'),null);
    await step({nav:'ops-review'}); assert.equal(await page.$('.ops2-tabs'),null);
  }
  await step({login:'admin'});
  await page.evaluate(()=>{const group=document.querySelector('[data-nav-group=ops]');if(group && group.getAttribute('aria-expanded')==='false')group.click();});await settle();
  await step({nav:'ops-resources'});assert.ok(await page.$('.resource-filters.card'));assert.equal(await page.$('.ops2-tabs'),null);
  assert.deepEqual(errors,[]);
  console.log('PASS 5 annotations: status and quick filters, table/card/reset, flow legend colours, resource alignment at 4 widths, sidebar-only operations, admin, no runtime errors');
}finally{await browser.close()}
