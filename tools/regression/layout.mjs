import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir = process.env.OUT || '.regression/layout';
let shots = 0;
fs.mkdirSync(dir, { recursive: true });
const { page, settle, fresh, browser, errors } = await openPage(process.argv.at(-1));
const step = async (s) => {
  const a = await page.evaluate(s.login ? loginAs : runStep, s.login || s);
  await settle();
  if (a !== 'ok') throw Error(JSON.stringify(s) + a);
};
const nav = (nav) => step({ nav }),
  login = (login) => step({ login }),
  click = (sel) => step({ sel });
const shot = async (n) => {
  await page.evaluate(() => document.querySelector('#toastRoot').replaceChildren());
  await settle();
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  await page.screenshot({ path: dir + '/' + n + '.png' });
  const result = await page.evaluate(() => {
    let el = document.querySelector('.workspace'),
      app = document.querySelector('#appView');
    return [
      el.scrollWidth - el.clientWidth,
      app.scrollWidth - app.clientWidth,
      ...Array.from(
        app.querySelectorAll('button, .card, .widget, .wf-form, .toolbar, .mini-list-row'),
      )
        .filter(
          (t) => !t.matches('.table-wrap') && t.clientWidth && t.scrollWidth > t.clientWidth + 3,
        )
        .slice(0, 5)
        .map((t) => [t.className, t.scrollWidth - t.clientWidth]),
    ];
  });
  assert.deepEqual(result, [0, 0], n + ' ' + JSON.stringify(result));
  assert.deepEqual(errors, []);
  console.log(n, 'OK');
  shots++;
};
try {
  await fresh();
  for (const width of (process.env.WIDTHS || '1440 1280 1024 390').split(' ').map(Number)) {
    await page.setViewport({ width, height: width === 390 ? 844 : 900 });
    await login('admin');
    await shot('home' + width);
    assert.equal((await page.$$('#sidebar [data-wf=config-tab]')).length, 7);
    if (await page.$(' [data-wf=skip]')) await click('[data-wf=skip]');
    for (const k of [0, 1, 2, 3, 4, 5, 6]) {
      if (width < 1280) await click('.nav-toggle');
      await click('#sidebar [data-wf=config-tab][data-key="' + k + '"]');
      assert.ok(!(await page.$('body.nav-open')));
      assert.ok(await page.$('.mg-settings'));
      await shot('admin' + k + '-' + width);
      if (k === 2) {
        await page.select('#field-list', 'plan');
        await settle();
        assert.equal((await page.$$('[data-field-id]')).length, 11);
        await shot('fields' + width);
      }
      if (k === 0) {
        await click('[data-account=dev2] [data-wf=staff-edit]');
        await shot('editor' + width);
        await step({ fill: { '#staff-dept': '软件二科' } });
        await click('[data-wf=settings-people]');
        assert.match(await page.$eval('[data-account=dev2]', (e) => e.innerText), /软件二科/);
      }
      if (k === 5) assert.match(await page.$eval('#appView', (el) => el.innerText), /顾川.*部门/);
    }

    for (const n of [
      'portfolio',
      'project-basic',
      'project-overview',
      'project-lifecycle',
      'project-adjustment',
      'ops-projects',
      'ops-resources',
      'ops-review',
      'asset-gallery',
      'tasks',
      'calendar',
      'docs',
    ]) {
      if (['tasks', 'calendar', 'docs'].includes(n)) {
        if (n === 'tasks') await nav('dashboard');
        await click('[data-action=workbench-tab][data-tab=' + n + ']');
      } else await nav(n);
      if (n.startsWith('project-')) assert.ok(!(await page.$('#sample-switch')));
      if (n.startsWith('ops-'))
        assert.doesNotMatch(await page.$eval('#appView', (el) => el.innerText), /二期 · 看板演示/);
      if (n === 'ops-resources') assert.match(await page.$eval('#appView', el => el.innerText), /部门资源池/);
      if (n === 'ops-projects' || n === 'ops-review') assert.ok(await page.$('.mg-card .mg-table'));
      if (n === 'portfolio') assert.ok(await page.$('#appView table'));
      assert.ok(
        !(await page.$('[data-wf=edit-basic],[data-wf=publish],[data-action=new-project]')),
      );
      await shot(n + width);
    }
    await login('pjm');
    await shot('pm' + width);
    await nav('portfolio');
    await shot('list' + width);
    await nav('project-basic');
    await shot('basic' + width);
    await page.$eval('#member-heading', (el) => el.scrollIntoView());
    await shot('team' + width);
    await page.$eval('.workspace', (el) => (el.scrollTop = 0));

    await nav('project-overview');
    await click('[data-tab=plans]');
    await shot('plans' + width);
    await click('[data-wf=edit-task]');
    await shot('task-editor' + width);
    const dims = await page.evaluate(() => {
      const modal = document.querySelector('#modalRoot.show .modal');
      const body = modal.querySelector('.modal-body');
      const owner = modal.querySelector('#task-owner');
      const save = modal.querySelector('[data-wf=save-task]');
      return [
        body.scrollWidth - body.clientWidth,
        owner.offsetHeight,
        parseFloat(getComputedStyle(owner).fontSize),
        save.offsetHeight,
        save.getBoundingClientRect().bottom,
      ];
    });
    const min = width < 768 ? 44 : 36;
    assert.ok(
      dims[0] <= 1 &&
        dims[1] >= min &&
        dims[2] >= 14 &&
        dims[3] >= min &&
        dims[4] <= page.viewport().height,
      JSON.stringify([width, dims]),
    );
    console.log('task editor (overflow, control, font, save, bottom)', width, dims);
    await click('#modalRoot.show [data-wf=dismiss]');
    const names = () =>
      page.$$eval('[data-list=plan] .wf-name', (els) => els.map((e) => e.textContent));
    const live = await names();
    assert.ok(
      live.includes('需求定稿') && live.includes('软件编码') && live.includes('测试总体方案'),
    );
    await click('[data-tab=gantt]');
    assert.equal((await page.$$('.wf-gantt')).length, live.length);
    await shot('gantt' + width);
    await nav('project-lifecycle');
    await shot('flow' + width);
    await login('dev');
    await shot('dev' + width);
    await click('[data-action=workbench-tab][data-tab=tasks]');
    await shot('tasksdev' + width);
    for (const role of ['dev', 'qa']) {
      if (role !== 'dev') await login(role);
      await nav('project-overview');
      await click('[data-tab=plans]');
      assert.deepEqual(await names(), live);
      assert.ok(
        !(await page.$(
          '[data-wf=config-tab],[data-wf=edit-task],[data-wf=generate],[data-wf=urge]',
        )),
      );
      await shot(role + 'plans' + width);
    }
  }
  await login('dev');
  await click('[data-action=toggle-layout]');
  await click('[data-widget-toggle=notices]');
  await click('[data-widget-toggle=todo]');
  await click('[data-action=save-layout]');
  await login('pjm');
  assert.ok(await page.$('[data-widget=todo]'));
  await login('dev');
  assert.ok(!(await page.$('[data-widget=notices],[data-widget=todo]')));
  assert.deepEqual(errors, []);
  console.log(shots, 'screens checked, dashboard preferences isolated');
} finally {
  await browser.close();
}
