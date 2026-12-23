import assert from 'node:assert/strict';
import { openPage, loginAs, tick } from './browser.mjs';
import { scenarios, runStep } from './scenarios.mjs';
import fs from 'node:fs';
const url = process.argv[2];
const { browser, page, fresh, settle, errors } = await openPage(url);
page.on('console', async (m) => {
  if (m.type() === 'error')
    console.log(await Promise.all(m.args().map((a) => a.evaluate((x) => x.stack || x.message))));
});
page.on('pageerror', (e) => console.log(e.stack));
const dir = process.env.EVIDENCE || '.regression/acceptance';
fs.mkdirSync(dir, { recursive: true });
const previous = new Map(fs.readdirSync(dir).map((f) => [f, fs.statSync(dir + '/' + f).mtimeMs]));
const shot = async (name) => {
  await page.evaluate(() => document.querySelector('#toastRoot').replaceChildren());
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  await page.screenshot({ path: dir + '/' + name + '.png' });
};
const content = () => page.$eval('#appView', (el) => el.innerText);
const store = () =>
  page.evaluate(() =>
    JSON.parse(
      localStorage.getItem(
        Object.keys(localStorage).find((k) => k.startsWith('rd-platform:workflow')),
      ),
    ),
  );
const click = (sel) => step({ sel });
const wf = (a, k) => click('[data-wf="' + a + '"]' + (k ? '[data-key="' + k + '"]' : ''));
const login = (login) => step({ login });
const nav = (nav) => step({ nav });
const stage = (k) => click('[data-action=lifecycle-stage][data-stage=' + k + ']');
const tab = (k) => click('[data-action=overview-tab][data-tab=' + k + ']');
async function step(s) {
  await tick(page);
  const res = await page.evaluate(s.login ? loginAs : runStep, s.login || s);
  await settle();
  assert.equal(res, 'ok', JSON.stringify(s) + ' ' + res);
  if (s.toast)
    assert.ok((await page.$eval('#toastRoot', (el) => el.innerText)).includes(s.toast), s.toast);
  assert.deepEqual(errors, []);
}
async function run(steps) {
  for (const s of steps) await step(s);
}
try {
  await fresh();
  const pData = async () => Object.values((await store()).projects).at(-1);
  await run(scenarios[6].steps.slice(0, 5));
  assert.equal((await pData()).flowStatus, '立项阶段');
  await run(scenarios[6].steps.slice(5, 28));
  await shot('plans');
  await nav('project-basic');
  await shot('basic');
  await nav('project-lifecycle');
  await stage('planning');
  await shot('flow');
  console.log(
    'new project + plan',
    Object.values((await store()).projects).at(-1).plan.rows.length,
  );
  const newProject = async () => {
    await nav('portfolio');
    await click('[data-action=open-project][data-project^=demo-]');
  };
  const fill = async (data) => step({ fill: data });
  const check = async (s) => step({ check: s });
  const absent = async (s) => step({ absent: s });
  const work = async (name) => click('[data-action=workbench-tab][data-tab=' + name + ']');
  await nav('project-basic');
  await wf('edit-basic');
  await fill({ '[data-v47-field=order]': 'O-100' });
  await click('[data-v47=save-basic]');
  assert.equal((await pData()).order, 'O-100');
  assert.equal((await pData()).flowStatus, '需求阶段');
  await login('rdlead');
  await newProject();
  await wf('log');
  await fill({ '#annotation': '公开记录' });
  await wf('note');
  await fill({ '#annotation': '仅我可见' });
  await wf('private');
  assert.ok((await content()).includes('仅我可见'));
  await login('dev');
  await newProject();
  await wf('log');
  assert.ok(!(await content()).includes('仅我可见') && (await content()).includes('公开记录'));
  await wf('basic');
  await absent('[data-v47=save-basic]');
  await nav('project-overview');
  await tab('members');
  await absent('[data-wf=edit-basic]');
  await tab('plans');
  await absent('[data-wf=edit-task]');
  await absent('[data-wf=publish]');
  assert.ok((await content()).includes('产品经理') && (await content()).includes('测试工程师'));
  await shot('developer');
  const protectedData = JSON.stringify(await pData());
  for (const attrs of [
    { wf: 'add-person' },
    { v47: 'save-basic' },
    { wf: 'publish' },
    { wf: 'settings-fields' },
  ]) {
    await page.evaluate((a) => {
      const b = document.createElement('button');
      Object.assign(b.dataset, a);
      document.body.appendChild(b);
      b.click();
    }, attrs);
    await settle();
    assert.equal(JSON.stringify(await pData()), protectedData);
  }
  console.log('T16 T17 T19 synthetic unauthorized controls did not change project');
  await fill({ '[data-filter=q]': '不存在的任务' });
  await check('table[data-list=plan] tbody td[colspan="12"]');
  await wf('reset-filter');
  console.log('T16 T17 read-only project tasks + private log verified');
  await nav('dashboard');
  await fill({ '#memo': '个人备忘' });
  await wf('memo');
  assert.ok((await content()).includes('个人备忘'));
  await work('tasks');
  assert.ok(!(await content()).includes('个人备忘'));
  await login('pjm');
  await nav('project-overview');
  await tab('plans');
  await wf('new-task');
  await fill({
    '#task-title': '临时校对',
    '#task-owner': 'dev',
    '#task-note': '校对说明',
    '#task-output': '清单',
  });
  await wf('save-task');
  assert.ok((await pData()).planDraft.at(-1).custom);
  await login('dev');
  await nav('project-overview');
  await tab('plans');
  assert.ok(!(await content()).includes('临时校对'));
  await login('pjm');
  await nav('project-overview');
  await tab('plans');
  await wf('preview');
  await wf('publish');
  const extra = (await pData()).plan.rows.at(-1).key;
  await login('dev');
  await work('tasks');
  await wf('go-task', extra);
  await fill({ '#task-result': '核验完成', '#task-ref': 'R1' });
  await wf('finish');
  assert.equal((await pData()).plan.rows.at(-1).result, '核验完成 · R1');
  console.log('T04 T20 draft / publish / personal memo / temporary result verified');
  await login('dev');
  const table = async (key) => {
    if (key === 'portfolio') return nav('portfolio');
    if (key === 'plan') {
      await nav('project-overview');
      return tab('plans');
    }
    await nav('project-lifecycle');
    await stage(key === 'req' ? 'requirements' : 'design');
  };
  for (const key of ['portfolio', 'req', 'design', 'plan']) {
    await table(key);
    const size = () => page.$$eval('#appView thead tr:first-child th', (els) => els.length);
    const before = await size();
    await wf('columns', key);
    await click('[data-column="' + key + '-0"]');
    await wf('dismiss');
    assert.equal(await size(), before);
    await wf('columns', key);
    await click('[data-column="' + key + '-0"]');
    await wf('column-save');
    assert.equal(await size(), before - 1);
    await page.reload();
    await settle();
    if (key !== 'portfolio') await newProject();
    await table(key);
    assert.equal(await size(), before - 1);
    await login('pjm');
    await newProject();
    await table(key);
    assert.equal(await size(), before);
    await login('dev');
    await newProject();
    await table(key);
    await wf('columns', key);
    await wf('defaults');
    await wf('column-save');
    assert.equal(await size(), before);
    console.log('T18', key, before, '->', before - 1, '->', before);
  }
  await login('admin');
  await check('[data-nav=portfolio]');
  await check('[data-nav-group=project]');
  await check('[data-wf=config-tab][data-key="6"]');
  await nav('portfolio');
  assert.match(await content(), /独立示例/);
  assert.ok(!(await content()).includes((await pData()).name));
  await absent('[data-action=open-project]');
  await wf('sample', '0');
  await absent('#sample-switch');
  assert.doesNotMatch(await content(), /独立示例 · 只读/);
  await absent('[data-wf=edit-basic]');
  await absent('[data-wf=generate]');
  await shot('admin-example');
  await wf('config-tab', '2');
  await fill({ '[data-field-id=portfolio-0] input': '项目档案' });
  await click('[data-field-id=portfolio-1] input[type=checkbox]');
  await wf('settings-fields');
  await shot('admin');
  await login('dev');
  await nav('portfolio');
  await step({ contains: ['thead', '项目档案'] });
  await wf('columns', 'portfolio');
  await absent('[data-column=portfolio-1]');
  await wf('dismiss');
  console.log('T19 administrator edits and disables fields');
  const ai = scenarios[5].steps;
  await fresh();
  await run(ai.slice(0, 21));
  await login('reviewer');
  await work('tasks');
  await wf('go-task', 'ISS-006');
  await absent('[data-v5=manual-open]');
  await check('[data-v5=approve]:disabled');
  await shot('early');
  const first = ai.findIndex((x) => x.sel === '#appView input[type=checkbox]');
  const manual = ai.findIndex((x) => x.sel === '[data-v5=manual-open]');
  await run(ai.slice(first, manual));
  await login('dev');
  await nav('project-lifecycle');
  await stage('development');
  await run(ai.slice(21, first));
  await run(ai.slice(manual));
  await check('[data-testing-section=smoke].active');
  await shot('smoke');
  assert.equal((await store()).development.thermal.reviewV5.tasks.length, 1);
  console.log('T05 dispute first, then recheck, approve and land in smoke');

  const release = scenarios[9].steps;
  const main = scenarios[4].steps;
  const testInput = {
    '[data-return-field=phenomenon]': '启动异常',
    '[data-return-field=requirement]': '修正启动',
    '[data-return-field=expected]': '上电可用',
  };
  // Fail the shared snapshot write exactly once during a design/requirement return.
  await fresh();
  await run(release.slice(0, 36));
  await click('[data-feedback=open-return]');
  await fill({ ...testInput, '[data-return-target]': 'reqCollect' });
  const priorReturn = await store();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith('rd-platform:workflow')) {
        Storage.prototype.setItem = original;
        throw new DOMException('simulated storage limit', 'QuotaExceededError');
      }
      return original.call(this, k, v);
    };
  });
  await click('[data-feedback=submit]');
  assert.match(await page.$eval('#toastRoot', (e) => e.innerText), /未能保存/);
  assert.deepEqual(await store(), priorReturn);
  await nav('project-basic');
  assert.equal(
    await page.$eval('[data-v47-field=version]', (el) => el.value),
    priorReturn.projects.thermal.version,
  );
  console.log(
    'T08 injected storage error during freeze, old project version and snapshot retained',
  );

  for (const target of ['reqCollect', 'spec', 'coding']) {
    await fresh();
    if (target === 'spec') {
      await run(main.slice(21, 70));
      assert.ok(!(await store()).records.bugRecords?.some((x) => x.testFeedback));
      await run(main.slice(70, 83));
      await login('testlead');
      await click('.approval-widget [data-approval-action=goto]');
      await check('#drawerFoot [data-feedback=open-return]');
      await click('#drawerFoot [data-feedback=open-return]');
      await fill({ '[data-return-kind]': 'smoke' });
    } else {
      await run(release.slice(0, 36));
      await click('[data-feedback=open-return]');
    }
    const targets = await page.$$eval('[data-return-target] option', (els) =>
      els.map((e) => e.value),
    );
    assert.ok(
      targets.includes(target) && !targets.includes('planning') && !targets.includes('testPlan'),
    );
    await fill({ ...testInput, '[data-return-target]': target });
    await click('[data-feedback=submit]');
    const data = await store();
    assert.equal(data.records.bugRecords.filter((b) => b.testFeedback).length, 1);
    assert.equal(
      data.versionAnchorStore.thermal.frozenMaterials?.length || 0,
      target === 'coding' ? 0 : 1,
    );
    assert.equal(data.projects.thermal.version, target === 'coding' ? 'V2.6' : 'V3.0.0');
    assert.equal(data.development.thermal.handoff, false);
    console.log('T07 T08', target, targets, data.projects.thermal.version);
  }
  await fresh();
  await login('pjm');
  await nav('project-lifecycle');
  await stage('planning');
  await click('.fd-svg [data-flow-cut=systemTesting]');
  await run(release.slice(0, 64));
  await check('[data-stage=release].is-current');
  await absent('[data-approval-action=submit][data-stage=systemTesting]');
  console.log('T10 only system review trimmed; successful system report releases');
  await fresh();
  await login('pjm');
  await nav('project-lifecycle');
  await stage('closing');
  await click('[data-release-section=review]');
  await click('[data-release-page-action=create]');
  await fill({ '[data-v491-doc=retro] [data-doc-editor]': '提前复盘' });
  await click('[data-release-drawer-action=review-save]');
  assert.equal((await store()).projects.thermal.retro.summary, '提前复盘');
  await run(release.slice(0, 102));
  for (const result of ['归档失败', '发布失败']) {
    await fill({ '#receipt': result });
    await click('[data-closing-page-action=submit-form]');
    const record = (await store()).versionAnchorStore.thermal.releases[0];
    assert.ok(record.dispatch && !record.published);
    assert.equal(!!record.archive, result === '发布失败');
    assert.equal((await store()).projects.thermal.retro.summary, '提前复盘');
    await shot(result === '归档失败' ? 'archive' : 'publish');
  }
  const other = await browser.newPage();
  await other.goto(url);
  await other.evaluate(loginAs, 'pjm');
  for (const s of [{ nav: 'project-lifecycle' }, release[80], release[82]])
    assert.equal(await other.evaluate(runStep, s), 'ok');
  const submit = '[data-closing-page-action=submit-form]';
  await other.waitForSelector(submit, { timeout: 3000 });
  await Promise.all(
    [page, other].map((p) => p.evaluate((s) => document.querySelector(s)?.click(), submit)),
  );
  await settle();
  await other.close();
  const published = (await store()).versionAnchorStore.thermal.releases;
  assert.equal(published.length, 1);
  assert.ok(published[0].published && published[0].archive);
  console.log('T11 T12 two tabs one release', published[0].published);
  await login('rdlead');
  await nav('project-lifecycle');
  await stage('closing');
  await click('[data-release-section=closing]');
  await check('[data-release-page-action=create]:disabled');
  await login('pjm');
  await nav('project-lifecycle');
  await stage('closing');
  await click('[data-release-section=review]');
  await run(release.slice(-13));
  console.log('T12 post-release manager edits retrospective and closes; supervisor denied');
  await fresh();
  await run(main.slice(0, 6));
  await wf('full');
  await check('.wf-full');
  await wf('full');
  await fill({ '#pre-text': '验证边界' });
  await wf('pre-note');
  await click('[data-design-drawer-action=submit]');
  await check('#drawer.show #offline');
  await wf('pre-resolve');
  await run(main.slice(6, 21));
  const approved = (await store()).approvalRequests.at(-1);
  assert.equal(approved.material.document.notes[0].result, 'x');
  await login('pm');
  await nav('project-lifecycle');
  await stage('design');
  await click('[data-design-category=概要设计]');
  await absent('[data-design-page-action=create]:enabled');
  await click('[data-design-category=软件规格书]');
  await click('[data-design-page-action=open][data-design-id^=DSN-NEW]');
  await check('#doc-version option:nth-child(2)');
  await page.select('#doc-version', '1');
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: fs.realpathSync(dir),
  });
  await wf('download');
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.ok(
    fs
      .readdirSync(dir)
      .some(
        (name) =>
          previous.get(name) !== fs.statSync(dir + '/' + name).mtimeMs &&
          name.endsWith('.txt') &&
          fs.readFileSync(dir + '/' + name, 'utf8').includes('首轮审核软件规格书正文'),
      ),
  );
  const adminTab = await browser.newPage();
  await adminTab.goto(url);
  await adminTab.evaluate(loginAs, 'admin');
  await adminTab.evaluate(() =>
    document.querySelector('[data-wf=config-tab][data-key="1"]').click(),
  );
  await adminTab.evaluate(() => {
    document.querySelector('[data-account=pm] [data-wf=staff-edit]').click();
    document.querySelector('#access-disabled').click();
    document.querySelector('[data-wf=settings-people]').click();
  });
  await page.waitForFunction(() => !document.querySelector('#drawer.show'), { timeout: 4000 });
  await adminTab.close();
  await absent('[data-wf=download]');
  console.log('T13 admin revokes access in a second tab; document drawer and download removed');
  console.log('T14 history download and pre-review; product blocked on summary design');

  await fresh();
  await login('director');
  await check('[data-wf=skip]');
  await wf('skip');
  await nav('portfolio');
  await absent('[data-wf=skip]');
  await wf('guide');
  await check('[data-wf=skip]');
  assert.equal(await page.$$eval('.wf-help [data-wf=help]', (els) => els.length), 5);
  await wf('help', '4');
  await check('#modalRoot.show [data-wf=dismiss]');
  await absent('[data-nav=settings]');
  await wf('dismiss');
  console.log('T15 five guide entries for director, configuration still inaccessible');
  await wf('skip');
  await absent('[data-project=algorithm]');
  await click('[data-project=cloud][data-action=open-project]');
  await absent('[data-wf=edit-basic]');
  await nav('project-overview');
  await tab('plans');
  await absent('[data-wf=generate]');
  console.log('T13 T15 director reads cloud, no algorithm or manager actions; guide skip/reopen');
  await fresh();
  const toggleRetro = async () => {
    await login('pjm');
    await nav('project-basic');
    await wf('edit-basic');
    await click('.team-settings summary');
    await fill({ '#team-person': 'dev' });
    const old = await page.$eval('#team-retro', (e) => e.value);
    await fill({ '#team-retro': old === '1' ? '0' : '1' });
    await click('[data-v47=save-basic]');
    await login('dev');
    await nav('project-lifecycle');
    await stage('closing');
    await click('[data-release-section=review]');
  };
  await toggleRetro();
  await click('[data-release-page-action=create]');
  await fill({ '[data-v491-doc=retro] [data-doc-editor]': '联调阶段复盘' });
  await click('[data-release-drawer-action=review-save]');
  assert.equal((await store()).projects.thermal.retro.summary, '联调阶段复盘');
  await toggleRetro();
  await check('[data-release-page-action=create]:disabled');
  console.log('T12 delegated developer saves retrospective, then loses edit after removal');
  await workFromDashboard();
  async function workFromDashboard() {
    await nav('dashboard');
    await work('tasks');
    await page.select('[data-personal=filter]', '已完成');
    await settle();
    assert.ok(await page.$('.wf-task'));
    await absent('.wf-task [data-key=coding]');
    await page.select('[data-personal=filter]', '待开始');
    await settle();
    await check('.wf-task [data-key=coding]');
    await page.select('[data-personal=filter]', '');
    await page.select('[data-personal=sort]', '截止时间');
    await settle();
    const deadlines = await page.$$eval('.wf-task details summary', (xs) =>
      xs.map((e) => e.textContent),
    );
    assert.deepEqual(deadlines, [...deadlines].sort());
    console.log('T04 completed, pending, due-date ordering', deadlines);
  }
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('rd-platform:workflow'));
    const model = JSON.parse(localStorage.getItem(key));
    const p = model.projects.thermal;
    delete p.plan;
    delete p.initialPlan;
    p.order = 'EXISTING-118';
    p.flowCuts = { testing: { reason: '旧项目裁剪' } };
    localStorage.setItem(key, JSON.stringify(model));
  });
  await page.reload();
  await settle();
  await login('pjm');
  await nav('project-basic');
  await check('[data-v47-field=order][value="EXISTING-118"]');
  await nav('project-overview');
  await tab('plans');
  assert.ok(!(await page.$('.wf-name')));
  assert.match(await content(), /测试审核/);
  await shot('legacy');
  console.log(
    'T02 T15 previously saved project retained without auto-seeding and legacy cut reported',
  );
  await fresh();
  const np = scenarios[6].steps;
  await run(np.slice(0, 4));
  await fill({ '#modalRoot [data-project-type]': 'I' });
  await step(np[4]);
  await nav('project-basic');
  await wf('edit-basic');
  for (const r of ['product', 'developer', 'tester']) {
    const field = '[data-picker=' + r + ']';
    await click(field + ' summary');
    await click(field + ' [data-assign][value=multi]');
    await click(field + ' [data-primary][value=multi]');
    await click(field + ' summary');
  }
  await absent('[data-reviewer="软件架构设计"] option[value=rdlead]');
  await fill({
    '[data-reviewer=planning]': 'rdlead',
    '[data-reviewer=软件规格书]': 'director',
    '[data-reviewer=概要设计]': 'director',
    '[data-reviewer=详细设计]': 'director',
  });
  await page.$eval('#member-heading', (e) => e.scrollIntoView());
  await shot('team');
  await page.$eval('#reviewers', (e) => e.scrollIntoView());
  await shot('reviewers');
  await page.$eval('.workspace', (e) => (e.scrollTop = 0));
  await click('[data-v47=save-basic]');
  assert.equal((await pData()).reviewers.planning, 'rdlead');
  await run(np.slice(5, 10));
  assert.equal((await store()).approvalRequests.at(-1).recipient, 'rdlead');
  await login('rdlead');
  await run(np.slice(11, 26));
  await login('admin');
  await wf('config-tab', '4');
  await click('#pause');
  await wf('settings-notices');
  await login('pjm');
  await nav('project-overview');
  await tab('plans');
  await run(np.slice(26, 28));
  const msgs = async () =>
    Object.values((await pData()).messages).filter(
      (m) => m.to === 'multi' && m.kind === '计划发布',
    );
  assert.equal(new Set((await msgs()).map((m) => m.role)).size, 3);
  assert.ok((await msgs()).every((m) => m.failed));
  await login('admin');
  await wf('config-tab', '4');
  await click('#pause');
  await wf('settings-notices');
  await wf('settings-notices');
  assert.ok((await msgs()).every((m) => !m.failed));
  assert.equal((await msgs()).length, new Set((await msgs()).map((m) => m.key)).size);
  await login('multi');
  await work('calendar');
  await check('[data-wf=month]');
  await wf('month', '1');
  const months = await page.$$eval('#task-month option:not([value=""])', (options) =>
    options.map((o) => o.value),
  );
  const calendarTasks = [];
  for (const shift of months) {
    await page.select('#task-month', shift);
    await settle();
    calendarTasks.push(
      ...(await page.$$eval('.calendar .event', (nodes) => nodes.map((n) => n.innerText))),
    );
  }
  for (const role of ['开发工程师', '产品经理', '测试工程师'])
    assert.ok(
      calendarTasks.some((text) => text.includes(role)),
      role,
    );
  await work('tasks');
  await check('[data-wf=go-task][data-key=requirements]');
  await shot('multi');
  console.log(
    'T01 T21 I class rdlead approval and 3 roles; T20 failed notifications replayed once',
  );
  await login('pjm');
  await nav('project-overview');
  await tab('plans');
  await wf('edit-task', 'requirements');
  await fill({ '#task-owner': 'pm', '#task-end': '2027-04-18T17:00' });
  await wf('save-task');
  await wf('preview');
  await wf('publish');
  assert.equal((await pData()).plan.rows[0].owner, 'pm');
  await login('multi');
  await work('tasks');
  await absent('[data-wf=go-task][data-key=requirements]');
  await login('pm');
  await work('tasks');
  await check('[data-wf=go-task][data-key=requirements]');
  assert.ok((await page.content()).includes('2027-04-18'));
  console.log(
    'T03 T20 changed date and transferred active requirement; old owner no longer assigned',
  );

  await wf('go-task', 'requirements');
  await run(np.slice(33, 36));
  await run(np.slice(49, 61));
  const parallel = (await pData()).plan.rows.filter((t) => t.active);
  assert.deepEqual(
    parallel.map((r) => r.key),
    ['plan', 'design:软件规格书'],
  );
  await login('multi');
  await work('tasks');
  await wf('go-task', 'plan');
  await run(np.slice(67, 70));
  for (const doc of ['软件规格书', '软件架构设计', '概要设计', '详细设计']) {
    await login('multi');
    await work('tasks');
    await wf('go-task', 'design:' + doc);
    await click('[data-design-category="' + doc + '"]');
    await run(np.slice(76, 79).map(({ sel }) => ({ sel })));
    assert.equal((await store()).approvalRequests.at(-1).recipient, 'director');
    await login('director');
    await run(np.slice(50, 57));
    await click('[data-approval-action=confirm]');
    await click('[data-action=close-drawer]');
    console.log('T21 approved by director', doc);
  }
  await login('multi');
  await work('tasks');
  await check('[data-wf=go-task][data-key=coding]');
  console.log('T01 T21 parallel plan and design, four sequential reviews, coding assigned');

  await wf('go-task', 'coding');
  await run(release.slice(3, 18));
  await login('reviewer');
  await work('tasks');
  await wf('go-task', 'review');
  await run(release.slice(22, 27));
  await login('multi');
  await work('tasks');
  await wf('go-task', 'testing');
  await run(release.slice(33, 36));
  const p = await pData();
  if (p.needsSingleTest !== '否') await run(release.slice(36, 39));
  if (p.needsLongTest !== '否') await run(release.slice(39, 42));
  await run(release.slice(42, 46));
  await run(release.slice(50, 56));
  await login('systemqa');
  await work('tasks');
  await wf('go-task', 'system');
  await run(release.slice(59, 68));
  await run(release.slice(72, 78));
  await login('pjm');
  await work('tasks');
  await wf('go-task', 'release');
  await run(release.slice(95, 103));
  assert.equal((await pData()).status, '已发布');
  await nav('dashboard');
  await work('tasks');
  await wf('go-task', 'closing');
  await run(release.slice(-8));
  assert.equal((await pData()).status, '已结项');
  assert.ok((await pData()).plan.rows.every((t) => !!t.done));
  await nav('project-overview');
  await tab('plans');
  await shot('completed');
  console.log(
    'T01 end-to-end project created, planned, tested, archived, published, closed',
    (await pData()).plan.rows.map((t) => [t.key, !!t.done]),
  );
  await fresh();
  await run(np.slice(0, 61));
  await run(np.slice(70));
  await login('dev');
  await newProject();
  await nav('project-lifecycle');
  await stage('development');
  await run(release.slice(3, 6));
  await step({ ...release[6], toast: '请测试主责先完成冒烟方案' });
  console.log('T21 missing smoke plan blocks smoke submission after design completion');
  await fresh();
  await run(ai.slice(0, 20));
  const dispute = (await store()).development.thermal.issues.find((x) => x.id === 'ISS-006');
  await page.evaluate((id) => {
    const button = document.querySelector('[data-v35=confirm-dispute-batch]');
    button.dataset.v35 = 'confirm-dispute';
    button.dataset.id = id;
  }, dispute.id);
  await click('[data-v35=confirm-dispute]');
  await login('reviewer');
  await work('tasks');
  await wf('go-task', 'ISS-006');
  await check('[data-v5=approve]:disabled');
  console.log('T05 single handler -> reviewer; premature exit blocked');
  await fresh();
  await run(release.slice(0, 24));
  await step({ select: { '[data-v5-check-result]': '发现问题' } });
  await click('[data-v5=add-finding]');
  await fill({
    '[data-v5-field=title]': '边界校验缺失',
    '[data-v5-field=detail]': '输入范围边界',
    '[data-v5-field=requirement]': '补充校验',
  });
  await click('[data-v5=manual-save]');
  let devState = async () => (await store()).development.thermal;
  const finding = (await devState()).issues.find((i) => i.source === '人工检视');
  assert.ok(finding && finding.status === '待整改');
  await check('[data-v5=approve]:disabled');
  await login('dev');
  await nav('project-lifecycle');
  await stage('development');
  await run(ai.slice(21, 37));
  const after = await devState();
  console.log(
    'T06',
    after.issues.map((i) => [i.id, i.status]),
    after.commit,
    after.reviewV5.process.currentCommit,
  );
  await login('reviewer');
  await nav('project-lifecycle');
  await stage('development');
  await click('[data-v5=choose-task]');
  await check('[data-v5=approve]:enabled');
  await page.evaluate(() => {
    const el = document.querySelector('[data-v5=approve]');
    el.click();
    el.click();
  });
  await settle();
  await check('[data-testing-section=smoke].active');
  assert.equal((await devState()).approval.commit, after.commit);
  console.log('T06 manual finding repaired; one current Commit enters smoke after double-click');
  await fresh();
  await login('admin');
  await wf('config-tab', '0');
  await fill({ '[data-admin-search]': 'dev' });
  await click('[data-account=dev] [data-wf=staff-edit]');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'staff-dept');
  await wf('settings-people');
  assert.equal(await page.$eval('[data-admin-search]', (el) => el.value), 'dev');
  await check('[data-account=pm][hidden]');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.wf), 'staff-edit');
  console.log('V3 staff search and focus restored on save');
  await login('dev');
  await work('tasks');
  await step({ select: { '[data-personal=type]': '临时任务' } });
  await wf('reset-personal');
  await wf('go-task', 'design:概要设计');
  await absent('#drawer.show');
  assert.match(await page.$eval('#toastRoot', (e) => e.innerText), /未找到该任务对应的已通过版本/);
  await login('dev');
  await work('tasks');
  const done = '[data-wf=go-task][data-key="design:详细设计"]';
  await check(done);
  await page.$eval(done, (b) => {
    const copy = b.cloneNode(true);
    copy.dataset.stamp += 'old';
    b.after(copy);
    copy.click();
    copy.remove();
  });
  await settle();
  await check('.wf-personal');
  await click(done);
  await shot('design-result');
  await check('#drawer.show');
  assert.ok(await page.$eval('#drawer', (el) => el.innerText.includes('详细设计')));
  await click('#drawer [data-action=close-drawer]');
  console.log('V3 task empty reset, stale action rejected, completed design opens approved result');
  await login('pjm');
  await nav('project-overview');
  await tab('plans');
  await wf('bulk');
  await check('[data-wf=save-bulk]:disabled');
  await click('[data-batch]:enabled');
  await check('[data-wf=save-bulk]:enabled');
  await shot('batch');
  await wf('dismiss');
  await wf('edit-task');
  const start = await page.$eval('#task-start', (el) => el.value);
  await fill({ '#task-start': '2030-01-01T12:00' });
  await wf('save-task');
  await wf('preview');
  await check('.plan-error:not([hidden])');
  await check('tr[aria-invalid=true]:focus');
  await shot('validation');
  await click('tr[aria-invalid=true] [data-wf=edit-task]');
  await fill({ '#task-start': start });
  await wf('save-task');
  await wf('preview');
  await check('#modalRoot.show .wf-preview');
  await shot('people-preview');
  await wf('dismiss');
  await wf('live');
  await absent('[data-wf=preview]');
  await absent('[data-wf=edit-task]');
  await wf('live');
  await check('[data-wf=preview]');
  console.log(
    'V3 bulk, invalid date row focus, edit recovery, by-owner preview, live view read-only',
  );
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await content()).slice(-450), await page.$eval('#toastRoot', (e) => e.innerText));
  await shot('error');
  throw e;
} finally {
  await browser.close();
}
