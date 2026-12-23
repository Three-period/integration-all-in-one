// Run against an isolated static build. Business changes below stay in the test origin.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';

const dir = process.env.OUT || '.regression/annotations';
mkdirSync(dir, { recursive: true });
const { page, browser, fresh, settle, errors } = await openPage(process.argv.at(-1));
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
const text = (sel = '#appView') => page.$eval(sel, (el) => el.innerText);
const stored = () =>
  page.evaluate(
    () =>
      JSON.parse(
        localStorage.getItem('rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname),
      ).projects.thermal,
  );
const size = async (width) => {
  await page.setViewport({ width, height: 941 });
  await settle();
};
const shot = async (name) => {
  await page.evaluate(async () => {
    document.querySelector('#toastRoot').replaceChildren();
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  assert.ok(
    await page.$$eval('.workspace,#appView,.wf-timeline,.toolbar', (els) =>
      els.every((el) => el.scrollWidth <= el.clientWidth + 3),
    ),
    name,
  );
  await page.screenshot({ path: dir + '/' + name + '.png' });
};
const tab = (name) => click('[data-action=overview-tab][data-tab=' + name + ']');
const select = async (key, id) => {
  const sel = '[data-reviewer="' + key + '"]';
  await page.select(sel, id);
  await settle();
  assert.equal(await page.$eval(sel, (el) => el.value), id);
};
try {
  await fresh();
  await size(1213);
  await login('pm');
  await click('[data-action=workbench-tab][data-tab=calendar]');
  assert.equal(await page.$('.wf-personal'), null);
  assert.doesNotMatch(await text(), /个人计划日历/);
  const cell = '.calendar [data-date="2026-04-30"]';
  assert.match(await text(cell + ' + .event'), /需求定稿[\s\S]*智能温控平台 V2.6/);
  await shot('01-calendar');
  await click(cell);
  await page.type('#calendarEntryTitle', '产品沟通');
  await click('[form=calendarEntryForm]');
  assert.match(await text('.calendar'), /产品沟通/);
  await click('[data-wf=month][data-key="1"]');
  assert.match(await text('.calendar'), /软件规格书[\s\S]*智能温控平台/);
  await click('[data-wf=month][data-key="0"]');
  assert.ok(await page.$('.day.today'));
  const month = await page.$eval('#task-month option:nth-child(2)', (el) => el.value);
  await page.select('#task-month', month);
  await settle();
  assert.match(await text('.calendar'), /产品沟通/);
  await size(390);
  assert.ok(
    await page.$$eval('.calendar, .calendar-week', (els) =>
      els.every((e) => e.clientWidth >= e.scrollWidth - 1),
    ),
  );
  const width = await page.$eval('.calendar .event', (e) => e.getBoundingClientRect().width);
  assert.ok(width > 300);
  await shot('01-calendar-small');
  await size(1421);
  await click(cell + ' + button.event');
  assert.ok(await page.$('[data-action=lifecycle-stage]'));
  console.log('01 Calendar task/project, month navigation, today, private entry, result link OK');
  await login('pjm');
  await nav('project-basic');
  assert.doesNotMatch(await text(), /流程状态/);
  await shot('02-basic');
  await click('[data-wf=edit-basic]');
  const original = await stored();
  assert.equal(await page.$('[data-v47-field=flowStatus]'), null);
  assert.ok(!original.team.some((m) => m.id === 'lead2'));
  assert.equal(await page.$('[data-reviewer=requirements] option[value=dev2]'), null);
  await select('requirements', 'lead2');
  await select('planning', 'lead2');
  assert.match(await text('#names-rdManager'), /林远/);
  await select('requirements', 'rdlead');
  assert.match(await text('#names-rdManager'), /林远/);
  await select('planning', original.reviewers.planning);
  assert.doesNotMatch(await text('#names-rdManager'), /林远/);
  await select('requirements', 'lead2');
  await click('.wf-basic + .form-foot [data-wf=basic]');
  assert.deepEqual((await stored()).team, original.team);
  await click('[data-wf=edit-basic]');
  await select('requirements', 'lead2');
  await select('planning', 'lead2');
  await page.click('[data-picker=developer] summary');
  await page.click('[data-assign=developer][value=lead2]');
  await page.click('[data-picker=developer] summary');
  await page.$eval('#member-heading', (e) => e.scrollIntoView());
  await shot('03-select');
  await click('[data-v47=save-basic]');
  await page.reload();
  await settle();
  const saved = await stored();
  assert.equal(saved.reviewers.requirements, 'lead2');
  assert.equal(saved.reviewers.planning, 'lead2');
  for (const id of ['lead2', 'dev2']) assert.equal(saved.team.filter((m) => m.id === id).length, 1);
  assert.deepEqual(saved.team.find((m) => m.id === 'lead2').roles.sort(), [
    'developer',
    'rdManager',
  ]);
  assert.equal(saved.flowStatus, original.flowStatus);
  console.log(
    '02–03 Form status absent. Eligible reviewer linked once across nodes, change, cancel, save and reload OK',
  );
  await nav('project-overview');
  for (const key of ['dashboard', 'plans', 'gantt', 'members', 'docs']) {
    await tab(key);
    assert.doesNotMatch(await text(), /共享|刷新数据|查看任务与计划|项目甘特图/);
    if (key === 'plans') {
      assert.ok(await page.$('[data-wf=preview]'));
      assert.doesNotMatch(await text('.wf-plan-head'), /第.*版|发布 · 已完成/);
    }
    if (key === 'dashboard' || key === 'gantt') {
      assert.equal(
        (await page.$$('.wf-gantt')).length,
        saved.plan.rows.filter((t) => !t.invalid).length,
      );
      assert.equal((await page.$$('.gantt-stage[scope=rowgroup]')).length, 6);
      assert.deepEqual(
        await page.$$eval('.wf-timeline th[scope=colgroup]', (els) =>
          els.map((el) => el.textContent),
        ),
        ['2026年4月', '5月', '6月', '7月', '8月', '9月'],
      );
      assert.deepEqual(
        await page.$$eval('.wf-timeline thead tr + tr th', (els) =>
          els.map((el) => el.textContent),
        ),
        Array(6).fill(['1周', '2周', '3周', '4周']).flat(),
      );
      const [start, end] = await page.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        const bar = rect('.gantt-bar'),
          week = rect('.wf-timeline thead tr + tr th:nth-child(3)');
        return [
          bar.left - week.left - (5 * week.width) / 7,
          bar.right - rect('th[scope=colgroup]').right,
        ];
      });
      assert.ok(Math.abs(start) < 1 && Math.abs(end) < 1, JSON.stringify([start, end]));
    }
    if (key === 'members') assert.match(await text('#team-body'), /林远/);
    await shot('04-' + key);
    if (key === 'gantt') {
      await size(390);
      const delta = await page.evaluate(() => {
        const x = () =>
          [...document.querySelectorAll('.wf-gantt:first-child > th')].map(
            (e) => e.getBoundingClientRect().x,
          );
        const scroll = document.querySelector('.gantt-scroll'),
          before = x();
        scroll.scrollLeft = scroll.scrollWidth;
        return [scroll.scrollLeft, Math.max(...x().map((v, i) => Math.abs(v - before[i])))];
      });
      assert.ok(delta[0] > 0 && delta[1] < 1);
      await shot('05-scroll');
      await size(1421);
    }
  }
  console.log(
    '04–11 Five tabs, draft actions, 6 stages, 24 week cells, exact start/end and mobile pinned columns OK',
  );
  await click('.doc-main details summary');
  const levels = await page.evaluate(() => {
    const font = (s) => {
      const c = getComputedStyle(document.querySelector(s));
      return [c.fontSize, c.fontWeight, c.padding, c.color];
    };
    return [
      '.doc-main h3',
      '.doc-main summary',
      '.doc-main p',
      '.doc-tree .material-root',
      '.doc-tree button[data-material-type=code]',
    ].map(font);
  });
  assert.deepEqual(levels[3], levels[4]);
  assert.deepEqual(
    levels.slice(0, 3).map((x) => x[0]),
    ['14px', '12px', '12px'],
  );
  assert.ok(+levels[1][1] > +levels[2][1]);
  await shot('12-document');
  await click('[data-material-type=code]');
  assert.equal(await text('.doc-main h3'), '代码');
  await shot('13-code');
  console.log('12–13 Document hierarchy and root labels OK', JSON.stringify(levels));
  await login('dev');
  await nav('project-lifecycle');
  await click('[data-action=lifecycle-stage][data-stage=development]');
  for (const view of ['developer', 'reviewer']) {
    await click('[data-workspace=view-' + view + ']');
    assert.doesNotMatch(await text(), /开发编码中/);
    assert.equal(await page.$('.development-reference-page > nav + .wf-wrap:empty'), null);
    await shot('14-' + view);
  }
  assert.deepEqual(errors, []);
  console.log('14–15 Development and review tabs OK, no uncaught errors');
} finally {
  await browser.close();
}
