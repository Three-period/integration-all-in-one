import { fullscreenButton } from '../../components/document-view.js';
import { manager, roles, workOwner } from '../../features/scope.js';
/** 发布阶段：正常 ECN、临时下发、归档发布与历史查询。 */
import { syncReleaseTask } from '../../features/testing-tasks.js';
import { App } from '../../core/app.js';
import { esc, tag } from '../../core/dom.js';
import { closeDrawer, openDocumentDrawer } from '../../components/overlays.js';
import { showToast } from '../../components/toast.js';
import { isCut } from '../../domain/flow-cuts.js';
import {
  approvedProjectPlanning,
  deliveryRun,
  reusableDeliveries,
} from '../../features/delivery-run.js';
import { can } from '../../domain/permissions.js';
import { releaseHistory, releaseStatus } from '../../domain/release-gate.js';
import { getDevReview, getFlow, getVersionAnchor } from '../../store/lifecycle.js';
import { project, state } from '../../store/state.js';
import { openMaterialPackage } from './overview.js';
import { archivedCommitLink, renderReleaseCommitDetails } from '../../features/test-feedback.js';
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
  return gate.testPass && !gate.published && (manager() || roles().includes('rdManager'));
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

function panel(title, detail, body, actions = '', documentView = false) {
  return (
    '<section class="closing-panel"' + (documentView ? ' data-document-page' : '') + '><div class="closing-panel-head"><div><h3>' +
    title +
    '</h3>' +
    (detail ? '<p>' + esc(detail) + '</p>' : '') +
    '</div><div class="closing-panel-actions">' +
    (documentView ? '' : actions) +
    '</div></div><div class="closing-form">' +
    body +
    '</div>' + (documentView ? '<div class="closing-panel-actions document-actions">' + fullscreenButton() + actions + '</div>' : '') + '</section>'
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

function section(label, key, style = '') {
  return action(label, 'section', 'data-closing-section="' + key + '"', style);
}

function nav() {
  const active = state.closingSection === 'emergency-form' ? 'home' : state.closingSection;
  return (
    '<aside class="closing-subnav"><div class="closing-subnav-head">发布阶段</div>' +
    [
      ['home', '发布管理'],
      ['ecn', 'ECN 表单'],
      ['pcn', 'PCN 表单'],
      ['versions', '版本发布'],
    ]
      .map(([key, label]) => section(label, key, active === key ? 'active' : ''))
      .join('') +
    '</aside>'
  );
}

function baseline(gate) {
  return values([
    ['版本号', gate.version],
    ['提测 Commit', gate.commit],
    [
      '整机测试审核',
      gate.systemTestReview?.status ||
        (gate.published
          ? '已发布'
          : isCut(project().flowCuts, 'systemTesting')
            ? '已裁剪'
            : '等待整机测试审核通过'),
    ],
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

function releaseEntries(gate) {
  if (!can(state.role, 'release.manage')) return '';
  const record = gate.record;
  const enabled = canManage(gate);
  return (
    '<div class="release-entry-actions">' +
    (isCut(project().flowCuts, 'emergency')
      ? ''
      : action(
          '紧急发布通道',
          'section',
          'data-closing-section="emergency-form"' +
            (!enabled || record?.ecn || record?.dispatch ? ' disabled' : ''),
          'release-entry',
        )) +
    action(
      'ECN',
      'section',
      'data-closing-section="ecn"' +
        (!enabled || record?.dispatchDraft || (record?.dispatch && !record.ecn?.submittedAt)
          ? ' disabled'
          : ''),
      'release-entry',
    ) +
    '</div>'
  );
}

function renderHome(gate, records) {
  return (
    '<div class="release-summary">' +
    panel('发布管理', '', baseline(gate)) +
    '</div>' +
    panel('发布记录', '', historyTable(records))
  );
}

function reuseOptions() {
  const run = getFlow().deliveryRun;
  const versions = releaseHistory(getVersionAnchor())
    .filter((record) => record.archive)
    .slice()
    .reverse();
  return versions.flatMap((record) =>
    reusableDeliveries(record.archive, run?.publishedCommit ? null : run).map((option) => ({
      ...option,
      key: record.commit + ':' + option.key,
      origin: { version: record.version, commit: record.commit },
    })),
  );
}

function renderReuseOptions(selected) {
  const options = reuseOptions();
  if (!options.length) return '';
  return (
    '<div class="detail-section"><h4>沿用历史文档</h4><div class="req-form-grid">' +
    options
      .map(
        ({ key, label, origin }) =>
          '<label class="field"><span><input type="checkbox" data-release-reuse value="' +
          esc(key) +
          '"' +
          (selected.includes(key) ? ' checked' : '') +
          '> ' +
          esc(origin.version + ' · ' + label) +
          '</span></label>',
      )
      .join('') +
    '</div></div>'
  );
}

function renderEcn(gate) {
  const record = gate.record;
  const ecn = record?.ecn;
  const canArchive =
    canManage(gate) &&
    !record?.dispatchDraft &&
    (!record?.dispatch || !!ecn?.submittedAt || state.ecnDispatchCommit === gate.commit);
  const editable = canArchive && !ecn?.submittedAt;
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
  return (
    '<div class="release-edit-form">' +
    panel(
      'ECN 工程变更通知',
      ecn?.submittedAt ? 'ECN 已提交' : '',
      (canArchive
        ? '<div class="wf-wrap"><label>模拟执行结果 <select class="input" id="receipt"><option>成功</option>' +
          (record?.archive ? '' : '<option>归档失败</option>') +
          '<option>发布失败</option></select></label>' +
          esc(record?.failure ? record.failure + '失败，请重试' : '') +
          '</div>'
        : '') +
        meta +
        '<div class="req-form-grid">' +
        fields(ecnFields, ecn, !editable) +
        '</div>' +
        (editable ? renderReuseOptions(record?.reusedDeliveryKeys || []) : ''),
      (editable ? action('保存草稿', 'save-form', commitData(gate.commit)) : '') +
        (canArchive
          ? action(
              record?.failure ? '重试' + record.failure : '提交 ECN 并归档发布',
              'submit-form',
              commitData(gate.commit),
              'primary',
            )
          : ''),
      true,
    ) +
    '</div>'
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
    '', Boolean(pcn),
  );
}

function renderEmergency(gate) {
  const record = gate.record;
  if (isCut(project().flowCuts, 'emergency') || !canManage(gate) || record?.ecn || record?.dispatch)
    return renderHome(gate, releaseHistory(getVersionAnchor()));
  return (
    '<div class="release-edit-form">' +
    panel(
      '紧急发布',
      '由有发布权限的角色确认临时下发。',
      baseline(gate) +
        '<div class="req-form-grid">' +
        fields(dispatchFields, record?.dispatchDraft) +
        '</div>',
      action('保存草稿', 'save-emergency', commitData(gate.commit)) +
        action('确认临时下发', 'dispatch-emergency', commitData(gate.commit), 'warning'),
      true,
    ) +
    '</div>'
  );
}

function archiveMaterials(gate, selected) {
  const cuts = project().flowCuts;
  const reviews = [
    ['testing', gate.testReview],
    ['systemTesting', gate.systemTestReview],
  ].map(([stage, review]) => {
    if (!isCut(cuts, stage)) return review;
    const reports = App.testReportRequirements(stage, gate.commit)
      .items.filter((row) => row.row)
      .map((row) => row.row);
    return { status: '已裁剪', reports, reportIds: reports.map((row) => row.id) };
  });
  const expected = [...new Set(reviews.flatMap((review) => review?.reportIds || []))];
  const reports = reviews.flatMap(
    (review) =>
      review?.reports ||
      (review?.reportIds ? App.getSubmittedTestReports(gate.commit, review.reportIds) : []),
  );
  const d = getDevReview();
  const source = d.commits.find((record) => record.commit === gate.commit);
  const missing = [];
  if (!source?.repo) missing.push('GitLab 代码基线');
  if (
    !expected.length ||
    !expected.every((id) =>
      reports.some((report) => report.id === id && report.commit === gate.commit),
    )
  )
    missing.push('当前版本的测试报告');

  const run = deliveryRun();
  const handoffRunId = getVersionAnchor().handoffRunId;
  if (handoffRunId && handoffRunId !== run.id) missing.push('与提测 Commit 对应的生命周期');
  const requirements = isCut(cuts, 'requirements-delivery') ? [] : [...run.requirements];
  const designs = run.designs.filter((row) => !isCut(cuts, 'design-delivery:' + row.docType));
  let testPlan = isCut(cuts, 'testPlan') ? null : run.testPlan;
  for (const option of reuseOptions().filter(({ key }) => selected.includes(key))) {
    const item = { ...option.item, reusedFrom: option.origin };
    if (option.kind === 'requirements' && !requirements.some((row) => row.id === item.id))
      requirements.push(item);
    if (option.kind === 'designs' && !designs.some((row) => row.docType === item.docType))
      designs.push(item);
    if (option.kind === 'testPlan' && !testPlan) testPlan = item;
  }
  const [testReview, systemTestReview] = reviews.map((review) => ({
    status: review.status,
    reviewer: review.reviewer,
    at: review.at,
  }));
  const pcn = pcnRecord();
  return {
    missing,
    snapshot: {
      status: '已归档',
      runId: run.id,
      cuts,
      source,
      planning: approvedProjectPlanning(),
      requirements,
      designs,
      testPlan,
      development: {
        smokes: d.smokes.filter((item) => item.commit === gate.commit),
        selfTests: d.selfTests.filter((item) => item.commit === gate.commit),
        runs: d.runs.filter((item) => item.commit === gate.commit),
        manual: (d.manual || []).filter((item) => item.commit === gate.commit),
        review: d.approval?.commit === gate.commit ? d.approval : null,
      },
      reports: expected
        .map((id) => reports.find((report) => report.id === id && report.commit === gate.commit))
        .filter(Boolean),
      testReview,
      systemTestReview,
      pcn: pcn?.relatedVersion === gate.version ? pcn : null,
    },
  };
}

function publish(record, gate, ecn, snapshot, at, by) {
  const archive = record.archive || structuredClone({ ...snapshot, ecn, at, by });
  Object.assign(record, {
    changeId: snapshot.source.changeId,
    repo: snapshot.source.repo,
    ecn,
    archive,
    published: { status: '已发布', commit: gate.commit, version: gate.version, at, by },
  });
  deliveryRun().publishedCommit = gate.commit;
  getFlow().steps.release = true;
  const p = project();
  p.version = gate.version;
  p.status = '已发布';
  p.flowStatus = '结项阶段';
  p.progress = Math.max(Number(p.progress) || 0, 95);
  state.closingSection = 'versions';
  logFlowNote('文档已归档，正式发布并冻结 ' + gate.commit);
  showToast('归档完成，版本已正式发布');
}

function openRecord(record, gate) {
  const canFill =
    record.dispatch &&
    !record.published &&
    !record.ecn?.submittedAt &&
    record.commit === gate.commit &&
    canManage(gate);
  const archive = record.archive;
  const ecn = archive?.ecn || record.ecn;
  const code = archivedCommitLink(archive?.source?.repo || record.repo, record.commit);
  const materials =
    '<div class="release-materials">' +
    '<div><strong>项目资料</strong>' +
    (archive
      ? action('查看项目资料', 'open-documents', commitData(record.commit))
      : '<span>暂无归档</span>') +
    '</div><div><strong>GitLab 代码</strong>' +
    action('查看代码', 'open-code-detail', commitData(record.commit)) +
    (code || '<span>暂无代码链接</span>') +
    '</div><div><strong>ECN 表单</strong>' +
    (canFill
      ? action('ECN', 'open-ecn', commitData(record.commit), 'primary')
      : ecn
        ? action('查看 ECN', 'open-ecn-detail', commitData(record.commit))
        : '<span>暂无 ECN</span>') +
    '</div></div>';
  openDocumentDrawer(
    '发布记录 · ' + record.version,
    '<div class="project-detail-content release-record-detail"><div class="release-record-summary">' +
      values([
        ['版本', record.version],
        ['状态', releaseStatus(record)],
        ['关联变更', record.changeId],
        ['正式发布时间', record.published?.at],
        ['发布人', record.published?.by],
        ['归档状态', archive?.status || (archive ? '已归档' : '暂无归档')],
        ['归档时间', archive?.at],
        ...(record.dispatch
          ? [
              ['临时下发编号', record.dispatch.id],
              ['下发原因', record.dispatch.reason],
              ['下发范围', record.dispatch.scope],
              ['下发人', record.dispatch.by],
              ['临时下发时间', record.dispatch.at],
            ]
          : []),
      ]) +
      '</div>' +
      materials +
      '</div>',
    action('关闭', 'close-drawer'),
    state.projectId,
  );
  document.querySelector('#drawer').classList.add('req-drawer-large');
}

function openEcnDetail(record) {
  const ecn = record.archive?.ecn || record.ecn;
  if (!ecn) return;
  openDocumentDrawer(
    'ECN 工程变更通知',
    '<div class="release-edit-form">' +
      values([
        ['ECN 编号', ecn.id],
        ['版本', record.version],
        ['提交时间', ecn.submittedAt],
        ['提交人', ecn.by],
        ['关联临时下发', record.dispatch?.id],
      ]) +
      '<div class="req-form-grid">' +
      fields(ecnFields, ecn, true) +
      '</div></div>',
    action('返回发布详情', 'open-record', commitData(record.commit)),
    state.projectId,
  );
}

function openCodeDetail(record) {
  openDocumentDrawer(
    'GitLab 版本 · ' + record.commit,
    renderReleaseCommitDetails(getDevReview(), record),
    action('返回发布详情', 'open-record', commitData(record.commit)),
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
    versions: () => panel('版本发布', '', historyTable(records.filter((item) => item.published))),
    'emergency-form': () => renderEmergency(gate),
  };
  const body = pages[state.closingSection]?.() || renderHome(gate, records);
  return (
    '<div class="closing-reference-page">' +
    releaseEntries(gate) +
    '<div class="closing-stage-layout release-stage-content">' +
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
      if (
        button.dataset.closingSection === 'emergency-form' &&
        isCut(project().flowCuts, 'emergency')
      )
        return;
      state.closingSection = button.dataset.closingSection;
      App.render();
      return;
    }
    if (name === 'close-drawer') return closeDrawer();
    if (['open-record', 'open-documents', 'open-ecn-detail', 'open-code-detail'].includes(name)) {
      const record = releaseHistory(anchor).find((item) => item.commit === commit);
      if (!record) return;
      if (name === 'open-record') return openRecord(record, gate);
      if (name === 'open-ecn-detail') return openEcnDetail(record);
      if (name === 'open-code-detail') return openCodeDetail(record);
      if (!record.archive) return;
      return openMaterialPackage(
        record,
        action('返回发布详情', 'open-record', commitData(record.commit)),
      );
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
      !record.dispatchDraft &&
      (!record.dispatch || record.ecn?.submittedAt || state.ecnDispatchCommit === commit)
    ) {
      if (name === 'save-form' && record.ecn?.submittedAt) return;
      const data = record.ecn?.submittedAt ? record.ecn : collect(ecnFields);
      if (name === 'submit-form' && Object.keys(ecnFields).some((key) => !data[key]))
        return showToast('请填写完整的 ECN 表单', 'warn');
      const ecn = {
        ...record.ecn,
        ...data,
        id: record.ecn?.id || 'ECN-' + project().code + '-' + commit,
        by: record.ecn?.submittedAt ? record.ecn.by : by,
      };
      const selected = [...document.querySelectorAll('[data-release-reuse]:checked')].map(
        (input) => input.value,
      );
      const choices = reuseOptions().filter(({ key }) => selected.includes(key));
      const selectedTypes = choices.map(({ kind, item }) =>
        kind === 'testPlan' ? kind : kind + ':' + (kind === 'designs' ? item.docType : item.id),
      );
      if (new Set(selectedTypes).size !== selectedTypes.length)
        return showToast('同一文档请选择一个历史版本', 'warn');
      if (name === 'submit-form') {
        const { missing, snapshot } = archiveMaterials(gate, selected);
        if (missing.length) return showToast('归档材料缺少：' + missing.join('、'), 'warn');
        ecn.submittedAt ||= now;
        const outcome = document.querySelector('#receipt')?.value;
        record.primary = workOwner(project(), 'release', 'project');
        record.ecn = ecn;
        record.reusedDeliveryKeys = selected;
        if (outcome !== '归档失败')
          record.archive ??= structuredClone({ ...snapshot, ecn, at: now, by });
        if (outcome?.endsWith('失败')) {
          record.failure = outcome.slice(0, 2);
          logFlowNote(outcome + ' · ' + commit);
          showToast(outcome + '，可重试', 'warn');
        } else {
          delete record.failure;
          publish(record, gate, ecn, record.archive, now, by);
        }
      } else {
        record.ecn = ecn;
        record.reusedDeliveryKeys = selected;
        showToast('ECN 草稿已保存');
      }
    } else if (
      ['save-emergency', 'dispatch-emergency'].includes(name) &&
      state.closingSection === 'emergency-form' &&
      !isCut(project().flowCuts, 'emergency') &&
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
    } else {
      return;
    }
    if (!current) (anchor.releases ??= []).push(record);
    if (record.published) syncReleaseTask();
    App.render();
  });
}
