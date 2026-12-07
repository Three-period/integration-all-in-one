import { isCut } from '../domain/flow-cuts.js';
import {
  approvalRequests,
  documentId,
  getFlow,
  getVersionAnchor,
  stageDocs,
} from '../store/lifecycle.js';
import { project, state } from '../store/state.js';

export function deliveryRun() {
  const flow = getFlow();
  if (!flow.deliveryRun || flow.deliveryRun.publishedCommit) {
    const initial = !flow.deliveryRun;
    const anchor = getVersionAnchor();
    const hasPublished = anchor.published || anchor.releases?.some((row) => row.published);
    flow.deliveryRun = { id: documentId('RUN'), requirements: [], designs: [] };
    if (initial && !hasPublished) {
      for (const request of approvalRequests) {
        if (request.projectId !== state.projectId || request.status !== '已通过' || request.runId)
          continue;
        const records =
          request.stage === 'requirements'
            ? state.reqRecords
            : request.stage === 'design'
              ? state.designRecords
              : null;
        const record = records?.find((row) => row.id === request.deliverable.recordId);
        if (record) {
          request.runId = flow.deliveryRun.id;
          recordDeliveryDocument(request, record);
        }
      }
    }
  }
  return flow.deliveryRun;
}

export function recordDeliveryDocument(request, record) {
  const run = getFlow().deliveryRun;
  if (!record || !run || request.runId !== run.id || run.publishedCommit) return;
  const requirement = request.stage === 'requirements';
  const key = requirement ? 'requirement' : 'design';
  const records = requirement ? run.requirements : run.designs;
  const html = stageDocs[state.projectId + ':' + key + ':' + record.id]?.html;
  const submitted = request.material?.document;
  const stored = structuredClone(
    submitted
      ? { ...submitted, status: record.status, review: record.review }
      : { ...record, html },
  );
  const existing = records.findIndex((item) =>
    requirement ? item.id === record.id : item.docType === record.docType,
  );
  if (existing < 0) records.push(stored);
  else records[existing] = stored;
}

export function recordDeliveryTestPlan(plan) {
  deliveryRun().testPlan = structuredClone(plan);
}

export function reusableDeliveries(previous, run) {
  if (!previous) return [];
  const cuts = project().flowCuts;
  const requirements = isCut(cuts, 'requirements-delivery') ? [] : previous.requirements || [];
  const designs = (previous.designs || []).filter(
    (item) => !isCut(cuts, 'design-delivery:' + item.docType),
  );
  return [
    ...requirements
      .filter((item) => !run?.requirements.some((row) => row.id === item.id))
      .map((item) => ({
        key: 'requirement:' + item.id,
        label: item.title,
        kind: 'requirements',
        item,
      })),
    ...designs
      .filter((item) => !run?.designs.some((row) => row.docType === item.docType))
      .map((item) => ({
        key: 'design:' + item.id,
        label: item.title || item.docType,
        kind: 'designs',
        item,
      })),
    ...(previous.testPlan && !run?.testPlan && !isCut(cuts, 'testPlan')
      ? [{ key: 'testPlan', label: '测试总体方案', kind: 'testPlan', item: previous.testPlan }]
      : []),
  ];
}

export function approvedProjectPlanning() {
  return approvalRequests.filter(
    (req) =>
      req.projectId === state.projectId && req.stage === 'planning' && req.status === '已通过',
  );
}
