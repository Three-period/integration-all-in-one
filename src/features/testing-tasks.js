/** Workflow tasks share the project's saved lifecycle state across demo accounts. */
import { App } from '../core/app.js';
import { isCut } from '../domain/flow-cuts.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { flowStore, getFlow } from '../store/lifecycle.js';
import { project, state } from '../store/state.js';
import { projects } from '../data/projects.js';
import { getReleaseGate } from './version-anchor.js';

const recipients = { plan: ['tester', 'testManager'], system: ['systemTester'] };
const titles = { plan: '编写测试总体方案', system: '执行整机测试' };

function tasks() {
  return (getFlow().testingTasks ??= {});
}

export function notifyTestPlan(request) {
  if (isCut(project().flowCuts, 'testPlan')) return;
  const key = 'plan:' + request.runId + ':' + request.deliverable.recordId;
  const records = tasks();
  for (const task of Object.values(records)) {
    if (task.kind === 'plan' && task.status === '待办理' && task.key !== key)
      task.status = '已失效';
  }
  records[key] ??= {
    key,
    kind: 'plan',
    version: project().version,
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

export function myTestingTasks() {
  return Object.entries(flowStore).flatMap(([pid, flow]) =>
    projects[pid]
      ? Object.values(flow.testingTasks || {})
          .filter((task) => task.status === '待办理' && recipients[task.kind]?.includes(state.role))
          .filter((task) => task.kind !== 'plan' || !isCut(projects[pid].flowCuts, 'testPlan'))
          .map((task) => ({ ...task, projectId: pid, title: titles[task.kind] }))
      : [],
  );
}
