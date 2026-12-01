/** 发布阶段：正常 ECN、临时下发、归档发布与历史查询。 */
import { App } from '../../core/app.js';
import { esc, tag } from '../../core/dom.js';
import { closeDrawer, openDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { FINAL_DESIGN_STATUSES } from '../../domain/design.js';
import { can } from '../../domain/permissions.js';
import { releaseHistory, releaseStatus } from '../../domain/release-gate.js';
import { getDevReview, getFlow, getVersionAnchor } from '../../store/lifecycle.js';
import { project, state } from '../../store/state.js';
import { getReleaseGate } from '../../features/version-anchor.js';
import { logFlowNote } from '../../features/lifecycle-flow.js';
import { nowStamp } from '../../features/dev-review.js';

const ecnFields = {
  title: '变更名称',
  reason: '变更原因',
  changeContent: '变更内容',
  impactScope: '影响范围',
  plannedDate: '计划生效日期',
};
const dispatchFields = { reason: '下发原因', scope: '下发范围' };

function action(label, name, data = '', style = '') {
  return (
    '<button type="button" class="btn ' +
    style +
    '" data-closing-page-action="' +
    name +
    '" ' +
    data +
    '>' +
    label +
    '</button>'
  );
}

function canManage(gate) {
  return gate.testPass && !gate.published && can(state.role, 'release.manage');
}

function field(label, name, value, readonly = false) {
  const attr = ' data-release-field="' + esc(name) + '"' + (readonly ? ' readonly' : '');
  const input = ['title', 'plannedDate'].includes(name)
    ? '<input' +
      attr +
      (name === 'plannedDate' ? ' type="date"' : '') +
      ' value="' +
      esc(value || '') +
      '">'
    : '<textarea' + attr + '>' + esc(value || '') + '</textarea>';
  return '<label class="field">' + esc(label) + input + '</label>';
}

function fields(definitions, values, readonly = false) {
  return Object.entries(definitions)
    .map(([key, label]) => field(label, key, values?.[key], readonly))
    .join('');
}

function panel(title, detail, body, actions = '') {
  return (
    '<section class="closing-panel"><div class="closing-panel-head"><div><h3>' +
    title +
    '</h3>' +
    (detail ? '<p>' + esc(detail) + '</p>' : '') +
    '</div><div class="closing-panel-actions">' +
    actions +
    '</div></div><div class="closing-form">' +
    body +
    '</div></section>'
  );
}

function values(items) {
  return (
    '<div class="kv-grid">' +
    items
      .map(
        ([key, value]) =>
          '<div class="kv"><label>' +
          esc(key) +
          '</label><div>' +
          esc(value || '—') +
          '</div></div>',
      )
      .join('') +
    '</div>'
  );
}

function commitData(commit) {
  return 'data-release-commit="' + esc(commit) + '"';
}

function section(label, key) {
  return action(
    label,
    'section',
    'data-closing-section="' + key + '"',
    state.closingSection === key ? 'primary' : '',
  );
}

function nav() {
  return (
    '<aside class="closing-subnav"><div class="closing-subnav-head">发布阶段</div>' +
    section('发布管理', 'home') +
    section('ECN 表单', 'ecn') +
    section('PCN 表单', 'pcn') +
    section('文档归档', 'archive') +
    section('版本发布', 'versions') +
    '</aside>'
  );
}

function baseline(gate) {
  return values([
    ['版本号', gate.version],
    ['提测 Commit', gate.commit],
    ['测试审核', gate.testReview?.status || '等待测试审核通过'],
    [
      '状态',
      gate.published
        ? '已发布 · 软件已冻结'
        : gate.testPass
          ? releaseStatus(gate.record || {})
          : '未开放',
    ],
  ]);
}

function historyTable(records) {
  const rows = [...records]
    .reverse()
    .map(
      (record) =>
        '<tr><td>' +
        esc(record.version) +
        '</td><td>' +
        esc(record.commit) +
        '</td><td>' +
        (record.dispatch || record.dispatchDraft
          ? '临时下发'
          : record.legacy
            ? '历史发布'
            : '正常 ECN') +
        '</td><td>' +
        tag(releaseStatus(record), record.published ? 'green' : 'orange') +
        '</td><td>' +
        esc(record.ecn?.id || '—') +
        '</td><td>' +
        esc(record.dispatch?.at || '—') +
        '</td><td>' +
        esc(record.published?.at || '—') +
        '</td><td>' +
        esc(record.published?.by || record.dispatch?.by || record.ecn?.by || '—') +
        '</td><td>' +
        action('查看详情', 'open-record', commitData(record.commit)) +
        '</td></tr>',
    )
    .join('');
  return (
    '<div class="table-wrap"><table class="testing-table"><thead><tr><th>版本</th><th>Commit</th>' +
    '<th>发布类型</th><th>处理状态</th><th>ECN 编号</th><th>临时下发时间</th>' +
    '<th>正式发布时间</th><th>操作人</th><th>操作</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="9">暂无发布记录</td></tr>') +
    '</tbody></table></div>'
  );
}

function renderHome(gate, records) {
  const record = gate.record;
  const actions = !canManage(gate)
    ? ''
    : record?.ecn?.submittedAt
      ? section('查看待归档材料', 'archive')
      : (record?.dispatch
          ? ''
          : record?.dispatchDraft
            ? section('继续紧急发布', 'emergency-form')
            : section(record?.ecn ? '继续填写 ECN' : '填写 ECN', 'ecn')) +
        (!record?.ecn && !record?.dispatch && !record?.dispatchDraft
          ? section('紧急发布', 'emergency-form')
          : '');
  return (
    panel('发布管理', '测试审核通过后可办理 ECN 或临时下发。', baseline(gate), actions) +
    panel('发布记录', '', historyTable(records))
  );
}

function renderEcn(gate) {
  const record = gate.record;
  const ecn = record?.ecn;
  const editable =
    canManage(gate) &&
    !ecn?.submittedAt &&
    !record?.dispatchDraft &&
    (!record?.dispatch || state.ecnDispatchCommit === gate.commit);
  if (!ecn && !editable)
    return panel(
      'ECN 工程变更通知',
      record?.dispatch ? '请从临时下发记录进入补办 ECN。' : '当前版本暂无 ECN。',
      baseline(gate),
    );
  const meta = values([
    ['ECN 编号', ecn?.id || '保存后生成'],
    ['版本', gate.version],
    ['提测 Commit', gate.commit],
    ['关联临时下发', record?.dispatch?.id],
    ['提交时间', ecn?.submittedAt],
  ]);
  return panel(
    'ECN 工程变更通知',
    ecn?.submittedAt ? 'ECN 已提交' : '',
    meta + '<div class="req-form-grid">' + fields(ecnFields, ecn, !editable) + '</div>',
    editable
      ? action('保存草稿', 'save-form', commitData(gate.commit)) +
          action('提交并进入归档', 'submit-form', commitData(gate.commit), 'primary')
      : '',
  );
}

function pcnRecord() {
  return (
    state.closingForms?.pcn ||
    (state.projectId === 'thermal'
      ? {
          id: 'PCN-202608-001',
          title: '测试环境配置过程变更',
          relatedVersion: 'V2.6',
          status: '草稿',
          changeContent: '填写过程变更内容',
          impactScope: '填写影响范围与受影响流程',
          reason: '填写变更原因',
          approver: '质量负责人',
          plannedDate: '2026-08-20',
          creator: '何盈',
          created: '2026-08-16',
        }
      : null)
  );
}

function renderPcn() {
  const pcn = pcnRecord();
  return panel(
    'PCN 过程变更通知',
    '只读记录',
    pcn
      ? values([
          ['表单编号', pcn.id],
          ['关联版本', pcn.relatedVersion],
          ['状态', pcn.status],
          ['创建人', pcn.creator],
          ['创建时间', pcn.created],
          ['原审批人', pcn.approver],
        ]) +
          '<div class="req-form-grid">' +
          fields(ecnFields, pcn, true) +
          '</div>'
      : '<div class="empty-note">当前项目暂无 PCN 记录</div>',
  );
}

function renderEmergency(gate) {
  const record = gate.record;
  if (!canManage(gate) || record?.ecn || record?.dispatch)
    return renderHome(gate, releaseHistory(getVersionAnchor()));
  return panel(
    '紧急发布',
    '由有发布权限的角色确认临时下发。',
    baseline(gate) +
      '<div class="req-form-grid">' +
      fields(dispatchFields, record?.dispatchDraft) +
      '</div>',
    action('保存草稿', 'save-emergency', commitData(gate.commit)) +
      action('确认临时下发', 'dispatch-emergency', commitData(gate.commit), 'warning'),
  );
}

function archiveMaterials(gate) {
  const expected = gate.testReview?.reportIds || [];
  const reports =
    gate.testReview?.reports ||
    (expected.length ? App.getSubmittedTestReports(gate.commit, expected) : []);
  const source = getDevReview().commits.find((record) => record.commit === gate.commit);
  const ready = !!(
    gate.record?.ecn?.submittedAt &&
    source?.repo &&
    reports.length &&
    expected.every((id) =>
      reports.some((report) => report.id === id && report.commit === gate.commit),
    )
  );
  return { ready, reports, source };
}

function renderArchive(gate) {
  const archive = gate.record?.archive;
  const { ready, reports, source } = archive || archiveMaterials(gate);
  const record = gate.record;
  const materials = values([
    ['ECN', record?.ecn?.submittedAt ? record.ecn.id : '待提交'],
    ['测试报告', reports?.map((report) => report.name).join('、') || '待齐备'],
    ['GitLab 版本基线', source ? source.repo + ' · ' + gate.commit : '待关联'],
    ['归档状态', archive ? '已归档 · ' + archive.at : ready ? '待确认归档' : '材料待齐备'],
  ]);
  return panel(
    '文档归档',
    '归档成功后冻结软件版本并登记正式发布。',
    materials,
    ready && canManage(gate)
      ? action('确认归档', 'archive-all', commitData(gate.commit), 'primary')
      : '',
  );
}

function openRecord(record, gate) {
  const canFill =
    record.dispatch &&
    !record.published &&
    !record.ecn?.submittedAt &&
    record.commit === gate.commit &&
    canManage(gate);
  const archive = record.archive;
  openDrawer(
    '发布记录 · ' + record.version,
    values([
      ['版本', record.version],
      ['Commit', record.commit],
      ['状态', releaseStatus(record)],
      ['GitLab 仓库', archive?.source?.repo || record.repo],
      ['关联变更', record.changeId],
      ['临时下发编号', record.dispatch?.id],
      ['下发原因', record.dispatch?.reason],
      ['下发范围', record.dispatch?.scope],
      ['下发人', record.dispatch?.by],
      ['临时下发时间', record.dispatch?.at],
      ['ECN 编号', record.ecn?.id],
      ['ECN 变更内容', record.ecn?.changeContent],
      ['归档材料', archive?.reports?.map((report) => report.name).join('、')],
      ['归档时间', archive?.at],
      ['正式发布时间', record.published?.at],
      ['发布人', record.published?.by],
    ]),
    action('关闭', 'close-drawer') +
      (canFill ? action('ECN', 'open-ecn', commitData(record.commit), 'primary') : ''),
    state.projectId,
  );
}

function renderRelease() {
  if (state.releasePageProject !== state.projectId) {
    state.releasePageProject = state.projectId;
    state.closingSection = 'home';
    state.ecnDispatchCommit = '';
  }
  const gate = getReleaseGate();
  const records = releaseHistory(getVersionAnchor());
  const pages = {
    ecn: () => renderEcn(gate),
    pcn: renderPcn,
    archive: () => renderArchive(gate),
    versions: () => panel('版本发布', '', historyTable(records.filter((item) => item.published))),
    'emergency-form': () => renderEmergency(gate),
  };
  const body = pages[state.closingSection]?.() || renderHome(gate, records);
  return (
    '<div class="closing-reference-page"><div class="closing-stage-layout">' +
    nav() +
    '<main class="closing-main">' +
    body +
    '</main></div></div>'
  );
}
App.renderRelease = renderRelease;

function collect(definitions) {
  return Object.fromEntries(
    Object.keys(definitions).map((key) => [
      key,
      document.querySelector('#appView [data-release-field="' + key + '"]')?.value.trim() || '',
    ]),
  );
}

export function bindReleaseEvents() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-closing-page-action]');
    if (
      !button ||
      button.disabled ||
      state.view !== 'project-lifecycle' ||
      state.lifecycleStage !== 'release'
    )
      return;

    const name = button.dataset.closingPageAction;
    const commit = button.dataset.releaseCommit;
    const gate = getReleaseGate();
    const anchor = getVersionAnchor();
    if (name === 'section') {
      state.closingSection = button.dataset.closingSection;
      App.render();
      return;
    }
    if (name === 'close-drawer') return closeDrawer();
    if (name === 'open-record') {
      const record = releaseHistory(getVersionAnchor()).find((item) => item.commit === commit);
      if (record) openRecord(record, gate);
      return;
    }
    if (!canManage(gate) || commit !== gate.commit) {
      showToast('当前版本或角色不可办理此操作', 'warn');
      return;
    }
    const current = gate.record;
    if (name === 'open-ecn' && current?.dispatch && !current.ecn?.submittedAt) {
      state.ecnDispatchCommit = commit;
      state.closingSection = 'ecn';
      closeDrawer();
      App.render();
      return;
    }
    const now = nowStamp();
    const by = state.user.name;
    const record = current || { commit, version: gate.version };
    if (
      ['save-form', 'submit-form'].includes(name) &&
      state.closingSection === 'ecn' &&
      !record.ecn?.submittedAt &&
      !record.dispatchDraft &&
      (!record.dispatch || state.ecnDispatchCommit === commit)
    ) {
      const data = collect(ecnFields);
      if (name === 'submit-form' && Object.values(data).some((value) => !value))
        return showToast('请填写完整的 ECN 表单', 'warn');
      record.ecn = {
        ...record.ecn,
        ...data,
        id: record.ecn?.id || 'ECN-' + project().code + '-' + commit,
        by,
      };
      if (name === 'submit-form') {
        record.ecn.submittedAt = now;
        state.closingSection = 'archive';
        logFlowNote('已提交 ECN ' + record.ecn.id);
      }
      showToast(name === 'submit-form' ? 'ECN 已提交，等待归档' : 'ECN 草稿已保存');
    } else if (
      ['save-emergency', 'dispatch-emergency'].includes(name) &&
      state.closingSection === 'emergency-form' &&
      !record.ecn &&
      !record.dispatch
    ) {
      const data = collect(dispatchFields);
      if (name === 'save-emergency') {
        record.dispatchDraft = data;
        showToast('临时下发草稿已保存');
      } else {
        if (!data.reason || !data.scope) return showToast('请填写临时下发原因及范围', 'warn');
        record.dispatch = { ...data, id: 'TMP-' + project().code + '-' + commit, at: now, by };
        delete record.dispatchDraft;
        state.closingSection = 'home';
        logFlowNote('已临时下发 ' + commit + '，待补 ECN');
        showToast('已临时下发，等待补 ECN');
      }
    } else if (name === 'archive-all' && state.closingSection === 'archive') {
      const { ready, reports, source } = archiveMaterials(gate);
      if (!ready) return showToast('归档材料尚未齐备', 'warn');
      record.changeId = source.changeId;
      record.repo = source.repo;
      const pcn = pcnRecord();
      record.archive = structuredClone({
        at: now,
        by,
        source,
        ecn: record.ecn,
        reports,
        requirements: (state.reqRecords || []).filter((item) => item.status === '已完成'),
        designs: (state.designRecords || []).filter((item) =>
          FINAL_DESIGN_STATUSES.includes(item.status),
        ),
        pcn: pcn?.relatedVersion === gate.version ? pcn : null,
      });
      record.published = { status: '已发布', commit, version: gate.version, at: now, by };
      getFlow().steps.release = true;
      const activeProject = project();
      activeProject.version = gate.version;
      activeProject.status = '已发布';
      activeProject.flowStatus = '结项阶段';
      activeProject.progress = Math.max(Number(activeProject.progress) || 0, 95);
      state.closingSection = 'versions';
      logFlowNote('文档已归档，正式发布并冻结 ' + commit);
      showToast('归档完成，版本已正式发布');
    } else {
      return;
    }
    if (!current) (anchor.releases ??= []).push(record);
    App.render();
  });
}
