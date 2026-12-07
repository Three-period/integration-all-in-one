/** 跨阶段 Commit 锚点：测试、发布与结项绑定同一提测版本。 */
import { getDevReview, getFlow, getVersionAnchor } from '../store/lifecycle.js';
import { nowStamp } from './dev-review.js';
import { computeReleaseGate, releaseHistory } from '../domain/release-gate.js';
import { isHandoffReady } from '../domain/stages.js';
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
  return computeReleaseGate(getVersionAnchor(), getHandoffCommit());
}
