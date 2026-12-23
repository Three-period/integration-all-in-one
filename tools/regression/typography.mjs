// Run against an isolated build: node tools/regression/typography.mjs http://localhost:4173/
import assert from 'node:assert/strict';
import { openPage, loginAs } from './browser.mjs';
import { runStep } from './scenarios.mjs';

const widths = (process.env.WIDTHS || '1440 1280 390').trim().split(/\s+/).map(Number);
const scale = [16, 14, 12, 11, 10, 9];
const { page, browser, errors, settle, fresh } = await openPage(process.argv.at(-1));
const issues = [];
let samples = 0;
let width, role;

async function step(action) {
  const result = await page.evaluate(action.login ? loginAs : runStep, action.login || action);
  await settle();
  assert.equal(result, 'ok', JSON.stringify({ width, role, action, result }));
}
async function login(name) {
  role = name;
  await step({ login: name });
}
const nav = (nav) => step({ nav });
const click = (sel) => step({ sel });
const tab = (name) => click('[data-tab="' + name + '"]');
const stage = (name) => click('[data-action=lifecycle-stage][data-stage="' + name + '"]');

// Sample the actual computed style, not a CSS declaration which could be overridden.
// Document contents have their own outline. Test the editor's lead paragraph separately.
function inspect({ scale, selectors, root, label }) {
  const scope = document.querySelector(root);
  if (!scope) throw new Error('Missing ' + root);
  const visible = (el) =>
    el.getClientRects().length &&
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const font = (el) => {
    const style = getComputedStyle(el);
    return [parseFloat(style.fontSize), Number(style.fontWeight)];
  };
  const invalid = new Set();
  const sizes = new Set();
  const checkScale = (el) => {
    const [size] = font(el);
    sizes.add(size);
    if (!scale.includes(size)) invalid.add(size + 'px ' + (el.className || el.localName));
  };
  for (const field of scope.querySelectorAll(
    'input:not([type=checkbox],[type=radio],[type=file]),textarea,select',
  )) {
    if (visible(field)) checkScale(field);
  }
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    // Exclude purely symbolic glyphs, counters and user-authored rich text.
    if (
      !/[a-zA-Z\u3400-\u9fff]/.test(node.data) ||
      el.closest('svg, [data-doc-editor], [contenteditable=true], option, script, style') ||
      !visible(el)
    )
      continue;
    checkScale(el);
  }
  const metrics = {};
  for (const [key, selector] of Object.entries(selectors)) {
    const el = [...scope.querySelectorAll(selector)].find(visible);
    if (!el) throw new Error(label + ' missing visible text: ' + selector);
    metrics[key] = font(el);
  }
  return { metrics, invalid: [...invalid], sizes: [...sizes].sort((a, b) => b - a) };
}

async function check(view, selectors, pairs = [], root = '#appView') {
  const label = [width, role, view].join('/');
  const { metrics, invalid, sizes } = await page.evaluate(inspect, {
    scale,
    selectors,
    root,
    label,
  });
  samples++;
  console.log(label, sizes.join(','), JSON.stringify(metrics));
  if (!sizes.length) issues.push(label + ' empty page');
  if (invalid.length) issues.push(label + ' outside scale: ' + invalid.join(', '));
  for (const [name, [size]] of Object.entries(metrics)) {
    if (!scale.includes(size)) issues.push(label + ' ' + name + ' ' + size + 'px');
    if (name === 'heading' && size < 14) issues.push(label + ' heading below card tier');
    if (['body', 'name', 'value', 'column'].includes(name) && size < 12)
      issues.push(label + ' ' + name + ' below body tier');
  }
  for (const [parent, child] of pairs) {
    const [a, aw] = metrics[parent],
      [b, bw] = metrics[child];
    if (a < b || (a === b && aw <= bw))
      issues.push(
        label + ' ' + parent + ' ' + a + '/' + aw + ' must outrank ' + child + ' ' + b + '/' + bw,
      );
  }
  return metrics;
}

function same(label, a, b) {
  if (JSON.stringify(a) !== JSON.stringify(b))
    issues.push(width + ' ' + label + ' differs ' + JSON.stringify([a, b]));
}

const titleNameDetail = [
  ['heading', 'name'],
  ['name', 'detail'],
];
const team = {
  heading: '.card-head:has(+ .table-wrap #team-body) b',
  name: '#team-body td',
  detail: '#team-body td small',
};
const plans = {
  heading: '.wf-plan-head strong',
  column: '[data-list=plan] th',
  name: '.wf-name',
  date: '[data-list=plan] time',
};
const stageSelectors = {
  planning: { heading: '.lc-flow-head h2' },
  requirements: {
    heading: '.approval-bar-main h3',
    column: '[data-list=req] th',
    body: '[data-list=req] td',
  },
  design: {
    heading: '.approval-bar-main h3',
    column: '[data-list=design] th',
    body: '[data-list=design] td',
  },
  testing: { heading: '.approval-bar-main h3', body: '.testing-link' },
  release: { heading: '.closing-panel-head h3' },
  closing: { category: '.closure-directory .req-category-head' },
};
const dashboard = {
  heading: '[data-widget=projects] .card-title',
  name: '[data-widget=projects] .mini-list-row strong',
  detail: '[data-widget=projects] small',
};

try {
  for (width of widths) {
    await page.setViewport({ width, height: width < 768 ? 844 : 900 });
    await fresh();
    await login('admin');
    await check(
      'dashboard',
      {
        heading: '.mg-card:has(.mg-line [data-admin-check]) .mg-head h3',
        name: '.mg-line b',
        detail: '.mg-line small',
      },
      titleNameDetail,
    );
    await click('[data-wf=config-tab][data-key="0"]');
    await check(
      'staff',
      { heading: '.mg-people .mg-head h3', name: '.mg-person div', detail: '.mg-person small' },
      titleNameDetail,
    );
    await nav('portfolio');
    await check('portfolio', { heading: '.mg-card .mg-head h3', body: '.mg-table td' }, [
      ['heading', 'body'],
    ]);

    await login('pjm');
    const work = await check('dashboard', dashboard, titleNameDetail);
    await nav('portfolio');
    if (!(await page.$('.project-card'))) await click('[data-action=toggle-project-view]');
    await check(
      'card',
      {
        heading: '.project-card h3',
        label: '.project-card-meta label',
        value: '.project-card-meta strong',
      },
      [
        ['heading', 'value'],
        ['value', 'label'],
      ],
    );
    await nav('project-basic');
    const teamFonts = await check(
      'basic',
      { heading: '#member-heading', name: '[data-assignment=developer]' },
      [['heading', 'name']],
    );
    await nav('project-overview');
    await tab('members');
    const memberFonts = await check('members', team, titleNameDetail);
    same('member field and overview name', teamFonts.name[0], memberFonts.name[0]);
    same('project form heading and field size', teamFonts.heading[0], 14);
    same('overview card heading', memberFonts.heading[0], 16);
    await tab('plans');
    const planFonts = await check('plans', plans, [
      ['heading', 'name'],
      ['name', 'date'],
    ]);

    same(
      'plan heading, column, name, date',
      [16, 14, 14, 12],
      ['heading', 'column', 'name', 'date'].map((key) => planFonts[key][0]),
    );

    await login('dev');
    same('dashboard across roles', work, await check('dashboard', dashboard));
    await tab('contacts');
    await check('contacts', { name: '.contact .grow strong', detail: '.contact .grow small' }, [
      ['name', 'detail'],
    ]);
    const duplicated = await page.$$eval('.contact', (rows) =>
      rows.some((row) => {
        const name = row.querySelector('.grow strong')?.firstChild?.textContent.trim();
        return name && row.innerText.split(name).length > 2;
      }),
    );
    if (duplicated) issues.push(width + ' contacts duplicate name');
    await tab('tasks');
    await check(
      'tasks',
      { heading: '.wf-personal .wf-wrap strong', name: '.wf-task strong', detail: '.wf-task p' },
      titleNameDetail,
    );
    await nav('project-overview');
    await tab('plans');
    same('plans across roles', planFonts, await check('plans', plans));
    await nav('project-lifecycle');
    for (const key of [
      'planning',
      'requirements',
      'design',
      'development',
      'testing',
      'release',
      'closing',
    ]) {
      await stage(key);
      await step({ check: '[data-stage="' + key + '"].stage-tab.active' });
      if (key === 'development') {
        await check(
          key,
          {
            heading: '.v35-ide-top strong',
            placeholder: '.v35-ide-empty h3',
            body: '.v35-ide-empty p',
          },
          [
            ['heading', 'placeholder'],
            ['placeholder', 'body'],
          ],
        );
        await click('[data-v35=open][data-kind=self]');
        await check(
          'self',
          { heading: '.testing-template-head span', body: '#v35SelfEditor p' },
          [['heading', 'body']],
          '#drawer.show',
        );
        if (
          !(await page.$eval(
            '#v35SelfEditor',
            (el) => el.innerText.includes('自测报告') && !el.innerText.includes('冒烟测试报告'),
          ))
        )
          issues.push(width + ' self-test template uses incorrect report');
        await click('#drawer.show [data-action=close-drawer]');
      } else {
        const selectors = stageSelectors[key];
        await check(
          key,
          { active: '.stage-tab.active', ...selectors },
          selectors.body ? [['heading', 'body']] : [],
        );
      }
    }
    await login('qa');
    await nav('project-overview');
    await tab('plans');
    same('test engineer plans', planFonts, await check('plans', plans));
    await login('reviewer');
    await nav('project-lifecycle');
    await stage('development');
    await check('review', { heading: '.approval-bar-main h3', status: '.approval-checks span' }, [
      ['heading', 'status'],
    ]);
  }
  assert.deepEqual(errors, []);
  console.log(samples + ' states, ' + issues.length + ' violations');
  if (issues.length) throw new Error(issues.join('\n'));
} finally {
  await browser.close();
}
