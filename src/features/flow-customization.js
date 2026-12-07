/** Project-scoped trimming applies to eligible steps before execution starts. */
import { App } from '../core/app.js';
import { esc } from '../core/dom.js';
import { showToast } from '../components/toast.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { can } from '../domain/permissions.js';
import { approvalRequests } from '../store/lifecycle.js';
import { project, state } from '../store/state.js';
import { isStageDone, logFlowNote, projectDesignDocTypes } from './lifecycle-flow.js';
import { projectFeedback } from './test-feedback.js';
import { getReleaseGate } from './version-anchor.js';

export function flowCutKey(node) {
  if (node.kind === 'approval' && node.stage === 'requirements') return 'requirements';
  if (node.kind === 'approval' && node.docType) return 'design:' + node.docType;
  if (node.testKind) return 'test:' + node.testKind;
  return '';
}

export function isFlowCut(node) {
  return Boolean(project().flowCuts?.[flowCutKey(node)]);
}

function canChange(key) {
  if (!can(state.role, 'flow.trim')) return false;
  const p = project();
  if (key === 'requirements') {
    return (
      !isStageDone('requirements') &&
      !approvalRequests.some((r) => r.projectId === state.projectId && r.stage === key)
    );
  }
  const [category, type] = key.split(':');
  if (category === 'design' && projectDesignDocTypes().includes(type)) {
    return (
      !isStageDone('design') &&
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
  if (category === 'test' && ['single', 'long'].includes(type)) {
    const gate = getReleaseGate();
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
      !gate.preTestPass &&
      !(gate.commit && gate.testReview?.commit === gate.commit) &&
      !started(type) &&
      !(type === 'single' && started('long'))
    );
  }
  return false;
}

export function flowCutControl(node) {
  const key = flowCutKey(node);
  if (!key || !canChange(key)) return null;
  const cut = isFlowCut(node);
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
  if (cuts[key]) delete cuts[key];
  else cuts[key] = { at: new Date().toISOString(), by: state.user.name };
  logFlowNote(label);
  App.render();
  showToast(label);
}
