// 在独立演示空间中验证真实入口，保留原流程中的保存、提交和权限检查。
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { openPage, loginAs, tick } from './browser.mjs';
import { scenarios, runStep } from './scenarios.mjs';
const { page, browser, fresh, settle, errors } = await openPage(process.argv.at(-1));
const out = process.env.OUT || '.regression/fullscreen';
mkdirSync(out, { recursive: true });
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
  await page.screenshot({ path: out + '/' + name + '.png' });
};
const step = async (s) => {
  await tick(page);
  const result = await page.evaluate(s.login ? loginAs : runStep, s.login || s);
  await settle();
  assert.equal(result, 'ok', JSON.stringify(s) + ' ' + result);
  assert.deepEqual(errors, []);
};
const click = (sel) => step({ sel });
const stage = (key) => click('[data-action=lifecycle-stage][data-stage=' + key + ']');
const run = async (steps) => {
  for (const s of steps) await step(s);
};
const projectData = () =>
  page.evaluate(() =>
    Object.values(
      JSON.parse(
        localStorage.getItem('rd-platform:workflow:v1:' + new URL('.', document.baseURI).pathname),
      ).projects,
    ).at(-1),
  );
const top = () =>
  page.evaluate(() => {
    if (document.querySelector('#modalRoot.show')) return '#modalRoot.show .modal';
    if (document.querySelector('#drawer.show')) return '#drawer.show';
    if (document.querySelector('#appView [data-document-page]'))
      return '#appView [data-document-page]';
  });
let toggles = 0;
async function exercise(label, screenshot = false, escape = false) {
  const sel = await top();
  assert.ok(sel, label);
  await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r));
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  const target = sel + ' .document-full';
  const buttons = await page.$$(target);
  assert.equal(buttons.length, 1, label);
  async function checkPlacement() {
    const placement = await page.$eval(sel, (root) => {
      const b = root.querySelector('.document-full');
      const foot = b.closest('.drawer-foot, .modal-foot, .document-actions');
      const neighbor =
        foot &&
        [...foot.querySelectorAll('button:not(.document-full)')].find((btn) =>
          /^(关闭|取消|返回发布详情)$/.test(btn.textContent.trim()),
        );
      const same = neighbor
        ? [
            'height',
            'fontSize',
            'fontWeight',
            'fontFamily',
            'borderRadius',
            'paddingLeft',
            'paddingRight',
          ].every(
            (property) => getComputedStyle(b)[property] === getComputedStyle(neighbor)[property],
          )
        : true;
      return [
        !!foot,
        !b.closest(
          '.drawer-head,.modal-head,.document-heading,.closing-panel-head,.req-create-row',
        ),
        neighbor ? b.nextElementSibling === neighbor : true,
        same,
      ];
    });
    assert.deepEqual(
      placement,
      [true, true, true, true],
      label + ' footer ' + JSON.stringify(placement),
    );
  }
  await checkPlacement();
  const values = () =>
    page.$eval(sel, (root) =>
      [
        ...root.querySelectorAll(
          'input,textarea,select,[contenteditable],details,button:not(.document-full)',
        ),
      ].map((x) => [
        x.value,
        x.hasAttribute('contenteditable') ? x.innerHTML : null,
        x.isContentEditable,
        x.disabled,
        x.checked,
        x.open,
      ]),
    );
  const before = await values();
  const node = await page.$(sel);
  await page.click(target);
  await settle();
  const check = await page.$eval(sel, (root) => {
    const b = root.querySelector('.document-full');
    const r = root.getBoundingClientRect(),
      br = b.getBoundingClientRect();
    return [
      b.textContent,
      b.getAttribute('aria-pressed'),
      Math.round(r.x),
      Math.round(r.y),
      Math.round(r.width - innerWidth),
      Math.round(r.height - innerHeight),
      root.scrollWidth - root.clientWidth,
      document.elementFromPoint(br.x + br.width / 2, br.y + br.height / 2) === b,
    ];
  });
  await checkPlacement();
  if (screenshot) await shot(label);
  assert.deepEqual(
    check,
    ['退出全屏', 'true', 0, 0, 0, 0, 0, true],
    label + ' ' + JSON.stringify(check),
  );
  if (escape) await page.keyboard.press('Escape');
  else await page.click(target);
  await settle();
  assert.ok(await node.evaluate((n) => n.isConnected && !n.classList.contains('wf-full')), label);
  assert.equal(await page.$eval(target, (b) => b.textContent), '全屏');
  assert.deepEqual(await values(), before, label);
  assert.deepEqual(errors, []);
  toggles++;
  console.log('PASS', label);
}
async function form(root) {
  const data = await page.$eval(root, (el) => {
    const font = (e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight];
    return {
      label: font(el.querySelector('.v47-field label')),
      heads: [...el.querySelectorAll('.card-head > b,.wf-group')].map((h) => [
        h.textContent,
        ...font(h),
      ]),
      fields: [...el.querySelectorAll('.v47-field > label')]
        .filter((l) => !l.closest('.team-settings'))
        .map((l) => l.textContent.trim()),
      extra: !!el.querySelector('.card-head span'),
      overflow: [el, ...el.querySelectorAll('.v47-form,.card')].some(
        (e) => e.scrollWidth > e.clientWidth + 2,
      ),
    };
  });
  assert.equal(data.extra, false);
  assert.equal(data.overflow, false);
  assert.deepEqual(data.label, ['14px', '500']);
  assert.deepEqual(
    data.heads,
    ['项目基础信息', '产品与软件', '测试范围与项目类别', '项目组成员', '审核人配置'].map((t) => [
      t,
      '14px',
      '600',
    ]),
  );
  return data;
}
const position = (sel) =>
  page.$eval(sel, (b) => {
    const r = b.getBoundingClientRect();
    return [r.right, r.bottom];
  });
async function project() {
  await fresh();
  const create = scenarios[6].steps.slice(0, 5);
  await run(create.slice(0, 3));
  await click('[data-v47=create-project]');
  assert.ok(await page.$('#modalRoot.show [data-creating]'));
  await click('#modalRoot [data-v47=cancel-modal]');
  assert.equal(await page.$('#modalRoot [data-creating]'), null);
  await run(create.slice(2, 4));
  const fields = await form('[data-creating]');
  await shot('01-create');
  for (const width of [1024, 768, 390, 360]) {
    await size(width);
    await form('[data-creating]');
    if (width === 390) await shot('01-create-mobile');
  }
  await size(1421);
  await page.select('[data-creating] [data-project-type]', 'I');
  await page.select('[data-creating] [data-reviewer=requirements]', 'lead2');
  await page.select('[data-creating] [data-reviewer=planning]', 'lead2');
  await click('[data-creating] [data-tag]');
  await page.click('[data-picker=developer] summary');
  await page.click('[data-assign=developer][value=lead2]');
  await page.click('[data-picker=developer] summary');
  await page.$eval('#member-heading', (e) => e.scrollIntoView());
  await shot('01-assignments');
  await step(create[4]);
  const p = await projectData();
  assert.equal(p.reviewers.planning, 'lead2');
  assert.equal(p.reviewers.requirements, 'lead2');
  assert.equal(p.team.filter((m) => m.id === 'lead2').length, 1);
  assert.deepEqual(p.team.find((m) => m.id === 'lead2').roles.sort(), ['developer', 'rdManager']);
  assert.equal(p.tags.length, 1);
  assert.equal(await page.$('#modalRoot [data-creating]'), null);
  await page.reload();
  await settle();
  await step({ nav: 'portfolio' });
  await click('[data-action=open-project][data-project^=demo-]');
  await step({ nav: 'project-basic' });
  assert.equal(await page.$eval('#appView [data-project-type]', (e) => e.value), 'I');
  assert.equal(await page.$eval('#appView [data-reviewer=requirements]', (e) => e.value), 'lead2');

  await fresh();
  await step({ login: 'pjm' });
  await step({ nav: 'project-basic' });
  const edit = '.form-foot [data-wf=edit-basic]',
    save = '.form-foot [data-v47=save-basic]';
  for (const width of [1421, 1213, 390]) {
    await size(width);
    assert.deepEqual((await form('#appView .wf-basic')).fields, fields.fields);
    assert.equal(await page.$('.seg-tabs [data-wf=edit-basic]'), null);
    const before = await position(edit);
    if (width === 1421) await shot('02-view');
    await page.click(edit);
    await settle();
    assert.deepEqual((await form('#appView .wf-basic')).fields, fields.fields);
    assert.deepEqual(await position(save), before);
    assert.ok(before[1] <= 941);
    if (width === 1421) await shot('02-edit');
    await page.click(save);
    await settle();
    assert.ok(await page.$(edit));
  }
  await size(1421);
  await step({ login: 'dev' });
  await step({ nav: 'project-basic' });
  assert.equal(await page.$('.project-form-actions'), null);
  console.log(
    'PASS form, owner, headings, 5 widths, member deduplication, restore, edit position and permissions',
  );
}
async function documents() {
  await fresh();
  await step({ login: 'pjm' });
  await click('[data-action=workbench-tab][data-tab=docs]');
  await click('[data-action=open-doc]');
  await exercise('03-personal', true, true);
  await click('#drawer [data-action=close-drawer]');
  await step({ nav: 'project-overview' });
  await click('[data-tab=docs]');
  await click('.doc-main summary');
  await exercise('04-archive', true);
  await click('[data-material-view=packages]');
  await click('[data-project-material-action=package]');
  await exercise('05-package', true, true);
  await click('#drawer .document-full');
  await click('#drawer [data-action=close-drawer]');
  assert.equal(await page.$('#drawer.wf-full'), null);
  await fresh();
  await run(scenarios[1].steps.slice(0, 11));
  await exercise('06-test-plan', true, true);
  await click('[data-test-plan] .document-full');
  await run(scenarios[1].steps.slice(11, 18));
  await exercise('07-test-plan-readonly', true);
  await run(scenarios[1].steps.slice(18));
  await exercise('08-smoke', true);
  await fresh();
  await run(scenarios[4].steps.slice(0, 6));
  for (const width of [1421, 390, 1024]) {
    await size(width);
    await exercise('09-design-' + width, true, true);
  }
  await size(1421);
  await click('#drawer .document-full');
  const editor = '#drawerBody [data-v47-inline-editor]';
  await page.focus(editor);
  await page.keyboard.press('End');
  await page.keyboard.sendCharacter('全屏中补写的正文');
  await page.type('#pre-text', '保留全屏');
  await click('[data-wf=pre-note]');
  assert.equal((await page.$$('#drawer .document-full')).length, 1);
  assert.ok(await page.$('#drawer.wf-full'));
  await page.keyboard.press('Escape');
  assert.ok(await page.$('#drawer.show:not(.wf-full)'));
  assert.match(await page.$eval(editor, (el) => el.innerText), /全屏中补写的正文/);
  await click('[data-design-drawer-action=save]');
  await settle();
  await fresh();
  await run(scenarios[6].steps.slice(0, 5));
  await step({ nav: 'project-lifecycle' });
  await stage('planning');
  await click('[data-approval-action=submit][data-stage=planning]');
  await step({ login: 'director' });
  await step({ nav: 'dashboard' });
  await click('.approval-widget [data-approval-action=goto]');
  await exercise('10-approval', true, true);
  await click('#drawer .document-full');
  await click('#drawerFoot [data-approval-action=decide][data-decision=approve]');
  await click('[data-approval-action=confirm]');
  await step({ login: 'pjm' });
  await step({ nav: 'project-overview' });
  await click('[data-tab=plans]');
  await click('[data-wf=generate]');
  await click('[data-wf=preview]');
  await click('[data-wf=publish]');
  await step({ login: 'pm' });
  await step({ nav: 'portfolio' });
  await click('[data-action=open-project][data-project^=demo-]');
  await step({ nav: 'project-lifecycle' });
  await stage('requirements');
  await click('[data-req-drawer-action=create]');
  await exercise('11-requirement', true);
  await click('[data-req-action=detail-tab][data-tab=versions]');
  await click('[data-req-action=version]');
  await exercise('12-snapshot', true, true);
  await click('#modalRoot [data-action=close-modal]');
  await exercise('13-return', false, true);
  await fresh();
  await step({ login: 'reviewer' });
  await step({ nav: 'project-lifecycle' });
  await stage('development');
  await click('[data-v43=design]');
  await click('[data-v43=doc-toggle]');
  await exercise('14-evidence', true);
  await click('#drawer [data-action=close-drawer]');
  await click('[data-v5=ai-details]');
  await exercise('15-ai', true, true);
}
async function fullFlow() {
  await fresh();
  const seen = new Set();
  for (const s of scenarios[4].steps) {
    await step(s);
    const key = await page.evaluate(() => {
      const modal = document.querySelector('#modalRoot.show');
      const drawer = document.querySelector('#drawer.show');
      if (modal)
        return modal.querySelector('.document-full') ? modal.querySelector('h3').innerText : '';
      if (drawer) return '抽屉 · ' + drawer.querySelector('#drawerTitle').innerText;
      return document.querySelector('[data-document-page] h3')?.innerText || '';
    });
    if (!key || seen.has(key)) continue;
    seen.add(key);
    await exercise('flow-' + String(seen.size).padStart(2, '0'), true, seen.size % 2 === 0);
    console.log(key);
    if (['ECN 工程变更通知', '抽屉 · 新建冒烟测试报告 · 编辑'].includes(key)) {
      await size(390);
      await exercise('small-' + seen.size, true, true);
      await size(1421);
    }
  }
  for (const title of [
    '冒烟测试报告',
    '单板测试报告',
    '长运测试报告',
    '整机测试报告',
    '测试审核',
    '版本资料',
    'ECN 工程变更通知',
    '项目复盘',
    '项目结项',
  ]) {
    assert.ok(
      [...seen].some((k) => k.includes(title)),
      title,
    );
  }
}
try {
  await size(1421);
  await project();
  await documents();
  await fullFlow();
  console.log('PASS', toggles, 'fullscreen cycles; no runtime errors');
} catch (e) {
  await shot('failure');
  throw e;
} finally {
  await browser.close();
}
