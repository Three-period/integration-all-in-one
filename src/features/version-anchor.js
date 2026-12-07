/** 跨阶段 Commit 锚点：测试、发布与结项绑定同一提测版本。 */
import { getDevReview, getFlow, getVersionAnchor } from '../store/lifecycle.js';
import { nowStamp } from './dev-review.js';
import { computeReleaseGate, releaseHistory } from '../domain/release-gate.js';
import { isHandoffReady } from '../domain/stages.js';
import { deliveryRun } from './delivery-run.js';
import { App } from '../core/app.js';
import { isCut } from '../domain/flow-cuts.js';
import { projectFeedback } from './test-feedback.js';
import { project, state } from '../store/state.js';

export function syncHandoff() {
  const d = getDevReview();
  const anchor = getVersionAnchor();
  if (!isHandoffReady(d)) return '';
  if (anchor.handoffCommit === d.approval.commit) return anchor.handoffCommit;

  const candidate = d.commits.find((record) => record.commit === d.approval.commit);
  if (anchor.handoffCommit) {
    anchor.history.unshift({
      commit: anchor.handoffCommit,
      version: anchor.handoffVersion,
      at: anchor.handoffAt,
      status: '已被新版本替代',
    });
  }
  anchor.releases = releaseHistory(anchor);
  anchor.handoffCommit = d.approval.commit;
  anchor.handoffRunId = deliveryRun().id;
  anchor.handoffVersion = candidate?.releaseVersion || project().version || 'V1.0';
  anchor.handoffAt = d.approval.at || nowStamp();
  anchor.testReview = null;
  anchor.systemTestReview = null;
  anchor.releaseReview = null;
  anchor.published = null;
  for (const stage of ['testing', 'release', 'closing']) getFlow().steps[stage] = false;
  if (state.v37PublishReview) delete state.v37PublishReview[state.projectId];
  if (state.v37Published) delete state.v37Published[state.projectId];
  return anchor.handoffCommit;
}

export function getHandoffCommit() {
  const d = getDevReview();
  const anchor = getVersionAnchor();
  return isHandoffReady(d) && anchor.handoffCommit === d.approval.commit
    ? anchor.handoffCommit
    : '';
}

export function getReleaseGate() {
  const anchor = getVersionAnchor();
  const commit = getHandoffCommit();
  const cuts = project()?.flowCuts;
  if (!commit || !cuts) return computeReleaseGate(anchor, commit);
  const bypass = {};
  if (isCut(cuts, 'testing')) {
    const reports = App.testReportRequirements?.('testing', commit);
    bypass.front =
      !!reports &&
      !reports.missing.length &&
      !projectFeedback().some(
        (row) => row.testFeedback.kind !== 'system' && row.status !== '已关闭',
      );
  }
  if (isCut(cuts, 'systemTesting')) {
    const report = App.testReportRequirements?.('systemTesting', commit)?.items[0];
    bypass.system =
      isCut(cuts, 'test:system') ||
      (report?.ready &&
        report.row?.result === '通过' &&
        !projectFeedback().some(
          (row) => row.testFeedback.kind === 'system' && row.status !== '已关闭',
        ));
  }
  return computeReleaseGate(anchor, commit, bypass);
}
