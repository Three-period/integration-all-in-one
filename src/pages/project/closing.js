/** 结项阶段：正式发布后并行办理项目结项与项目复盘。 */
import { getReleaseGate } from '../../features/version-anchor.js';
import { App } from '../../core/app.js';
import { closeDrawer, openDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { esc, tag } from '../../core/dom.js';
import { can } from '../../domain/permissions.js';
import { getFlow, getVersionAnchor } from '../../store/lifecycle.js';
import { project, state } from '../../store/state.js';
import { nowStamp } from '../../features/dev-review.js';
import { logFlowNote } from '../../features/lifecycle-flow.js';

function work() {
  const gate = getReleaseGate();
  if (!gate.published) return null;
  if (gate.closing) return gate.closing;
  const record = { commit: gate.commit, application: {}, retro: {} };
  (getVersionAnchor().closures ??= []).push(record);
  return record;
}

export function closingCanEdit(part) {
  const gate = getReleaseGate();
  return !!(
    gate.published &&
    !gate.closing?.[part]?.submittedAt &&
    can(state.role, 'closing.manage')
  );
}

App.closingReviewRecord = () => work()?.retro || {};

function nav() {
  return (
    '<aside class="release-subnav"><div class="release-subnav-head">结项阶段</div>' +
    [
      ['closing', '项目结项'],
      ['review', '项目复盘'],
    ]
      .map(
        ([key, label]) =>
          '<button class="' +
          (state.releaseSection === key ? 'active' : '') +
          '" data-release-page-action="section" data-release-section="' +
          key +
          '">' +
          label +
          '</button>',
      )
      .join('') +
    '</aside>'
  );
}

function status(record) {
  return record?.submittedAt
    ? tag('已完成', 'green')
    : record?.savedAt
      ? tag('草稿', 'orange')
      : tag('待办理', 'gray');
}

function versionInfo(published) {
  return (
    '<div class="kv-grid">' +
    [
      ['正式发布版本', published.version],
      ['正式发布 Commit', published.commit],
      ['正式发布时间', published.at],
    ]
      .map(
        ([key, value]) =>
          '<div class="kv"><label>' + key + '</label><div>' + esc(value || '—') + '</div></div>',
      )
      .join('') +
    '</div>'
  );
}

function renderApplication(gate) {
  const application = gate.closing?.application;
  const projectInfo = project();
  return (
    '<section class="release-panel"><div class="release-panel-head"><div><h3>项目结项</h3></div></div>' +
    '<div class="release-table-wrap"><table class="release-table"><thead><tr><th>项目名称</th><th>版本</th>' +
    '<th>预期完成时间</th><th>实际完成时间</th><th>办理状态</th><th>操作</th></tr></thead><tbody><tr><td>' +
    esc(projectInfo.name) +
    '</td><td>' +
    esc(gate.published.version) +
    '</td><td>' +
    esc(projectInfo.end || '—') +
    '</td><td>' +
    esc(application?.actual || '—') +
    '</td><td>' +
    status(application) +
    '</td><td><button class="op" data-release-page-action="open-detail">' +
    (closingCanEdit('application') ? '办理结项' : '查看详情') +
    '</button></td></tr></tbody></table></div></section>'
  );
}

function renderClosing() {
  if (!state.releaseSection) state.releaseSection = 'closing';
  const gate = getReleaseGate();
  const body = !gate.published
    ? '<section class="release-panel card-pad"><h3>' +
      (state.releaseSection === 'review' ? '项目复盘' : '项目结项') +
      '</h3><p>正式发布后开放办理。</p></section>'
    : '<div class="card card-pad">' +
      versionInfo(gate.published) +
      '<div class="form-foot">项目结项 ' +
      status(gate.closing?.application) +
      ' 项目复盘 ' +
      status(gate.closing?.retro) +
      '</div></div>' +
      (state.releaseSection === 'review'
        ? App.renderClosingReview(closingCanEdit('retro'), gate.commit)
        : renderApplication(gate));
  return (
    '<div class="release-reference-page"><div class="release-stage-layout">' +
    nav() +
    '<main class="release-main">' +
    body +
    '</main></div></div>'
  );
}
App.renderClosing = renderClosing;

function openApplication(gate) {
  const item = gate.closing?.application || {};
  const writable = closingCanEdit('application');
  const readonly = writable ? '' : ' readonly';
  openDrawer(
    '项目结项 · ' + project().name,
    versionInfo(gate.published) +
      '<div class="req-form-grid" data-closing-release-commit="' +
      esc(gate.commit) +
      '"><div class="req-form-field"><label>实际完成时间</label><input type="date" ' +
      'data-release-input="actual" value="' +
      esc(item.actual || '') +
      '"' +
      readonly +
      '></div>' +
      '<div class="req-form-field"><label>交付产出数量</label><input type="number" min="0" ' +
      'data-release-input="outputs" value="' +
      esc(item.outputs || '') +
      '"' +
      readonly +
      '></div>' +
      '<div class="req-form-field full"><label>交付物清单</label><textarea data-release-input="delivery"' +
      readonly +
      '>' +
      esc(item.delivery || '') +
      '</textarea></div></div>',
    '<button class="btn" data-release-drawer-action="cancel">关闭</button>' +
      (writable
        ? ['save', 'submit']
            .map(
              (action) =>
                '<button class="btn' +
                (action === 'submit' ? ' primary' : '') +
                '" data-release-drawer-action="' +
                action +
                '" data-release-commit="' +
                esc(gate.commit) +
                '">' +
                (action === 'submit' ? '提交结项' : '保存草稿') +
                '</button>',
            )
            .join('')
        : ''),
    state.projectId,
  );
  document.querySelector('#drawer').classList.add('req-drawer-large');
}

function savePart(part, submit, values) {
  const record = work();
  const at = nowStamp();
  Object.assign(record[part], values, { savedAt: at, by: state.user.name });
  const name = part === 'retro' ? '项目复盘' : '项目结项';
  if (submit) {
    record[part].submittedAt = at;
    logFlowNote(name + '已完成，关联发布 Commit ' + record.commit);
  }
  if (record.application.submittedAt && record.retro.submittedAt) {
    getFlow().steps.closing = true;
    project().flowStatus = '已结项';
    project().status = '已结项';
    project().progress = 100;
    logFlowNote('项目结项与复盘均已完成');
  }
  App.render();
  showToast(name + (submit ? '已完成' : '草稿已保存'));
}

export function bindClosingEvents() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-release-page-action], [data-release-drawer-action]');
    if (
      !button ||
      button.disabled ||
      state.view !== 'project-lifecycle' ||
      state.lifecycleStage !== 'closing'
    )
      return;
    const action = button.dataset.releasePageAction || button.dataset.releaseDrawerAction;
    if (action === 'section') {
      state.releaseSection = button.dataset.releaseSection;
      App.render();
      return;
    }
    if (action === 'cancel') return closeDrawer();
    const gate = getReleaseGate();
    if (action === 'open-detail' && gate.published) return openApplication(gate);

    const part = action.startsWith('review-') ? 'retro' : 'application';
    const submit = action === 'submit' || action === 'review-submit';
    if (button.dataset.releaseCommit !== gate.commit || !closingCanEdit(part))
      return showToast('当前版本或角色不可办理此操作', 'warn');

    if (part === 'retro') {
      const content = App.collectClosingReview();
      if (!content || (submit && !content.summary)) return showToast('请填写项目复盘正文', 'warn');
      savePart(part, submit, content);
    } else if (['save', 'submit'].includes(action)) {
      const values = Object.fromEntries(
        [...document.querySelectorAll('#drawer.show [data-release-input]')].map((input) => [
          input.dataset.releaseInput,
          input.value.trim(),
        ]),
      );
      if (!Object.hasOwn(values, 'delivery')) return;
      if (submit && (!values.actual || !values.delivery))
        return showToast('请填写实际完成时间与交付物清单', 'warn');
      closeDrawer();
      savePart(part, submit, values);
    }
  });
}
