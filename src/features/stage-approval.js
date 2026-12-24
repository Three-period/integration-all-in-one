import { preReviewKey, reviewOf, canWorkRequirement } from './requirement-pre-review.js';
import { send, notifyApprovalRequest } from './schedule.js';
import { returnControl } from './test-feedback.js';
import {
  uid,
  approvalRole,
  mine,
  reviewer,
  reviewerRoles,
  roles,
  manager,
  missingReviewer,
  canAuthor,
  assigned,
  visible,
  effectiveType,
} from './scope.js';
/**
 * 阶段审核：在交付物所在页面提交审核，推送给项目配置的审核角色；
 * 审核人在阶段页面或个人工作台通过 / 退回，审核通过后推进阶段。
 *
 * 规则（或签、退回需填写意见、默认审核角色）见 domain/approvals.js。
 */
import {
  APPROVAL_STAGES,
  APPROVAL_STATUS,
  APPROVER_ROLES,
  createApprovalRequest,
  decideApproval,
  latestApproval,
  stageApprovers,
} from '../domain/approvals.js';
import { can } from '../domain/permissions.js';
import { TEST_APPROVAL_STAGES, testKindInScope, canExecuteTest } from './test-stage-access.js';
import { testReviewSource, testDecisionReportIds, TEST_KIND_NAMES } from '../domain/testing.js';
import { isCut } from '../domain/flow-cuts.js';
import { deliveryRun, recordDeliveryDocument } from './delivery-run.js';
import { missingDesignReviews } from '../domain/design.js';
import { projectFeedback } from './test-feedback.js';
import { approvalRequests, getFlow, getVersionAnchor, stageDocs } from '../store/lifecycle.js';
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { closeDrawer, closeModal, openDocumentDrawer, openModal } from '../components/overlays.js';
import { renderApprovalDetail } from './approval-detail.js';
import { showToast } from '../components/toast.js';
import { projects } from '../data/projects.js';
import {
  isStageDone,
  isStagePrereqMet,
  logFlowNote,
  requiredDesignDocs,
} from './lifecycle-flow.js';
import { nowStamp } from './dev-review.js';
import { getReleaseGate } from './version-anchor.js';
import {
  notifyPlanningApproved,
  notifyPlanFollowup,
  notifyTestPlan,
  syncReleaseTask,
  syncSystemTestingTask,
} from './testing-tasks.js';
import { project, state } from '../store/state.js';

export const APPROVAL_TITLES = {
  planning: '立项审核',
  requirements: '需求审核',
  design: '设计文档审核',
  testing: '测试审核',
  systemTesting: '整机测试审核',
  release: '发布评审',
};

/** 需求、设计在详情抽屉中逐份提交；立项、测试、发布在阶段页面整体提交。 */
const SUBMIT_IN_DRAWER = new Set(['requirements', 'design']);

function approverNames(roles) {
  return roles.map((r) => APPROVER_ROLES[r]).join(' / ');
}

function requestsOf(projectId, stage) {
  return approvalRequests.filter((r) => r.projectId === projectId && r.stage === stage);
}

function pendingOf(projectId, stage) {
  return requestsOf(projectId, stage).filter((r) => r.status === APPROVAL_STATUS.PENDING);
}

/** 当前项目某阶段的审核状态，供流程图节点使用：有待审核记录时为「待审核」。 */
export function stageApprovalStatus(stage, projectId = state.projectId) {
  if (TEST_APPROVAL_STAGES.includes(stage) && projectId === state.projectId) {
    const gate = getReleaseGate();
    const review = stage === 'systemTesting' ? gate.systemTestReview : gate.testReview;
    if (gate.commit && review?.commit === gate.commit)
      return review.status === '审核通过' ? APPROVAL_STATUS.APPROVED : review.status;
    return '';
  }
  if (pendingOf(projectId, stage).length) return APPROVAL_STATUS.PENDING;
  const latest = latestApproval(approvalRequests, projectId, stage);
  return latest ? latest.status : '';
}

/** 当前账号待处理的审核。 */
export function myPendingApprovals() {
  return approvalRequests.filter(mine);
}

/** 当前账号提交的审核。 */
export function mySubmittedApprovals() {
  const name = state.user && state.user.name;
  return approvalRequests.filter(
    (r) => visible(projects[r.projectId]) && (r.author ? r.author === uid() : r.submitter === name),
  );
}

function findRequirement(id) {
  return (state.reqRecords || []).find((r) => r.id === id);
}

function findDesign(id) {
  App.designInit();
  return (state.designRecords || []).find((r) => r.id === id);
}

function missingDesigns(record) {
  App.designInit();
  const records = state.designRecords;
  return missingDesignReviews(
    requiredDesignDocs(),
    record && !records.includes(record) ? [record, ...records] : records,
  );
}

function testReviewKey(stage) {
  return stage === 'systemTesting' ? 'systemTestReview' : 'testReview';
}

function approvalDone(stage) {
  if (TEST_APPROVAL_STAGES.includes(stage)) {
    const gate = getReleaseGate();
    return stage === 'systemTesting' ? gate.testPass : gate.preTestPass;
  }
  return isStageDone(stage);
}

function testApprovalBlocker(stage, gate, reportIds) {
  if (!gate.commit) return '尚无正式移交的开发版本，无法提交测试审核';
  if (stage === 'systemTesting' && !gate.preTestPass) return '请先完成测试审核';
  if (
    projectFeedback().some(
      (row) => row.status !== '已关闭' && testKindInScope(row.testFeedback.kind, stage),
    )
  )
    return '请先完成本环节退回缺陷的回归验证';
  const check = App.testReportRequirements(stage);
  if (check.missing.length) return '请先提交 ' + check.missing.join('、');
  if (stage === 'systemTesting' && check.items[0]?.row?.result !== '通过')
    return '整机测试结果须为通过';
  if (reportIds) {
    const current = check.items.filter((item) => item.row).map((item) => item.row.id);
    if (current.length !== reportIds.length || current.some((id) => !reportIds.includes(id)))
      return '审核报告已变化，请退回后重新提交';
  }
  return '';
}

/** 提交前检查：返回不能提交的原因，可以提交时返回空字符串。 */
function submitBlocker(stage, deliverable) {
  if (stage === 'planning') {
    if (!manager()) return '仅本项目经理可提交立项';
    const missing = missingReviewer(project(), effectiveType());
    if (missing) return '请先补配审核人';
  }
  if (stage === 'requirements' && !canWorkRequirement(deliverable.recordId)) return '仅需求主责可提交';
  if (stage === 'design' && !canAuthor(deliverable.docType)) return '当前角色仅可查看设计文档';
  const testStage = TEST_APPROVAL_STAGES.includes(stage);
  const cuts = project().flowCuts;
  if (
    (stage === 'requirements' && isCut(cuts, 'requirements-delivery')) ||
    (stage === 'design' && isCut(cuts, 'design-delivery:' + deliverable.docType)) ||
    (testStage && isCut(cuts, stage))
  )
    return '当前节点已裁剪';
  if (
    testStage &&
    !can(state.role, stage === 'systemTesting' ? 'testing.executeSystem' : 'testing.execute')
  )
    return '当前角色无权提交' + APPROVAL_TITLES[stage];
  if (!isStagePrereqMet(testStage ? 'testing' : stage)) return '上一阶段尚未完成，暂不能提交审核';
  if (approvalDone(stage) && !['design', 'requirements'].includes(stage)) return '本阶段已审核通过';
  const pending = pendingOf(state.projectId, stage);
  if (stage === 'design' || stage === 'requirements') {
    if (pending.some((r) => r.deliverable.recordId === deliverable.recordId))
      return '该文档已在审核中，请等待审核结果';
    return '';
  }
  if (pending.length) return '已提交审核，请等待审核结果';
  if (
    testStage &&
    !assigned(
      stage === 'testing' ? 'testing' : 'system',
      stage === 'testing' ? 'tester' : 'systemTester',
    )
  )
    return '仅当前主责可送审';
  if (testStage) return testApprovalBlocker(stage, getReleaseGate());
  return '';
}

function describeDeliverable(stage) {
  const p = project();
  if (stage === 'planning') return { title: '立项申请 · ' + p.name };
  if (TEST_APPROVAL_STAGES.includes(stage)) {
    const z = getReleaseGate();
    const check = App.testReportRequirements(stage);
    return {
      title: (stage === 'systemTesting' ? '整机测试报告' : '测试报告') + ' · ' + z.commit,
      commit: z.commit,
      reportIds: check.items.filter((i) => i.row).map((i) => i.row.id),
      source: testReviewSource(check.items, stage),
    };
  }
  return { title: '' };
}

/**
 * 提交审核。需求、设计由详情抽屉传入 deliverable（recordId、title、docType）；
 * 其余阶段按当前项目数据生成。成功返回 true。
 */
export function submitStageApproval(stage, deliverable, record) {
  if (!APPROVAL_STAGES.includes(stage)) return false;
  const item = deliverable || describeDeliverable(stage);
  const blocker = submitBlocker(stage, item);
  if (blocker) {
    showToast(blocker, 'warn');
    return false;
  }
  const key = stage === 'design' ? item.docType : stage;
  const recipient = reviewer(project(), key);
  if (!recipient && !isCut(project().flowCuts, 'design:' + key)) {
    showToast('请项目经理补配审核人', 'warn');
    return false;
  }
  const request = createApprovalRequest({
    id: 'APV-' + String(approvalRequests.length + 1).padStart(4, '0'),
    project: project(),
    projectId: state.projectId,
    stage,
    deliverable: item,
    submitter: state.user ? state.user.name : '',
    at: nowStamp(),
  });
  request.recipient = recipient;
  request.author = uid();
  request.approvers = reviewerRoles(key)
    .filter((r) => roles(project(), recipient).includes(r))
    .slice(0, 1);
  if (stage === 'requirements' || stage === 'design') request.runId = deliveryRun().id;
  request.material = structuredClone(approvalMaterial(request, record));
  const cutKey =
    stage === 'requirements' ? stage : stage === 'design' ? 'design:' + item.docType : '';
  if (cutKey && isCut(project().flowCuts, cutKey)) {
    request.status = '已裁剪';
    request.automatic = true;
    request.recipient = null;
    EFFECTS[stage](
      request,
      true,
      project(),
      getFlow(),
      { user: '系统', at: request.submittedAt },
      record,
    );
    logFlowNote(APPROVAL_TITLES[stage] + '按配置免审：' + item.title);
    showToast(APPROVAL_TITLES[stage] + '已裁剪');
    return true;
  }
  if (record) {
    record.status = '待评审';
    const doc =
      stageDocs[
        state.projectId +
          ':' +
          (stage === 'requirements' ? 'requirement' : 'design') +
          ':' +
          record.id
      ];
    if (doc) {
      doc.sent = true;
      request.material.document.notes = structuredClone(doc.notes || []);
    }
  }
  approvalRequests.push(request);
  notifyApprovalRequest(project(), request);
  logFlowNote(
    APPROVAL_TITLES[stage] +
      '已提交：' +
      item.title +
      '，审核角色 ' +
      approverNames(request.approvers),
  );
  if (TEST_APPROVAL_STAGES.includes(stage)) {
    getVersionAnchor()[testReviewKey(stage)] = {
      status: '待审核',
      commit: item.commit,
      requestId: request.id,
      source: item.source,
      reviewer: approverNames(request.approvers),
      at: request.submittedAt,
    };
  }
  showToast(
    '已提交' + APPROVAL_TITLES[stage] + '，等待' + approverNames(request.approvers) + '审核',
  );
  return true;
}

/** 审核通过 / 退回后更新阶段数据。在请求所属项目的上下文中执行。 */
const EFFECTS = {
  planning(req, approved, p, f) {
    if (!approved) return;
    f.steps.planning = true;
    notifyPlanningApproved(req);
    p.status = '进行中';
    p.flowStatus = isStageDone('design')
      ? '开发阶段'
      : isStageDone('requirements')
        ? '设计阶段'
        : '需求阶段';
    p.progress = Math.max(Number(p.progress) || 0, 10);
  },
  requirements(req, approved, p, f, _by, record) {
    const rec = record || findRequirement(req.deliverable.recordId);
    if (rec) rec.status = approved ? '已完成' : '进行中';
    if (!approved) {
      const pre = p.preReviews?.[req.deliverable.recordId];
      if (pre) pre.status = '待线下评审';
      return;
    }
    if (!req.runId && !getVersionAnchor().releases?.some((row) => row.published))
      req.runId = deliveryRun().id;
    recordDeliveryDocument(req, rec);
    notifyTestPlan(deliveryRun().id);
    notifyPlanFollowup(req);
    if (f.steps.requirements) return;
    f.steps.requirements = true;
    p.flowStatus = isStageDone('design') ? '开发阶段' : '设计阶段';
    p.progress = Math.max(Number(p.progress) || 0, 25);
  },
  design(req, approved, p, f, _by, record) {
    const rec = record || findDesign(req.deliverable.recordId);
    if (rec) {
      rec.status = approved ? '评审通过' : '已拒绝';
      const last = req.decisions[req.decisions.length - 1];
      rec.review = req.automatic
        ? '按项目配置免审'
        : (approved ? '评审通过' : '评审退回') + (last.comment ? '：' + last.comment : '');
    }
    if(!approved){const pre=reviewOf(preReviewKey(req.deliverable.recordId,'design'),p);if(pre)pre.status='待线下评审';}
    if (approved) {
      if (!req.runId && !getVersionAnchor().releases?.some((row) => row.published))
        req.runId = deliveryRun().id;
      recordDeliveryDocument(req, rec);
      if (req.deliverable.docType === '软件规格书') {
        notifyTestPlan(deliveryRun().id);
      }
    }
    if (!approved || f.steps.design || missingDesigns(record).length) return;
    f.steps.design = true;
    p.flowStatus = isStageDone('design') ? '开发阶段' : '设计阶段';
    p.progress = Math.max(Number(p.progress) || 0, 40);
  },
  testing: applyTestDecision,
  systemTesting: applyTestDecision,
};

function testRequestSource(req) {
  return req.deliverable.source || App.getTestReviewSource(req.deliverable.commit, req.deliverable.reportIds || [], req.stage);
}

function applyTestDecision(req, approved, p, f, by) {
  const { commit, reportIds } = req.deliverable;
  const source = testRequestSource(req);
  App.setTestReportReview(commit, testDecisionReportIds(req.deliverable, approved, source), approved);
  getVersionAnchor()[testReviewKey(req.stage)] = {
    status: approved ? '审核通过' : '已退回',
    commit,
    reviewer: by.user,
    at: by.at,
    reportIds,
    requestId: req.id,
    source,
    ...(approved
      ? { reports: structuredClone(App.getSubmittedTestReports(commit, reportIds)) }
      : {}),
  };
  if (req.stage === 'systemTesting') f.steps.testing = approved;
  if (!approved) {
    // Gate remains closed, but prior submitted reports and the handoff Commit remain intact.
    p.flowStatus = TEST_KIND_NAMES[source?.kind] || (req.stage === 'systemTesting' ? '整机测试' : '测试阶段');
    const task = p.plan?.rows.find(x => x.key === (req.stage === 'systemTesting' ? 'system' : 'testing') && !x.invalid);
    if (task) {
      task.done = task.result = task.started = null;
      task.active = true;
      task.round = (task.round || 1) + 1;
      send(p, 'test-return:' + req.id, task.owner, p.flowStatus + ' · 审核退回', task, '退回');
      for (const id of task.collab || []) if (id !== task.owner) send(p, 'test-return:' + req.id, id, p.flowStatus + ' · 审核退回', task, '协作任务');
    }
    if (req.stage === 'systemTesting') syncSystemTestingTask();
    return;
  }
  const final = req.stage === 'systemTesting';
  p.progress = Math.max(Number(p.progress) || 0, final ? 82 : 70);
  p.flowStatus = final || getReleaseGate().testPass ? '发布阶段' : '整机测试';
  if (!final) syncSystemTestingTask();
  syncReleaseTask();
}

/** 每道测试审核都只批准当前版本的对应报告。 */
function decisionBlocker(req) {
  if (!TEST_APPROVAL_STAGES.includes(req.stage)) return '';
  const gate = getReleaseGate();
  if (req.deliverable.commit !== gate.commit)
    return '提交审核后开发移交版本已变化，请退回后重新提交';
  return testApprovalBlocker(req.stage, gate, req.deliverable.reportIds || []);
}

function decide(id, decision, comment) {
  const index = approvalRequests.findIndex((r) => r.id === id);
  if (index < 0) return;
  const req = approvalRequests[index];
  const at = nowStamp();
  if (!mine(req)) return showToast('当前审批已转交或失效', 'warn');
  const result = decideApproval(req, {
    role: approvalRole(req),
    user: state.user ? state.user.name : '',
    decision,
    comment,
    at,
  });
  if (!result.ok) {
    showToast(result.reason, 'warn');
    return;
  }
  const previousProject = state.projectId;
  state.projectId = req.projectId;
  const testReview = TEST_APPROVAL_STAGES.includes(req.stage);
  const currentTestReview = testReview && req.deliverable.commit === getReleaseGate().commit;
  const source = testReview && currentTestReview ? testRequestSource(req) : null;
  const blocker = decision === 'approve'
    ? decisionBlocker(req)
    : currentTestReview && !testDecisionReportIds(req.deliverable, false, source).length
      ? '无法定位本轮送审的测试报告，暂不能退回'
      : '';
  if (blocker) {
    state.projectId = previousProject;
    showToast(blocker, 'warn');
    return;
  }
  if (source) result.request.deliverable = { ...result.request.deliverable, source };
  approvalRequests[index] = result.request;
  if (decision === 'reject' && req.deliverable.recordId) {
    const doc =
      stageDocs[
        req.projectId +
          ':' +
          (req.stage === 'requirements' ? 'requirement' : 'design') +
          ':' +
          req.deliverable.recordId
      ];
    if (doc) doc.sent = false;
  }
  const approved = decision === 'approve';
  if (
    !TEST_APPROVAL_STAGES.includes(req.stage) ||
    req.deliverable.commit === getReleaseGate().commit
  )
    EFFECTS[req.stage](result.request, approved, project(), getFlow(), {
      user: state.user.name,
      at,
    });
  logFlowNote(
    APPROVAL_TITLES[req.stage] +
      (approved ? '通过' : '退回') +
      '：' +
      req.deliverable.title +
      (comment ? '，意见：' + comment : ''),
  );
  state.projectId = previousProject;
  closeModal();
  App.render();
  showToast(APPROVAL_TITLES[req.stage] + (approved ? '已通过' : '已退回'));
}

function openDecision(id, decision) {
  const req = approvalRequests.find((r) => r.id === id);
  if (!req || !mine(req)) return;
  const approve = decision === 'approve';
  const projectName = projects[req.projectId] ? projects[req.projectId].name : req.projectId;
  const source = TEST_APPROVAL_STAGES.includes(req.stage) ? req.deliverable.source || (req.projectId === state.projectId ? testRequestSource(req) : null) : null;
  openModal(
    'approval-decision',
    (approve ? '审核通过 · ' : '审核驳回 · ') + APPROVAL_TITLES[req.stage],
    (!approve && TEST_APPROVAL_STAGES.includes(req.stage)
      ? '<p>仅退回' + esc(TEST_KIND_NAMES[source?.kind] || '本轮送审') + '报告修订；其他报告保持原状态，不产生缺陷，不冻结版本。</p>'
      : '') +
      '<div class="approval-decision"><dl><dt>项目</dt><dd>' +
      esc(projectName) +
      '</dd><dt>交付物</dt><dd>' +
      esc(req.deliverable.title) +
      '</dd><dt>提交人</dt><dd>' +
      esc(req.submitter) +
      ' · ' +
      esc(req.submittedAt) +
      '</dd></dl><label class="field"><span>审核意见' +
      (approve ? '（选填）' : '（必填）') +
      '</span><textarea class="input" rows="4" data-approval-comment placeholder="' +
      (approve ? '可填写审核意见' : '请说明退回原因与修改要求') +
      '"></textarea></label></div>',
    '<button class="btn" data-action="close-modal">取消</button><button class="btn ' +
      (approve ? 'primary' : 'danger') +
      '" data-approval-action="confirm" data-owner-project="' +
      esc(req.projectId) +
      '" data-id="' +
      esc(id) +
      '" data-decision="' +
      decision +
      '">' +
      (approve ? '确认通过' : '确认驳回') +
      '</button>',
  );
  const area = document.querySelector('[data-approval-comment]');
  if (area) area.focus();
}

function statusTag(stage) {
  if (approvalDone(stage)) return '<span class="tag green">已通过</span>';
  const status = stageApprovalStatus(stage);
  if (status === APPROVAL_STATUS.PENDING) return '<span class="tag orange">待审核</span>';
  if (status === APPROVAL_STATUS.REJECTED) {
    const source = TEST_APPROVAL_STAGES.includes(stage) ? getVersionAnchor()[testReviewKey(stage)]?.source : null;
    return '<span class="tag red">已退回' + (source ? ' · ' + esc(TEST_KIND_NAMES[source.kind]) : '') + '</span>';
  }
  if (status === APPROVAL_STATUS.APPROVED) return '<span class="tag blue">部分通过</span>';
  return '<span class="tag gray">未提交</span>';
}

function decisionButtons(req) {
  const id = esc(req.id);
  return (
    '<button class="btn" data-approval-action="decide" data-decision="reject" data-id="' +
    id +
    '">' +
    (TEST_APPROVAL_STAGES.includes(req.stage) ? '审核退回' : '驳回') +
    '</button><button class="btn" data-approval-action="decide" data-decision="approve" data-id="' +
    id +
    '">通过</button>' +
    (req.stage === 'testing' &&
    state.view === 'project-lifecycle' &&
    req.projectId === state.projectId
      ? returnControl('')
      : '')
  );
}

function pendingRow(req) {
  return (
    '<li class="approval-row"><strong>' +
    esc(req.deliverable.title) +
    '</strong><div class="approval-row-actions">' +
    decisionButtons(req) +
    '</div></li>'
  );
}

function stageChecklist(stage) {
  if (stage === 'design') {
    App.designInit();
    return (
      '<div class="approval-checks"><span>设计类别 · ' +
      effectiveType() +
      ' 类</span>' +
      requiredDesignDocs()
        .map((t) => {
          const good = !missingDesignReviews([t], state.designRecords).length;
          const reviewing = pendingOf(state.projectId, 'design').some(
            (r) => r.deliverable.docType === t,
          );
          return (
            '<span class="' +
            (good ? 'is-ok' : 'is-pending') +
            '">' +
            esc(t) +
            (good ? ' · 通过' : reviewing ? ' · 审核中' : ' · 待提交') +
            '</span>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  if (TEST_APPROVAL_STAGES.includes(stage)) {
    const check = App.testReportRequirements(stage);
    return (
      '<div class="approval-checks">' +
      check.items
        .map(
          (r) =>
            '<span class="' +
            (r.skipped ? 'is-skipped' : r.ready ? 'is-ok' : 'is-pending') +
            '">' +
            esc(r.name) +
            ' · ' +
            esc(r.status) +
            '</span>',
        )
        .join('') +
      '</div>'
    );
  }
  return '';
}

function submitButton(stage) {
  if (stage === 'planning' && !manager()) return '';
  if (SUBMIT_IN_DRAWER.has(stage)) return '';
  if (approvalDone(stage) || pendingOf(state.projectId, stage).length) return '';
  const blocker = submitBlocker(stage, {});
  return (
    '<button class="btn primary" data-approval-action="submit" data-stage="' +
    stage +
    '"' +
    (blocker ? ' disabled title="' + esc(blocker) + '"' : '') +
    '>提交' +
    APPROVAL_TITLES[stage] +
    '</button>'
  );
}

/** 阶段审核卡片：简要状态、交付物标签和阶段操作。 */
export function renderApprovalBar(stage, actionsBeforeSubmit = '') {
  if (!APPROVAL_STAGES.includes(stage)) return '';
  const cut =
    (TEST_APPROVAL_STAGES.includes(stage) && isCut(project().flowCuts, stage)) ||
    (stage === 'requirements' && isCut(project().flowCuts, 'requirements-delivery'));
  const pending =
    cut || stage === 'design' || TEST_APPROVAL_STAGES.includes(stage)
      ? []
      : pendingOf(state.projectId, stage).filter((req) => mine(req));
  const status = cut
    ? '<span class="tag gray">已裁剪</span>'
    : stage === 'design'
      ? ''
      : statusTag(stage);
  return (
    '<section class="approval-bar" data-approval-stage="' +
    stage +
    '"><div class="approval-bar-head"><div class="approval-bar-main"><h3>' +
    APPROVAL_TITLES[stage] +
    (status ? ' ' + status : '') +
    '</h3>' +
    (cut ? '' : stageChecklist(stage)) +
    '</div><div class="approval-bar-actions">' +
    actionsBeforeSubmit +
    (cut ? '' : returnTaskButton(stage) + submitButton(stage)) +
    '</div></div></section>' +
    (pending.length
      ? '<ul class="approval-list approval-stage-pending">' +
        pending.map(pendingRow).join('') +
        '</ul>'
      : '')
  );
}

/** 个人工作台「审批中心」卡片内容。 */
export function renderApprovalWidget() {
  const mine = myPendingApprovals();
  if (mine.length)
    return (
      '<ul class="approval-list approval-widget">' +
      mine
        .map((req) => {
          const name = projects[req.projectId] ? projects[req.projectId].name : req.projectId;
          return (
            '<li class="approval-row"><div><strong>' +
            esc(APPROVAL_TITLES[req.stage]) +
            ' · ' +
            esc(req.deliverable.title) +
            '</strong><small>' +
            esc(name) +
            ' · ' +
            esc(req.submitter) +
            ' 提交 · ' +
            esc(req.submittedAt) +
            '</small></div><div class="approval-row-actions"><button class="btn" data-approval-action="goto" data-id="' +
            esc(req.id) +
            '">查看</button>' +
            decisionButtons(req) +
            '</div></li>'
          );
        })
        .join('') +
      '</ul>'
    );
  const sent = mySubmittedApprovals().slice(-4).reverse();
  if (sent.length)
    return (
      '<ul class="approval-list approval-widget">' +
      sent
        .map(
          (req) =>
            '<li class="approval-row"><div><strong>' +
            esc(APPROVAL_TITLES[req.stage]) +
            ' · ' +
            esc(req.deliverable.title) +
            '</strong><small>我提交 · ' +
            esc(req.submittedAt) +
            '</small></div><span class="tag ' +
            (req.status === APPROVAL_STATUS.APPROVED
              ? 'green'
              : req.status === APPROVAL_STATUS.REJECTED
                ? 'red'
                : 'orange') +
            '">' +
            esc(req.status) +
            '</span>' +
            '</li>',
        )
        .join('') +
      '</ul>'
    );
  return '<div class="empty-note">暂无待处理的审核</div>';
}

/** 基本信息页：各阶段审核角色配置。 */
export function renderApproverConfig() {
  const p = project();
  const editable = manager();
  const roles = Object.keys(APPROVER_ROLES);
  return (
    '<section class="card card-pad approver-config"><h3 class="section-title">审核人配置</h3><div class="table-scroll"><table class="approver-table"><thead><tr><th>阶段</th>' +
    roles.map((r) => '<th>' + esc(APPROVER_ROLES[r]) + '</th>').join('') +
    '</tr></thead><tbody>' +
    APPROVAL_STAGES.map((stage) => {
      const selected = stageApprovers(p, stage);
      return (
        '<tr><th scope="row">' +
        APPROVAL_TITLES[stage] +
        '</th>' +
        roles
          .map(
            (r) =>
              '<td><input type="checkbox" aria-label="' +
              APPROVAL_TITLES[stage] +
              ' · ' +
              esc(APPROVER_ROLES[r]) +
              '" data-approver-stage="' +
              stage +
              '" data-approver-role="' +
              r +
              '"' +
              (selected.includes(r) ? ' checked' : '') +
              (editable && !TEST_APPROVAL_STAGES.includes(stage) && r !== 'systemTestManager'
                ? ''
                : ' disabled') +
              '></td>',
          )
          .join('') +
        '</tr>'
      );
    }).join('') +
    '</tbody></table></div></section>'
  );
}

function approvalMaterial(req, record) {
  if (req.material) return req.material;
  if (req.stage === 'planning') {
    const fields = [
      'name',
      'code',
      'creator',
      'createdAt',
      'department',
      'product',
      'parentProject',
      'order',
      'versionTypes',
      'softwareCode',
      'softwareType',
      'softwareDescription',
      'upgradeVersion',
      'repo',
      'version',
      'needsSingleTest',
      'needsLongTest',
    ];
    return { project: Object.fromEntries(fields.map((key) => [key, project()[key]])) };
  }
  if (TEST_APPROVAL_STAGES.includes(req.stage)) {
    const reports = App.getSubmittedTestReports(
      req.deliverable.commit,
      req.deliverable.reportIds || [],
    );
    return reports.length ? { reports } : null;
  }
  const design = req.stage === 'design';
  const doc = record || (design ? findDesign : findRequirement)(req.deliverable.recordId);
  if (!doc) return null;
  const key = (design ? 'design' : 'requirement') + ':' + doc.id;
  const pre=reviewOf(preReviewKey(doc.id,req.stage));
  return { document: { ...doc, html: stageDocs[req.projectId + ':' + key]?.html, preReview: pre ? {...structuredClone(pre),status:'已提交审核'} : undefined } };
}

function showApprovalDetail(req, selectedReport) {
  const material = approvalMaterial(req);
  openDocumentDrawer(
    APPROVAL_TITLES[req.stage] + ' · ' + req.deliverable.title,
    renderApprovalDetail(req, material, project().name, selectedReport),
    material && mine(req) ? decisionButtons(req) : '<div></div>',
    req.projectId,
  );
  document.querySelector('#drawer').classList.add('req-drawer-large');
}

export function openDeliverableApproval(stage, id) {
  if (!id) return false;
  const req = approvalRequests.findLast(
    (candidate) =>
      candidate.projectId === state.projectId &&
      approvalRole(candidate) &&
      (stage === 'report'
        ? TEST_APPROVAL_STAGES.includes(candidate.stage) &&
          candidate.deliverable.reportIds?.includes(id)
        : candidate.stage === stage && candidate.deliverable.recordId === id),
  );
  if (!req) return false;
  showApprovalDetail(req, stage === 'report' ? id : undefined);
  return true;
}

function returnTaskAvailable(req) {
  if (!TEST_APPROVAL_STAGES.includes(req.stage) || req.status !== APPROVAL_STATUS.REJECTED ||
      req.author !== uid() || !visible(projects[req.projectId])) return false;
  const anchor = getVersionAnchor(req.projectId);
  const review = anchor[testReviewKey(req.stage)];
  return review?.requestId === req.id && review.status === '已退回' &&
    review.commit === anchor.handoffCommit && Boolean(review.source?.kind);
}

function returnTaskButton(stage) {
  if (!TEST_APPROVAL_STAGES.includes(stage)) return '';
  const review = getVersionAnchor()[testReviewKey(stage)];
  const req = approvalRequests.find(r => r.id === review?.requestId);
  return req && returnTaskAvailable(req) && canExecuteTest(review.source.kind)
    ? '<button class="btn" data-approval-action="return-to" data-id="' + esc(req.id) + '">处理退回</button>'
    : '';
}

function gotoReturnedTest(req) {
  if (!returnTaskAvailable(req)) return;
  const previousProject = state.projectId;
  state.projectId = req.projectId;
  const source = getVersionAnchor()[testReviewKey(req.stage)].source;
  if (!canExecuteTest(source.kind)) { state.projectId = previousProject; return; }
  state.projectSection = 'lifecycle';
  state.lifecycleStage = 'testing';
  state.testingSection = source.kind;
  state.v54ReportQuery = '';
  state.v54ReportFilter = '全部';
  state.view = 'project-lifecycle';
  App.render();
}

function gotoRequest(req) {
  if (!mine(req) || !projects[req.projectId]) return;
  state.projectId = req.projectId;
  state.projectSection = req.stage === 'planning' ? 'basic' : 'lifecycle';
  state.lifecycleStage = req.stage === 'systemTesting' ? 'testing' : req.stage;
  if (TEST_APPROVAL_STAGES.includes(req.stage)) {
    App.testingInit();
    state.testingSection = testRequestSource(req)?.kind || (req.stage === 'systemTesting' ? 'system' : 'smoke');
  }
  state.view = 'project-' + state.projectSection;
  App.render();
  showApprovalDetail(req, TEST_APPROVAL_STAGES.includes(req.stage) ? testRequestSource(req)?.reportId : undefined);
}

export function refreshApprovalDetail() {
  const panel = document.querySelector('#drawer.show [data-approval-detail-id]');
  if (!panel) return;
  const req = approvalRequests.find((item) => item.id === panel.dataset.approvalDetailId);
  if (!req || !visible(project()) || req.projectId !== state.projectId || !approvalRole(req)) {
    closeDrawer();
    return;
  }
  const approvalButtons = document.querySelector('#drawerFoot [data-approval-action="decide"]');
  if (!!approvalButtons !== mine(req))
    showApprovalDetail(
      req,
      panel.querySelector('[data-approval-report][open]')?.dataset.approvalReport,
    );
}

export function initStageApproval() {
  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-approval-action]');
    if (!el || el.disabled) return;
    e.preventDefault();
    const action = el.dataset.approvalAction;
    if (action === 'submit') {
      if (submitStageApproval(el.dataset.stage)) App.render();
      return;
    }
    if (action === 'decide') return openDecision(el.dataset.id, el.dataset.decision);
    if (action === 'confirm') {
      const area = document.querySelector('[data-approval-comment]');
      return decide(el.dataset.id, el.dataset.decision, area ? area.value : '');
    }
    if (action === 'return-to') {
      const req = approvalRequests.find((r) => r.id === el.dataset.id);
      if (req) gotoReturnedTest(req);
      return;
    }
    if (action === 'goto') {
      const req = approvalRequests.find((r) => r.id === el.dataset.id);
      if (req) gotoRequest(req);
    }
  });
}
