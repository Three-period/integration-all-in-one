import { preReviewTasks } from './requirement-pre-review.js';
import { designDocTypes } from '../domain/stages.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { isCut } from '../domain/flow-cuts.js';
import { advance, timing, validate } from '../domain/schedule.js';
import {
  flowStore,
  approvalRequests,
  devReviewStore,
  versionAnchorStore,
} from '../store/lifecycle.js';
import { projectRecords, state } from '../store/state.js';
import { projects } from '../data/projects.js';
import {
  roles,
  settings,
  logEvent,
  designated,
  candidates,
  nameOf,
  now,
  reviewer,
  visibleEntries,
  uid,
  approvalRole,
} from './scope.js';
import { ROLE_LABELS } from '../domain/permissions.js';
import { getReleaseGate } from './version-anchor.js';
import { currentDesignRecord } from '../domain/design.js';
export const workNames = {
  requirements: '需求定稿',
  plan: '测试总体方案',
  coding: '软件编码',
  review: '版本提测',
  testing: '软件测试',
  system: '整机测试',
  release: '版本发布',
  closing: '项目结项',
};
export function definitions(id) {
  const p = projects[id],
    flow = flowStore[id],
    cuts = p.flowCuts;
  const rows = [];
  function add(key, role, stage, deps = [], title = workNames[key]) {
    rows.push({
      key,
      title,
      stage,
      role,
      deps,
      owner: designated(p, role),
      output: title + '交付记录',
      note: '关联上游交付物',
      collab: [],
    });
    return key;
  }
  const req = add('requirements', 'product', 'requirements');
  let prev = req;
  for (const type of designDocTypes(flow?.designType || 'II')) {
    if (!isCut(cuts, 'design-delivery:' + type))
      prev = add('design:' + type, 'developer', 'design', [prev], type);
  }
  if (!isCut(cuts, 'testPlan')) add('plan', 'tester', 'design', [req]);
  add('coding', 'developer', 'development', [prev]);
  add('review', 'reviewer', 'development', ['coding']);
  add(
    'testing',
    'tester',
    'testing',
    ['review'],
    '软件测试（' +
      [
        '冒烟',
        ...(isTestKindEnabled(p, 'single') ? ['单板'] : []),
        ...(isTestKindEnabled(p, 'long') ? ['长运'] : []),
      ].join('、') +
      '）',
  );
  if (isTestKindEnabled(p, 'system')) add('system', 'systemTester', 'testing', ['testing']);
  add('release', 'project', 'release', [isTestKindEnabled(p, 'system') ? 'system' : 'testing']);
  add('closing', 'project', 'closing', ['release']);
  return rows;
}
// 仅在全新的演示空间填入排期，已有项目和草稿保持原样。
export function seedThermalPlan() {
  const p = projects.thermal;
  if (!p || p.plan || p.planDraft || !flowStore.thermal) return;
  const periods = {
    requirements: ['04-20', '04-30'],
    plan: ['05-04', '05-29'],
    'design:软件规格书': ['05-04', '05-08'],
    'design:软件架构设计': ['05-11', '05-15'],
    'design:概要设计': ['05-18', '05-22'],
    'design:详细设计': ['05-25', '05-29'],
    coding: ['06-01', '07-24'],
    review: ['07-27', '08-07'],
    testing: ['08-10', '08-28'],
    system: ['08-31', '09-11'],
    release: ['09-14', '09-16'],
    closing: ['09-17', '09-18'],
  };
  const facts = factsFor('thermal');
  const rows = definitions('thermal').map((d) => {
    const [from, to] = periods[d.key];
    const start = '2026-' + from + 'T09:00',
      end = '2026-' + to + 'T18:00';
    return {
      ...d,
      ...(d.key === 'design:软件规格书'
        ? { owner: designated(p, 'product'), role: 'product' }
        : {}),
      start,
      end,
      version: p.version,
      ...(facts[d.key] ? { started: start, done: end, result: facts[d.key] } : {}),
    };
  });
  advance(rows, facts, new Date('2026-06-01T09:00'));
  p.plan = { version: 1, at: '2026/04/18 10:00', rows };
  p.initialPlan = structuredClone(p.plan);
  for (const t of rows.filter((t) => t.active)) {
    const id = [t.key, 1, 1].join('/') + '|' + t.owner + '|指派';
    (p.messages ??= {})[id] = {
      id,
      to: t.owner,
      title: t.title,
      kind: '指派',
      at: t.start,
      key: t.key,
      role: t.role,
      end: t.end,
      version: p.version,
    };
  }
}
export function factsFor(id) {
  const p = projects[id],
    flow = flowStore[id],
    dev = devReviewStore[id],
    anchor = versionAnchorStore[id];
  const commit = dev?.handoff && dev.approval?.commit === dev.commit ? dev.commit : '';
  const gate = id === state.projectId && commit ? getReleaseGate() : null;
  const facts = {
    requirements:
      flow?.steps.requirements && (flow.deliveryRun?.requirements?.at(-1)?.version || '需求已审核'),
    plan: flow?.docs.testPlan?.smoke && '测试方案已保存',
    coding: dev?.issues?.some((i) => ['待整改', '待复检'].includes(i.status))
      ? ''
      : dev?.formalRequest?.commit ||
        (dev?.reviewV5?.process?.firstFormalTaskId &&
        dev.runs?.at(-1)?.commit === dev.commit &&
        dev.runs.at(-1).result === '完成'
          ? dev.commit
          : ''),
    review: commit,
    testing:
      commit &&
      anchor?.testReview?.commit === commit &&
      anchor.testReview.status === '审核通过' &&
      commit,
    system:
      commit &&
      (gate?.testPass ||
        (anchor?.systemTestReview?.commit === commit &&
          anchor.systemTestReview.status === '审核通过')) &&
      commit,
    release: commit && anchor?.releases?.find((r) => r.commit === commit)?.published?.version,
    closing: p.status === '已结项' && '结项完成',
  };
  for (const type of designDocTypes(flow?.designType || 'II')) {
    const rec = currentDesignRecord(projectRecords[id]?.designRecords || [], type);
    facts['design:' + type] =
      flow?.steps.design || ['评审通过', '已结束'].includes(rec?.status)
        ? rec?.version || '设计已定稿'
        : '';
  }
  return facts;
}
export function checkPlan(p, rows, locate = () => {}) {
  const defs = definitions(state.projectId);
  if (!flowStore[state.projectId]?.steps.planning) return '立项生效后才可发布';
  const err = validate(
    rows,
    (t) =>
      roles(p, t.owner).includes(t.role) &&
      (t.custom ||
        defs.some(
          (d) =>
            d.key === t.key &&
            (d.role === t.role ||
              (t.key === 'design:软件规格书' && t.role === 'product') ||
              (t.key === 'release' && t.role === 'rdManager')),
        )),
    locate,
  );
  if (err) return err;
  for (const d of defs) {
    const t = rows.find((t) => t.key === d.key && !t.invalid);
    if (!t) return '请生成或更新流程计划 · ' + d.title;
    if (!t.done && d.deps.some((k) => !t.deps.includes(k))) {
      locate(t.key);
      return '请保留必要前置 · ' + t.title;
    }
  }
  return '';
}
export function send(p, key, to, title, t = {}, kind = '指派') {
  if (!to || !roles(p, to).length) return;
  const events = (p.messages ??= {});
  const id = [key, to, kind].join('|');
  if (events[id]) return;
  events[id] = {
    id,
    to,
    title,
    kind,
    at: now(),
    key: t.key,
    role: t.role,
    end: t.end,
    version: p.version,
    failed: !!settings().pause,
  };
  logEvent(p, kind, title + ' · ' + nameOf(to), '通知');
}
/** Send a single, recipient-bound notice for each formal approval (idempotent). */
export function notifyApprovalRequest(p, req) {
  if (req.status !== '待审核' || !req.recipient || !req.approvers?.length) return;
  send(p, req.id, req.recipient, req.deliverable.title,
    { key: req.id, role: req.approvers[0] }, '审核');
}
export function synchronizeApprovalNotices(id) {
  const p = projects[id];
  if (!p) return;
  for (const req of approvalRequests.filter(r => r.projectId === id))
    notifyApprovalRequest(p, req);
}
export function synchronize(id) {
  const p = projects[id],
    flow = flowStore[id];
  if (!p || !flow) return;
  const rows = p.plan?.rows || [],
    defs = definitions(id),
    facts = factsFor(id);
  if (p.plan && rows.some((t) => t.key === 'system') && !defs.some((d) => d.key === 'system')) {
    const release = rows.find((t) => t.key === 'release');
    if (release)
      release.deps = [...new Set(release.deps.map((d) => (d === 'system' ? 'testing' : d)))];
  }
  // Reconcile removed and restored standard dependencies in both published and draft plans.
  const baseKeys = new Set([...rows, ...(p.planDraft || [])].filter(t => !t.custom).map(t => t.key));
  const enabled = new Set(defs.map(d => d.key));
  for (const list of [rows, p.planDraft || []]) {
    for (const t of list) {
      if (t.done) continue;
      const def = defs.find(d => d.key === t.key);
      if (!t.custom && !def) { t.invalid = true; t.active = false; continue; }
      if (!t.custom && def) t.invalid = false;
      const deps = t.deps || [];
      const lost = deps.some(k => baseKeys.has(k) && !enabled.has(k));
      if (lost || (def && def.deps.some(k => !deps.includes(k)))) t.deps = [...new Set([...deps.filter(k => !baseKeys.has(k) || enabled.has(k)), ...(def?.deps || [])])];
    }
  }
  const dev = devReviewStore[id],
    commit = dev?.commit;
  for (const t of rows) {
    const def = defs.find((d) => d.key === t.key);
    if (t.key === 'testing' && !t.done && def) t.title = def.title;
    if (!t.custom && !def) {
      t.invalid = true;
      t.active = false;
      continue;
    }
    if (t.done && !t.custom && !facts[t.key] && p.status !== '已结项') {
      (t.history ??= []).push('重新办理 · ' + t.result + ' · ' + t.done);
      t.round = (t.round || 1) + 1;
      t.done = t.result = t.started = null;
      t.active = false;
    }
    if (!t.custom && def && t.invalid) t.invalid = false;
    if (t.key === 'release' && def && !t.done)
      t.deps = [
        ...new Set([...t.deps.filter((d) => !['testing', 'system'].includes(d)), ...def.deps]),
      ];
    if (!roles(p, t.owner).includes(t.role) && !t.done) {
      t.owner = '';
      send(p, t.key, p.manager, '请补配 ' + t.title, t, '缺少主责');
    }
  }
  advance(rows, facts);
  for (const t of rows) {
    const k = [t.key, t.round || 1, t.revision || 1].join('/');
    if (t.invalid || t.done || !t.owner) continue;
    if (t.active && !['release', 'closing'].includes(t.key)) {
      if(['developer','tester','systemTester'].includes(t.role)) t.collab=[...new Set([...(t.collab||[]),...candidates(p,t.role).filter(id=>id!==t.owner)])];
      send(p, k, t.owner, t.title, t);
      for(const id of t.collab||[]) if(id!==t.owner && roles(p,id).includes(t.role)) send(p,k,id,t.title,t,'协作任务');
    }
    const time = timing(t);
    if (t.reschedule) send(p, k, p.manager, t.title + ' · 请重新排期', t, '改期');
    if (!settings().reminders) continue;
    if (time === '等待前置') {
      const upstream = t.deps.map((d) => rows.find((x) => x.key === d && !x.done)?.owner);
      for (const recipient of [p.manager, ...upstream, t.owner])
        send(p, k, recipient, t.title + ' · 等待' + t.wait, t, '阻塞');
    } else if (/即将|逾期/.test(time)) {
      send(p, k, t.owner, t.title, t, time.startsWith('逾期') ? '逾期' : time);
    }
  }
  for (const req of approvalRequests.filter((r) => r.projectId === id)) {
    notifyApprovalRequest(p, req);
    if (req.status === '已退回')
      send(p, req.id, req.author, '请修订 ' + req.deliverable.title, {}, '退回');
  }
  if (flow.steps.planning && p.requiresPlan)
    for (const m of p.team) send(p, 'created', m.id, '项目已立项', {}, '项目成立');
  if (flow.steps.requirements && p.requiresPlan && !isCut(p.flowCuts, 'testPlan'))
    send(
      p,
      flow.deliveryRun?.id || 'plan',
      reviewer(p, 'testing'),
      '跟进测试总体方案',
      {},
      '方案跟进',
    );
  for (const i of dev?.issues || [])
    if (i.status === '异议待裁定') {
      const to = rows.find((t) => t.key === 'review')?.owner || designated(p, 'reviewer');
      send(
        p,
        i.id + '-' + i.disputeAt,
        to,
        i.id + ' · 异议裁定',
        { key: i.id, role: 'reviewer' },
        '异议',
      );
    }
  if (!rows.length && commit && facts.review && !facts.testing)
    send(p, commit, designated(p, 'tester'), '冒烟测试', { key: 'testing', role: 'tester' });
  if (id === state.projectId && facts.review && getReleaseGate().testPass && !facts.release)
    for (const to of [p.manager, designated(p, 'rdManager')])
      send(
        p,
        commit,
        to,
        '版本待发布',
        { key: 'release', role: to === p.manager ? 'project' : 'rdManager' },
        '发布',
      );
  if (facts.release && !facts.closing)
    send(p, commit, p.manager, '项目结项', { key: 'closing', role: 'project' }, '结项');
}
export function personalRows(calendar = false) {
  const result = [];
  for (const [id, p] of visibleEntries()) {
    const rows = p.plan?.rows || [],
      dev = devReviewStore[id],
      flow = flowStore[id];
    const add = (t) =>
      result.push({ ...t, id, project: p.name, roleText: ROLE_LABELS[t.role], version: p.version });
    for (const t of rows)
      if (
        !t.invalid &&
        (t.owner === uid() && roles(p).includes(t.role) || t.collab?.includes(uid()) && roles(p).includes(t.role)) &&
        (calendar || t.active || t.done)
      )
        add(t.owner===uid()?t:{...t,role:roles(p).includes(t.role)?t.role:roles(p)[0],collaborator:true,title:t.title+' · 协作'});
    for(const t of preReviewTasks(p,uid())) if(t.active||t.done)add(t);
    for (const req of approvalRequests.filter(
      (r) =>
        r.projectId === id && approvalRole(r) && ['已通过', '已退回', '待审核'].includes(r.status),
    ))
      add({
        key: req.id,
        approval: true,
        title: req.deliverable.title,
        role: approvalRole(req),
        stage: req.stage,
        active: req.status === '待审核',
        done: req.decisions.at(-1)?.at,
        result: req.status,
      });
    const fallback = (key, role, stage, title, owner = designated(p, role)) => {
      if (owner === uid() && roles(p).includes(role))
        add({ key, role, stage, title, active: true });
    };
    const reviewOwner = rows.find((t) => t.key === 'review')?.owner || designated(p, 'reviewer');
    for (const issue of dev?.issues || [])
      if (['异议待裁定', '待线下评审'].includes(issue.status) && !dev.formalRequest)
        fallback(issue.id, 'reviewer', 'development', issue.id + ' · 异议裁定', reviewOwner);
    if (!rows.length && !p.requiresPlan) {
      if ((dev?.formalRequest || dev?.reviewV5?.process?.firstFormalTaskId) && !dev.handoff)
        fallback('review', 'reviewer', 'development', '专业检视');
      if (dev?.handoff && !factsFor(id).testing)
        fallback('testing', 'tester', 'testing', '冒烟测试');
      for (const task of Object.values(flow?.testingTasks || {}))
        if (task.status === '待办理' && ['system', 'plan'].includes(task.kind))
          fallback(
            task.kind,
            task.kind === 'system' ? 'systemTester' : 'tester',
            task.kind === 'system' ? 'testing' : 'design',
            workNames[task.kind],
          );
      if (p.status === '已发布') fallback('closing', 'project', 'closing', '项目结项');
    }
    if (
      flow?.testingTasks?.['release:' + dev?.commit]?.status === '待办理' &&
      !result.some((t) => t.id === id && t.key === 'release')
    )
      for (const role of ['project', 'rdManager'])
        fallback('release', role, 'release', '版本待发布');
  }
  return result;
}
