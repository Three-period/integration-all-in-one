/** Durable business records for the cross-tab demo. Never serialize the whole UI state. */
import { can } from '../domain/permissions.js';
import { adjustmentProjectId, projects } from '../data/projects.js';
import { projectRecords, state } from './state.js';
import {
  approvalRequests,
  createReviewModel,
  devReviewStore,
  flowStore,
  getDevReview,
  onlineDocs,
  stageDocs,
  versionAnchorStore,
} from './lifecycle.js';

const stateFields = [
  'configuration',
  'v54Reports',
  'v37Reports',
  'v37PublishReview',
  'v37Published',
  'v33Commits',
  'changeRecords',
  'riskRecords',
  'bugRecords',
];
const developmentFields = [
  'task',
  'developer',
  'repo',
  'branch',
  'commit',
  'commits',
  'smokes',
  'selfTests',
  'inspections',
  'prep',
  'formalRequest',
  'runs',
  'issues',
  'manual',
  'disputes',
  'approval',
  'handoff',
  'reviewArchives',
  'log',
  'seq',
  'smokeResult',
  'smokeText',
  'selfText',
  'selfHtml',
  'selfComments',
  'selfFrozen',
  'v47NeedsNewCommit',
];
const reviewFields = ['process', 'tasks', 'meetings', 'feedback', 'verdicts', 'counter'];
const pick = (object, fields) =>
  Object.fromEntries(
    fields.filter((key) => object[key] !== undefined).map((key) => [key, object[key]]),
  );
const mapValues = (object, fn) =>
  Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value)]));

function developmentData(record) {
  const data = pick(record, developmentFields);
  if (record.reviewV5) data.reviewV5 = pick(record.reviewV5, reviewFields);
  return data;
}

export function workflowData() {
  return {
    projects,
    projectRecords,
    flowStore,
    stageDocs,
    versionAnchorStore,
    approvalRequests,
    onlineDocs: mapValues(onlineDocs, (doc) =>
      pick(doc, ['html', 'comments', 'creator', 'initialized', 'frozen']),
    ),
    development: mapValues(devReviewStore, developmentData),
    records: pick(state, stateFields),
  };
}

const reportMaps = ['v54Reports', 'v37Reports', 'v37PublishReview', 'v37Published'];
const adjustments = ['changeRecords', 'riskRecords', 'bugRecords'];

function removeProjectData(id) {
  for (const field of adjustments) {
    if (!state[field]) continue;
    state[field] = state[field].filter((row) => adjustmentProjectId(row) !== id);
  }
  for (const map of [projects, projectRecords, devReviewStore, flowStore, versionAnchorStore])
    delete map[id];
  for (const field of reportMaps) if (state[field]) delete state[field][id];
  for (const key of Object.keys(stageDocs)) if (key.startsWith(id + ':')) delete stageDocs[key];
  for (const key of Object.keys(onlineDocs)) if (key.split(':')[1] === id) delete onlineDocs[key];
  for (const key of Object.keys(state.v33Commits || {}))
    if (key.startsWith(id + '|')) delete state.v33Commits[key];
  for (let i = approvalRequests.length - 1; i >= 0; i--)
    if (approvalRequests[i].projectId === id) approvalRequests.splice(i, 1);
}

export function deleteProject(id, role) {
  if (!can(role, 'project.delete') || !Object.hasOwn(projects, id)) return false;
  removeProjectData(id);
  return true;
}

export function restoreWorkflow(data, rollback = false) {
  for (const id of Object.keys(projects)) {
    if (!Object.hasOwn(data.projects, id)) removeProjectData(id);
  }
  if (rollback) {
    for (const [target, saved] of [
      [projects, data.projects],
      [projectRecords, data.projectRecords],
      [flowStore, data.flowStore],
      [stageDocs, data.stageDocs],
      [versionAnchorStore, data.versionAnchorStore],
      [onlineDocs, data.onlineDocs],
      [devReviewStore, data.development],
    ]) {
      for (const key of Object.keys(target)) if (!(key in saved)) delete target[key];
    }
    for (const key of stateFields) if (!(key in data.records)) delete state[key];
  }
  for (const p of Object.values(data.projects)) {
    const old = p.team?.find(m => m.id === 'lead2');
    if (old) {
      const canonical = p.team.find(m => m.id === 'rdlead');
      if (canonical) {
        canonical.roles = [...new Set([...canonical.roles, ...old.roles])];
        canonical.primary = [...new Set([...(canonical.primary || []), ...(old.primary || [])])];
        p.team = p.team.filter(m => m !== old);
      } else old.id = 'rdlead';
    }
    for (const key of Object.keys(p.reviewers || {})) if (p.reviewers[key] === 'lead2') p.reviewers[key] = 'rdlead';
    for (const t of [...(p.plan?.rows || []), ...(p.planDraft || [])]) if (!t.done) {
      if (t.owner === 'lead2') t.owner = 'rdlead';
      if (t.collab) t.collab = [...new Set(t.collab.map(id => id === 'lead2' ? 'rdlead' : id))];
    }
  }
  for (const r of data.approvalRequests || []) if (r.status === '待审核' && r.recipient === 'lead2') r.recipient = 'rdlead';
  Object.assign(projects, data.projects);
  Object.assign(projectRecords, data.projectRecords);
  Object.assign(flowStore, data.flowStore);
  Object.assign(stageDocs, data.stageDocs);
  Object.assign(versionAnchorStore, data.versionAnchorStore);
  Object.assign(state, data.records);
  approvalRequests.splice(0, approvalRequests.length, ...data.approvalRequests);
  for (const [key, doc] of Object.entries(data.onlineDocs)) {
    Object.assign((onlineDocs[key] ??= {}), doc);
  }
  for (const [id, saved] of Object.entries(data.development)) {
    const record = getDevReview(id);
    Object.assign(record, pick(saved, developmentFields));
    if (saved.reviewV5) Object.assign((record.reviewV5 ??= createReviewModel()), saved.reviewV5);
  }
}
