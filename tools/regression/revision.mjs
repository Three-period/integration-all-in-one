// Isolated V60 acceptance. Use a fresh origin for demo data.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';
import { ACCOUNTS } from '../../src/data/accounts.js';
const dir = process.env.OUT || '.regression/revision';
mkdirSync(dir, { recursive: true });
const { page, browser, fresh, settle, errors } = await openPage(process.argv.at(-1));
const labels = [
  '部门资源池',
  '项目资源占用',
  '人员负载总览',
  '人员效能趋势',
  '资源需求预测',
  '跨部门调配记录',
  '资源空闲度分析',
  '部门成员列表',
];
const tabs = ['项目运营看板', '资源分配看板', 'AI 检视看板'];
const managers = ['admin', 'director', 'rdlead', 'lead2', 'testlead', 'qalead'];
async function step(s) {
  assert.equal(
    await page.evaluate(s.login ? loginAs : runStep, s.login || s),
    'ok',
    JSON.stringify(s),
  );
  await settle();
  assert.deepEqual(errors, []);
}
const login = (login) => step({ login });
const nav = (nav) => step({ nav });
const click = (sel) => step({ sel });
const items = (sel) => page.$$eval(sel, (els) => els.map((el) => el.textContent.trim()));
const shot = async (n) => {
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: dir + '/' + n + '.png' });
};
async function board() {
  assert.deepEqual(await items('.resource-grid .ui-title'), labels);
  const overflow = await page.$$eval(
    '.workspace,#appView,.resource-board,.resource-card,.resource-filters,.resource-week,.resource-line',
    (els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth + 2)
        .map((el) => [el.className, el.scrollWidth - el.clientWidth]),
  );
  assert.deepEqual(overflow, []);
}
try {
  await fresh();
  for (const { username } of ACCOUNTS) {
    await login(username);
    assert.deepEqual(
      await items('[data-navigation-tabs] button'),
      ['仪表盘', '我的任务', '我的日历', '我的联系人', '我的文档'],
      username,
    );
    assert.equal(!!(await page.$('[data-nav-group=ops]')), managers.includes(username), username);
    for (const key of ['basic', 'overview', 'lifecycle', 'adjustment']) {
      await nav('project-' + key);
      const banner = await page.$$eval('.project-banner', (els) =>
        els.map((el) => [
          el.querySelector('h2').innerText,
          el.querySelector('p').innerText,
          ...Array.from(
            el.querySelectorAll('.banner-meta > div'),
            (cell) => cell.firstChild.textContent,
          ),
          el.querySelectorAll('select,button,input').length,
        ]),
      );
      assert.equal(banner.length, 1, username + ' ' + key);
      assert.deepEqual(banner[0].slice(2), ['项目负责人', '计划周期', '项目状态', 0]);
      if (key === 'basic') {
        assert.equal(
          await page.$('#team-body,.project-members,#person-add,#team-fields table'),
          null,
        );
        assert.ok(await page.$('#team-fields [data-assignment]'));
        assert.equal(!!(await page.$('[data-wf=edit-basic]')), username === 'pjm');
      }
      if (username === 'multi') await shot(username + '-' + key);
    }
    if (managers.includes(username)) {
      await nav('ops-projects');
      assert.deepEqual(await items('#sidebar [data-nav^=ops-]'), tabs);
      if (username !== 'admin') assert.deepEqual(await items('.ops2-tabs button'), tabs);
      await nav('ops-resources');
      await board();
      assert.equal(!!(await page.$('[data-resource=request]')), username !== 'admin');
      if (username === 'admin')
        assert.doesNotMatch(
          await page.$eval('.resource-board', (e) => e.innerText),
          /孙宁|赵敏|王凯/,
        );
      await nav('ops-review');
      assert.match(await page.$eval('#appView', (e) => e.innerText), /检视/);
    }
    console.log(username, 'workbench + four banners + form + dashboard access OK');
  }
  await login('director');
  await page.click('[data-nav-group=ops]');
  await nav('ops-resources');
  for (const width of [1680, 1440, 1280, 1024, 768, 390, 360]) {
    await page.setViewport({ width, height: 900 });
    await board();
    await page.$eval('.workspace', (e) => (e.scrollTop = 0));
    await shot('resources-' + width);
    await page.$eval('.resource-card:last-child', (e) => e.scrollIntoView({ block: 'end' }));
    await shot('members-' + width);
  }
  await page.setViewport({ width: 1440, height: 900 });
  await page.select('[data-res-filter=department]', '质量部');
  assert.deepEqual(await items('.resource-card:last-child tbody td:first-child'), ['赵敏']);
  await page.select('[data-res-filter=weeks]', '未来 2 周');
  assert.equal((await items('.resource-week')).length, 2);
  assert.equal((await items('.resource-card:nth-child(7) th')).length, 4);
  await page.select('[data-res-filter=load]', '可调配');
  assert.ok(await page.$('.resource-board .card'));
  await click('[data-resource=reset]');
  await board();
  await click('[data-resource=person][data-value=孙宁]');
  assert.match(await page.$eval('#drawerBody', (e) => e.innerText), /86%/);
  await click('#drawer [data-action=close-drawer]');
  await click('[data-resource=record]');
  assert.match(await page.$eval('#drawerBody', (e) => e.innerText), /陈璐/);
  await click('#drawer [data-action=close-drawer]');
  await click('[data-resource=request]');
  await step({
    fill: {
      '#allocation [name=start]': '2026-12-25',
      '#allocation [name=end]': '2026-12-22',
      '#allocation [name=reason]': '联调验收',
    },
  });
  await click('[form=allocation]');
  assert.ok(await page.$('#modalRoot.show'));
  await step({ fill: { '#allocation [name=end]': '2026-12-30' } });
  await click('[form=allocation]');
  assert.equal(await page.$('#modalRoot.show'), null);
  assert.equal((await items('.resource-card:nth-child(6) tbody tr')).length, 3);
  console.log(
    '8 sections x 7 widths, filters, member detail, transfer detail, date validation, submission OK',
  );
  await login('pjm');
  await nav('project-basic');
  await click('[data-wf=edit-basic]');
  for (const width of [1440, 1280, 768, 390, 360]) {
    await page.setViewport({ width, height: 900 });
    await page.$eval('#member-heading', (e) => e.scrollIntoView());
    await page.click('[data-picker=developer] summary');
    assert.ok(await page.$('[data-picker=developer][open]'));
    const ok = await page.$eval('[data-picker=developer] .team-choices', (e) => {
      const r = e.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1;
    });
    assert.ok(ok, 'picker ' + width);
    await shot('picker-' + width);
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.team-picker[open]'), null);
  }
  await page.setViewport({ width: 1440, height: 900 });
  const stored = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem(
            'rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname,
          ),
        ).projects.thermal,
    );
  await click('[data-v47=save-basic]');
  await click('[data-wf=edit-basic]');
  const before = await stored();
  await page.click('[data-picker=developer] summary');
  await page.click('[data-assign=developer][value=dev2]');
  await page.click('[data-primary=developer][value=multi]');
  await page.click('[data-picker=developer] summary');
  await page.click('[data-picker=rdManager] summary');
  await page.click('[data-assign=rdManager][value=lead2]');
  await page.click('[data-picker=rdManager] summary');
  assert.ok(await page.$('[data-reviewer=planning] option[value=lead2]'));
  await page.click('.team-settings summary');
  await page.select('#team-person', 'multi');
  await page.select('#team-post', 'product');
  await page.select('#team-retro', '1');
  await click('[data-v47=save-basic]');
  const after = await stored();
  const m = after.team.find((p) => p.id === 'multi');
  assert.equal(m.post, 'product');
  assert.ok(m.retro && m.primary.includes('developer'));
  assert.equal(after.team.filter((p) => p.primary.includes('developer')).length, 1);
  assert.deepEqual(m.roles, before.team.find((p) => p.id === 'multi').roles);
  assert.ok(!after.team.some((p) => p.id === 'dev2'));
  assert.ok(after.team.some((p) => p.id === 'lead2'));
  await page.reload();
  await settle();
  await nav('project-basic');
  assert.deepEqual((await stored()).team, after.team);
  await page.$eval('#member-heading', (e) => e.scrollIntoView());
  await shot('form-after-save');
  await nav('project-overview');
  await click('[data-tab=members]');
  assert.ok(await page.$('#team-body'));
  assert.match(await page.$eval('#team-body', (e) => e.innerText), /林远/);
  assert.deepEqual(errors, []);
  console.log(
    'Role selection x 5 widths, primary, post, retrospective, add/remove, reviewer candidates, persistence and overview OK',
  );
} finally {
  await browser.close();
}
