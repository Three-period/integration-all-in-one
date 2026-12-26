// Exercise the visible QA entry and delegated role permissions using normal pointer clicks.
import assert from 'node:assert/strict';
import { loginAs, openPage } from './browser.mjs';
import { runStep } from './scenarios.mjs';

const url = process.argv[2] || 'http://localhost:5173';
const { browser, page: qa, fresh, errors, settle } = await openPage(url);
async function clickDrawer(page, selector) {
  const target = '#drawer.show ' + selector;
  await page.waitForSelector(target, { visible: true });
  // Wait for the drawer's slide transition before computing pointer coordinates.
  await page.$eval('#drawer.show', async (drawer) => {
    await Promise.allSettled(drawer.getAnimations().map((animation) => animation.finished));
  });
  await page.$eval(target, (el) => el.scrollIntoView({ block: 'center' }));
  // A wrapping link has a bounding box that includes the gaps between lines.
  // Hit-test the actual painted line before dispatching a real pointer click.
  const point = await page.waitForFunction(
    (query) => {
      const button = document.querySelector(query);
      if (!button) return false;
      for (const box of button.getClientRects()) {
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        if (button.contains(document.elementFromPoint(x, y))) return { x, y };
      }
      return false;
    },
    { timeout: 5000 },
    target,
  );
  const { x, y } = await point.jsonValue();
  await point.dispose();
  await page.mouse.click(x, y);
}

// Prepare the existing correction fixture without adding a demo entry to anyone's inbox.
async function openTestingFixture(page, retry = false) {
  await page.evaluate(() => {
    const fixture = document.createElement('button');
    fixture.dataset.action = 'open-testing-sample';
    document.body.append(fixture);
    fixture.click();
    // Workflow sync replays the click under its storage lock, so leave the fixture connected.
  });
  await settle();
  // The legacy correction fixture predates project-scoped memberships. Give only
  // this isolated test project the same team as the standard thermal fixture.
  const seeded = await page.evaluate(() => {
    const key = 'rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname;
    const data = JSON.parse(localStorage.getItem(key));
    const sample = data.projects['demo-testing-handoff'];
    if (sample.team) return false;
    const { team, manager, reviewers } = data.projects.thermal;
    Object.assign(sample, { team, manager, reviewers });
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  });
  if (seeded) {
    assert.equal(retry, false, 'Fixture membership did not persist');
    await page.reload();
    return openTestingFixture(page, true);
  }
  await page.waitForSelector('[data-stage=testing].active');
  await page.evaluate(() =>
    document.querySelector('body > [data-action=open-testing-sample]')?.remove(),
  );
}

try {
  await fresh();
  assert.equal(await qa.evaluate(loginAs, 'qa'), 'ok');
  await openTestingFixture(qa);
  const actions = '[data-approval-stage=testing] .approval-bar-actions';
  const entry = actions + ' [data-feedback=open-return]';
  await qa.waitForSelector(entry, { visible: true });
  assert.ok(
    await qa.$eval(entry, (button) => {
      const submit = button.nextElementSibling;
      return (
        submit?.dataset.approvalAction === 'submit' &&
        submit.getBoundingClientRect().top === button.getBoundingClientRect().top
      );
    }),
    'Return action must precede the testing approval submit button on the same row',
  );
  assert.ok(
    await qa.$eval(entry, (b) => {
      const r = b.getBoundingClientRect(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      return y > 0 && y < innerHeight && b.contains(document.elementFromPoint(x, y));
    }),
    'Return action must be visible before scrolling the testing page',
  );
  const tab = await browser.newPage();
  await tab.setViewport({ width: 1440, height: 900 });
  tab.on('pageerror', (e) => errors.push(e.message));
  await tab.goto(url);
  for (const user of ['pm', 'pjm', 'dev', 'reviewer', 'director', 'rdlead', 'testlead', 'qalead']) {
    assert.equal(await tab.evaluate(loginAs, user), 'ok');
    assert.equal(await tab.evaluate(runStep, { nav: 'portfolio' }), 'ok');
    await tab.click('[data-action=open-project][data-project=demo-testing-handoff]');
    assert.equal(await tab.evaluate(runStep, { nav: 'project-lifecycle' }), 'ok');
    await tab.click('[data-action=lifecycle-stage][data-stage=testing]');
    if (user === 'testlead') {
      await tab.waitForSelector(entry + ':enabled', { visible: true });
    } else {
      const unavailable = actions + ' button:disabled:not([data-approval-action])';
      await tab.waitForSelector(unavailable, { visible: true });
      assert.match(await tab.$eval(unavailable, (e) => e.title), /当前角色或测试环节不可退回/);
    }
    await tab.click('[data-testing-section=cases]');
    await tab.waitForSelector('[data-testing-page-action=create-case]:disabled');
    await tab.click('button[data-testing-page-action=open-case]');
    assert.ok(await tab.$('#drawer.show [data-testing-input]:disabled'));
    assert.ok(await tab.$('#drawer.show [data-testing-drawer-action=save]:disabled'));
    await clickDrawer(tab, '.drawer-head [data-action=close-drawer]');
    await tab.waitForSelector('#drawer.show', { hidden: true });
    await tab.click('[data-testing-section=smoke]');
    assert.equal(await tab.$('[data-v54-report=new]:enabled'), null);
  }
  await qa.bringToFront();
  await qa.click('[data-testing-section=smoke]');
  await qa.click('[data-v54-report=new]');
  await qa.waitForSelector('#drawer.show .v54-report-drawer');
  assert.equal(await qa.$('#drawer.show [data-feedback=open-return]'), null);
  await clickDrawer(qa, '.drawer-head [data-action=close-drawer]');
  await qa.waitForSelector('#drawer.show', { hidden: true });
  await qa.$eval(entry, (el) => el.scrollIntoView({ block: 'center' }));
  await qa.waitForFunction(
    (selector) => {
      const el = document.querySelector(selector);
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    },
    { timeout: 5000 },
    entry,
  );
  await qa.click(entry);
  await qa.waitForSelector('#modalRoot.show [data-return-field=phenomenon]', { visible: true });
  for (const [field, value] of Object.entries({
    phenomenon: '模拟重连失败',
    requirement: '修复重试',
    expected: '恢复连接',
  })) {
    await qa.type('[data-return-field=' + field + ']', value);
  }
  await qa.click('[data-feedback=submit]');
  await qa.waitForSelector('[data-stage=development].is-current');
  assert.equal(await qa.$('#drawer.show'), null);
  // A viewer's open testing page becomes read-only again immediately after the return.
  await tab.waitForSelector('body[data-stage-readonly]');
  const dev = tab;
  await dev.bringToFront();
  assert.equal(await dev.evaluate(loginAs, 'dev'), 'ok');
  const shortcut =
    '[data-widget=projects] [data-action=open-project][data-project=demo-testing-handoff]';
  await dev.waitForSelector(shortcut);
  assert.ok(
    await dev.evaluate(() => {
      const summary = document.querySelector('[data-widget=summary]').getBoundingClientRect();
      const notices = document.querySelector('[data-widget=notices]').getBoundingClientRect();
      return Math.abs(summary.top - notices.top) < 1 && summary.right < notices.left;
    }),
  );
  await dev.click(shortcut);
  assert.equal(await dev.evaluate(runStep, { nav: 'project-lifecycle' }), 'ok');
  await dev.click('[data-action=lifecycle-stage][data-stage=development]');
  await dev.waitForSelector('[data-workspace=view-developer].active');
  await dev.click('[data-feedback=view-defect]');
  assert.match(await dev.$eval('#drawerBody', (el) => el.textContent), /模拟重连失败/);
  assert.deepEqual(
    await dev.$eval('.review-evidence-detail', (el) => {
      const title = getComputedStyle(el.querySelector('h4'));
      const body = getComputedStyle(el.querySelector('p'));
      return [title.fontSize, title.fontWeight, body.fontSize];
    }),
    ['14px', '700', '12px'],
  );
  await clickDrawer(dev, '.drawer-head [data-action=close-drawer]');
  await dev.waitForSelector('#drawer.show', { hidden: true });
  await dev.click('[data-workspace=view-reviewer]');
  await dev.waitForSelector('[data-workspace=view-reviewer].active');
  const version = '[data-feedback=view-version][data-commit="7b91c3e4"]';
  await dev.waitForSelector(version, { visible: true, timeout: 5000 });
  await dev.$eval(version, (el) => el.scrollIntoView({ block: 'center' }));
  await dev
    .waitForFunction(
      (selector) => {
        const el = document.querySelector(selector);
        const r = el.getBoundingClientRect();
        const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el.contains(target);
      },
      { timeout: 5000 },
      version,
    )
    .catch(async (error) => {
      const info = await dev.$eval(version, (el) => {
        const r = el.getBoundingClientRect();
        const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { html: el.outerHTML, rect: r.toJSON(), target: target?.outerHTML.slice(0, 300) };
      });
      throw new Error(JSON.stringify(info), { cause: error });
    });
  await dev.click(version);
  await dev.waitForSelector('#drawer.show [data-commit-link]', { timeout: 5000 });
  assert.ok(await dev.$('#drawerBody a[href="https://gitlab.example.com/ipd/thermal-firmware"]'));
  assert.ok(
    await dev.$(
      '#drawerBody a[href="https://gitlab.example.com/ipd/thermal-firmware/-/commit/7b91c3e4"]',
    ),
  );
  await clickDrawer(dev, '[data-commit-link]');
  await dev.waitForSelector('#modalRoot.show', { visible: true });
  assert.match(await dev.$eval('#modalRoot h3', (el) => el.textContent), /GitLab 提交示例/);
  await qa.reload();
  await openTestingFixture(qa);
  await qa.waitForSelector('[data-stage=development].is-current');
  assert.equal(await qa.$('.testing-feedback'), null);
  await qa.click('[data-testing-section=defects]');
  assert.equal(
    await qa.$$eval(
      '.testing-defect-table tbody tr',
      (rows) => rows.filter((row) => row.textContent.includes('模拟重连失败')).length,
    ),
    1,
  );
  await qa.bringToFront();
  await fresh();
  assert.equal(await qa.evaluate(loginAs, 'qa'), 'ok');
  await openTestingFixture(qa);
  await qa.waitForSelector(entry + ':enabled');
  assert.equal(await qa.evaluate(loginAs, 'testlead'), 'ok');
  assert.equal(await qa.evaluate(runStep, { nav: 'portfolio' }), 'ok');
  await qa.click('[data-action=open-project][data-project=demo-testing-handoff]');
  assert.equal(await qa.evaluate(runStep, { nav: 'project-lifecycle' }), 'ok');
  await qa.click('[data-action=lifecycle-stage][data-stage=testing]');
  await qa.click('[data-testing-section=cases]');
  await qa.click('button[data-testing-page-action=open-case]');
  await qa.waitForSelector('#drawer.show [data-testing-drawer-action=submit]:disabled');
  await qa.waitForSelector('#toastRoot .toast', { hidden: true });
  await clickDrawer(qa, '[data-feedback=open-return]');
  await qa.waitForSelector('#modalRoot.show [data-return-kind]:enabled', { visible: true });
  await qa.select('[data-return-kind]', 'smoke');
  for (const [field, value] of Object.entries({
    phenomenon: '测试主管发现设备启动失败',
    requirement: '修复启动流程',
    expected: '设备正常启动',
  })) {
    await qa.type('[data-return-field=' + field + ']', value);
  }
  await qa.click('[data-feedback=submit]');
  await qa.waitForSelector('[data-stage=development].is-current');
  await qa.waitForSelector('#modalRoot.show', { hidden: true });
  await qa.click('[data-testing-section=defects]');
  assert.match(
    await qa.$eval('.testing-defect-table', (el) => el.innerText),
    /测试主管发现设备启动失败[\s\S]*待整改/,
  );

  assert.deepEqual(errors, []);
  console.log(
    'PASS 测试工程师与测试主管从现有入口退回、用例执行权限、缺陷同步、示例链接和刷新恢复',
  );
} finally {
  await browser.close();
}
