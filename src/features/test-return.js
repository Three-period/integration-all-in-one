/** Return to an earlier work node and invalidate only the downstream results it depends on. */
import { App } from '../core/app.js';
import { isCut } from '../domain/flow-cuts.js';
import { currentDesignRecord } from '../domain/design.js';
import { releaseHistory } from '../domain/release-gate.js';
import {
  approvalRequests,
  documentId,
  getFlow,
  getVersionAnchor,
  stageDocs,
} from '../store/lifecycle.js';
import { reqInit } from '../pages/project/requirements.js';
import { project, state } from '../store/state.js';
import { approvedProjectPlanning, deliveryRun } from './delivery-run.js';
import { requiredDesignDocs } from './lifecycle-flow.js';
import { invalidateTestingTasks, notifyTestPlan } from './testing-tasks.js';

const testOrder = ['smoke', 'single', 'long', 'system'];
const documentStages = ['planning', 'requirements', 'design'];
export const freezesMaterials = (target) => documentStages.includes(target?.stage);

function invalidateApprovals(predicate, label) {
  for (const request of approvalRequests) {
    if (
      request.projectId === state.projectId &&
      ['待审核', '已通过'].includes(request.status) &&
      predicate(request)
    ) {
      request.status = '已失效';
      request.invalidReason = '退回整改 · ' + label;
    }
  }
}

function nextVersion(version, anchor) {
  const parts = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/i.exec(version);
  const [major, minor, patch] = parts ? parts.slice(1).map((part) => Number(part || 0)) : [1, 0, 0];
  const used = new Set(
    [...releaseHistory(anchor), ...(anchor.frozenMaterials || [])].map((record) =>
      String(record.version).toUpperCase(),
    ),
  );
  let candidate = patch + 1;
  while (used.has('V' + [major, minor, candidate].join('.'))) candidate++;
  return 'V' + [major, minor, candidate].join('.');
}

function documentSnapshot(rows, delivered, kind) {
  const recorded = new Map(delivered.map((row) => [row.id, row]));
  return rows.map((row) => ({
    ...recorded.get(row.id),
    ...row,
    html:
      stageDocs[state.projectId + ':' + kind + ':' + row.id]?.html || recorded.get(row.id)?.html,
  }));
}

export function freezeAndRestart(target, gate, dev, at, by) {
  const flow = getFlow();
  const anchor = getVersionAnchor();
  const run = deliveryRun();
  const p = project();
  const version = gate.version || p.version || 'V1.0';
  reqInit();
  App.designInit();
  const requirements = state.reqRecords || [];
  const designOrder = requiredDesignDocs();
  const designs = designOrder
    .map((type) => currentDesignRecord(state.designRecords || [], type))
    .filter(Boolean);
  const reqSnapshots = documentSnapshot(requirements, run.requirements, 'requirement');
  const designSnapshots = documentSnapshot(designs, run.designs, 'design');
  const commit = gate.commit;
  const source = dev.commits.find((row) => row.commit === commit) || {
    commit,
    repo: dev.repo || p.repo,
    branch: dev.branch,
  };
  const snapshot = structuredClone({
    status: '退回冻结',
    at,
    frozenAt: new Date().toISOString(),
    by,
    runId: run.id,
    target: target.label,
    source,
    planning: approvedProjectPlanning(),
    requirements: reqSnapshots,
    designs: designSnapshots,
    testPlan: flow.docs.testPlan || run.testPlan,
    development: {
      smokes: dev.smokes.filter((row) => row.commit === commit),
      selfTests: dev.selfTests.filter((row) => row.commit === commit),
      runs: dev.runs.filter((row) => row.commit === commit),
      manual: dev.manual.filter((row) => row.commit === commit),
      review: dev.approval,
    },
    reports: App.testReportsForCommit(commit),
    testReview: gate.testReview,
    systemTestReview: gate.systemTestReview,
  });
  (anchor.frozenMaterials ??= []).push({ commit, version, archive: snapshot });

  const resetRequirements = target.stage !== 'design';
  const firstDesign = resetRequirements ? 0 : designOrder.indexOf(target.docType);
  const resetDesigns = firstDesign < 0 ? [] : designOrder.slice(firstDesign);
  const resetPlan =
    target.key === 'testPlan' || resetRequirements || resetDesigns.includes('软件规格书');

  if (target.stage === 'planning') {
    flow.steps.planning = false;
    invalidateTestingTasks('planning');
  }
  if (resetRequirements) {
    flow.steps.requirements = false;
    for (const row of requirements) {
      if (['已完成', '待评审'].includes(row.status)) row.status = '进行中';
    }
  }
  if (resetDesigns.length) {
    flow.steps.design = false;
    for (const row of state.designRecords || []) {
      if (
        resetDesigns.includes(row.docType) &&
        ['评审通过', '已结束', '待评审'].includes(row.status)
      ) {
        row.status = '进行中';
        row.review = '待重新评审';
      }
    }
  }
  if (resetPlan) {
    if (!isCut(p.flowCuts, 'testPlan') && (flow.docs.testPlan || target.key === 'testPlan'))
      flow.needsRevisedTestPlan = true;
    if (flow.docs.testPlan) flow.returnedTestPlanDraft = flow.docs.testPlan;
    delete flow.docs.testPlan;
    invalidateTestingTasks('plan');
    invalidateTestingTasks('planFollowup');
  }
  invalidateApprovals(
    (request) =>
      (target.stage === 'planning' && request.stage === 'planning') ||
      (resetRequirements && request.stage === 'requirements') ||
      (request.stage === 'design' && resetDesigns.includes(request.deliverable.docType)),
    target.label,
  );

  p.version = nextVersion(version, anchor);
  flow.version = p.version;
  flow.deliveryRun = {
    id: documentId('RUN'),
    version: p.version,
    requirements: resetRequirements ? [] : reqSnapshots.filter((row) => row.status === '已完成'),
    designs: designSnapshots.filter(
      (row) => !resetDesigns.includes(row.docType) && ['评审通过', '已结束'].includes(row.status),
    ),
    testPlan: resetPlan ? null : snapshot.testPlan,
  };
  if (target.key === 'testPlan')
    notifyTestPlan(flow.deliveryRun.id);
  p.flowStatus = { planning: '立项阶段', requirements: '需求阶段', design: '设计阶段' }[
    target.stage
  ];
  p.status = target.stage === 'planning' ? '待立项' : '进行中';
  p.progress = { planning: 0, requirements: 10, design: 25 }[target.stage];
}

export function invalidateDownstreamTests(target, commit) {
  const index = target.report ? testOrder.indexOf(target.report) : 0;
  const anchor = getVersionAnchor();
  const flow = getFlow();
  App.invalidateTestReports(commit, testOrder.slice(index));
  const stages = index < 3 ? ['testing', 'systemTesting', 'release'] : ['systemTesting', 'release'];
  invalidateApprovals(
    (request) => stages.includes(request.stage) && request.deliverable.commit === commit,
    target.label,
  );
  if (index < 3) anchor.testReview = null;
  anchor.systemTestReview = null;
  anchor.releaseReview = null;
  flow.steps.testing = false;
  flow.steps.release = false;
  flow.steps.closing = false;
  invalidateTestingTasks('system');
  invalidateTestingTasks('release');
}
