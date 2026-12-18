import { visible, workOwner, reviewer } from './scope.js';
/** Workflow tasks share the project's saved lifecycle state across demo accounts. */
import { App } from '../core/app.js';
import { isCut } from '../domain/flow-cuts.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { flowStore, getFlow } from '../store/lifecycle.js';
import { project, state } from '../store/state.js';
import { ACCOUNTS } from '../data/accounts.js';
import { projects } from '../data/projects.js';
import { getReleaseGate } from './version-anchor.js';

const recipients = {
  planning: ['project'],
  plan: ['tester'],
  planFollowup: ['testManager'],
  system: ['systemTester'],
  release: ['rdManager'],
};
const titles = {
  planning: '立项审核已通过',
  plan: '编写测试总体方案',
  planFollowup: '跟进测试总体方案',
  system: '执行整机测试',
  release: '版本待发布',
};

function tasks() {
  return (getFlow().testingTasks ??= {});
}

export function notifyTestPlan(runId) {
  if (isCut(project().flowCuts, 'testPlan')) return;
  const key = 'plan:' + runId;
  const records = tasks();
  for (const task of Object.values(records)) {
    if (task.kind !== 'plan' || task.key === key) continue;
    // Older records used the same run ID followed by the design document ID.
    if (task.key.startsWith(key + ':') && task.status !== '已失效') return;
    if (task.status === '待办理') task.status = '已失效';
  }
  records[key] ??= {
    key,
    kind: 'plan',
    version: project().version,
    status: '待办理',
  };
}

export function notifyPlanFollowup(request) {
  if (isCut(project().flowCuts, 'testPlan')) return;
  const key = 'plan-followup:' + request.runId + ':' + request.deliverable.recordId;
  tasks()[key] ??= { key, kind: 'planFollowup', version: project().version, status: '待办理' };
}

export function notifyPlanningApproved(request) {
  const key = 'planning:' + request.id;
  const managers = ACCOUNTS.filter((account) => account.role === 'project');
  const manager = managers.find((account) => account.name === project().owner) || managers[0];
  tasks()[key] ??= {
    key,
    kind: 'planning',
    version: project().version,
    recipient: manager?.username,
    status: '待办理',
  };
}

export function syncReleaseTask() {
  const gate = getReleaseGate();
  if (!gate.commit || !gate.testPass) return;
  const key = 'release:' + gate.commit;
  if (gate.published) {
    if (getFlow().testingTasks?.[key]) tasks()[key].status = '已完成';
    return;
  }
  tasks()[key] ??= {
    key,
    kind: 'release',
    version: gate.version,
    commit: gate.commit,
    status: '待办理',
  };
}

export function finishTestPlan() {
  for (const task of Object.values(getFlow().testingTasks || {})) {
    if (task.kind === 'plan' && task.status === '待办理') task.status = '已完成';
  }
}

export function invalidateTestingTasks(kind) {
  for (const task of Object.values(getFlow().testingTasks || {})) {
    if (task.kind === kind && task.status === '待办理') task.status = '已失效';
  }
}

export function syncSystemTestingTask() {
  const gate = getReleaseGate();
  if (!gate.commit || !gate.preTestPass || !isTestKindEnabled(project(), 'system')) {
    invalidateTestingTasks('system');
    return;
  }
  const key = 'system:' + gate.commit;
  const records = tasks();
  if (gate.testPass && !records[key]) return;
  const status = App.testReportRequirements('systemTesting').missing.length ? '待办理' : '已完成';
  records[key] = { key, kind: 'system', version: gate.version, commit: gate.commit, status };
}

export function acknowledgeWorkflowNotice(task) {
  if (['planning', 'planFollowup'].includes(task.kind))
    flowStore[task.projectId].testingTasks[task.key].status = '已完成';
}

export function myTestingTasks() {
  return Object.entries(flowStore).flatMap(([pid, flow]) =>
    visible(projects[pid])
      ? Object.values(flow.testingTasks || {})
          .filter(
            (task) =>
              task.status === '待办理' &&
              recipients[task.kind]?.includes(state.role) &&
              (!['plan', 'system'].includes(task.kind) ||
                workOwner(
                  projects[pid],
                  task.kind,
                  task.kind === 'plan' ? 'tester' : 'systemTester',
                ) === state.user.username) &&
              (task.kind !== 'planFollowup' ||
                reviewer(projects[pid], 'testing') === state.user.username) &&
              (!task.recipient || task.recipient === state.user?.username),
          )
          .filter(
            (task) =>
              !['plan', 'planFollowup'].includes(task.kind) ||
              !isCut(projects[pid].flowCuts, 'testPlan'),
          )
          .map((task) => ({ ...task, projectId: pid, title: titles[task.kind] }))
      : [],
  );
}
