import { REQUIRED_NODES } from '../domain/flow-cuts.js';
import { manager } from './scope.js';
/** Project-scoped trimming applies to eligible steps before execution starts. */
import { syncReleaseTask, syncSystemTestingTask } from './testing-tasks.js';
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { showToast } from '../components/toast.js';
import { isCut } from '../domain/flow-cuts.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { can } from '../domain/permissions.js';
import { approvalRequests, getDevReview, getFlow } from '../store/lifecycle.js';
import { project, state } from '../store/state.js';
import { isStageDone, logFlowNote, projectDesignDocTypes } from './lifecycle-flow.js';
import { projectFeedback } from './test-feedback.js';
import { getReleaseGate } from './version-anchor.js';

export function flowCutKey(node) {
  if (node.cutKey) return node.cutKey;
  if (node.stage === 'requirements')
    return node.kind === 'approval' ? 'requirements' : 'requirements-delivery';
  if (node.docType)
    return (node.kind === 'approval' ? 'design:' : 'design-delivery:') + node.docType;
  if (node.testKind) return 'test:' + node.testKind;
  return '';
}

export function isFlowCut(node) {
  return isCut(project().flowCuts, flowCutKey(node));
}

function canChange(key) {
  if (!manager() || REQUIRED_NODES.includes(key) || !can(state.role, 'flow.trim')) return false;
  const p = project();
  const flow = getFlow();
  const dev = getDevReview();
  const developmentStarted = !!(dev.commit || dev.prep?.smoke || dev.prep?.self);
  if (['requirements', 'requirements-delivery'].includes(key)) {
    return (
      !flow.steps.requirements &&
      !developmentStarted &&
      !approvalRequests.some(
        (r) =>
          r.projectId === state.projectId && (r.stage === 'requirements' || r.stage === 'design'),
      ) &&
      (key !== 'requirements-delivery' ||
        !(state.reqRecords || []).some((row) => /^REQ-[a-f0-9]{16}$/.test(row.id))) &&
      !flow.docs.testPlan
    );
  }
  const [category, type] = key.split(':');
  if (['design', 'design-delivery'].includes(category) && projectDesignDocTypes().includes(type)) {
    return (
      !flow.steps.design &&
      !developmentStarted &&
      !approvalRequests.some(
        (r) =>
          r.projectId === state.projectId && r.stage === 'design' && r.deliverable.docType === type,
      ) &&
      !(state.designRecords || []).some(
        (row) =>
          row.docType === type && ['待评审', '评审中', '评审通过', '已结束'].includes(row.status),
      )
    );
  }
  if (key === 'testPlan') return !getFlow().docs.testPlan && !isStageDone('development');
  const gate = getReleaseGate();
  if (key === 'emergency')
    return (
      !gate.published && !gate.record?.dispatch && !gate.record?.dispatchDraft && !gate.record?.ecn
    );
  if (key === 'closing') return !gate.published;
  if (key === 'testing')
    return !gate.preTestPass && !(gate.commit && gate.testReview?.commit === gate.commit);
  if (key === 'systemTesting')
    return !gate.testPass && !(gate.commit && gate.systemTestReview?.commit === gate.commit);
  if (category === 'test' && ['single', 'long', 'system'].includes(type)) {
    const started = (kind) =>
      gate.commit &&
      (App.testReportStarted(kind, gate.commit) ||
        projectFeedback().some(
          (row) =>
            row.testFeedback.kind === kind &&
            row.testFeedback.rounds.some((round) => round.foundCommit === gate.commit),
        ));
    return (
      (isTestKindEnabled(p, type) || !!p.flowCuts?.[key]) &&
      !(type === 'system'
        ? gate.testPass || (gate.commit && gate.systemTestReview?.commit === gate.commit)
        : gate.preTestPass || (gate.commit && gate.testReview?.commit === gate.commit)) &&
      !started(type) &&
      !(type === 'single' && started('long'))
    );
  }
  return false;
}

export function flowCutControl(node) {
  const key = flowCutKey(node);
  if (!key || !canChange(key)) return null;
  const cut = !!project().flowCuts?.[key];
  if (!cut && isFlowCut(node)) return null;
  return { key, label: (cut ? '恢复' : '裁剪') + node.label, mark: cut ? '+' : '−' };
}

export function mobileFlowCutButton(node) {
  const control = flowCutControl(node);
  if (!control) return '';
  return (
    '<button type="button" class="op flow-cut-control" data-flow-cut="' +
    esc(control.key) +
    '" aria-label="' +
    esc(control.label) +
    '" title="' +
    esc(control.label) +
    '">' +
    control.mark +
    '</button>'
  );
}

export function toggleFlowCut(key, label) {
  if (state.view !== 'project-lifecycle' || state.lifecycleStage !== 'planning' || !canChange(key))
    return;
  const cuts = (project().flowCuts ??= {});
  if (
    (key === 'test:system' && !cuts[key] && !cuts.systemTesting) ||
    (key === 'systemTesting' && cuts[key] && cuts['test:system'])
  )
    return showToast('请先裁剪整机测试审核，恢复时先恢复整机测试', 'warn');
  if (
    !cuts[key] &&
    (key === 'requirements-delivery' || key.startsWith('design-delivery:') || key === 'testPlan')
  )
    return showToast('缺少有效的替代交付物，不能裁剪制作环节', 'warn');
  const reason = cuts[key] ? '' : prompt('请填写裁剪原因')?.trim();
  if (!cuts[key] && !reason) return;
  if (cuts[key]) delete cuts[key];
  else cuts[key] = { at: new Date().toISOString(), by: state.user.name, reason };
  if (key === 'testing' || key === 'test:system') syncSystemTestingTask();
  if (['testing', 'systemTesting', 'test:system'].includes(key)) syncReleaseTask();
  logFlowNote(label);
  App.render();
  showToast(label);
}
