import { fullscreenButton } from '../components/document-view.js';
import { assigned } from './scope.js';
/** 设计阶段的测试总体方案。各章节分开保存，冒烟工作台可直接引用固定章节。 */
import { documentFormattingButtons } from '../components/document-tools.js';
import { isStageDone } from './lifecycle-flow.js';
import { can } from '../domain/permissions.js';
import { esc } from '../core/dom.js';
import { getFlow } from '../store/lifecycle.js';
import { isCut } from '../domain/flow-cuts.js';
import { recordDeliveryTestPlan } from './delivery-run.js';
import { finishTestPlan } from './testing-tasks.js';
import { project, state } from '../store/state.js';

const sections = [
  ['overview', '总体测试方案'],
  ['smoke', '冒烟测试方案'],
];

export function testPlanState() {
  if (!isStageDone('requirements')) return 'pending';
  return getFlow().docs.testPlan ? 'done' : 'current';
}

function canEditTestPlan() {
  return (
    !isCut(project().flowCuts, 'testPlan') &&
    assigned('plan', 'tester') &&
    can(state.role, 'design.editTestPlan') &&
    isStageDone('requirements')
  );
}

const allowedTags = new Set(['b', 'strong', 'i', 'em', 'p', 'div', 'br', 'ul', 'ol', 'li']);

/** 保留编辑工具产生的格式，移除外部富文本的属性与可执行内容。 */
function safeSectionHtml(html) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.body.querySelectorAll('script, style, template').forEach((node) => node.remove());
  if (!parsed.body.textContent.trim()) return '';
  function render(node) {
    if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.localName;
    const content = Array.from(node.childNodes, render).join('');
    if (!allowedTags.has(tag)) return content;
    return tag === 'br' ? '<br>' : '<' + tag + '>' + content + '</' + tag + '>';
  }
  return Array.from(parsed.body.childNodes, render).join('');
}

export function renderTestPlan() {
  const editable = canEditTestPlan();
  const plan = getFlow().docs.testPlan || getFlow().returnedTestPlanDraft || {};
  return (
    '<section class="req-list-panel design-test-plan" data-document-page data-test-plan>' +
    '<div class="req-create-row"><strong>测试总体方案</strong></div>' +
    '<div class="design-test-plan-body">' +
    sections
      .map(
        ([key, title]) =>
          '<h4>' +
          title +
          '</h4><div class="v33-doc">' +
          (editable
            ? '<div class="v33-doc-toolbar">' + documentFormattingButtons() + '</div>'
            : '') +
          '<div class="v33-doc-content" data-test-plan-section="' +
          key +
          '" contenteditable="' +
          editable +
          '" role="textbox" aria-multiline="true" aria-readonly="' +
          !editable +
          '" aria-label="' +
          title +
          '">' +
          (plan[key] || (editable ? '' : '<span class="mini-note">待补充</span>')) +
          '</div></div>',
      )
      .join('') +
    '</div><div class="document-actions">' + fullscreenButton() +
    (editable
      ? '<button class="btn primary" type="button" data-design-page-action="save-test-plan">保存</button>'
      : '') +
    '</div></section>'
  );
}

export function saveTestPlan(root) {
  if (!root || state.lifecycleStage !== 'design' || !canEditTestPlan()) return false;
  const plan = Object.fromEntries(
    sections.map(([key]) => [
      key,
      safeSectionHtml(root.querySelector('[data-test-plan-section="' + key + '"]').innerHTML),
    ]),
  );
  const docs = getFlow().docs;
  plan.revision = (docs.testPlan?.revision || 0) + 1;
  plan.version = project().version;
  if (sections.some(([key]) => plan[key])) docs.testPlan = plan;
  else delete docs.testPlan;
  recordDeliveryTestPlan(docs.testPlan || null);
  if (docs.testPlan) {
    const flow = getFlow();
    if (flow.needsRevisedTestPlan) {
      delete flow.needsRevisedTestPlan;
      if (isStageDone('design')) project().flowStatus = '开发阶段';
    }
    delete flow.returnedTestPlanDraft;
    if (plan.smoke) finishTestPlan();
  }
  return true;
}

export function renderSmokePlan(checklist=false, selected=[]) {
  if(checklist&&!isCut(project().flowCuts, 'testPlan')) {
    const cases=['设备上电与启动','核心功能基本操作','数据采集与通信','异常恢复与告警','关键接口响应'];
    return `<div class="smoke-checklist"><label><input type="checkbox" data-smoke-all ${cases.every((_,i)=>selected.includes(String(i)))?'checked':''}> 全选冒烟测试用例</label>${cases.map((v,i)=>`<label><input type="checkbox" data-smoke-case="${i}" ${selected.includes(String(i))?'checked':''}> SMK-0${i+1} · ${v}</label>`).join('')}</div>`;
  }
  if (isCut(project().flowCuts, 'testPlan')) return '<p class="mini-note">测试总体方案已裁剪</p>';
  const html = getFlow().docs.testPlan?.smoke;
  return (
    `<p class="mini-note">来源：设计阶段 / 测试文档 / 测试总体方案 ${esc(getFlow().docs.testPlan?.version || '')} ${getFlow().docs.testPlan?.revision ? '第 ' + getFlow().docs.testPlan.revision + ' 版' : ''}</p>` +
    (html
      ? '<div class="v33-doc"><div class="v33-doc-content">' + html + '</div></div>'
      : '<div class="v35-empty">待补充</div>')
  );
}

export function testingReference() {
  const plan = getFlow().docs.testPlan;
  if (!plan || state.testingSection === 'system' || state.testingSection === 'defects') return '';
  return `<details class="wf-log"><summary>测试总体方案 · ${esc(plan.version || project().version)} · 第 ${plan.revision || 1} 版</summary>${plan.overview || ''}${renderSmokePlan()}</details>`;
}
document.addEventListener('change',e=>{
  if(e.target.matches('[data-smoke-all]'))document.querySelectorAll('[data-smoke-case]').forEach(el=>el.checked=e.target.checked);
  if(e.target.matches('[data-smoke-case]')){const all=document.querySelector('[data-smoke-all]');if(all)all.checked=[...document.querySelectorAll('[data-smoke-case]')].every(el=>el.checked);}
});
