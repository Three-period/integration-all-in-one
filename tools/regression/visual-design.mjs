// Approved Scheme A: verify computed tokens, shared components and every account's navigation.
import assert from 'node:assert/strict';
import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';
const { page, browser, errors, settle, fresh } = await openPage(process.argv.at(-1));
const step = async (s) => {
  const result = await page.evaluate(s.login ? loginAs : runStep, s.login || s);
  await settle();
  assert.equal(result, 'ok', JSON.stringify(s));
};
let checks = 0;
const measure = (sel) => page.$eval(sel, e => {
  const c = getComputedStyle(e);
  return [c.color,c.backgroundColor,c.fontSize,c.fontWeight,c.borderRadius];
});
try {
  await fresh();
  await page.setViewport({width:1421,height:941});
  const accounts = await page.$$eval('[data-demo-account]', e=>e.map(x=>x.dataset.demoAccount));
  assert.deepEqual(await page.$eval('.login-submit', e=>[getComputedStyle(e).fontSize,e.offsetHeight,getComputedStyle(e).backgroundColor]), ['14px',44,'rgb(1, 52, 146)']);
  assert.equal(await page.$eval('.login-intro-content h2',e=>getComputedStyle(e).fontSize),'32px');
  for (const account of accounts) {
    await step({login:account});
    const views = await page.$$eval('#sidebar [data-nav]',els=>els.map(e=>e.dataset.nav));
    // Directly traverse the accessible primary modules plus project views.
    for(const nav of new Set([...views,'project-basic','project-overview','project-lifecycle','project-adjustment'])) {
      await step({nav});
      const snapshot = await page.evaluate(()=>{
        const app=document.querySelector('#appView');
        return [app.innerText.trim().length, app.scrollWidth-app.clientWidth,
          getComputedStyle(document.querySelector('.sidebar')).backgroundColor];
      });
      assert.ok(snapshot[0]>0 && snapshot[1]<=1, JSON.stringify([account,nav,snapshot]));
      assert.equal(snapshot[2],'rgb(247, 249, 252)');
      checks++;
    }
  }
  await step({login:'pjm'});
  await step({nav:'project-basic'});
  assert.deepEqual((await measure('.project-banner')).slice(1,2),['rgb(1, 52, 146)']);
  assert.equal((await measure('#member-heading'))[2],'14px');
  assert.equal((await measure('#member-heading'))[3],'600');
  await step({sel:'.form-foot [data-wf=edit-basic]'});
  assert.deepEqual((await measure('.form-foot .btn.primary')).slice(1),['rgb(1, 52, 146)','14px','500','4px']);
  await step({nav:'dashboard'});
  await step({sel:'[data-action=workbench-tab][data-tab=docs]'});
  await step({sel:'[data-action=open-doc]'});
  await page.evaluate(async()=>{ await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished)); });
  const full = await page.$('#drawer.show .document-full');
  assert.ok(full);
  await page.$eval('#drawer.show .document-full',b=>b.click()); await settle();
  assert.ok(await page.$('#drawer.wf-full'));
  await page.keyboard.press('Escape'); await settle();
  assert.ok(await page.$('#drawer.show:not(.wf-full)'));
  assert.deepEqual(errors,[]);
  console.log('PASS', accounts.length,'accounts;',checks,'view checks; login, project banner, form typography, buttons and document fullscreen.');
} finally { await browser.close(); }
