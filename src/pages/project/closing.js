import { roles, member, manager } from '../../features/scope.js';
/** 结项阶段：每个正式发布版本分别保存一份项目结项与复盘。 */
import { getReleaseGate } from '../../features/version-anchor.js';
import { App } from '../../core/app.js';
import { closeDrawer, openDocumentDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { esc, tag } from '../../core/dom.js';

import { releaseHistory } from '../../domain/release-gate.js';
import { getFlow, getVersionAnchor } from '../../store/lifecycle.js';
import { project, state } from '../../store/state.js';
import { nowStamp } from '../../features/dev-review.js';
import { logFlowNote } from '../../features/lifecycle-flow.js';

const sections = { closing: '项目结项', review: '项目复盘' };

function closure(commit) {
  return getVersionAnchor().closures?.find((item) => item.commit === commit);
}

function creationBlocker(part, gate) {
  if (project().status === '已结项') return '项目已结项';
  if (part === 'retro') {
    if (!getFlow().steps.planning) return '立项后开放复盘';
    if (!manager() && !(roles().length && member(project())?.retro)) return '未获复盘编辑权限';
    return project().retro?.submittedAt ? '复盘已提交' : '';
  }
  if (!manager() || !gate.published) return '正式发布后由项目经理办理';

  if (gate.closing?.[part]?.submittedAt) return '当前版本已提交，请查看详情';
  return '';
}

function writable(part, gate = getReleaseGate()) {
  return !creationBlocker(part, gate);
}

function publishedFor(commit) {
  return releaseHistory(getVersionAnchor()).find((item) => item.commit === commit)?.published;
}

App.closingReviewRecord = () => {
  const editor = state.closingEditor;
  if (!editor || editor.projectId !== state.projectId || editor.part !== 'retro') return {};
  return (editor.early ? project().retro : closure(editor.commit)?.retro) || editor.draft;
};

function versionInfo(published) {
  return (
    '<div class="closure-version-fields">' +
    [
      ['正式发布版本', published?.version],
      ['正式发布 Commit', published?.commit],
      ['正式发布时间', published?.at],
    ]
      .map(
        ([label, value]) =>
          '<div><span>' + label + '</span><strong>' + esc(value || '—') + '</strong></div>',
      )
      .join('') +
    '</div>'
  );
}

function nav() {
  return (
    '<aside class="req-category-nav closure-directory"><div class="req-category-head">结项阶段</div>' +
    Object.entries(sections)
      .map(
        ([key, label]) =>
          '<button type="button" class="' +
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
  return record.submittedAt ? '已完成' : '草稿';
}

function recordsFor(part) {
  const live =
    part === 'retro' && project().retro
      ? [{ ...project().retro, published: { version: '项目复盘', commit: 'project' } }]
      : [];
  return live.concat(
    [...releaseHistory(getVersionAnchor())].reverse().flatMap(({ commit, published }) => {
      const row = closure(commit)?.[part];
      return published && (row?.savedAt || row?.submittedAt) ? [{ ...row, published }] : [];
    }),
  );
}

function renderList(part, gate) {
  const app = part === 'application';
  const title = sections[app ? 'closing' : 'review'];
  const query = (state.closureQuery || '').trim().toLowerCase();
  const filter = state.closureFilter || '';
  const rows = recordsFor(part).filter(
    (row) =>
      (!filter || status(row) === filter) &&
      [
        row.published.version,
        row.published.commit,
        project().name,
        row.by,
        row.summary,
        row.delivery,
      ].some((value) =>
        String(value || '')
          .toLowerCase()
          .includes(query),
      ),
  );
  const headers = app
    ? ['项目名称', '版本', '实际完成时间', '交付数量', '交付物清单', '状态', '办理人', '操作']
    : ['项目名称', '版本', '复盘摘要', '更新时间', '状态', '办理人', '操作'];
  const body = rows
    .map((row) => {
      const values = app
        ? [project().name, row.published.version, row.actual, row.outputs, row.delivery]
        : [project().name, row.published.version, row.summary, row.submittedAt || row.savedAt];
      return (
        '<tr>' +
        values.map((value) => '<td>' + esc(value || '—') + '</td>').join('') +
        '<td>' +
        tag(status(row), row.submittedAt ? 'green' : 'orange') +
        '</td><td>' +
        esc(row.by || '—') +
        '</td><td><button class="op" data-release-page-action="open-detail"' +
        ' data-release-commit="' +
        esc(row.published.commit) +
        '">查看详情</button></td></tr>'
      );
    })
    .join('');
  const blocker = creationBlocker(part, gate);
  const create =
    '<button type="button" class="btn primary" data-release-page-action="create"' +
    (blocker ? ' disabled aria-describedby="closure-create-reason"' : '') +
    '>＋ ' +
    (!blocker && gate.closing?.[part]?.savedAt ? '继续草稿' : app ? '新建结项' : '新建复盘') +
    '</button>';
  return (
    '<section class="req-list-panel closure-list" aria-label="' +
    title +
    '"><div class="req-create-row">' +
    create +
    '<button class="btn req-search-icon" type="button" aria-label="搜索" data-release-page-action="focus-search">⌕</button>' +
    '<button class="btn" data-release-page-action="toggle-filters">筛选</button>' +
    (blocker
      ? '<span id="closure-create-reason" class="mini-note">' + esc(blocker) + '</span>'
      : '') +
    '</div>' +
    '<div class="req-searchline"><input class="input" data-closure-query aria-label="搜索记录" ' +
    'placeholder="搜索项目／版本／办理人" value="' +
    esc(state.closureQuery || '') +
    '"><span>按状态、版本和办理人查找记录</span></div>' +
    (state.closureFiltersOpen
      ? '<div class="req-filter-panel"><label>状态 <select class="input" data-closure-filter>' +
        ['', '草稿', '已完成']
          .map(
            (key) =>
              '<option value="' +
              key +
              '"' +
              (key === filter ? ' selected' : '') +
              '>' +
              (key || '全部') +
              '</option>',
          )
          .join('') +
        '</select></label></div>'
      : '') +
    '<div class="release-table-wrap"><table class="release-table"><thead><tr>' +
    headers.map((key) => '<th>' + key + '</th>').join('') +
    '</tr></thead><tbody>' +
    (body ||
      '<tr><td colspan="' +
        headers.length +
        '">' +
        (!app || gate.published ? '暂无匹配的记录' : '正式发布后开放办理') +
        '</td></tr>') +
    '</tbody></table></div></section>'
  );
}

function renderClosing() {
  if (state.closureProject !== state.projectId) {
    state.closureProject = state.projectId;
    state.releaseSection = 'closing';
    state.closureQuery = '';
    state.closureFilter = '';
    state.closureFiltersOpen = false;
  }
  const gate = getReleaseGate();
  const latest =
    gate.published ||
    releaseHistory(getVersionAnchor())
      .filter((item) => item.published)
      .at(-1)?.published;
  return (
    '<section class="approval-bar closure-version-card">' +
    versionInfo(latest) +
    '</section>' +
    '<div class="release-reference-page"><div class="release-stage-layout closure-stage-layout">' +
    nav() +
    renderList(state.releaseSection === 'review' ? 'retro' : 'application', gate) +
    '</div></div>'
  );
}
App.renderClosing = renderClosing;

function drawerActions(part, commit, editable) {
  const data = ' data-release-commit="' + esc(commit) + '"';
  const button = (key, label, css = '') =>
    '<button class="btn ' +
    css +
    '" data-release-drawer-action="' +
    key +
    '"' +
    data +
    '>' +
    label +
    '</button>';
  const close = button('cancel', '关闭');
  return editable
    ? button(part === 'retro' ? 'review-save' : 'save', '保存草稿') +
        close +
        button(
          part === 'retro' ? 'review-submit' : 'submit',
          part === 'retro' ? '提交' : '提交结项',
          'primary',
        )
    : close;
}

function applicationForm(item, commit, editable) {
  const readonly = editable ? '' : ' readonly';
  return (
    '<div class="req-form-grid" data-closing-release-commit="' +
    esc(commit) +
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
    '</textarea></div></div>'
  );
}

function openEditor(part, commit, create) {
  const gate = getReleaseGate();
  const early = part === 'retro' && (create || commit === 'project');
  if (early) commit = gate.commit;
  const published = early ? { version: project().name } : publishedFor(commit);
  if (!published) return;
  const editable = (part !== 'retro' || early) && gate.commit === commit && writable(part, gate);
  const item = (early ? project().retro : closure(commit)?.[part]) || {};
  if (create ? !editable : !item.savedAt && !item.submittedAt) return;

  state.closingEditor = { part, early, commit, projectId: state.projectId, draft: {} };
  const title = sections[part === 'retro' ? 'review' : 'closing'];
  openDocumentDrawer(
    (editable && create ? '新建' : '') + title + ' · ' + published.version,
    '<div class="project-detail-content closure-drawer-content">' +
      versionInfo(published) +
      (part === 'retro'
        ? App.renderClosingReview(editable)
        : applicationForm(item, commit, editable)) +
      '</div>',
    drawerActions(part, commit, editable),
    state.projectId,
  );
  document.querySelector('#drawer').classList.add('req-drawer-large');
}

function savePart(part, commit, submit, content) {
  if (part === 'retro') {
    const at = nowStamp();
    project().retro = {
      ...content,
      savedAt: at,
      by: state.user.name,
      ...(submit ? { submittedAt: at } : {}),
    };
    logFlowNote(submit ? '提交项目复盘' : '保存项目复盘草稿');
    closeDrawer();
    App.render();
    showToast(submit ? '项目复盘已完成' : '项目复盘草稿已保存');
    return;
  }
  let record = closure(commit);
  if (!record) {
    record = { commit, application: {}, retro: {} };
    (getVersionAnchor().closures ??= []).push(record);
  }
  const at = nowStamp();
  Object.assign((record[part] ??= {}), content, { savedAt: at, by: state.user.name });
  const name = sections[part === 'retro' ? 'review' : 'closing'];
  if (submit) {
    record[part].submittedAt = at;
    logFlowNote(name + '已完成，关联发布 Commit ' + commit);
  }
  if (record.application.submittedAt) {
    getFlow().steps.closing = true;
    project().flowStatus = '已结项';
    project().status = '已结项';
    project().progress = 100;
    logFlowNote('项目结项已完成');
  }
  closeDrawer();
  App.render();
  showToast(name + (submit ? '已完成' : '草稿已保存'));
}

function inClosing() {
  return state.view === 'project-lifecycle' && state.lifecycleStage === 'closing';
}

export function bindClosingEvents() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-release-page-action], [data-release-drawer-action]');
    if (!button || button.disabled || !inClosing()) return;
    const action = button.dataset.releasePageAction || button.dataset.releaseDrawerAction;
    const part = state.releaseSection === 'review' ? 'retro' : 'application';
    if (action === 'section') {
      state.releaseSection = button.dataset.releaseSection;
      state.closureQuery = '';
      state.closureFilter = '';
      state.closureFiltersOpen = false;
      App.render();
      return;
    }
    if (action === 'focus-search') return document.querySelector('[data-closure-query]')?.focus();
    if (action === 'toggle-filters') {
      state.closureFiltersOpen = !state.closureFiltersOpen;
      App.render();
      return;
    }
    const gate = getReleaseGate();
    if (action === 'create') return openEditor(part, gate.commit, true);
    if (action === 'open-detail') return openEditor(part, button.dataset.releaseCommit, false);
    if (action === 'cancel') return closeDrawer();

    const editor = state.closingEditor;
    if (
      button.dataset.releaseCommit !== gate.commit ||
      editor?.commit !== gate.commit ||
      editor.projectId !== state.projectId ||
      !writable(editor.part, gate)
    )
      return showToast('当前版本或角色不可办理此操作', 'warn');

    if (editor.part === 'retro' && ['review-save', 'review-submit'].includes(action)) {
      const content = App.collectClosingReview();
      if (!content || (action === 'review-submit' && !content.summary))
        return showToast('请填写项目复盘正文', 'warn');
      savePart('retro', gate.commit, action === 'review-submit', {
        ...content,
        v491Comments: App.closingReviewRecord().v491Comments || [],
      });
    } else if (editor.part === 'application' && ['save', 'submit'].includes(action)) {
      const values = Object.fromEntries(
        [...document.querySelectorAll('#drawer.show [data-release-input]')].map((input) => [
          input.dataset.releaseInput,
          input.value.trim(),
        ]),
      );
      if (!Object.hasOwn(values, 'delivery')) return;
      if (action === 'submit' && (!values.actual || !values.delivery))
        return showToast('请填写实际完成时间与交付物清单', 'warn');
      savePart('application', gate.commit, action === 'submit', values);
    }
  });
  document.addEventListener('input', (event) => {
    if (!inClosing() || !event.target.matches('[data-closure-query]')) return;
    state.closureQuery = event.target.value;
    const position = event.target.selectionStart;
    App.render();
    const field = document.querySelector('[data-closure-query]');
    field?.focus();
    field?.setSelectionRange(position, position);
  });
  document.addEventListener('change', (event) => {
    if (!inClosing() || !event.target.matches('[data-closure-filter]')) return;
    state.closureFilter = event.target.value;
    App.render();
  });
}
